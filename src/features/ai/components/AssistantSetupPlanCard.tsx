import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AcademicWorkflowContext } from '../../../app/context/academic-workflow-context'
import {
  applyProjectAiSetup,
  applyRubricAiSetup,
  type ApplyProjectSetupResult,
  type ApplyRubricSetupResult,
  type AssistantProjectSetupPlan,
  type AssistantRubricCriterionDraft,
  type AssistantRubricLevelDraft,
  type AssistantRubricSetupPlan,
  type AssistantSetupDeliverable,
  type AssistantSetupMilestone,
  type AssistantSetupTask,
} from '../academic-ai-api'
import { displayLabel } from '../../../components/ui/display-label'
import { DatePicker } from '../../../components/ui/DatePicker'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  HANDOFF_FLAG_OPTIONS,
  handoffFlagShortLabel,
  listProjectLabels,
  TASK_CATEGORY_GROUPS,
  TASK_SUB_STATUS_GROUPS,
  type ProjectLabelDto,
} from '../../../services/api/project-labels.api'
import { services } from '../../../services/service-gateway'
import type { ProjectMajorDto, TeamMemberDto } from '../../../types/backend'

const normalizeText = (value: string) =>
  value.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('vi')

const foldText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const matchMemberByName = (members: readonly TeamMemberDto[], rawName: string): TeamMemberDto | undefined => {
  const trimmed = rawName.trim()
  if (!trimmed) return undefined
  const norm = normalizeText(trimmed)
  const exact = members.filter(m => normalizeText(m.fullName) === norm)
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return undefined
  const folded = foldText(trimmed)
  const byFolded = members.filter(m => foldText(m.fullName) === folded)
  return byFolded.length === 1 ? byFolded[0] : undefined
}

const stripPrefixTag = (value: string) =>
  foldText(value).replace(/^\[[^\]]+\]\s*/, '').trim()

const detectDiscipline = (text?: string | null): 'IT' | 'MKT' | null => {
  if (!text?.trim()) return null
  const folded = stripPrefixTag(text)
  if (/(marketing|\bmkt\b|digital|brand|truyen thong|kinh doanh|thi truong)/.test(folded)) return 'MKT'
  if (/(software|phan mem|\bse\b|\bit\b|\bai\b|cong nghe thong tin|an toan thong tin|\bia\b|tri tue nhan tao|he thong thong tin|khoa hoc may tinh|ky thuat)/.test(folded)) return 'IT'
  return null
}

const resolveMajorIdByName = (majors: readonly ProjectMajorDto[], rawName?: string | null): number | null => {
  if (!rawName?.trim() || majors.length === 0) return null
  const norm = normalizeText(rawName)
  const folded = foldText(rawName)
  const stripped = stripPrefixTag(rawName)
  const matched = majors.find(
    m =>
      normalizeText(m.majorName) === norm ||
      normalizeText(m.majorCode) === norm ||
      foldText(m.majorName) === folded ||
      foldText(m.majorCode) === folded ||
      stripPrefixTag(m.majorName) === stripped ||
      stripPrefixTag(m.majorCode) === stripped,
  )
  if (matched) return matched.majorId

  const targetDiscipline = detectDiscipline(rawName)
  if (targetDiscipline) {
    const byDiscipline = majors.filter(
      m => detectDiscipline(m.majorName) === targetDiscipline || detectDiscipline(m.majorCode) === targetDiscipline,
    )
    if (byDiscipline.length === 1) return byDiscipline[0].majorId
  }
  return null
}

const getTaskMajorScope = (task: AssistantSetupTask, majors: readonly ProjectMajorDto[]) => {
  const primaryMajorId = resolveMajorIdByName(majors, task.primaryMajorName)
  const supportingMajorIds = [...new Set(
    (task.supportingMajorNames ?? [])
      .map(name => resolveMajorIdByName(majors, name))
      .filter((id): id is number => id != null && id !== primaryMajorId),
  )]
  const allowedMajorIds = [
    ...(primaryMajorId != null ? [primaryMajorId] : []),
    ...supportingMajorIds,
  ]
  return { primaryMajorId, supportingMajorIds, allowedMajorIds }
}

const getEligibleMembersForTask = (
  task: AssistantSetupTask,
  members: readonly TeamMemberDto[],
  majors: readonly ProjectMajorDto[],
): TeamMemberDto[] => {
  if (members.length === 0) return []
  const { allowedMajorIds } = getTaskMajorScope(task, majors)
  if (allowedMajorIds.length === 0) return [...members]
  const scoped = members.filter(m => m.majorId != null && allowedMajorIds.includes(m.majorId))
  return scoped.length > 0 ? scoped : [...members]
}

const resolveTaskMemberIds = (task: AssistantSetupTask, members: readonly TeamMemberDto[]): number[] => {
  if (members.length === 0) return []
  const validIds = new Set(members.map(m => m.userId))
  if (Array.isArray(task.assigneeUserIds) && task.assigneeUserIds.length > 0) {
    const kept = [...new Set(task.assigneeUserIds.filter(id => validIds.has(id)))]
    if (kept.length > 0) return kept
  }
  const matchedIds = (task.assigneeNames ?? [])
    .map(name => matchMemberByName(members, name)?.userId)
    .filter((id): id is number => typeof id === 'number')
  return [...new Set(matchedIds)]
}

const normalizeAndAutoAssignTasks = <T extends AssistantSetupTask & { selected: boolean }>(
  tasks: readonly T[],
  members: readonly TeamMemberDto[],
  majors: readonly ProjectMajorDto[],
  forceRebalance: boolean,
): T[] => {
  if (members.length === 0) return [...tasks]
  const memberById = new Map(members.map(m => [m.userId, m]))
  const loadById = new Map<number, number>(members.map(m => [m.userId, 0]))
  const orderById = new Map<number, number>(members.map((m, idx) => [m.userId, idx]))

  const pickLeastLoaded = (pool: readonly TeamMemberDto[], exclude?: Set<number>): TeamMemberDto | undefined => {
    const candidates = exclude ? pool.filter(m => !exclude.has(m.userId)) : [...pool]
    if (candidates.length === 0) return undefined
    return [...candidates].sort(
      (a, b) =>
        (loadById.get(a.userId) ?? 0) - (loadById.get(b.userId) ?? 0) ||
        (orderById.get(a.userId) ?? 0) - (orderById.get(b.userId) ?? 0),
    )[0]
  }

  const scopes = tasks.map(t => {
    const { primaryMajorId, supportingMajorIds } = getTaskMajorScope(t, majors)
    const primaryPool = primaryMajorId != null ? members.filter(m => m.majorId === primaryMajorId) : []
    const supportingPools = supportingMajorIds
      .map(mid => members.filter(m => m.majorId === mid))
      .filter(pool => pool.length > 0)
    return { primaryPool, supportingPools }
  })

  // Pass 1: Keep valid in-scope assignees (unless forceRebalance) and tally initial member load.
  const keptIdsPerTask: number[][] = tasks.map((task, idx) => {
    if (forceRebalance && task.selected) return []
    const rawIds = resolveTaskMemberIds(task, members)
    const { primaryPool, supportingPools } = scopes[idx]
    const kept: number[] = []
    const seen = new Set<number>()

    if (supportingPools.length > 0) {
      if (primaryPool.length > 0) {
        const primarySet = new Set(primaryPool.map(m => m.userId))
        const hit = rawIds.find(id => primarySet.has(id))
        if (hit != null && !seen.has(hit)) {
          kept.push(hit); seen.add(hit)
          loadById.set(hit, (loadById.get(hit) ?? 0) + 1)
        }
      }
      for (const suppPool of supportingPools) {
        const suppSet = new Set(suppPool.map(m => m.userId))
        const hit = rawIds.find(id => suppSet.has(id) && !seen.has(id))
        if (hit != null && !seen.has(hit)) {
          kept.push(hit); seen.add(hit)
          loadById.set(hit, (loadById.get(hit) ?? 0) + 1)
        }
      }
    } else if (primaryPool.length > 0) {
      const primarySet = new Set(primaryPool.map(m => m.userId))
      for (const id of rawIds) {
        if (primarySet.has(id) && !seen.has(id)) {
          kept.push(id); seen.add(id)
          loadById.set(id, (loadById.get(id) ?? 0) + 1)
        }
      }
    } else {
      for (const id of rawIds) {
        if (!seen.has(id)) {
          kept.push(id); seen.add(id)
          loadById.set(id, (loadById.get(id) ?? 0) + 1)
        }
      }
    }
    return kept
  })

  // Pass 2: Auto-fill missing major slots so single-major tasks get 1 same-major member
  // and dual-major tasks always get 2 members from 2 different majors.
  return tasks.map((task, idx) => {
    if (forceRebalance && !task.selected) return task
    const { primaryPool, supportingPools } = scopes[idx]
    const assigned = [...keptIdsPerTask[idx]]
    const seen = new Set(assigned)

    if (supportingPools.length > 0) {
      if (primaryPool.length > 0) {
        const primarySet = new Set(primaryPool.map(m => m.userId))
        if (!assigned.some(id => primarySet.has(id))) {
          const chosen = pickLeastLoaded(primaryPool, seen)
          if (chosen) {
            assigned.unshift(chosen.userId)
            seen.add(chosen.userId)
            loadById.set(chosen.userId, (loadById.get(chosen.userId) ?? 0) + 1)
          }
        }
      }
      for (const suppPool of supportingPools) {
        const suppSet = new Set(suppPool.map(m => m.userId))
        if (!assigned.some(id => suppSet.has(id))) {
          const chosen = pickLeastLoaded(suppPool, seen)
          if (chosen) {
            assigned.push(chosen.userId)
            seen.add(chosen.userId)
            loadById.set(chosen.userId, (loadById.get(chosen.userId) ?? 0) + 1)
          }
        }
      }
    }

    if (assigned.length === 0) {
      const pool = primaryPool.length > 0 ? primaryPool : members
      const chosen = pickLeastLoaded(pool)
      if (chosen) {
        assigned.push(chosen.userId)
        seen.add(chosen.userId)
        loadById.set(chosen.userId, (loadById.get(chosen.userId) ?? 0) + 1)
      }
    }

    return {
      ...task,
      assigneeUserIds: assigned,
      assigneeNames: assigned
        .map(id => memberById.get(id)?.fullName)
        .filter((name): name is string => Boolean(name)),
    }
  })
}

const FALLBACK_SETUP_LABELS: Array<{ slug: string; name: string }> = [
  { slug: 'documentation', name: 'Tài liệu' },
  { slug: 'enhancement', name: 'Cải tiến' },
  { slug: 'bug', name: 'Lỗi cần sửa' },
  { slug: 'integration', name: 'Tích hợp liên ngành' },
  { slug: 'pilot-data', name: 'Dữ liệu thử nghiệm' },
  { slug: 'priority-review', name: 'Ưu tiên rà soát' },
  { slug: 'help-wanted', name: 'Cần hỗ trợ' },
  { slug: 'question', name: 'Cần làm rõ' },
]

const makeUuid = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
      const r = (Math.random() * 16) | 0
      return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16)
    })

type Selectable<T> = T & { selected: boolean }

export function AssistantProjectSetupCard({
  projectId,
  runId,
  plan,
  canApply,
  onNavigateTarget,
}: {
  projectId?: number
  runId?: number | null
  plan: AssistantProjectSetupPlan
  canApply: boolean
  onNavigateTarget?: (target: string, resourceId?: number | null) => void
}) {
  const [tab, setTab] = useState<'milestones' | 'deliverables' | 'tasks'>(
    plan.tasks.length > 0 ? 'tasks' : plan.deliverables.length > 0 ? 'deliverables' : 'milestones',
  )
  const [milestones, setMilestones] = useState<Selectable<AssistantSetupMilestone>[]>(() =>
    plan.milestones.map(m => ({ ...m, selected: true })),
  )
  const [deliverables, setDeliverables] = useState<Selectable<AssistantSetupDeliverable>[]>(() =>
    plan.deliverables.map(d => ({ ...d, selected: false })),
  )
  const [tasks, setTasks] = useState<Selectable<AssistantSetupTask>[]>(() =>
    plan.tasks.map(t => ({
      ...t,
      assigneeNames: t.assigneeNames ?? [],
      assigneeUserIds: t.assigneeUserIds ?? null,
      labels: t.labels ?? [],
      supportingMajorNames: t.supportingMajorNames ?? [],
      selected: true,
    })),
  )
  const [projectLabels, setProjectLabels] = useState<ProjectLabelDto[]>([])
  const [teamMembers, setTeamMembers] = useState<TeamMemberDto[]>([])
  const [projectMajors, setProjectMajors] = useState<ProjectMajorDto[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState<ApplyProjectSetupResult | null>(null)
  const idempotencyKey = useRef(makeUuid())

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()
    void listProjectLabels(projectId, controller.signal)
      .then(items => { if (!controller.signal.aborted && Array.isArray(items)) setProjectLabels(items) })
      .catch(() => { /* Optional project label catalog */ })

    if (typeof services?.project?.getProject === 'function') {
      void services.project.getProject(projectId)
        .then(async project => {
          if (controller.signal.aborted || !project) return
          const loadedMajors = Array.isArray(project.majors) ? project.majors : []
          setProjectMajors(loadedMajors)
          if (project.teamId && typeof services?.team?.getTeam === 'function') {
            const team = await services.team.getTeam(project.teamId).catch(() => null)
            if (controller.signal.aborted || !team || !Array.isArray(team.members)) return
            const activeMembers = team.members.filter(m => Boolean(m?.fullName?.trim()))
            setTeamMembers(activeMembers)
            if (activeMembers.length > 0) {
              setTasks(prev => normalizeAndAutoAssignTasks(prev, activeMembers, loadedMajors, false))
            }
          }
        })
        .catch(() => { /* Optional project/team context for interactive member picker */ })
    }
    return () => controller.abort()
  }, [projectId])

  const resetIdempotency = () => {
    idempotencyKey.current = makeUuid()
  }

  const majorCodeById = useMemo(
    () => new Map(projectMajors.map(m => [m.majorId, m.majorCode || m.majorName])),
    [projectMajors],
  )

  const toggleTaskAssignee = (taskIdx: number, member: TeamMemberDto) => {
    resetIdempotency()
    const memberById = new Map(teamMembers.map(m => [m.userId, m]))
    setTasks(list => list.map((task, i) => {
      if (i !== taskIdx) return task
      const eligible = getEligibleMembersForTask(task, teamMembers, projectMajors)
      const currentIds = resolveTaskMemberIds(task, eligible)
      const nextIds = currentIds.includes(member.userId)
        ? currentIds.filter(id => id !== member.userId)
        : [...currentIds, member.userId]
      return {
        ...task,
        assigneeUserIds: nextIds,
        assigneeNames: nextIds
          .map(id => memberById.get(id)?.fullName)
          .filter((name): name is string => Boolean(name)),
      }
    }))
  }

  const autoBalanceAssignees = () => {
    if (teamMembers.length === 0) return
    resetIdempotency()
    setTasks(list => normalizeAndAutoAssignTasks(list, teamMembers, projectMajors, true))
  }

  const selectedMs = milestones.filter(m => m.selected)
  const selectedDel = deliverables.filter(d => d.selected)
  const selectedTasks = tasks.filter(t => t.selected)
  const selectedAssignedCount = selectedTasks.filter(t =>
    (t.assigneeUserIds?.length ?? 0) > 0 || t.assigneeNames.some(n => n.trim().length > 0),
  ).length
  const memberTaskCounts = useMemo(() => {
    const counts = new Map<number, number>(teamMembers.map(m => [m.userId, 0]))
    for (const task of selectedTasks) {
      for (const uid of resolveTaskMemberIds(task, teamMembers)) {
        counts.set(uid, (counts.get(uid) ?? 0) + 1)
      }
    }
    return counts
  }, [selectedTasks, teamMembers])
  const selectedCriteriaCount = selectedTasks.reduce((sum, t) => sum + t.acceptanceCriteria.filter(c => c.trim()).length, 0)
  const totalSelected = selectedMs.length + selectedDel.length + selectedTasks.length

  const apply = async () => {
    if (!projectId || !canApply || busy || totalSelected === 0) return
    setBusy(true); setError('')
    try {
      const result = await applyProjectAiSetup(projectId, {
        idempotencyKey: idempotencyKey.current,
        runId: runId ?? null,
        milestones: selectedMs.map(({ selected: _s, ...rest }) => rest),
        deliverables: selectedDel.map(({ selected: _s, ...rest }) => ({
          ...rest,
          acceptanceCriteria: rest.acceptanceCriteria.map(c => c.trim()).filter(Boolean),
        })),
        tasks: selectedTasks.map(({ selected: _s, ...rest }) => {
          const resolvedIds = teamMembers.length > 0
            ? resolveTaskMemberIds(rest, teamMembers)
            : (rest.assigneeUserIds ?? []).filter(id => Number.isInteger(id) && id > 0)
          return {
            ...rest,
            acceptanceCriteria: rest.acceptanceCriteria.map(c => c.trim()).filter(Boolean),
            assigneeNames: rest.assigneeNames.map(n => n.trim()).filter(Boolean),
            assigneeUserIds: resolvedIds.length > 0 ? resolvedIds : null,
            supportingMajorNames: (rest.supportingMajorNames ?? []).map(n => n.trim()).filter(Boolean),
            labels: (rest.labels ?? []).map(l => l.trim().toLowerCase()).filter(Boolean),
            taskCategory: rest.taskCategory?.trim() || null,
            disciplineSubStatus: rest.disciplineSubStatus?.trim() || null,
            handoffFlag: rest.handoffFlag?.trim() || 'NONE',
            storyPoints: rest.storyPoints ?? null,
          }
        }),
      })
      setApplied(result)
    } catch (err) {
      if (err instanceof HttpError) {
        if (err.status === 403) setError(err.message || 'Chỉ trưởng nhóm hoặc giảng viên hướng dẫn được tự động áp dụng thiết lập.')
        else if (err.status === 409) setError(err.message || 'Trạng thái đồ án đã thay đổi. Kiểm tra lại trước khi áp dụng.')
        else if (err.status === 400) setError(err.message || 'Dữ liệu đề xuất chưa hợp lệ. Hãy chỉnh sửa mục bị lỗi rồi thử lại.')
        else setError('Chưa thể áp dụng lúc này. Các chỉnh sửa của bạn vẫn được giữ nguyên; thử lại sau.')
      } else {
        setError('Chưa thể kết nối máy chủ. Các chỉnh sửa của bạn vẫn được giữ nguyên.')
      }
    } finally {
      setBusy(false)
    }
  }

  if (applied) {
    return (
      <section className="assistant-setup-card assistant-setup-done" aria-label="Kết quả áp dụng thiết lập AI">
        <div className="assistant-setup-done-head">
          <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
          <div>
            <h3>{applied.replay ? 'Thiết lập đã được áp dụng trước đó' : 'Đã thiết lập tự động vào đồ án'}</h3>
            <p>
              Tạo mới: <strong>{applied.milestonesCreated} mốc</strong> ·{' '}
              <strong>{applied.deliverablesCreated} hạng mục tài liệu</strong> ·{' '}
              <strong>{applied.tasksCreated} công việc</strong> ·{' '}
              <strong>{applied.taskCriteriaCreated} tiêu chí nghiệm thu</strong>
              {applied.dependenciesCreated > 0 ? ` · ${applied.dependenciesCreated} liên kết phụ thuộc` : ''}.
            </p>
          </div>
        </div>
        {applied.warnings.length > 0 && (
          <ul className="assistant-setup-warnings">
            {applied.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        )}
        {onNavigateTarget && (
          <div className="assistant-setup-links">
            {applied.tasksCreated > 0 && <button type="button" onClick={() => onNavigateTarget('tasks')}>Mở bảng công việc</button>}
            {applied.deliverablesCreated > 0 && <button type="button" onClick={() => onNavigateTarget('deliverables')}>Mở hạng mục tài liệu</button>}
            {applied.milestonesCreated > 0 && <button type="button" onClick={() => onNavigateTarget('milestones')}>Mở mốc đồ án</button>}
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="assistant-setup-card" aria-label="Gói đề xuất tự động thiết lập đồ án">
      <header className="assistant-setup-head">
        <span className="assistant-structured-kicker">
          <span className="material-symbols-outlined" aria-hidden="true">auto_fix_high</span>
          Đề xuất thiết lập tự động · Xem trước & chỉnh nhanh
        </span>
        <p>{plan.summary}</p>
      </header>

      {plan.warnings.length > 0 && (
        <ul className="assistant-setup-warnings">
          {plan.warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}

      <div className="assistant-setup-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'milestones'} onClick={() => setTab('milestones')}>
          Mốc ({selectedMs.length}/{milestones.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'deliverables'} onClick={() => setTab('deliverables')}>
          Tài liệu & Tiêu chí ({selectedDel.length}/{deliverables.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'tasks'} onClick={() => setTab('tasks')}>
          Công việc ({selectedTasks.length}/{tasks.length})
        </button>
      </div>

      {tab === 'milestones' && (
        <div className="assistant-setup-list">
          {milestones.length === 0 && <p className="assistant-setup-empty">Chưa có mốc mới; công việc sẽ gắn vào mốc sẵn có của đồ án.</p>}
          {milestones.map((ms, idx) => (
            <article key={ms.tempKey || idx} className={`assistant-setup-item ${ms.selected ? '' : 'is-muted'}`}>
              <label className="assistant-setup-check">
                <input type="checkbox" checked={ms.selected} disabled={busy} onChange={e => { resetIdempotency(); setMilestones(list => list.map((x, i) => i === idx ? { ...x, selected: e.target.checked } : x)) }} />
                <span>{ms.existingMilestoneId ? `Dùng mốc sẵn có (#${ms.existingMilestoneId})` : `Mốc mới (${ms.tempKey})`}</span>
              </label>
              <input aria-label={`Tên mốc ${idx + 1}`} value={ms.title} disabled={busy || !ms.selected || Boolean(ms.existingMilestoneId)} maxLength={255} onChange={e => { resetIdempotency(); setMilestones(list => list.map((x, i) => i === idx ? { ...x, title: e.target.value } : x)) }} />
              {ms.description && <p className="assistant-setup-note">{ms.description}</p>}
              {(ms.startDate || ms.dueDate) && <small>Thời gian: {ms.startDate ?? '—'} → {ms.dueDate ?? '—'}</small>}
            </article>
          ))}
        </div>
      )}

      {tab === 'deliverables' && (
        <div className="assistant-setup-list">
          <p className="assistant-setup-empty">
            {deliverables.length === 0
              ? 'Không tạo thêm hạng mục cần nộp tự động — các hạng mục bắt buộc bàn giao cuối kỳ do Khoa/Bộ môn cấu hình tại mục Yêu cầu bàn giao.'
              : 'Mặc định không chọn tự động để tránh tạo nhiều mục thừa bên Hạng mục cần nộp. Chỉ tích chọn nếu nhóm muốn tạo thêm hạng mục theo dõi nội bộ.'}
          </p>
          {deliverables.map((del, idx) => (
            <article key={del.tempKey || idx} className={`assistant-setup-item ${del.selected ? '' : 'is-muted'}`}>
              <label className="assistant-setup-check">
                <input type="checkbox" checked={del.selected} disabled={busy} onChange={e => { resetIdempotency(); setDeliverables(list => list.map((x, i) => i === idx ? { ...x, selected: e.target.checked } : x)) }} />
                <span>{del.deliverableType} · {del.milestoneRef || 'Mốc mặc định'}</span>
              </label>
              <input aria-label={`Tên tài liệu ${idx + 1}`} value={del.title} disabled={busy || !del.selected} maxLength={255} onChange={e => { resetIdempotency(); setDeliverables(list => list.map((x, i) => i === idx ? { ...x, title: e.target.value } : x)) }} />
              <label className="assistant-setup-sublabel">
                Tiêu chí đạt yêu cầu (mỗi dòng 1 tiêu chí)
                <textarea
                  rows={3}
                  disabled={busy || !del.selected}
                  value={del.acceptanceCriteria.join('\n')}
                  onChange={e => {
                    resetIdempotency()
                    const lines = e.target.value.split('\n')
                    setDeliverables(list => list.map((x, i) => i === idx ? { ...x, acceptanceCriteria: lines } : x))
                  }}
                />
              </label>
            </article>
          ))}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="assistant-setup-list">
          {tasks.length === 0 && <p className="assistant-setup-empty">Chưa có công việc đề xuất.</p>}
          {teamMembers.length > 0 && tasks.length > 0 && (
            <div className="assistant-setup-workload-bar" aria-label="Phân bổ công việc theo thành viên">
              <div className="assistant-setup-workload-pills">
                {teamMembers.map(member => {
                  const count = memberTaskCounts.get(member.userId) ?? 0
                  const majorCode = member.majorId != null && projectMajors.length > 1 ? majorCodeById.get(member.majorId) : null
                  return (
                    <span key={member.userId} className="assistant-setup-workload-pill">
                      {member.fullName}{majorCode ? ` (${majorCode})` : ''}: <strong>{count}</strong>
                    </span>
                  )
                })}
                {selectedTasks.length > selectedAssignedCount && (
                  <span className="assistant-setup-workload-pill is-warn">
                    Chưa phân công: <strong>{selectedTasks.length - selectedAssignedCount}</strong>
                  </span>
                )}
              </div>
              <button
                type="button"
                className="assistant-setup-balance-btn"
                disabled={busy || selectedTasks.length === 0}
                onClick={autoBalanceAssignees}
              >
                Tự chia đều thành viên
              </button>
            </div>
          )}
          {tasks.map((task, idx) => (
            <article key={task.tempKey || idx} className={`assistant-setup-item ${task.selected ? '' : 'is-muted'}`}>
              <div className="assistant-setup-item-row">
                <label className="assistant-setup-check">
                  <input type="checkbox" checked={task.selected} disabled={busy} onChange={e => { resetIdempotency(); setTasks(list => list.map((x, i) => i === idx ? { ...x, selected: e.target.checked } : x)) }} />
                  <span>{task.tempKey} · {task.milestoneRef || 'Mốc mặc định'}</span>
                </label>
                <select aria-label={`Ưu tiên công việc ${idx + 1}`} value={task.priority} disabled={busy || !task.selected} onChange={e => { resetIdempotency(); setTasks(list => list.map((x, i) => i === idx ? { ...x, priority: e.target.value } : x)) }}>
                  <option value="LOW">Thấp</option>
                  <option value="MEDIUM">Trung bình</option>
                  <option value="HIGH">Cao</option>
                  <option value="CRITICAL">Khẩn cấp</option>
                </select>
              </div>
              <input aria-label={`Tên công việc ${idx + 1}`} value={task.title} disabled={busy || !task.selected} maxLength={255} onChange={e => { resetIdempotency(); setTasks(list => list.map((x, i) => i === idx ? { ...x, title: e.target.value } : x)) }} />
              {task.description && <p className="assistant-setup-note">{task.description}</p>}
              <div className="assistant-setup-tags">
                {task.assigneeNames.length > 0
                  ? <span>Phụ trách: {task.assigneeNames.join(', ')}</span>
                  : <span className="assistant-setup-tag-warn">Chưa phân công</span>}
                {task.primaryMajorName && <span>Ngành chính: {task.primaryMajorName}</span>}
                {!!task.supportingMajorNames?.length && <span>Hỗ trợ: {task.supportingMajorNames.join(', ')}</span>}
                {handoffFlagShortLabel(task.handoffFlag) && <span>Cờ: {handoffFlagShortLabel(task.handoffFlag)}</span>}
                {task.storyPoints != null && <span>{task.storyPoints} SP</span>}
                {task.dependsOnRefs.length > 0 && <span>Sau: {task.dependsOnRefs.join(', ')}</span>}
              </div>
              {teamMembers.length > 0 && (() => {
                const eligibleMembers = getEligibleMembersForTask(task, teamMembers, projectMajors)
                const activeIds = resolveTaskMemberIds(task, eligibleMembers)
                const { supportingMajorIds } = getTaskMajorScope(task, projectMajors)
                const isDualMajorTask = supportingMajorIds.length > 0
                return (
                  <div className="assistant-quick-assignees mt-1" role="group" aria-label={`Phân công công việc ${idx + 1}`}>
                    <span className="assistant-quick-assignees-label">
                      Người phụ trách{isDualMajorTask ? ' (liên ngành — chọn theo 2 ngành)' : task.primaryMajorName ? ` (${task.primaryMajorName})` : ''}
                    </span>
                    <div className="assistant-quick-assignee-chips">
                      {eligibleMembers.map(member => {
                        const active = activeIds.includes(member.userId)
                        const majorCode = member.majorId != null && isDualMajorTask ? majorCodeById.get(member.majorId) : null
                        return (
                          <button
                            key={member.userId}
                            type="button"
                            aria-pressed={active}
                            disabled={busy || !task.selected}
                            className={`assistant-quick-assignee-chip${active ? ' is-selected' : ''}`}
                            onClick={() => toggleTaskAssignee(idx, member)}
                          >
                            {active ? '✓ ' : ''}{member.fullName}{majorCode ? ` (${majorCode})` : ''}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
              <div className="assistant-quick-task-row mt-1.5">
                <label className="assistant-setup-sublabel">
                  Nhóm hạng mục
                  <select
                    aria-label={`Nhóm hạng mục công việc ${idx + 1}`}
                    value={task.taskCategory ?? ''}
                    disabled={busy || !task.selected}
                    onChange={e => { resetIdempotency(); setTasks(list => list.map((x, i) => i === idx ? { ...x, taskCategory: e.target.value || null } : x)) }}
                  >
                    <option value="">— Chưa phân loại —</option>
                    {TASK_CATEGORY_GROUPS.map(group => (
                      <optgroup key={group.group} label={group.group}>
                        {group.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="assistant-setup-sublabel">
                  Trạng thái chuyên môn
                  <select
                    aria-label={`Trạng thái chuyên môn công việc ${idx + 1}`}
                    value={task.disciplineSubStatus ?? ''}
                    disabled={busy || !task.selected}
                    onChange={e => { resetIdempotency(); setTasks(list => list.map((x, i) => i === idx ? { ...x, disciplineSubStatus: e.target.value || null } : x)) }}
                  >
                    <option value="">— Mặc định —</option>
                    {TASK_SUB_STATUS_GROUPS.map(group => (
                      <optgroup key={group.group} label={group.group}>
                        {group.options.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="assistant-setup-sublabel">
                  Cờ chuyển giao
                  <select
                    aria-label={`Cờ chuyển giao công việc ${idx + 1}`}
                    value={task.handoffFlag ?? 'NONE'}
                    disabled={busy || !task.selected}
                    onChange={e => { resetIdempotency(); setTasks(list => list.map((x, i) => i === idx ? { ...x, handoffFlag: e.target.value } : x)) }}
                  >
                    {HANDOFF_FLAG_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                </label>
                <label className="assistant-setup-sublabel">
                  Điểm khối lượng
                  <select
                    aria-label={`Điểm khối lượng công việc ${idx + 1}`}
                    value={task.storyPoints ?? ''}
                    disabled={busy || !task.selected}
                    onChange={e => { resetIdempotency(); setTasks(list => list.map((x, i) => i === idx ? { ...x, storyPoints: e.target.value ? Number(e.target.value) : null } : x)) }}
                  >
                    <option value="">— Chưa đặt —</option>
                    {[1, 2, 3, 5, 8, 13].map(pt => <option key={pt} value={pt}>{pt} điểm</option>)}
                  </select>
                </label>
              </div>
              {(() => {
                const taskLabels = task.labels ?? []
                const catalog = projectLabels.length > 0
                  ? projectLabels.map(l => ({ slug: l.slug, name: l.name }))
                  : FALLBACK_SETUP_LABELS
                const options = [
                  ...catalog,
                  ...taskLabels.filter(s => !catalog.some(c => c.slug === s)).map(s => ({ slug: s, name: s })),
                ]
                return (
                  <div className="assistant-quick-assignees mt-1">
                    <span className="assistant-quick-assignees-label">Nhãn</span>
                    <div className="assistant-quick-assignee-chips">
                      {options.map(lbl => {
                        const active = taskLabels.includes(lbl.slug)
                        return (
                          <button
                            key={lbl.slug}
                            type="button"
                            aria-pressed={active}
                            disabled={busy || !task.selected}
                            className={`assistant-quick-assignee-chip${active ? ' is-selected' : ''}`}
                            onClick={() => {
                              resetIdempotency()
                              setTasks(list => list.map((x, i) => {
                                if (i !== idx) return x
                                const prev = x.labels ?? []
                                return { ...x, labels: prev.includes(lbl.slug) ? prev.filter(s => s !== lbl.slug) : [...prev, lbl.slug] }
                              }))
                            }}
                          >
                            {active ? '✓ ' : ''}{lbl.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
              <label className="assistant-setup-sublabel">
                Checklist tiêu chí nghiệm thu ({task.acceptanceCriteria.filter(c => c.trim()).length} mục)
                <textarea
                  rows={2}
                  disabled={busy || !task.selected}
                  value={task.acceptanceCriteria.join('\n')}
                  onChange={e => {
                    resetIdempotency()
                    const lines = e.target.value.split('\n')
                    setTasks(list => list.map((x, i) => i === idx ? { ...x, acceptanceCriteria: lines } : x))
                  }}
                />
              </label>
            </article>
          ))}
        </div>
      )}

      {error && <p role="alert" className="assistant-setup-error">{error}</p>}

      <footer className="assistant-setup-footer">
        <p>
          Đã chọn: <strong>{selectedMs.length} mốc</strong> · <strong>{selectedDel.length} tài liệu</strong> ·{' '}
          <strong>{selectedTasks.length} công việc</strong>
          {selectedTasks.length > 0 ? ` (đã phân công ${selectedAssignedCount}/${selectedTasks.length} · ${selectedCriteriaCount} tiêu chí)` : ` (${selectedCriteriaCount} tiêu chí)`}.
        </p>
        {canApply && projectId ? (
          <button type="button" className="assistant-setup-apply" disabled={busy || totalSelected === 0} onClick={() => void apply()}>
            {busy ? 'Đang áp dụng vào đồ án…' : 'Tự động áp dụng vào đồ án'}
          </button>
        ) : (
          <p className="assistant-setup-perm-note">
            Chỉ Trưởng nhóm hoặc GVHD trong đồ án đang hoạt động mới có quyền áp dụng trực tiếp. Bạn có thể tải bản kế hoạch này để gửi nhóm.
          </p>
        )}
      </footer>
    </section>
  )
}

const DEFAULT_RUBRIC_LEVELS: AssistantRubricLevelDraft[] = [
  { levelOrder: 1, label: 'Xuất sắc', descriptor: 'Đáp ứng vượt trội toàn bộ yêu cầu học thuật, minh chứng đầy đủ và có chiều sâu.', scoreFrom: 8.5, scoreTo: 10 },
  { levelOrder: 2, label: 'Khá / Tốt', descriptor: 'Đáp ứng đầy đủ các yêu cầu cốt lõi, minh chứng rõ ràng, còn vài điểm nhỏ cần tối ưu.', scoreFrom: 7.0, scoreTo: 8.4 },
  { levelOrder: 3, label: 'Đạt yêu cầu', descriptor: 'Đáp ứng mức tối thiểu theo quy định học vụ nhưng còn thiếu độ hoàn thiện hoặc chi tiết.', scoreFrom: 5.0, scoreTo: 6.9 },
  { levelOrder: 4, label: 'Chưa đạt', descriptor: 'Thiếu minh chứng quan trọng hoặc chưa đáp ứng yêu cầu tối thiểu của tiêu chí.', scoreFrom: 0, scoreTo: 4.9 },
]

export interface RubricScopeOption {
  id: number
  code?: string | null
  name: string
  departmentId?: number | null
}

export function AssistantRubricSetupCard({
  runId,
  plan,
  canApply,
  academicSemesterId,
  departments: propDepartments,
  semesters: propSemesters,
  majors: propMajors,
  defaultDepartmentId,
  onOpenRubrics,
  onApplied,
}: {
  runId?: number | null
  plan: AssistantRubricSetupPlan
  canApply: boolean
  academicSemesterId?: number
  departments?: readonly RubricScopeOption[]
  semesters?: readonly RubricScopeOption[]
  majors?: readonly RubricScopeOption[]
  defaultDepartmentId?: number | null
  onOpenRubrics?: () => void
  onApplied?: (result: ApplyRubricSetupResult) => void
}) {
  const workflow = useContext(AcademicWorkflowContext)
  const departments = useMemo<readonly RubricScopeOption[]>(
    () => propDepartments ?? workflow?.academic?.departments ?? [],
    [propDepartments, workflow?.academic?.departments],
  )
  const semesters = useMemo<readonly RubricScopeOption[]>(
    () => propSemesters ?? workflow?.academic?.currentSemesters ?? [],
    [propSemesters, workflow?.academic?.currentSemesters],
  )
  const allMajors = useMemo<readonly RubricScopeOption[]>(
    () => propMajors ?? workflow?.academic?.majors ?? [],
    [propMajors, workflow?.academic?.majors],
  )

  const initialSemesterId =
    academicSemesterId ||
    workflow?.academic?.selectedSemester?.id ||
    semesters[0]?.id ||
    0
  const initialDepartmentId = defaultDepartmentId ?? departments[0]?.id ?? null

  const initialMajorId = (() => {
    const target = plan.majorName?.trim().toLowerCase()
    if (!target) return null
    const matched = allMajors.find(
      m => m.name.trim().toLowerCase() === target || (m.code?.trim().toLowerCase() === target),
    )
    return matched?.id ?? null
  })()

  const [departmentId, setDepartmentId] = useState<number | null>(initialDepartmentId)
  const [semesterId, setSemesterId] = useState<number>(initialSemesterId)
  const [majorId, setMajorId] = useState<number | null>(initialMajorId)
  const [effectiveFrom, setEffectiveFrom] = useState<string>('')
  const [effectiveTo, setEffectiveTo] = useState<string>('')
  const [code, setCode] = useState(plan.code)
  const [name, setName] = useState(plan.name)
  const [description, setDescription] = useState(plan.description ?? '')
  const [projectMode, setProjectMode] = useState(plan.projectMode || 'SINGLE_MAJOR')
  const [evaluationStage, setEvaluationStage] = useState(plan.evaluationStage || 'DEFENSE')
  const [evaluationScope, setEvaluationScope] = useState(plan.evaluationScope || 'COMMON')
  const [criteria, setCriteria] = useState<AssistantRubricCriterionDraft[]>(() =>
    plan.criteria.map((c, idx) => ({
      ...c,
      tempKey: c.tempKey || `C${idx + 1}`,
      levels: (c.levels ?? []).map(l => ({ ...l })),
    })),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState<ApplyRubricSetupResult | null>(null)
  const idempotencyKey = useRef(makeUuid())

  const filteredMajors = useMemo(() => {
    if (!departmentId) return allMajors
    const scoped = allMajors.filter(m => !m.departmentId || m.departmentId === departmentId)
    return scoped.length > 0 ? scoped : allMajors
  }, [allMajors, departmentId])

  const parentKeys = useMemo(
    () => new Set(criteria.map(c => c.parentTempKey?.trim()).filter((k): k is string => Boolean(k))),
    [criteria],
  )

  const groupWeightErrors = useMemo(() => {
    const groups = new Map<string, number>()
    for (const c of criteria) {
      const parentKey = c.parentTempKey?.trim() || '__ROOT__'
      groups.set(parentKey, Math.round(((groups.get(parentKey) ?? 0) + (Number(c.weightPercent) || 0)) * 100) / 100)
    }
    const issues: string[] = []
    for (const [key, sum] of groups.entries()) {
      if (Math.abs(sum - 100) >= 0.01) {
        if (key === '__ROOT__') issues.push(`Nhóm tiêu chí gốc hiện là ${sum}% (cần đúng 100%)`)
        else {
          const parentName = criteria.find(c => c.tempKey === key)?.name || key
          issues.push(`Nhóm con của "${parentName}" hiện là ${sum}% (cần đúng 100%)`)
        }
      }
    }
    return issues
  }, [criteria])

  const rootWeightSum = useMemo(
    () => Math.round(criteria.filter(c => !c.parentTempKey?.trim()).reduce((s, c) => s + (Number(c.weightPercent) || 0), 0) * 100) / 100,
    [criteria],
  )
  const weightValid = criteria.length > 0 && groupWeightErrors.length === 0
  const needsMajor = evaluationScope === 'MAJOR_SPECIFIC'
  const majorValid = !needsMajor || Boolean(majorId && majorId > 0)

  const mutateCriteria = (updater: (list: AssistantRubricCriterionDraft[]) => AssistantRubricCriterionDraft[]) => {
    idempotencyKey.current = makeUuid()
    setCriteria(updater)
  }

  const addCriterion = (parentTempKey: string | null = null) => {
    mutateCriteria(list => {
      const nextNum = list.length + 1
      return [
        ...list,
        {
          tempKey: `C${nextNum}_${Date.now().toString(36).slice(-3)}`,
          parentTempKey,
          name: parentTempKey ? `Tiêu chí con ${nextNum}` : `Tiêu chí mới ${nextNum}`,
          description: null,
          weightPercent: 10,
          maxScore: 10,
          isRequired: true,
          learningOutcome: null,
          evidenceGuidance: null,
          levels: DEFAULT_RUBRIC_LEVELS.map(l => ({ ...l })),
        },
      ]
    })
  }

  const removeCriterion = (tempKey: string) => {
    mutateCriteria(list => list.filter(c => c.tempKey !== tempKey && c.parentTempKey !== tempKey))
  }

  const apply = async () => {
    if (!canApply || busy || !name.trim() || !code.trim() || !weightValid || !majorValid) return
    setBusy(true); setError('')
    try {
      const result = await applyRubricAiSetup({
        idempotencyKey: idempotencyKey.current,
        runId: runId ?? null,
        departmentId: departmentId ?? null,
        academicSemesterId: semesterId,
        majorId: needsMajor ? majorId : null,
        code: code.trim(),
        name: name.trim(),
        description: description.trim() || null,
        projectMode,
        evaluationStage,
        evaluationScope,
        effectiveFrom: effectiveFrom || null,
        effectiveTo: effectiveTo || null,
        criteria,
      })
      setApplied(result)
      onApplied?.(result)
    } catch (err) {
      if (err instanceof HttpError) {
        setError(humanizeHttpError(err, 'Chưa tạo được bộ tiêu chí nháp. Kiểm tra mã bộ tiêu chí, trọng số và học kỳ hiện hành.'))
      } else {
        setError('Chưa kết nối được máy chủ. Nội dung chỉnh sửa của bạn vẫn được giữ nguyên.')
      }
    } finally {
      setBusy(false)
    }
  }

  if (applied) {
    return (
      <section className="assistant-setup-card assistant-setup-done" aria-label="Kết quả tạo bộ tiêu chí nháp">
        <div className="assistant-setup-done-head">
          <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
          <div>
            <h3>Đã tạo bộ tiêu chí bản nháp</h3>
            <p>
              <strong>{applied.code}</strong> · {applied.name} ({applied.criteriaCount} tiêu chí · trạng thái <strong>{displayLabel(applied.status)}</strong>).
              Bộ tiêu chí cần được rà soát và phê duyệt trước khi công bố.
            </p>
          </div>
        </div>
        {applied.warnings && applied.warnings.length > 0 && (
          <ul className="assistant-setup-warnings">
            {applied.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        )}
        {onOpenRubrics && (
          <div className="assistant-setup-links">
            <button type="button" onClick={onOpenRubrics}>Mở quản lý Bộ tiêu chí</button>
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="assistant-setup-card" aria-label="Gói thiết lập Bộ tiêu chí đánh giá">
      <header className="assistant-setup-head">
        <span className="assistant-structured-kicker">
          <span className="material-symbols-outlined" aria-hidden="true">grading</span>
          Bộ tiêu chí đánh giá bản nháp · Xem trước &amp; chỉnh sửa trực tiếp
        </span>
      </header>
      {plan.warnings.length > 0 && (
        <ul className="assistant-setup-warnings">
          {plan.warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}
      <div className="assistant-rubric-grid">
        <label>
          Mã bộ tiêu chí
          <input value={code} disabled={busy} maxLength={50} onChange={e => { idempotencyKey.current = makeUuid(); setCode(e.target.value) }} />
        </label>
        <label>
          Tên bộ tiêu chí
          <input value={name} disabled={busy} maxLength={255} onChange={e => { idempotencyKey.current = makeUuid(); setName(e.target.value) }} />
        </label>
        {departments.length > 0 && (
          <label>
            Bộ môn / Khoa
            <select
              aria-label="Bộ môn áp dụng bộ tiêu chí"
              value={departmentId ?? ''}
              disabled={busy}
              onChange={e => {
                idempotencyKey.current = makeUuid()
                setDepartmentId(e.target.value ? Number(e.target.value) : null)
                setMajorId(null)
              }}
            >
              <option value="">Mặc định theo tài khoản</option>
              {departments.map(d => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </label>
        )}
        {semesters.length > 0 && (
          <label>
            Học kỳ áp dụng
            <select
              aria-label="Học kỳ áp dụng bộ tiêu chí"
              value={semesterId || ''}
              disabled={busy}
              onChange={e => {
                idempotencyKey.current = makeUuid()
                setSemesterId(e.target.value ? Number(e.target.value) : 0)
              }}
            >
              <option value="">Học kỳ đang hoạt động</option>
              {semesters.map(s => (
                <option key={s.id} value={s.id}>{s.code ? `${s.code} · ${s.name}` : s.name}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Mô hình
          <select value={projectMode} disabled={busy} onChange={e => { idempotencyKey.current = makeUuid(); setProjectMode(e.target.value) }}>
            <option value="SINGLE_MAJOR">Đơn ngành</option>
            <option value="INTERDISCIPLINARY">Liên ngành</option>
          </select>
        </label>
        <label>
          Giai đoạn
          <select value={evaluationStage} disabled={busy} onChange={e => { idempotencyKey.current = makeUuid(); setEvaluationStage(e.target.value) }}>
            <option value="ON_GOING">Đánh giá quá trình</option>
            <option value="COLD">Hồ sơ cuối kỳ</option>
            <option value="DEFENSE">Bảo vệ</option>
          </select>
        </label>
        <label>
          Phạm vi
          <select
            value={evaluationScope}
            disabled={busy}
            onChange={e => {
              idempotencyKey.current = makeUuid()
              setEvaluationScope(e.target.value)
              if (e.target.value === 'COMMON') setMajorId(null)
            }}
          >
            <option value="COMMON">Chung toàn nhóm</option>
            <option value="MAJOR_SPECIFIC">Theo ngành</option>
            <option value="INDIVIDUAL">Cá nhân</option>
          </select>
        </label>
        {needsMajor && (
          <label>
            Chuyên ngành *
            <select
              aria-label="Chuyên ngành áp dụng bộ tiêu chí"
              value={majorId ?? ''}
              disabled={busy}
              onChange={e => {
                idempotencyKey.current = makeUuid()
                setMajorId(e.target.value ? Number(e.target.value) : null)
              }}
            >
              <option value="">Chọn chuyên ngành</option>
              {filteredMajors.map(m => (
                <option key={m.id} value={m.id}>{m.code ? `${m.code} · ${m.name}` : m.name}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Hiệu lực từ
          <DatePicker
            disablePast
            aria-label="Hiệu lực từ"
            value={effectiveFrom}
            max={effectiveTo || undefined}
            disabled={busy}
            onChange={val => { idempotencyKey.current = makeUuid(); setEffectiveFrom(val) }}
          />
        </label>
        <label>
          Hiệu lực đến
          <DatePicker
            disablePast
            aria-label="Hiệu lực đến"
            min={effectiveFrom || undefined}
            value={effectiveTo}
            disabled={busy}
            onChange={val => { idempotencyKey.current = makeUuid(); setEffectiveTo(val) }}
          />
        </label>
      </div>

      <label className="assistant-setup-sublabel">
        Mô tả
        <textarea rows={2} value={description} disabled={busy} onChange={e => { idempotencyKey.current = makeUuid(); setDescription(e.target.value) }} />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-xs text-ink">Danh sách tiêu chí ({criteria.length})</strong>
        <button
          type="button"
          disabled={busy}
          onClick={() => addCriterion(null)}
          className="rounded-md border border-primary/30 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-50"
        >
          ＋ Thêm tiêu chí gốc
        </button>
      </div>

      <div className="assistant-setup-list">
        {criteria.map((c, idx) => {
          const isChild = Boolean(c.parentTempKey?.trim())
          const isParent = parentKeys.has(c.tempKey)
          const parentName = isChild ? criteria.find(p => p.tempKey === c.parentTempKey)?.name : null
          return (
            <article key={c.tempKey || idx} className={`assistant-setup-item ${isChild ? 'ml-4 border-l-2 border-l-primary/40' : ''}`}>
              <div className="assistant-setup-item-row">
                <input
                  aria-label={`Tên tiêu chí ${idx + 1}`}
                  value={c.name}
                  disabled={busy}
                  onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))}
                />
                <label className="assistant-weight-input">
                  <input
                    type="number"
                    min={0.5}
                    max={100}
                    step={0.5}
                    value={c.weightPercent}
                    disabled={busy}
                    onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? { ...x, weightPercent: Number(e.target.value) } : x))}
                  />%
                </label>
                {!isChild && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => addCriterion(c.tempKey)}
                    className="rounded border border-hairline px-2 py-1 text-xs font-medium text-primary hover:bg-primary-subtle"
                    title="Thêm tiêu chí con thuộc nhóm này"
                  >
                    + Con
                  </button>
                )}
                {criteria.length > 1 && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Xóa tiêu chí ${c.name}`}
                    onClick={() => removeCriterion(c.tempKey)}
                    className="rounded border border-status-error-border px-2 py-1 text-xs font-medium text-status-error-text hover:bg-status-error-bg"
                  >
                    Xóa
                  </button>
                )}
              </div>

              {parentName && <small className="text-xs text-primary">Thuộc nhóm: {parentName}</small>}

              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="text-xs text-ink-soft">
                  Chuẩn đầu ra (LO)
                  <input
                    value={c.learningOutcome ?? ''}
                    disabled={busy}
                    placeholder="VD: CLO1 · Thiết kế kiến trúc"
                    onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? { ...x, learningOutcome: e.target.value || null } : x))}
                    className="mt-1 w-full rounded border border-hairline bg-card px-2 py-1.5 text-xs text-ink"
                  />
                </label>
                <label className="text-xs text-ink-soft">
                  Phạm vi tiêu chí
                  <select
                    aria-label={`Phạm vi tiêu chí ${idx + 1}`}
                    value={c.targetScope ?? ''}
                    disabled={busy}
                    onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? { ...x, targetScope: e.target.value || null } : x))}
                    className="mt-1 w-full rounded border border-hairline bg-card px-2 py-1.5 text-xs text-ink"
                  >
                    <option value="">Mặc định theo Rubric</option>
                    <option value="PROJECT">Chung toàn nhóm</option>
                    <option value="MAJOR">Theo chuyên ngành</option>
                    <option value="STUDENT">Cá nhân sinh viên</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 text-xs text-ink-soft">
                  <input
                    type="checkbox"
                    checked={Boolean(c.isIntegration)}
                    disabled={busy}
                    onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? { ...x, isIntegration: e.target.checked } : x))}
                  />
                  Tiêu chí tích hợp liên ngành (INT-01)
                </label>
                <label className="text-xs text-ink-soft">
                  Hướng dẫn minh chứng
                  <input
                    value={c.evidenceGuidance ?? ''}
                    disabled={busy}
                    placeholder="VD: Sơ đồ ERD, báo cáo kiểm thử…"
                    onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? { ...x, evidenceGuidance: e.target.value || null } : x))}
                    className="mt-1 w-full rounded border border-hairline bg-card px-2 py-1.5 text-xs text-ink"
                  />
                </label>
              </div>

              {!isParent && (
                <details className="mt-2 rounded-lg border border-hairline bg-canvas p-2.5">
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs font-semibold text-ink-soft">
                    <span>Thang mức chất lượng ({c.levels.length}/4 mức) · Điểm tối đa {c.maxScore ?? 10}</span>
                    {c.levels.length < 4 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={e => {
                          e.preventDefault()
                          mutateCriteria(list => list.map((x, i) => i === idx ? { ...x, levels: DEFAULT_RUBRIC_LEVELS.map(l => ({ ...l })) } : x))
                        }}
                        className="rounded border border-primary/30 bg-primary-subtle px-2 py-0.5 text-xs font-semibold text-primary"
                      >
                        Điền sẵn 4 mức chuẩn
                      </button>
                    )}
                  </summary>
                  <div className="mt-2 space-y-2">
                    {c.levels.map((lvl, lIdx) => (
                      <div key={lIdx} className="grid gap-1.5 rounded border border-hairline bg-card p-2 sm:grid-cols-12">
                        <input
                          aria-label={`Tên mức ${lIdx + 1} của ${c.name}`}
                          value={lvl.label}
                          disabled={busy}
                          onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? {
                            ...x,
                            levels: x.levels.map((lv, li) => li === lIdx ? { ...lv, label: e.target.value } : lv),
                          } : x))}
                          className="sm:col-span-3 rounded border border-hairline px-2 py-1 text-xs"
                          placeholder="Tên mức"
                        />
                        <input
                          type="number"
                          step={0.1}
                          aria-label={`Từ điểm mức ${lIdx + 1}`}
                          value={lvl.scoreFrom ?? ''}
                          disabled={busy}
                          onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? {
                            ...x,
                            levels: x.levels.map((lv, li) => li === lIdx ? { ...lv, scoreFrom: e.target.value === '' ? null : Number(e.target.value) } : lv),
                          } : x))}
                          className="sm:col-span-2 rounded border border-hairline px-2 py-1 text-xs"
                          placeholder="Từ"
                        />
                        <input
                          type="number"
                          step={0.1}
                          aria-label={`Đến điểm mức ${lIdx + 1}`}
                          value={lvl.scoreTo ?? ''}
                          disabled={busy}
                          onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? {
                            ...x,
                            levels: x.levels.map((lv, li) => li === lIdx ? { ...lv, scoreTo: e.target.value === '' ? null : Number(e.target.value) } : lv),
                          } : x))}
                          className="sm:col-span-2 rounded border border-hairline px-2 py-1 text-xs"
                          placeholder="Đến"
                        />
                        <input
                          aria-label={`Mô tả mức ${lIdx + 1} của ${c.name}`}
                          value={lvl.descriptor}
                          disabled={busy}
                          onChange={e => mutateCriteria(list => list.map((x, i) => i === idx ? {
                            ...x,
                            levels: x.levels.map((lv, li) => li === lIdx ? { ...lv, descriptor: e.target.value } : lv),
                          } : x))}
                          className="sm:col-span-5 rounded border border-hairline px-2 py-1 text-xs"
                          placeholder="Mô tả đạt mức…"
                        />
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </article>
          )
        })}
      </div>

      {!majorValid && (
        <p role="alert" className="assistant-setup-error">Phạm vi Theo ngành cần chọn Chuyên ngành áp dụng trước khi lưu.</p>
      )}
      {error && <p role="alert" className="assistant-setup-error">{error}</p>}

      <footer className="assistant-setup-footer">
        <div>
          <p className={weightValid ? 'assistant-weight-ok' : 'assistant-weight-bad'}>
            Tổng trọng số tiêu chí gốc: <strong>{rootWeightSum}%</strong> {!weightValid && '(cần bằng đúng 100%)'}
          </p>
          {groupWeightErrors.length > 0 && (
            <p className="text-xs text-status-error-text">{groupWeightErrors.join(' · ')}</p>
          )}
        </div>
        {canApply ? (
          <button
            type="button"
            className="assistant-setup-apply"
            disabled={busy || !weightValid || !majorValid || !name.trim() || !code.trim()}
            onClick={() => void apply()}
          >
            {busy ? 'Đang lưu bộ tiêu chí nháp…' : 'Tạo bộ tiêu chí bản nháp'}
          </button>
        ) : (
          <p className="assistant-setup-perm-note">Chỉ Cán bộ bộ môn hoặc Quản trị viên mới có quyền tạo bộ tiêu chí đánh giá.</p>
        )}
      </footer>
    </section>
  )
}
