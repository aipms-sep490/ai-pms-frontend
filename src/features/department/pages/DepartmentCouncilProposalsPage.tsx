import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { displayLabel } from '../../../components/ui/display-label'
import { EntitySearchSelect, type EntitySearchOption } from '../../../components/ui/EntitySearchSelect'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Modal } from '../../../components/ui/Modal'
import { DateTimePicker } from '../../../components/ui/DateTimePicker'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { AcademicWorkflowContext } from '../../../app/context'
import { httpGet } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  assignCouncilProject,
  autoSolveCouncilProposals,
  createCouncilProposal,
  exportCouncilProposalsExcel,
  listCouncilProposals,
  nominateCouncilMember,
  removeCouncilMember,
  removeCouncilProject,
  reorderCouncilProjects,
  updateCouncilProposal,
  type AutoSolveCouncilsResultDto,
  type CouncilPlanDetailDto,
  type CouncilProposalDto,
} from '../../../services/api/council-proposals.api'
import { batchCompletePeriodDefense, completeProjectDefense } from '../../../services/api/external-portals.api'
import { getProjects } from '../../../services/api/projects.api'
import { getAssignments } from '../../../services/api/supervisors.api'
import { getPlannerRooms, type RoomDto } from '../../defense/room-planner-api'
import { archiveProject } from '../../projects/api/archive-project'
import { CouncilPlanWorkspacePanel } from '../components/CouncilPlanWorkspacePanel'
import type { PagedResult, ProjectSummaryDto } from '../../../types/backend'
import { splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'

const councilStatusLabel: Record<string, string> = {
  DRAFT: 'Bản nháp',
  CONFLICT_FREE: 'Không xung đột',
  HAS_CONFLICTS: 'Có xung đột',
  EXPORTED: 'Đã xuất gửi Khảo thí',
}

const defenseRoundLabel: Record<string, string> = {
  MAIN: 'Đợt bảo vệ chính',
  SECOND_DEFENSE: 'Đợt bảo vệ 2',
}

const roleCodeLabel: Record<string, string> = {
  CHAIR: 'Chủ tịch',
  SECRETARY: 'Thư ký',
  REVIEWER: 'Phản biện',
  MEMBER: 'Ủy viên',
}

type DefenseEligibilityFilter = 'ALL' | 'ELIGIBLE' | 'CONDITIONAL' | 'EARLY_DRAFT'

interface SupervisorDirectoryItem {
  id: number
  userId: number
  fullName: string
  departmentName?: string | null
  expertise?: Array<{ name: string }>
}

type ProjectWithOptionalEligibility = ProjectSummaryDto & {
  defenseEligibility?: string | null
}

function classifyProjectEligibility(project: ProjectWithOptionalEligibility): Exclude<DefenseEligibilityFilter, 'ALL'> {
  const raw = (project.defenseEligibility ?? '').trim().toUpperCase()
  if (raw === 'ELIGIBLE' || raw === 'READY') return 'ELIGIBLE'
  if (raw === 'CONDITIONAL' || raw === 'SECOND_DEFENSE') return 'CONDITIONAL'
  if (raw === 'EARLY_DRAFT' || raw === 'NOT_ELIGIBLE' || raw === 'PENDING') return 'EARLY_DRAFT'
  const status = (project.status ?? '').trim().toUpperCase()
  if (status === 'FINAL_SUBMISSION' || status === 'COMPLETED') return 'ELIGIBLE'
  if (status === 'SECOND_DEFENSE' || status === 'REVISION_REQUIRED') return 'CONDITIONAL'
  return 'EARLY_DRAFT'
}

const eligibilityBadgeLabel: Record<Exclude<DefenseEligibilityFilter, 'ALL'>, string> = {
  ELIGIBLE: 'Đủ điều kiện bảo vệ',
  CONDITIONAL: 'Có điều kiện / Đợt 2',
  EARLY_DRAFT: 'Dự thảo sớm',
}

function toIsoWithVnOffset(localValue: string): string | null {
  if (!localValue) return null
  return localValue.includes('Z') || /[+-]\d{2}:\d{2}$/.test(localValue) ? localValue : `${localValue}:00+07:00`
}

export function DepartmentCouncilProposalsPage() {
  const workflow = useContext(AcademicWorkflowContext)
  const semesters = workflow?.academic?.currentSemesters ?? []
  const periods = workflow?.academic?.periods ?? []
  const selectedSemesterId = workflow?.academic?.selectedSemester?.id ?? semesters[0]?.id ?? null

  const [tab, setTab] = useState<'councils' | 'archive'>('councils')
  const [semesterId, setSemesterId] = useState(selectedSemesterId ? String(selectedSemesterId) : '')
  const [defenseRound, setDefenseRound] = useState<'MAIN' | 'SECOND_DEFENSE'>('MAIN')
  const [eligibilityFilter, setEligibilityFilter] = useState<DefenseEligibilityFilter>('ALL')
  const [proposals, setProposals] = useState<CouncilProposalDto[]>([])
  const [planRefreshKey, setPlanRefreshKey] = useState(0)
  const [planTiming, setPlanTiming] = useState<{ minutesPerProject: number; bufferMinutes: number }>({
    minutesPerProject: 45,
    bufferMinutes: 15,
  })
  const [projects, setProjects] = useState<ProjectWithOptionalEligibility[]>([])
  const [rooms, setRooms] = useState<RoomDto[]>([])
  const [projectSupervisorsByProjectId, setProjectSupervisorsByProjectId] = useState<Record<number, number[]>>({})
  const [solveResult, setSolveResult] = useState<AutoSolveCouncilsResultDto | null>(null)

  // Create council proposal form
  const [councilCode, setCouncilCode] = useState('')
  const [councilName, setCouncilName] = useState('')
  const [roomCode, setRoomCode] = useState('')
  const [scheduledStartAt, setScheduledStartAt] = useState('')
  const [scheduledEndAt, setScheduledEndAt] = useState('')

  // Inline nominate / assign inputs per council ID (backed by EntitySearchSelect)
  const [memberInputByProposal, setMemberInputByProposal] = useState<
    Record<number, { lecturerUserId: number | string | null; option: EntitySearchOption | null; roleCode: string }>
  >({})
  const [projectInputByProposal, setProjectInputByProposal] = useState<
    Record<number, { projectId: number | string | null; option: EntitySearchOption | null; slotOrder: string }>
  >({})

  // Complete defense & Archive (Tab 2)
  const [completeProjectId, setCompleteProjectId] = useState<number | string | null>(null)
  const [completeProjectOption, setCompleteProjectOption] = useState<EntitySearchOption | null>(null)
  const [completeReason, setCompleteReason] = useState('')
  const [archiveProjectId, setArchiveProjectId] = useState<number | string | null>(null)
  const [archiveProjectOption, setArchiveProjectOption] = useState<EntitySearchOption | null>(null)
  const [archiveReason, setArchiveReason] = useState('')
  const [batchPeriodId, setBatchPeriodId] = useState(periods[0]?.id ? String(periods[0].id) : '')
  const [batchReason, setBatchReason] = useState('')

  // Edit council proposal modal (PUT /api/v1/council-proposals/{proposalId})
  const [editingProposal, setEditingProposal] = useState<CouncilProposalDto | null>(null)
  const [editName, setEditName] = useState('')
  const [editRoomCode, setEditRoomCode] = useState('')
  const [editStartAt, setEditStartAt] = useState('')
  const [editEndAt, setEditEndAt] = useState('')
  const [editError, setEditError] = useState<string | null>(null)

  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)

  useEffect(() => {
    if (!semesterId && selectedSemesterId) {
      setSemesterId(String(selectedSemesterId))
    }
  }, [semesterId, selectedSemesterId])

  useEffect(() => {
    if (!batchPeriodId && periods[0]?.id) {
      setBatchPeriodId(String(periods[0].id))
    }
  }, [batchPeriodId, periods])

  useEffect(() => {
    let active = true
    void Promise.resolve(getProjects({ page: 1, pageSize: 100 }))
      .then((res) => {
        if (active && Array.isArray(res?.items)) setProjects(res.items as ProjectWithOptionalEligibility[])
      })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve(getPlannerRooms(controller.signal))
      .then((list) => {
        if (!controller.signal.aborted && Array.isArray(list)) setRooms(list)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  // Lazily fetch supervisor userIds for projects assigned to loaded councils so lecturer picker can flag COI D17 inline
  useEffect(() => {
    const assignedProjectIds = Array.from(new Set(proposals.flatMap((p) => p.projects.map((pr) => pr.projectId))))
    const missingIds = assignedProjectIds.filter((id) => projectSupervisorsByProjectId[id] === undefined)
    if (missingIds.length === 0) return

    let active = true
    void Promise.allSettled(
      missingIds.map(async (projectId) => {
        const res = await getAssignments(projectId, { page: 1, pageSize: 50 })
        const userIds = (res?.items ?? []).map((item) => item.supervisorUserId).filter((uid) => Number.isFinite(uid) && uid > 0)
        return { projectId, userIds }
      }),
    ).then((results) => {
      if (!active) return
      const next: Record<number, number[]> = {}
      for (const result of results) {
        if (result.status === 'fulfilled') {
          next[result.value.projectId] = result.value.userIds
        }
      }
      if (Object.keys(next).length > 0) {
        setProjectSupervisorsByProjectId((prev) => ({ ...prev, ...next }))
      }
    })
    return () => { active = false }
  }, [proposals, projectSupervisorsByProjectId])

  const filteredProjectOptions = useMemo<EntitySearchOption[]>(() => {
    return projects
      .filter((p) => eligibilityFilter === 'ALL' || classifyProjectEligibility(p) === eligibilityFilter)
      .map((p) => {
        const bucket = classifyProjectEligibility(p)
        const displayTitle = splitProjectDisplayTitle(p.title)
        return {
          id: p.id,
          primaryLabel: `${displayTitle.shortTitle} (${p.code})`,
          secondaryLabel: [
            p.teamName ? `Nhóm: ${p.teamName}` : null,
            `Trạng thái: ${displayLabel(p.status)}`,
            displayTitle.subtitle ? p.title : null,
          ].filter(Boolean).join(' · '),
          badgeLabel: eligibilityBadgeLabel[bucket],
        }
      })
  }, [eligibilityFilter, projects])

  const allProjectOptions = useMemo<EntitySearchOption[]>(() => {
    return projects.map((p) => {
      const displayTitle = splitProjectDisplayTitle(p.title)
      return {
        id: p.id,
        primaryLabel: `${displayTitle.shortTitle} (${p.code})`,
        secondaryLabel: [
          p.teamName ? `Nhóm: ${p.teamName}` : null,
          displayTitle.subtitle ? p.title : (!p.teamName ? `Đồ án #${p.id}` : null),
        ].filter(Boolean).join(' · '),
        badgeLabel: displayLabel(p.status),
      }
    })
  }, [projects])

  const proposalsPager = useClientPagination(proposals, 10)

  const buildLecturerLoader = useCallback((proposal: CouncilProposalDto) => {
    const existingMemberIds = new Set(proposal.members.map((m) => m.lecturerUserId))
    const coiSupervisorIds = new Set<number>()
    for (const pr of proposal.projects) {
      for (const uid of projectSupervisorsByProjectId[pr.projectId] ?? []) {
        coiSupervisorIds.add(uid)
      }
    }

    return async (query: string, signal: AbortSignal): Promise<EntitySearchOption[]> => {
      const qs = new URLSearchParams({ page: '1', pageSize: '20' })
      if (query.trim()) qs.set('search', query.trim())
      const page = await httpGet<PagedResult<SupervisorDirectoryItem>>(`/supervisors?${qs.toString()}`, signal)
      return (page?.items ?? []).map((sup) => {
        const isCoi = coiSupervisorIds.has(sup.userId)
        const isAlreadyMember = existingMemberIds.has(sup.userId)
        const expertiseText = sup.expertise?.slice(0, 3).map((e) => e.name).join(', ')
        return {
          id: sup.userId,
          primaryLabel: sup.fullName,
          secondaryLabel: [sup.departmentName, expertiseText].filter(Boolean).join(' · ') || `GV #${sup.userId}`,
          conflictReason: isCoi
            ? 'Xung đột lợi ích: GVHD/Cố vấn của đồ án trong hội đồng'
            : isAlreadyMember
              ? 'Đã là thành viên của hội đồng này'
              : null,
        }
      })
    }
  }, [projectSupervisorsByProjectId])

  async function loadProposals(preserveFeedback = false) {
    if (!semesterId.trim()) return
    setBusy(true)
    if (!preserveFeedback) setFeedback(null)
    try {
      const data = await listCouncilProposals(Number(semesterId), defenseRound)
      setProposals(data)
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể tải danh sách đề xuất Hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleCreateProposal(e: React.FormEvent) {
    e.preventDefault()
    if (!semesterId.trim() || !councilCode.trim() || !councilName.trim()) {
      setFeedback({ tone: 'error', text: 'Vui lòng nhập Học kỳ, Mã hội đồng và Tên hội đồng.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      await createCouncilProposal({
        academicSemesterId: Number(semesterId),
        councilCode: councilCode.trim(),
        name: councilName.trim(),
        defenseRound,
        scheduledStartAt: toIsoWithVnOffset(scheduledStartAt),
        scheduledEndAt: toIsoWithVnOffset(scheduledEndAt),
        roomCode: roomCode.trim() || null,
      })
      setCouncilCode('')
      setCouncilName('')
      setRoomCode('')
      setScheduledStartAt('')
      setScheduledEndAt('')
      setFeedback({ tone: 'success', text: 'Đã tạo đề xuất Hội đồng mới thành công.' })
      setPlanRefreshKey((k) => k + 1)
      await loadProposals(true)
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể tạo đề xuất Hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  function toLocalInputValue(iso?: string | null): string {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  function shiftEndToFollowStart(prevStart: string, nextStart: string, currentEnd: string): string {
    if (!nextStart || !currentEnd) return currentEnd
    const nextStartDate = new Date(nextStart)
    const currentEndDate = new Date(currentEnd)
    if (Number.isNaN(nextStartDate.getTime()) || Number.isNaN(currentEndDate.getTime())) return currentEnd
    if (currentEndDate > nextStartDate) return currentEnd
    const prevStartDate = prevStart ? new Date(prevStart) : null
    const rawDuration =
      prevStartDate && !Number.isNaN(prevStartDate.getTime()) && currentEndDate > prevStartDate
        ? currentEndDate.getTime() - prevStartDate.getTime()
        : 3 * 60 * 60 * 1000
    const durationMs = Math.max(60 * 60 * 1000, rawDuration)
    const shifted = new Date(nextStartDate.getTime() + durationMs)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${shifted.getFullYear()}-${pad(shifted.getMonth() + 1)}-${pad(shifted.getDate())}T${pad(shifted.getHours())}:${pad(shifted.getMinutes())}`
  }

  function handleCreateStartAtChange(nextStart: string) {
    setScheduledEndAt((currentEnd) => shiftEndToFollowStart(scheduledStartAt, nextStart, currentEnd))
    setScheduledStartAt(nextStart)
  }

  function handleEditStartAtChange(nextStart: string) {
    setEditEndAt((currentEnd) => shiftEndToFollowStart(editStartAt, nextStart, currentEnd))
    setEditStartAt(nextStart)
  }

  function computeSessionRange(
    currentStart: string,
    startHour: number,
    startMinute: number,
    projectCount: number,
    fallbackDurationMinutes = 225,
  ): { start: string; end: string } {
    const pad = (n: number) => String(n).padStart(2, '0')
    let datePart = currentStart ? currentStart.slice(0, 10) : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
      const tomorrowVn = new Date(Date.now() + 7 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000)
      datePart = tomorrowVn.toISOString().slice(0, 10)
    }
    const [y, m, d] = datePart.split('-').map(Number)
    const totalMinutes =
      projectCount > 0
        ? projectCount * planTiming.minutesPerProject + Math.max(0, projectCount - 1) * planTiming.bufferMinutes
        : fallbackDurationMinutes
    const startUtc = new Date(Date.UTC(y, (m || 1) - 1, d || 1, startHour, startMinute))
    const endUtc = new Date(startUtc.getTime() + totalMinutes * 60 * 1000)
    const fmt = (dt: Date) =>
      `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}`
    return { start: fmt(startUtc), end: fmt(endUtc) }
  }

  function applyCreateSessionPreset(preset: 'MORNING' | 'AFTERNOON' | 'LATE_AFTERNOON') {
    const cfg = preset === 'MORNING' ? { h: 8, m: 0 } : preset === 'AFTERNOON' ? { h: 13, m: 30 } : { h: 14, m: 0 }
    const range = computeSessionRange(scheduledStartAt, cfg.h, cfg.m, 0, 225)
    setScheduledStartAt(range.start)
    setScheduledEndAt(range.end)
  }

  function applyEditSessionPreset(preset: 'MORNING' | 'AFTERNOON' | 'LATE_AFTERNOON') {
    const cfg = preset === 'MORNING' ? { h: 8, m: 0 } : preset === 'AFTERNOON' ? { h: 13, m: 30 } : { h: 14, m: 0 }
    const count = editingProposal?.projects.length ?? 0
    const range = computeSessionRange(editStartAt, cfg.h, cfg.m, count, 225)
    setEditStartAt(range.start)
    setEditEndAt(range.end)
    setEditError(null)
  }

  const handlePlanDetailSynced = useCallback((detail: CouncilPlanDetailDto) => {
    setPlanTiming({
      minutesPerProject: detail.minutesPerProject || 45,
      bufferMinutes: detail.roomSwitchBufferMinutes ?? 15,
    })
  }, [])

  function openEditProposal(proposal: CouncilProposalDto) {
    setEditingProposal(proposal)
    setEditName(proposal.name)
    setEditRoomCode(proposal.roomCode ?? '')
    setEditStartAt(toLocalInputValue(proposal.scheduledStartAt))
    setEditEndAt(toLocalInputValue(proposal.scheduledEndAt))
    setEditError(null)
  }

  async function handleUpdateProposal(e: React.FormEvent) {
    e.preventDefault()
    if (!editingProposal || !editName.trim()) {
      setEditError('Vui lòng nhập Tên hội đồng trước khi lưu.')
      return
    }
    if (editStartAt && editEndAt && editEndAt <= editStartAt) {
      setEditError('Thời gian kết thúc dự kiến phải sau thời gian bắt đầu dự kiến.')
      return
    }
    setBusy(true)
    setFeedback(null)
    setEditError(null)
    try {
      const updated = await updateCouncilProposal(editingProposal.id, {
        name: editName.trim(),
        roomCode: editRoomCode.trim() || null,
        scheduledStartAt: toIsoWithVnOffset(editStartAt),
        scheduledEndAt: toIsoWithVnOffset(editEndAt),
        concurrencyToken: editingProposal.concurrencyToken,
      })
      let finalProposal = updated
      if (updated.projects.length > 0 && updated.scheduledStartAt && typeof reorderCouncilProjects === 'function') {
        const orderedIds = [...updated.projects]
          .sort((a, b) => a.slotOrder - b.slotOrder)
          .map((pr) => pr.projectId)
        try {
          finalProposal = await reorderCouncilProjects(updated.id, orderedIds, updated.concurrencyToken)
        } catch {
          // Keep updated proposal if slot resync fails; user can retry via "Đồng bộ ca theo giờ HĐ".
        }
      }
      setProposals((prev) => prev.map((p) => (p.id === finalProposal.id ? finalProposal : p)))
      setEditingProposal(null)
      setEditError(null)
      setPlanRefreshKey((k) => k + 1)
      setFeedback({
        tone: 'success',
        text:
          finalProposal.projects.length > 0
            ? `Đã cập nhật hội đồng ${finalProposal.councilCode} và tự động đồng bộ lại giờ ca bảo vệ của ${finalProposal.projects.length} nhóm.`
            : `Đã cập nhật thông tin hội đồng ${finalProposal.councilCode}.`,
      })
    } catch (err) {
      const msg = humanizeHttpError(err, 'Không thể cập nhật thông tin Hội đồng.')
      setEditError(msg)
      setFeedback({ tone: 'error', text: msg })
    } finally {
      setBusy(false)
    }
  }

  async function handleNominateMember(proposal: CouncilProposalDto) {
    const entry = memberInputByProposal[proposal.id]
    const lecturerUserId = Number(entry?.lecturerUserId || 0)
    if (!lecturerUserId) {
      setFeedback({ tone: 'error', text: 'Vui lòng tìm và chọn giảng viên cần đề cử vào hội đồng.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await nominateCouncilMember(proposal.id, {
        lecturerUserId,
        roleCode: entry?.roleCode || 'MEMBER',
        concurrencyToken: proposal.concurrencyToken,
      })
      setProposals((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setMemberInputByProposal((prev) => ({
        ...prev,
        [proposal.id]: { lecturerUserId: null, option: null, roleCode: 'MEMBER' },
      }))
      setFeedback({ tone: 'success', text: `Đã đề cử giảng viên vào hội đồng ${proposal.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể đề cử giảng viên vào hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleRemoveMember(proposal: CouncilProposalDto, lecturerUserId: number) {
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await removeCouncilMember(proposal.id, lecturerUserId, proposal.concurrencyToken)
      setProposals((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setFeedback({ tone: 'info', text: `Đã gỡ giảng viên khỏi hội đồng ${proposal.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể gỡ thành viên hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleAssignProject(proposal: CouncilProposalDto) {
    const entry = projectInputByProposal[proposal.id]
    const projectId = Number(entry?.projectId || 0)
    if (!projectId) {
      setFeedback({ tone: 'error', text: 'Vui lòng tìm và chọn đồ án cần gán vào hội đồng.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await assignCouncilProject(proposal.id, {
        projectId,
        slotOrder: Number(entry?.slotOrder) || proposal.projects.length + 1,
        concurrencyToken: proposal.concurrencyToken,
      })
      let finalProposal = updated
      if (updated.projects.length > 0 && updated.scheduledStartAt && typeof reorderCouncilProjects === 'function') {
        const orderedIds = [...updated.projects]
          .sort((a, b) => a.slotOrder - b.slotOrder)
          .map((pr) => pr.projectId)
        try {
          finalProposal = await reorderCouncilProjects(updated.id, orderedIds, updated.concurrencyToken)
        } catch {
          // Keep assigned proposal even if slot resync cannot run immediately.
        }
      }
      setProposals((prev) => prev.map((p) => (p.id === finalProposal.id ? finalProposal : p)))
      setProjectInputByProposal((prev) => ({
        ...prev,
        [proposal.id]: { projectId: null, option: null, slotOrder: '' },
      }))
      setPlanRefreshKey((k) => k + 1)
      setFeedback({ tone: 'success', text: `Đã gán đồ án vào hội đồng ${proposal.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể gán đồ án vào hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleRemoveProject(proposal: CouncilProposalDto, projectId: number) {
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await removeCouncilProject(proposal.id, projectId, proposal.concurrencyToken)
      let finalProposal = updated
      if (updated.projects.length > 0 && updated.scheduledStartAt && typeof reorderCouncilProjects === 'function') {
        const orderedIds = [...updated.projects]
          .sort((a, b) => a.slotOrder - b.slotOrder)
          .map((pr) => pr.projectId)
        try {
          finalProposal = await reorderCouncilProjects(updated.id, orderedIds, updated.concurrencyToken)
        } catch {
          // Keep updated proposal.
        }
      }
      setProposals((prev) => prev.map((p) => (p.id === finalProposal.id ? finalProposal : p)))
      setPlanRefreshKey((k) => k + 1)
      setFeedback({ tone: 'info', text: `Đã gỡ đồ án khỏi hội đồng ${proposal.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể gỡ đồ án khỏi hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleAutoSolve() {
    if (!semesterId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await autoSolveCouncilProposals({
        academicSemesterId: Number(semesterId),
        defenseRound,
      })
      setSolveResult(res)
      setFeedback({
        tone: res.overallStatus === 'CONFLICT_FREE' ? 'success' : 'error',
        text:
          res.overallStatus === 'CONFLICT_FREE'
            ? `Bộ giải chống trùng lịch hoàn tất: 0 xung đột (${res.proposalsEvaluated} hội đồng, ${res.projectsScheduled} đồ án).`
            : `Phát hiện ${res.conflicts.length} xung đột cần xử lý trước khi xuất gửi Phòng Khảo thí.`,
      })
      await loadProposals(true)
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Lỗi khi chạy bộ giải chống trùng lịch.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleExportExcel() {
    if (!semesterId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const blob = await exportCouncilProposalsExcel(Number(semesterId))
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `de-xuat-da-hoi-dong-hk-${semesterId}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
      setFeedback({ tone: 'success', text: 'Đã xuất file Excel 3 sheet gửi Phòng Khảo thí.' })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể xuất file Excel 3 sheet.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleCompleteDefense(e: React.FormEvent) {
    e.preventDefault()
    const targetId = Number(completeProjectId || 0)
    if (!targetId) {
      setFeedback({ tone: 'error', text: 'Vui lòng chọn đồ án cần xác nhận hoàn tất bảo vệ.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const res = await completeProjectDefense(targetId, completeReason.trim() || null)
      setFeedback({
        tone: 'success',
        text: `Đã xác nhận hoàn tất bảo vệ cho đồ án ${completeProjectOption?.primaryLabel ?? `#${res.projectId}`}. Khoa Chủ trì có thể tiến hành Đóng Lưu trữ cuối kỳ ngay.`,
      })
      setCompleteProjectId(null)
      setCompleteProjectOption(null)
      setCompleteReason('')
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể hoàn tất bảo vệ đồ án.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleArchiveProject(e: React.FormEvent) {
    e.preventDefault()
    const targetId = Number(archiveProjectId || 0)
    if (!targetId) {
      setFeedback({ tone: 'error', text: 'Vui lòng chọn đồ án cần Đóng lưu trữ.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const archived = await archiveProject(targetId, archiveReason.trim() || null)
      setFeedback({
        tone: 'success',
        text: `Đã Đóng lưu trữ thành công cho đồ án ${archived.code || archiveProjectOption?.primaryLabel || `#${targetId}`}.`,
      })
      setArchiveProjectId(null)
      setArchiveProjectOption(null)
      setArchiveReason('')
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể Đóng Lưu trữ đồ án.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleBatchCompleteDefense(e: React.FormEvent) {
    e.preventDefault()
    if (!batchPeriodId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await batchCompletePeriodDefense(Number(batchPeriodId), batchReason.trim() || null)
      setFeedback({
        tone: 'success',
        text: `Đã hoàn tất bảo vệ hàng loạt: ${res.completedCount} đồ án chuyển sang Hoàn thành, bỏ qua ${res.skippedCount} đồ án.`,
      })
      setBatchReason('')
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể hoàn tất bảo vệ hàng loạt cho đợt này.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Đề xuất Đa Hội đồng & Đóng Lưu trữ Cuối kỳ"
      description="Lập đề xuất hội đồng bảo vệ chống trùng lịch, xuất Excel gửi Phòng Khảo thí và xác nhận lưu trữ đồ án cuối kỳ."
    >
      <div className="ws-toolbar">
        <div className="ws-toolbar__segments" role="group" aria-label="Chuyển khu vực đề xuất hội đồng và lưu trữ">
          <button
            type="button"
            aria-pressed={tab === 'councils'}
            onClick={() => setTab('councils')}
            className="ws-toolbar__segment"
          >
            Đề xuất Hội đồng &amp; Xuất Excel
          </button>
          <button
            type="button"
            aria-pressed={tab === 'archive'}
            onClick={() => setTab('archive')}
            className="ws-toolbar__segment"
          >
            Hoàn tất Bảo vệ &amp; Lưu trữ
          </button>
        </div>
      </div>

      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}

      {tab === 'councils' && (
        <div className="space-y-5">
          {/* Primary Scope Selector Bar at the top — single source of truth for Semester & Defense Round */}
          <section className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-end gap-4">
              <label className="grid gap-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Học kỳ áp dụng
                {semesters.length > 0 ? (
                  <select
                    aria-label="Học kỳ"
                    value={semesterId}
                    onChange={(e) => setSemesterId(e.target.value)}
                    className="min-h-10 min-w-[260px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
                  >
                    <option value="">— Chọn học kỳ —</option>
                    {semesters.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    aria-label="Học kỳ"
                    type="number"
                    min={1}
                    value={semesterId}
                    onChange={(e) => setSemesterId(e.target.value)}
                    className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    placeholder="Nhập mã số học kỳ"
                  />
                )}
              </label>

              <label className="grid gap-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Đợt bảo vệ
                <select
                  aria-label="Đợt bảo vệ"
                  value={defenseRound}
                  onChange={(e) => setDefenseRound(e.target.value as 'MAIN' | 'SECOND_DEFENSE')}
                  className="min-h-10 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
                >
                  <option value="MAIN">Đợt bảo vệ chính</option>
                  <option value="SECOND_DEFENSE">Đợt bảo vệ 2</option>
                </select>
              </label>
            </div>
          </section>

          {semesterId && Number(semesterId) > 0 && (
            <CouncilPlanWorkspacePanel
              semesterId={Number(semesterId)}
              defenseRound={defenseRound}
              allRooms={rooms}
              refreshKey={planRefreshKey}
              onPlanProposalsSynced={setProposals}
              onPlanDetailSynced={handlePlanDetailSynced}
              onEditProposal={openEditProposal}
            />
          )}

          <section className="ui-tactile-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
              <div>
                <h2 className="font-heading text-base font-bold text-ink">Chi tiết &amp; Chỉnh sửa thủ công từng Hội đồng</h2>
                <p className="text-xs text-ink-muted">Quản lý trực tiếp danh sách thành viên và đồ án trên từng hội đồng lẻ (tự động đồng bộ với kế hoạch phía trên).</p>
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-xs font-medium text-ink">
                Lọc điều kiện bảo vệ đồ án
                <select
                  aria-label="Lọc điều kiện bảo vệ đồ án"
                  value={eligibilityFilter}
                  onChange={(e) => setEligibilityFilter(e.target.value as DefenseEligibilityFilter)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                >
                  <option value="ALL">Tất cả đồ án ({projects.length})</option>
                  <option value="ELIGIBLE">Đủ điều kiện bảo vệ</option>
                  <option value="CONDITIONAL">Có điều kiện / Đợt 2</option>
                  <option value="EARLY_DRAFT">Dự thảo sớm</option>
                </select>
              </label>

              <button
                type="button"
                disabled={busy || !semesterId.trim()}
                onClick={() => void loadProposals()}
                className="min-h-10 rounded-lg border border-hairline bg-white px-4 text-xs font-semibold text-ink hover:bg-slate-50 disabled:opacity-50"
              >
                Tải danh sách
              </button>
              <button
                type="button"
                disabled={busy || !semesterId.trim()}
                onClick={() => void handleAutoSolve()}
                className="min-h-10 rounded-lg border border-indigo-300 bg-indigo-50 px-4 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
              >
                Chạy Bộ giải chống trùng lịch
              </button>
              <button
                type="button"
                disabled={busy || !semesterId.trim()}
                onClick={() => void handleExportExcel()}
                className="min-h-10 rounded-lg border border-hairline bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Xuất Excel 3 Sheet (.xlsx)
              </button>
            </div>

            {solveResult && solveResult.conflicts.length > 0 && (
              <div className="rounded-lg border border-status-error-border bg-status-error-bg p-4 space-y-2.5 text-sm text-status-error-text">
                <p className="font-bold">Giải thích xung đột lịch ({solveResult.conflicts.length} mục cần xử lý):</p>
                {solveResult.conflicts.map((c, idx) => (
                  <div key={idx} className="rounded-md border border-status-error-border bg-card px-3 py-2 space-y-1">
                    <p className="font-medium text-status-error-text">• [{c.constraintCode}] {c.councilCode}: {c.message}</p>
                    {c.suggestion && (
                      <p className="pl-3 text-xs font-medium text-ink-soft">
                        <strong>Gợi ý xử lý:</strong> {c.suggestion}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {proposals.length > 0 ? (
              <div className="space-y-4">
                {proposalsPager.paginatedItems.map((p) => {
                  const memberInput = memberInputByProposal[p.id] ?? { lecturerUserId: null, option: null, roleCode: 'MEMBER' }
                  const projectInput = projectInputByProposal[p.id] ?? { projectId: null, option: null, slotOrder: '' }
                  const assignedProjectIdSet = new Set(p.projects.map((pr) => pr.projectId))
                  const availableCouncilProjectOptions = filteredProjectOptions.map((opt) =>
                    assignedProjectIdSet.has(Number(opt.id))
                      ? { ...opt, conflictReason: 'Đồ án đã nằm trong hội đồng này' }
                      : opt,
                  )
                  return (
                    <div key={p.id} className="rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/45 p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-ink">
                            {p.councilCode} — {p.name} ({defenseRoundLabel[p.defenseRound] ?? p.defenseRound})
                          </h3>
                          {(p.roomCode || p.scheduledStartAt) && (
                            <p className="text-xs text-ink-muted">
                              {p.roomCode ? `Phòng ${p.roomCode}` : 'Chưa xếp phòng'}
                              {p.scheduledStartAt ? ` · ${new Date(p.scheduledStartAt).toLocaleString('vi-VN')}` : ''}
                              {p.scheduledEndAt ? ` → ${new Date(p.scheduledEndAt).toLocaleString('vi-VN')}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <IconActionButton
                            icon="edit"
                            label="Sửa hội đồng"
                            tone="primary"
                            bordered
                            size="sm"
                            disabled={busy}
                            onClick={() => openEditProposal(p)}
                          />
                          <StatusBadge
                            tone={p.status === 'CONFLICT_FREE' ? 'success' : p.status === 'HAS_CONFLICTS' ? 'danger' : 'neutral'}
                            label={councilStatusLabel[p.status] ?? p.status}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-ink">Thành viên hội đồng ({p.members.length}):</p>
                        {p.members.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {p.members.map((m) => (
                              <span key={m.id} className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-2.5 py-1 text-xs text-ink-soft">
                                {m.fullName} ({roleCodeLabel[m.roleCode] ?? m.roleCode})
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRemoveMember(p, m.lecturerUserId)}
                                  className="text-status-error-text hover:underline"
                                  aria-label={`Gỡ ${m.fullName}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-ink-muted">Chưa đề cử giảng viên.</p>
                        )}
                        <div className="flex flex-wrap items-end gap-2 pt-1">
                          <div className="min-w-64 flex-1 max-w-md">
                            <EntitySearchSelect
                              ariaLabel={`Tìm giảng viên đề cử cho hội đồng ${p.councilCode}`}
                              value={memberInput.lecturerUserId}
                              selectedOption={memberInput.option}
                              loadOptions={buildLecturerLoader(p)}
                              onChange={(val, opt) =>
                                setMemberInputByProposal((prev) => ({
                                  ...prev,
                                  [p.id]: { ...memberInput, lecturerUserId: val, option: opt },
                                }))
                              }
                              placeholder="Tìm giảng viên theo tên hoặc bộ môn (tự kiểm tra xung đột lợi ích)…"
                              emptyText="Không tìm thấy giảng viên phù hợp."
                            />
                          </div>
                          <select
                            aria-label={`Vai trò trong hội đồng ${p.councilCode}`}
                            value={memberInput.roleCode}
                            onChange={(e) =>
                              setMemberInputByProposal((prev) => ({
                                ...prev,
                                [p.id]: { ...memberInput, roleCode: e.target.value },
                              }))
                            }
                            className="min-h-10 rounded-lg border border-hairline bg-canvas px-2.5 text-xs"
                          >
                            <option value="CHAIR">Chủ tịch</option>
                            <option value="SECRETARY">Thư ký</option>
                            <option value="REVIEWER">Phản biện</option>
                            <option value="MEMBER">Ủy viên</option>
                          </select>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleNominateMember(p)}
                            className="min-h-10 rounded-lg border border-hairline px-3 text-xs font-semibold text-primary disabled:opacity-50"
                          >
                            Đề cử GV
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-ink">Đồ án trong hội đồng ({p.projects.length}):</p>
                        {p.projects.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {p.projects.map((pr) => {
                              const prTitle = splitProjectDisplayTitle(pr.projectTitle, pr.projectCode)
                              return (
                                <span
                                  key={pr.id}
                                  title={prTitle.fullTitle}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-2.5 py-1 text-xs text-ink-soft"
                                >
                                  <span>
                                    #{pr.slotOrder} · <strong className="font-semibold text-ink">{prTitle.shortTitle}</strong>
                                    {prTitle.shortTitle !== pr.projectCode && (
                                      <span className="ml-1 font-mono text-ink-muted">({pr.projectCode})</span>
                                    )}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleRemoveProject(p, pr.projectId)}
                                    className="text-status-error-text hover:underline"
                                    aria-label={`Gỡ đồ án ${pr.projectCode}`}
                                  >
                                    ×
                                  </button>
                                </span>
                              )
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-ink-muted">Chưa gán đồ án.</p>
                        )}
                        <div className="flex flex-wrap items-end gap-2 pt-1">
                          <div className="min-w-64 flex-1 max-w-md">
                            <EntitySearchSelect
                              ariaLabel={`Tìm đồ án gán vào hội đồng ${p.councilCode}`}
                              value={projectInput.projectId}
                              selectedOption={projectInput.option}
                              options={availableCouncilProjectOptions}
                              onChange={(val, opt) =>
                                setProjectInputByProposal((prev) => ({
                                  ...prev,
                                  [p.id]: { ...projectInput, projectId: val, option: opt },
                                }))
                              }
                              placeholder="Tìm đồ án theo mã hoặc tên đề tài…"
                              emptyText="Không có đồ án nào khớp bộ lọc điều kiện bảo vệ hiện tại."
                            />
                          </div>
                          <input
                            type="number"
                            min={1}
                            value={projectInput.slotOrder}
                            onChange={(e) =>
                              setProjectInputByProposal((prev) => ({
                                ...prev,
                                [p.id]: { ...projectInput, slotOrder: e.target.value },
                              }))
                            }
                            placeholder="Thứ tự ca"
                            className="min-h-10 w-28 rounded-lg border border-hairline bg-canvas px-2.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAssignProject(p)}
                            className="min-h-10 rounded-lg border border-hairline px-3 text-xs font-semibold text-primary disabled:opacity-50"
                          >
                            Gán đồ án
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
                {proposalsPager.showPagination && (
                  <Pagination
                    page={proposalsPager.page}
                    pages={proposalsPager.pages}
                    total={proposalsPager.total}
                    pageSize={proposalsPager.pageSize}
                    onPage={proposalsPager.setPage}
                    onPageSizeChange={proposalsPager.setPageSize}
                  />
                )}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">Chưa có đề xuất Hội đồng nào cho học kỳ này.</p>
            )}
          </section>

          <section className="ui-tactile-card p-6 space-y-4">
            <h2 className="font-heading text-base font-bold text-ink">Tạo Đề xuất Hội đồng mới (Thủ công)</h2>
            <form onSubmit={handleCreateProposal} className="grid gap-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="grid min-w-0 gap-1 text-xs font-medium text-ink">
                  <span>Mã hội đồng <span className="text-status-error-text" aria-hidden="true">*</span></span>
                  <input
                    type="text"
                    value={councilCode}
                    onChange={(e) => setCouncilCode(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="VD: HD-SE-01"
                    required
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-medium text-ink">
                  <span>Tên hội đồng <span className="text-status-error-text" aria-hidden="true">*</span></span>
                  <input
                    type="text"
                    value={councilName}
                    onChange={(e) => setCouncilName(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="VD: Hội đồng CNTT 01"
                    required
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-medium text-ink">
                  Phòng dự kiến (tùy chọn)
                  {rooms.length > 0 ? (
                    <select
                      aria-label="Phòng dự kiến"
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    >
                      <option value="">— Chưa chọn phòng —</option>
                      {rooms.map((room) => (
                        <option key={room.id} value={room.code}>
                          {room.code} · {room.building} (Sức chứa {room.capacity})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm"
                      placeholder="VD: AL-401"
                    />
                  )}
                </label>
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium text-ink-muted">Chọn nhanh khung giờ:</span>
                  <button
                    type="button"
                    onClick={() => applyCreateSessionPreset('MORNING')}
                    className="rounded-md border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink hover:border-primary hover:text-primary"
                  >
                    Ca sáng (08:00 – 11:45)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCreateSessionPreset('AFTERNOON')}
                    className="rounded-md border border-primary/35 bg-primary-subtle px-2.5 py-1 font-semibold text-primary hover:bg-primary hover:text-white"
                  >
                    Ca chiều (13:30 – 17:15)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCreateSessionPreset('LATE_AFTERNOON')}
                    className="rounded-md border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink hover:border-primary hover:text-primary"
                  >
                    Ca chiều 14:00 (14:00 – 17:45)
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="grid gap-1 text-xs font-medium text-ink">
                    Bắt đầu dự kiến (tùy chọn)
                    <DateTimePicker
                      disablePast
                      value={scheduledStartAt}
                      onChange={handleCreateStartAtChange}
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-medium text-ink">
                    Kết thúc dự kiến (tùy chọn)
                    <DateTimePicker
                      disablePast
                      value={scheduledEndAt}
                      min={scheduledStartAt || undefined}
                      onChange={setScheduledEndAt}
                    />
                  </label>
                </div>
              </div>
              <div>
                <button
                  type="submit"
                  disabled={busy || !semesterId.trim()}
                  className="min-h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Tạo đề xuất Hội đồng
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {tab === 'archive' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="ui-tactile-card p-6 space-y-4">
            <h2 className="font-heading text-base font-bold text-ink">Hoàn tất Bảo vệ cho từng đồ án</h2>
            <p className="text-sm text-ink-muted">
              Chuyển đồ án từ trạng thái Bàn giao cuối kỳ sang Hoàn thành (không cần bảng điểm nội bộ) để Khoa Chủ trì tiến hành Đóng Lưu trữ cuối kỳ.
            </p>
            <form onSubmit={handleCompleteDefense} className="grid gap-4">
              <EntitySearchSelect
                label="Đồ án cần hoàn tất bảo vệ"
                required
                value={completeProjectId}
                selectedOption={completeProjectOption}
                options={allProjectOptions}
                onChange={(val, opt) => {
                  setCompleteProjectId(val)
                  setCompleteProjectOption(opt)
                }}
                placeholder="Tìm đồ án theo mã hoặc tên đề tài…"
                emptyText="Không tìm thấy đồ án thuộc phạm vi Khoa."
              />
              <label className="grid gap-1 text-sm font-medium text-ink">
                Ghi chú / Lý do (bắt buộc nếu đồ án không đủ điều kiện bảo vệ)
                <input
                  type="text"
                  value={completeReason}
                  onChange={(e) => setCompleteReason(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="Hoàn tất bảo vệ đợt chính..."
                />
              </label>
              <div>
                <button
                  type="submit"
                  disabled={busy || !completeProjectId}
                  className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Xác nhận hoàn tất bảo vệ
                </button>
              </div>
            </form>
          </section>

          <section className="ui-tactile-card p-6 space-y-4">
            <h2 className="font-heading text-base font-bold text-ink">Đóng lưu trữ Đồ án</h2>
            <p className="text-sm text-ink-muted">
              Khóa lưu trữ vĩnh viễn hồ sơ đồ án sau khi hoàn tất bảo vệ và bàn giao cuối kỳ. Mọi thao tác đóng lưu trữ được ghi nhật ký kiểm toán.
            </p>
            <form onSubmit={handleArchiveProject} className="grid gap-4">
              <EntitySearchSelect
                label="Đồ án cần Đóng Lưu trữ"
                required
                value={archiveProjectId}
                selectedOption={archiveProjectOption}
                options={allProjectOptions}
                onChange={(val, opt) => {
                  setArchiveProjectId(val)
                  setArchiveProjectOption(opt)
                }}
                placeholder="Tìm đồ án đã Hoàn thành để đóng lưu trữ…"
                emptyText="Không tìm thấy đồ án thuộc phạm vi Khoa."
              />
              <label className="grid gap-1 text-sm font-medium text-ink">
                Lý do / Ghi chú lưu trữ (tùy chọn)
                <input
                  type="text"
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="Đã đối chiếu biên bản bảo vệ và chốt hồ sơ lưu trữ cuối kỳ..."
                />
              </label>
              <div>
                <button
                  type="submit"
                  disabled={busy || !archiveProjectId}
                  className="min-h-11 rounded-lg border border-primary bg-primary-subtle px-5 text-sm font-semibold text-primary hover:bg-primary/15 disabled:opacity-50"
                >
                  Đóng lưu trữ đồ án
                </button>
              </div>
            </form>
          </section>

          <section className="ui-tactile-card p-6 space-y-4 lg:col-span-2">
            <h2 className="font-heading text-base font-bold text-ink">Hoàn tất Bảo vệ hàng loạt theo Đợt</h2>
            <p className="text-sm text-ink-muted">
              Chuyển hàng loạt toàn bộ đồ án đủ điều kiện đã hoàn tất Bàn giao cuối kỳ trong đợt sang Hoàn thành.
            </p>
            <form onSubmit={handleBatchCompleteDefense} className="grid gap-4 max-w-2xl">
              <label className="grid gap-1 text-sm font-medium text-ink">
                Đợt đồ án
                {periods.length > 0 ? (
                  <select
                    value={batchPeriodId}
                    onChange={(e) => setBatchPeriodId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    required
                  >
                    <option value="">— Chọn đợt —</option>
                    {periods.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.code} — {p.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="number"
                    min={1}
                    value={batchPeriodId}
                    onChange={(e) => setBatchPeriodId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="Nhập mã đợt đồ án"
                    required
                  />
                )}
              </label>
              <label className="grid gap-1 text-sm font-medium text-ink">
                Ghi chú kiểm toán (tùy chọn)
                <input
                  type="text"
                  value={batchReason}
                  onChange={(e) => setBatchReason(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="Chốt hoàn tất đợt bảo vệ chính..."
                />
              </label>
              <div>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-11 rounded-lg border border-primary px-5 text-sm font-semibold text-primary disabled:opacity-50"
                >
                  Hoàn tất hàng loạt theo đợt
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <Modal
        open={Boolean(editingProposal)}
        title={editingProposal ? `Sửa Hội đồng ${editingProposal.councilCode}` : 'Sửa Hội đồng'}
        description="Cập nhật tên, phòng dự kiến hoặc khung giờ tổ chức hội đồng."
        busy={busy}
        onClose={() => { setEditingProposal(null); setEditError(null) }}
      >
        <form onSubmit={(e) => void handleUpdateProposal(e)} className="grid gap-3">
          {editError && (
            <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-xs font-medium text-status-error-text">
              {editError}
            </div>
          )}
          <label className="grid gap-1 text-xs font-semibold text-ink">
            Tên hội đồng
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal"
              required
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink">
            Phòng dự kiến
            {rooms.length > 0 ? (
              <select
                value={editRoomCode}
                onChange={(e) => setEditRoomCode(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal"
              >
                <option value="">— Chưa chọn phòng —</option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.code}>
                    {room.code} · {room.building} (Sức chứa {room.capacity})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={editRoomCode}
                onChange={(e) => setEditRoomCode(e.target.value)}
                placeholder="VD: AL-401"
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal"
              />
            )}
          </label>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-ink-muted">Chọn nhanh ca:</span>
              <button
                type="button"
                onClick={() => applyEditSessionPreset('MORNING')}
                className="rounded-md border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink hover:border-primary hover:text-primary"
              >
                Ca sáng (08:00)
              </button>
              <button
                type="button"
                onClick={() => applyEditSessionPreset('AFTERNOON')}
                className="rounded-md border border-primary/35 bg-primary-subtle px-2.5 py-1 font-semibold text-primary hover:bg-primary hover:text-white"
              >
                Ca chiều (13:30)
              </button>
              <button
                type="button"
                onClick={() => applyEditSessionPreset('LATE_AFTERNOON')}
                className="rounded-md border border-hairline bg-canvas px-2.5 py-1 font-medium text-ink hover:border-primary hover:text-primary"
              >
                Ca chiều (14:00)
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="grid gap-1 text-xs font-semibold text-ink">
                Bắt đầu dự kiến
                <DateTimePicker
                  disablePast
                  value={editStartAt}
                  onChange={handleEditStartAtChange}
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-ink">
                Kết thúc dự kiến
                <DateTimePicker
                  disablePast
                  value={editEndAt}
                  min={editStartAt || undefined}
                  onChange={setEditEndAt}
                />
              </label>
            </div>
            {editingProposal && editingProposal.projects.length > 0 && (
              <p className="text-xs text-ink-muted">
                Khi lưu, giờ ca bảo vệ của {editingProposal.projects.length} nhóm trong hội đồng sẽ tự động cập nhật nối tiếp theo giờ bắt đầu mới (mỗi nhóm {planTiming.minutesPerProject}p + đệm {planTiming.bufferMinutes}p).
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditingProposal(null)}
              className="min-h-10 rounded-lg border border-hairline bg-card px-4 text-sm font-semibold text-ink"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </Modal>
    </WorkspacePage>
  )
}
