import { majorChoiceLabel, studentChoiceLabel, useProjectStudentNames } from './useProjectStudentNames'
import { list as listSupervisors } from '../supervisors/api/supervisor-api'
import { readAllPages } from '../../services/api/paged-read'
import { Avatar } from '../../components/ui/Avatar'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { FilterToolbar, type ActiveFilterChip } from '../../components/ui/FilterToolbar'
import { Modal } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { StatTileRow } from '../../components/ui/StatTileRow'
import { useClientPagination } from '../../components/ui/useClientPagination'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { displayLabel } from '../../components/ui/display-label'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { projectEvaluationPaths } from './project-evaluation-paths'
import { useAuthSession } from '../auth/context/useAuthSession'
import { getProjectPeriods } from '../academic/api/governance-api'
import type { ProjectPeriod } from '../academic/types/governance.types'
import { getProject } from '../../services/api/projects.api'
import { assignEvaluator, getEligibleEvaluators, getEvaluationSchemes, getProjectEvaluationAssignments, replaceEvaluator, revokeEvaluator, type EligibleEvaluator } from '../../services/api/evaluations.api'
import { getDefenseCommittees } from '../defense/defense-api'
import type { DefenseCommittee } from '../defense/defense-types'
import { getColdProgress, type ColdProgress } from '../../services/api/cold.api'
import { evaluationStageLabel, type EvaluationAssignment, type EvaluationScheme, type EvaluationSchemeComponent, type EvaluatorRole } from './evaluation-types'
import { HttpError } from '../../services/http/http-client'
import { Button } from '../../components/ui/Button'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { ListLoading } from '../../components/ui/ListLoading'
import { ResourcePermissionNotice } from '../../components/ui/ResourcePermissionNotice'
import { useProjectCapabilities } from '../capabilities/useProjectCapabilities'

type AssignmentStatusFilter = 'ALL' | 'ACTIVE' | 'REVOKED'
type AssignmentFormErrors = { evaluatorId?: string; periodId?: string; componentId?: string; studentId?: string; revokeReason?: string; replaceEvaluatorId?: string; replaceReason?: string }
type CandidateBlocker = { codes: string[]; message: string }

function extractBlockerCodes(reason: unknown): string[] {
  if (!(reason instanceof HttpError)) return []
  const problem = reason.problem
  const codes = new Set<string>()
  for (const item of problem?.blockingRequirements ?? []) {
    if (item?.code) codes.add(item.code.toUpperCase())
  }
  const direct = (problem?.code ?? problem?.errorCode)?.toUpperCase()
  if (direct && direct !== 'CONFLICT') codes.add(direct)
  const raw = `${problem?.detail ?? ''} ${problem?.message ?? ''} ${reason.message ?? ''}`.toLowerCase()
  if (raw.includes('defense committee')) codes.add('DEFENSE_COMMITTEE_REQUIRED')
  if (raw.includes('locked cold package')) {
    if (raw.includes('no complete evidence')) codes.add('COLD_PACKAGE_INCOMPLETE')
    else codes.add('COLD_PACKAGE_REQUIRED')
  }
  if (raw.includes('locked final-submission package')) codes.add('FINAL_PACKAGE_REQUIRED')
  return Array.from(codes)
}

function blockerDescription(code: string): string {
  switch (code) {
    case 'DEFENSE_COMMITTEE_REQUIRED':
      return 'Cần thành lập và xác nhận (CONFIRMED) Hội đồng bảo vệ trước khi tải danh sách ứng viên hoặc phân công chấm nguội/bảo vệ.'
    case 'COLD_PACKAGE_REQUIRED':
      return 'Thành phần Chấm nguội (COLD) yêu cầu tạo và khóa (LOCKED) gói hồ sơ COLD cho đồ án trước khi phân công người chấm.'
    case 'COLD_PACKAGE_INCOMPLETE':
      return 'Gói hồ sơ COLD đã khóa nhưng chưa có đầy đủ minh chứng hợp lệ cho phạm vi của thành phần này.'
    case 'FINAL_PACKAGE_REQUIRED':
      return 'Đồ án cần ở trạng thái Nộp cuối kỳ (FINAL_SUBMISSION) và đã khóa gói nộp cuối kỳ trước khi phân công người chấm.'
    case 'EVALUATION_WINDOW_CLOSED':
      return 'Cửa sổ thời gian của đợt đánh giá hiện đã đóng hoặc chưa bắt đầu.'
    case 'PUBLISHED_RUBRIC_REQUIRED':
      return 'Thành phần đánh giá cần gắn bộ tiêu chí (Rubric) đã công bố thuộc phạm vi Khoa và Học kỳ.'
    case 'INDIVIDUAL_PROCESS_MANAGED_BY_SUPERVISOR':
      return 'Thành phần điểm quá trình 20% (G1–G3) do GVHD chính chấm trực tiếp, không phân công giám khảo ngoài.'
    default:
      return ''
  }
}

function assignmentError(reason: unknown, fallback: string) {
  if (reason instanceof HttpError) {
    const codes = extractBlockerCodes(reason)
    const primary = codes[0]
    if (primary) {
      const mapped = blockerDescription(primary)
      if (mapped) return mapped
    }
    const code = (reason.problem?.code ?? reason.problem?.errorCode)?.toUpperCase()
    if (code === 'EVALUATOR_ROLE_CONFLICT') {
      return 'Xung đột lợi ích giữa hướng dẫn và đánh giá: Giảng viên hướng dẫn chính hoặc Cố vấn chuyên môn không thể được phân công chấm phản biện hoặc hội đồng cho cùng đồ án.'
    }
    if (code === 'FINALIZED_ASSIGNMENT') {
      return 'Phân công này đã có phiếu chấm chốt điểm (FINALIZED) hoặc kết quả đã công bố nên không thể thu hồi hay thay thế.'
    }
    if (code === 'ASSIGNMENT_REVOKED') {
      return 'Phân công này đã bị thu hồi hoặc hết hạn (ASSIGNMENT_REVOKED).'
    }
    if (reason.status === 403) return 'Hệ thống không cấp quyền thực hiện thao tác này trong phạm vi đồ án.'
    if (reason.status === 404) return 'Không tìm thấy đồ án hoặc phân công. Hãy tải lại dữ liệu.'
  }
  return reason instanceof Error && reason.message.startsWith('Đã lưu ') ? reason.message : fallback
}

function assignedAt(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

function stageBadgeTone(stage?: string | null): 'info' | 'warning' | 'neutral' {
  if (stage === 'COLD') return 'warning'
  if (stage === 'DEFENSE') return 'info'
  return 'neutral'
}

export function EvaluatorAssignmentManagementPage() {
  const projectId = Number(useParams().projectId)
  const paths = projectEvaluationPaths(projectId, useLocation().pathname)
  const { session } = useAuthSession()
  const capabilities = useProjectCapabilities(projectId)
  const canManage = capabilities.can('manage_evaluators')
  const readOnly = paths.admin && !canManage
  const mutationLock = useRef(false)
  const errorSummary = useRef<HTMLDivElement>(null)
  const formPanelRef = useRef<HTMLElement>(null)
  const identities = useProjectStudentNames(projectId, session?.accessToken)
  const studentNames = identities.names
  const [majorNames, setMajorNames] = useState<Record<number, string>>({})
  const [projectStatus, setProjectStatus] = useState<string | null>(null)
  const [evaluatorNames, setEvaluatorNames] = useState<Record<number, string>>({})
  const [periods, setPeriods] = useState<ProjectPeriod[]>([])
  const [schemes, setSchemes] = useState<EvaluationScheme[]>([])
  const [assignments, setAssignments] = useState<EvaluationAssignment[]>([])
  const [committees, setCommittees] = useState<DefenseCommittee[] | null>(null)
  const [coldProgress, setColdProgress] = useState<ColdProgress | null>(null)
  const [assignmentStatus, setAssignmentStatus] = useState<AssignmentStatusFilter>('ALL')
  const [listSearch, setListSearch] = useState('')
  const [stageFilter, setStageFilter] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [componentFilter, setComponentFilter] = useState('')
  const [selectedEvaluatorIds, setSelectedEvaluatorIds] = useState<number[]>([])
  const [assignProgress, setAssignProgress] = useState<{ done: number; total: number } | null>(null)
  const [evaluatorFilter, setEvaluatorFilter] = useState('')
  const [eligibleEvaluators, setEligibleEvaluators] = useState<EligibleEvaluator[]>([])
  const [candidatesLoading, setCandidatesLoading] = useState(false)
  const [candidatesReloadKey, setCandidatesReloadKey] = useState(0)
  const [candidateBlocker, setCandidateBlocker] = useState<CandidateBlocker | null>(null)
  const [periodId, setPeriodId] = useState('')
  const [componentId, setComponentId] = useState('')
  const [studentId, setStudentId] = useState('')
  const [evaluationType, setEvaluationType] = useState<EvaluatorRole>('LECTURER')
  const [revokeTarget, setRevokeTarget] = useState<EvaluationAssignment | null>(null)
  const [revokeReason, setRevokeReason] = useState('')
  const [replaceTarget, setReplaceTarget] = useState<EvaluationAssignment | null>(null)
  const [replaceEvaluatorId, setReplaceEvaluatorId] = useState('')
  const [replaceReason, setReplaceReason] = useState('')
  const [replaceUpdateCommittee, setReplaceUpdateCommittee] = useState(true)
  const [replaceCandidates, setReplaceCandidates] = useState<EligibleEvaluator[]>([])
  const [replaceCandidatesLoading, setReplaceCandidatesLoading] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<AssignmentFormErrors>({})
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [showFormWhenDone, setShowFormWhenDone] = useState(false)

  useEffect(() => { if (error) errorSummary.current?.focus() }, [error])

  const load = useCallback(async () => {
    if (!session || !Number.isInteger(projectId) || projectId < 1) {
      setError('Mã đồ án không hợp lệ hoặc phiên đăng nhập chưa sẵn sàng.')
      setLoading(false)
      return
    }
    setLoading(true); setLoaded(false); setAssignments([]); setPeriods([]); setSchemes([])
    try {
      const assignmentsRequest = readAllPages(page => getProjectEvaluationAssignments(projectId, assignmentStatus === 'ALL' ? undefined : assignmentStatus, undefined, page))
      const [project, currentAssignments, options, schemeOptions] = await Promise.all([
        getProject(projectId), assignmentsRequest,
        readAllPages(page => getProjectPeriods(session.accessToken, { search: '', periodType: 'EVALUATION' }, undefined, page)),
        getEvaluationSchemes(projectId),
      ])
      if (!project.id) throw new Error('Project missing')
      const evalPeriods = options.filter(item => item.periodType === 'EVALUATION')
      setProjectStatus(project.status ?? null)
      setMajorNames(Object.fromEntries((project.majors ?? []).map(m => [m.majorId, m.majorName])))
      setPeriods(evalPeriods)
      setSchemes(schemeOptions)
      setAssignments(currentAssignments)
      setPeriodId(current => {
        if (current && evalPeriods.some(p => String(p.id) === current)) return current
        const active = evalPeriods.filter(p => p.status === 'ACTIVE')
        return active.length === 1 ? String(active[0].id) : current
      })
      setLoaded(true); setError(null)
    } catch (reason) {
      setError(assignmentError(reason, 'Không thể tải phân công người chấm và kỳ đánh giá.'))
    } finally { setLoading(false) }
  }, [assignmentStatus, projectId, session])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!session || paths.admin || !Number.isInteger(projectId) || projectId < 1) {
      setCommittees(null)
      setColdProgress(null)
      return
    }
    const controller = new AbortController()
    void Promise.allSettled([
      getDefenseCommittees(projectId, 1, 20, controller.signal),
      canManage ? getColdProgress(projectId, controller.signal) : Promise.resolve(null),
    ]).then(([committeeResult, coldResult]) => {
      if (controller.signal.aborted) return
      const loadedCommittees = committeeResult.status === 'fulfilled' ? committeeResult.value.items : null
      setCommittees(loadedCommittees)
      if (loadedCommittees && loadedCommittees.length > 0) {
        const committeeEntries = loadedCommittees
          .flatMap(c => c.members)
          .filter((m): m is typeof m & { fullName: string } => Boolean(m.fullName && m.fullName.trim()))
          .map(m => [m.userId, m.fullName.trim()] as const)
        if (committeeEntries.length > 0) {
          setEvaluatorNames(current => ({ ...Object.fromEntries(committeeEntries), ...current }))
        }
      }
      setColdProgress(coldResult.status === 'fulfilled' ? coldResult.value : null)
    })
    return () => controller.abort()
  }, [canManage, paths.admin, projectId, session, candidatesReloadKey])

  useEffect(() => {
    if (!session) return
    let active = true
    void readAllPages(page => listSupervisors(session.accessToken, { page, pageSize: 100 })).then(people => {
      if (active) setEvaluatorNames(Object.fromEntries(people.map(person => [person.userId, person.fullName])))
    }).catch(() => undefined)
    return () => { active = false }
  }, [session, projectId])

  const selectedScheme = schemes.find((scheme) => scheme.components.some((component) => component.id === Number(componentId))) ?? null
  const selectedComponent: EvaluationSchemeComponent | null = selectedScheme?.components.find((component) => component.id === Number(componentId)) ?? null
  const selectedStudentIds = studentId.split(',').filter(Boolean).map(Number)
  const selectedStudentId = selectedStudentIds[0] ?? null
  const targetReady = Boolean(selectedComponent && (selectedComponent.scope !== 'INDIVIDUAL' || selectedStudentId))

  useEffect(() => {
    const period = Number(periodId)
    if (!canManage || !periods.some(item => item.id === period && item.status === 'ACTIVE') || !selectedComponent || !targetReady) {
      setEligibleEvaluators([])
      setSelectedEvaluatorIds([]); setCandidatesLoading(false); setCandidateBlocker(null)
      return
    }
    const controller = new AbortController()
    setCandidatesLoading(true); setEligibleEvaluators([]); setSelectedEvaluatorIds([]); setCandidateBlocker(null)
    Promise.all((selectedComponent.scope === 'INDIVIDUAL' ? selectedStudentIds : [null]).map(target => readAllPages(page => getEligibleEvaluators(projectId, period, { componentId: selectedComponent.id, scope: selectedComponent.scope, majorId: selectedComponent.majorId, studentId: target }, page, 100, controller.signal)))).then(groups => ({ items: (groups[0] ?? []).filter(candidate => groups.every(group => group.some(other => other.userId === candidate.userId && candidate.evaluationTypes.every(type => other.evaluationTypes.includes(type))))) }))
      .then(page => {
        if (!controller.signal.aborted) {
          setEligibleEvaluators(page.items)
          setCandidateBlocker(null)
          setError(null)
          setEvaluatorNames(current => ({ ...current, ...Object.fromEntries(page.items.map(item => [item.userId, item.displayName])) }))
        }
      })
      .catch(reason => {
        if (!controller.signal.aborted) {
          const codes = extractBlockerCodes(reason)
          const message = assignmentError(reason, 'Không thể tải danh sách người chấm hợp lệ cho thành phần này.')
          if (codes.length > 0) {
            setCandidateBlocker({ codes, message })
            setError(null)
          } else {
            setCandidateBlocker({ codes: [], message })
            setError(message)
          }
        }
      })
      .finally(() => { if (!controller.signal.aborted) setCandidatesLoading(false) })
    return () => controller.abort()
  }, [canManage, periodId, periods, projectId, selectedComponent, studentId, targetReady, candidatesReloadKey])

  useEffect(() => {
    if (!replaceTarget || !replaceTarget.componentId || replaceTarget.scope === 'UNKNOWN') {
      setReplaceCandidates([]); setReplaceCandidatesLoading(false)
      return
    }
    const controller = new AbortController()
    setReplaceCandidatesLoading(true)
    readAllPages(page => getEligibleEvaluators(
      projectId,
      replaceTarget.projectPeriodId,
      { componentId: replaceTarget.componentId!, scope: replaceTarget.scope as 'COMMON' | 'MAJOR_SPECIFIC' | 'INDIVIDUAL', majorId: replaceTarget.majorId, studentId: replaceTarget.studentId, replacingAssignmentId: replaceTarget.id },
      page,
      100,
      controller.signal,
    ))
      .then(list => {
        if (!controller.signal.aborted) {
          setReplaceCandidates(list.filter(c => c.userId !== replaceTarget.evaluatorId))
        }
      })
      .catch(() => { if (!controller.signal.aborted) setReplaceCandidates([]) })
      .finally(() => { if (!controller.signal.aborted) setReplaceCandidatesLoading(false) })
    return () => controller.abort()
  }, [projectId, replaceTarget])

  const run = async (operation: () => Promise<unknown>, fallback: string, success: string) => {
    if (!canManage || mutationLock.current) return
    mutationLock.current = true
    setBusy(true); setError(null); setNotice(null)
    try {
      await operation()
      capabilities.retry()
      setRevokeTarget(null); setRevokeReason('')
      setReplaceTarget(null); setReplaceEvaluatorId(''); setReplaceReason('')
      await load()
      setCandidatesReloadKey(k => k + 1)
      setNotice(success)
    } catch (reason) {
      capabilities.retry()
      if (reason instanceof HttpError && reason.status === 409) {
        await load()
        const codes = extractBlockerCodes(reason)
        const directCode = (reason.problem?.code ?? reason.problem?.errorCode)?.toUpperCase()
        if (codes.length > 0) {
          setCandidateBlocker({ codes, message: assignmentError(reason, fallback) })
        }
        if (directCode === 'EVALUATOR_ROLE_CONFLICT' || directCode === 'FINALIZED_ASSIGNMENT' || codes.length > 0) {
          setError(assignmentError(reason, fallback))
        } else {
          setError('Phân công, bộ tiêu chí hoặc điều kiện đánh giá đã thay đổi. Dữ liệu mới đã được tải lại; hãy kiểm tra trước khi thao tác tiếp.')
        }
      } else setError(assignmentError(reason, fallback))
    } finally { mutationLock.current = false; setBusy(false) }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage || candidatesLoading || loading || !loaded || (selectedComponent?.scope === 'INDIVIDUAL' && identities.loading)) return
    const period = Number(periodId)
    const errors: AssignmentFormErrors = {}
    if (selectedCandidates.length === 0) {
      errors.evaluatorId = 'Chọn ít nhất 1 người chấm từ danh sách đủ điều kiện do hệ thống trả về.'
    } else if (remainingSlots > 0 && selectedCandidates.length > remainingSlots) {
      errors.evaluatorId = `Thành phần này chỉ còn cần tối đa ${remainingSlots} người chấm.`
    } else if (selectedCandidates.some(candidate => !candidate.evaluationTypes.includes(evaluationType))) {
      errors.evaluatorId = 'Vai trò đánh giá đã chọn không còn hợp lệ với người chấm đã chọn.'
    }
    if (!periods.some(item => item.id === period && item.status === 'ACTIVE')) errors.periodId = 'Chọn một đợt đánh giá đang diễn ra.'
    if (!selectedComponent || selectedScheme?.status !== 'PUBLISHED' || selectedScheme.projectPeriodId !== period) errors.componentId = 'Chọn thành phần thuộc phương án đánh giá đã công bố của đúng đợt.'
    if (selectedComponent?.scope === 'INDIVIDUAL' && !selectedStudentId) errors.studentId = 'Chọn sinh viên thuộc danh sách thành viên đã chốt của thành phần này.'
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) { setError('Kiểm tra các trường được đánh dấu trước khi phân công.'); return }
    if (!selectedComponent) return
    const targets = selectedComponent.scope === 'INDIVIDUAL' ? selectedStudentIds : [null]
    const pairs: Array<{ evaluator: EligibleEvaluator; target: number | null }> = []
    for (const evaluator of selectedCandidates) {
      for (const target of targets) {
        pairs.push({ evaluator, target })
      }
    }
    const componentName = selectedComponent.name
    const successMessage = pairs.length > 1
      ? `Đã phân công ${pairs.length} lượt chấm cho thành phần "${componentName}". Danh sách đã được cập nhật.`
      : `Đã phân công ${selectedCandidates[0].displayName} cho thành phần "${componentName}". Danh sách đã được cập nhật.`
    void run(async () => {
      let completed = 0
      setAssignProgress({ done: 0, total: pairs.length })
      try {
        for (const { evaluator, target } of pairs) {
          try {
            await assignEvaluator(projectId, {
              evaluatorId: evaluator.userId,
              projectPeriodId: period,
              evaluationType,
              componentId: selectedComponent.id,
              scope: selectedComponent.scope,
              majorId: selectedComponent.majorId,
              studentId: target,
            })
            completed++
            setAssignProgress({ done: completed, total: pairs.length })
          } catch (reason) {
            if (completed === 0) throw reason
            await load()
            throw new Error(`Đã lưu ${completed}/${pairs.length} phân công. Đã dừng ở mục lỗi; hãy kiểm tra danh sách trước khi thử lại.`)
          }
        }
        setSelectedEvaluatorIds([])
        setStudentId('')
      } finally {
        setAssignProgress(null)
      }
    }, 'Không thể lưu phân công.', successMessage)
  }

  const submitRevoke = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage || !revokeTarget) return
    const reason = revokeReason.trim()
    if (!reason) { setFieldErrors(current => ({ ...current, revokeReason: 'Nêu lý do thu hồi để tiếp tục.' })); return }
    setFieldErrors(current => ({ ...current, revokeReason: undefined }))
    void run(() => revokeEvaluator(revokeTarget.id, revokeTarget.concurrencyToken, reason), 'Không thể thu hồi phân công. Hãy kiểm tra lại trạng thái và thử lại.', 'Đã thu hồi phân công. Danh sách bên dưới đã được tải lại từ máy chủ.')
  }

  const submitReplace = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage || !replaceTarget) return
    const replacementId = Number(replaceEvaluatorId)
    const reason = replaceReason.trim()
    const nextErrors: AssignmentFormErrors = {}
    if (!Number.isInteger(replacementId) || replacementId < 1 || replacementId === replaceTarget.evaluatorId) {
      nextErrors.replaceEvaluatorId = 'Chọn giảng viên thay thế hợp lệ khác với người chấm hiện tại.'
    }
    if (!reason) {
      nextErrors.replaceReason = 'Nêu lý do thay thế giám khảo để ghi vết kiểm toán.'
    }
    setFieldErrors(current => ({ ...current, ...nextErrors }))
    if (nextErrors.replaceEvaluatorId || nextErrors.replaceReason) return
    void run(
      () => replaceEvaluator(replaceTarget.id, {
        replacementEvaluatorId: replacementId,
        concurrencyToken: replaceTarget.concurrencyToken,
        reason,
        updateCommitteeIfNeeded: replaceUpdateCommittee,
      }),
      'Không thể thay thế giám khảo. Kiểm tra quy tắc chống xung đột lợi ích hoặc trạng thái chốt điểm.',
      'Đã thu hồi phân công cũ và gán giám khảo thay thế trong cùng một giao dịch.',
    )
  }

  const eligiblePeriods = periods.filter(item => item.status === 'ACTIVE')
  const publishedComponents = useMemo(() => schemes
    .filter((scheme) => scheme.status === 'PUBLISHED' && scheme.projectPeriodId === Number(periodId))
    .flatMap((scheme) => scheme.components
      .filter((component) => !(component.scope === 'INDIVIDUAL' && component.stage === 'ON_GOING'))
      .map((component) => ({ scheme, component }))), [schemes, periodId])

  const eligibleStudents = selectedComponent?.scope === 'INDIVIDUAL' ? (selectedScheme?.students.filter((student) => student.majorId === selectedComponent.majorId) ?? []) : []
  const activeAssignments = useMemo(() => assignments.filter((item) => item.status === 'ACTIVE'), [assignments])
  const revokedAssignmentsCount = useMemo(() => assignments.filter((item) => item.status === 'REVOKED').length, [assignments])

  const coverageRows = useMemo(() => publishedComponents.map(({ scheme, component }) => {
    const assigned = component.scope === 'INDIVIDUAL'
      ? scheme.students.filter(student => student.majorId === component.majorId).reduce((total, student) => total + Math.min(component.requiredEvaluators, activeAssignments.filter(item => item.componentId === component.id && item.studentId === student.studentId).length), 0)
      : activeAssignments.filter((item) => item.componentId === component.id).length
    const required = component.requiredEvaluators * (component.scope === 'INDIVIDUAL' ? scheme.students.filter(student => student.majorId === component.majorId).length : 1)
    return { scheme, component, assigned, required, complete: assigned >= required }
  }), [publishedComponents, activeAssignments])

  const coverageGaps = assignmentStatus === 'REVOKED' ? [] : coverageRows.filter((row) => !row.complete)
  const totalRequiredSlots = coverageRows.reduce((sum, r) => sum + r.required, 0)
  const totalAssignedSlots = coverageRows.reduce((sum, r) => sum + Math.min(r.assigned, r.required), 0)
  const canPublishResult = capabilities.can('publish_project_result')
  const normalizedProjectStatus = (projectStatus ?? capabilities.data?.projectStatus ?? '').toUpperCase()
  const isProjectFinalized = normalizedProjectStatus === 'COMPLETED' || normalizedProjectStatus === 'ARCHIVED'
  const isResultPublished = isProjectFinalized || capabilities.reasonsFor('publish_project_result').includes('ALREADY_PUBLISHED')
  const finalizedAssignmentsCount = useMemo(
    () => activeAssignments.filter((item) => Boolean(item.hasFinalizedEvaluation)).length,
    [activeAssignments],
  )
  const allRequiredAssigned = totalRequiredSlots > 0 && coverageGaps.length === 0
  const allActiveFinalized = activeAssignments.length > 0 && finalizedAssignmentsCount === activeAssignments.length
  const allScoringDone = allRequiredAssigned && allActiveFinalized
  const showPublishCallout = isResultPublished || canPublishResult || (!readOnly && allScoringDone)
  const activeSchemeMeta = publishedComponents[0]?.scheme ?? null
  const hasColdComponent = publishedComponents.some(c => c.component.stage === 'COLD')
  const hasDefenseOrColdComponent = publishedComponents.some(c => c.component.stage === 'COLD' || c.component.stage === 'DEFENSE')
  const confirmedCommittee = useMemo(() => committees?.find(c => c.status === 'CONFIRMED') ?? null, [committees])
  const coldLocked = coldProgress?.packageStatus === 'LOCKED'
  const showReadinessStrip = canManage && !paths.admin && hasDefenseOrColdComponent && (
    (committees !== null && !confirmedCommittee) ||
    (hasColdComponent && coldProgress !== null && !coldLocked)
  )

  const selectedCoverage = coverageRows.find(r => r.component.id === selectedComponent?.id) ?? null
  const nextGapComponent = useMemo(
    () => coverageGaps.find(row => row.component.id !== selectedComponent?.id) ?? null,
    [coverageGaps, selectedComponent?.id],
  )
  const remainingSlots = useMemo(() => {
    if (!selectedComponent) return 0
    if (selectedComponent.scope === 'INDIVIDUAL') {
      if (selectedStudentIds.length === 0) return selectedComponent.requiredEvaluators
      return Math.min(
        ...selectedStudentIds.map(sid => {
          const currentCount = activeAssignments.filter(item => item.componentId === selectedComponent.id && item.studentId === sid).length
          return Math.max(0, selectedComponent.requiredEvaluators - currentCount)
        }),
      )
    }
    const assignedCount = selectedCoverage?.assigned ?? 0
    const requiredCount = selectedCoverage?.required ?? selectedComponent.requiredEvaluators
    return Math.max(0, requiredCount - assignedCount)
  }, [selectedComponent, selectedStudentIds, activeAssignments, selectedCoverage])

  const selectedCandidates = useMemo(
    () => eligibleEvaluators.filter(item => selectedEvaluatorIds.includes(item.userId)),
    [eligibleEvaluators, selectedEvaluatorIds],
  )
  const roleOptions = useMemo<EvaluatorRole[]>(() => {
    if (selectedCandidates.length === 0) return ['LECTURER']
    const common = selectedCandidates[0].evaluationTypes.filter(type =>
      selectedCandidates.every(cand => cand.evaluationTypes.includes(type)),
    )
    return common.length > 0 ? common : ['LECTURER']
  }, [selectedCandidates])
  const filteredEvaluators = eligibleEvaluators.filter(item =>
    !evaluatorFilter.trim() ||
    item.displayName.toLowerCase().includes(evaluatorFilter.toLowerCase()) ||
    item.departmentName.toLowerCase().includes(evaluatorFilter.toLowerCase())
  )

  const toggleEvaluator = (candidate: EligibleEvaluator) => {
    setFieldErrors(current => ({ ...current, evaluatorId: undefined }))
    setSelectedEvaluatorIds(current => {
      if (current.includes(candidate.userId)) {
        return current.filter(id => id !== candidate.userId)
      }
      if (remainingSlots <= 1) {
        if (!candidate.evaluationTypes.includes(evaluationType)) {
          setEvaluationType(candidate.evaluationTypes[0] ?? 'LECTURER')
        }
        return [candidate.userId]
      }
      if (current.length >= remainingSlots) return current
      if (!candidate.evaluationTypes.includes(evaluationType)) {
        setEvaluationType(candidate.evaluationTypes[0] ?? 'LECTURER')
      }
      return [...current, candidate.userId]
    })
  }

  const selectQuickRemaining = () => {
    const pickCount = Math.min(remainingSlots, filteredEvaluators.length)
    if (pickCount <= 0) return
    const picked = filteredEvaluators.slice(0, pickCount)
    setSelectedEvaluatorIds(picked.map(item => item.userId))
    const common = picked[0].evaluationTypes.filter(type => picked.every(cand => cand.evaluationTypes.includes(type)))
    if (common.length > 0 && !common.includes(evaluationType)) {
      setEvaluationType(common[0])
    }
    setFieldErrors(current => ({ ...current, evaluatorId: undefined }))
  }

  const componentById = useMemo(
    () => new Map(schemes.flatMap(s => s.components).map(c => [c.id, c])),
    [schemes],
  )
  const visibleAssignments = useMemo(() => {
    const q = listSearch.trim().toLowerCase()
    return assignments.filter(item => {
      const comp = item.componentId ? componentById.get(item.componentId) : undefined
      if (componentFilter && String(item.componentId ?? '') !== componentFilter) return false
      if (stageFilter && comp?.stage !== stageFilter) return false
      if (roleFilter && item.evaluationType !== roleFilter) return false
      if (q) {
        const evalName = evaluatorNames[item.evaluatorId] ?? ''
        const compName = comp?.name ?? displayLabel(item.scope)
        const studentLabel = item.studentId ? studentChoiceLabel(item.studentId, studentNames[item.studentId]) : ''
        const periodName = periods.find(p => p.id === item.projectPeriodId)?.name ?? ''
        if (!`${evalName} ${compName} ${studentLabel} ${periodName} ${displayLabel(item.evaluationType)}`.toLowerCase().includes(q)) return false
      }
      return true
    })
  }, [assignments, componentById, componentFilter, stageFilter, roleFilter, listSearch, evaluatorNames, studentNames, periods])

  const assignmentPager = useClientPagination(visibleAssignments, 10)

  const hasListFilters = Boolean(listSearch.trim() || assignmentStatus !== 'ALL' || stageFilter || roleFilter || componentFilter)
  const listChips: ActiveFilterChip[] = []
  if (assignmentStatus !== 'ALL') listChips.push({ id: 'status', label: 'Trạng thái', value: assignmentStatus === 'ACTIVE' ? 'Đang hiệu lực' : 'Đã thu hồi' })
  if (componentFilter) {
    const compName = componentById.get(Number(componentFilter))?.name ?? `#${componentFilter}`
    listChips.push({ id: 'component', label: 'Thành phần', value: compName })
  }
  if (stageFilter) listChips.push({ id: 'stage', label: 'Giai đoạn', value: evaluationStageLabel(stageFilter) })
  if (roleFilter) listChips.push({ id: 'role', label: 'Vai trò', value: displayLabel(roleFilter) })

  const handleSelectComponentCard = (nextComponentId: number) => {
    if (!canManage) {
      setComponentFilter(current => (current === String(nextComponentId) ? '' : String(nextComponentId)))
      return
    }
    const nextComp = publishedComponents.find(entry => entry.component.id === nextComponentId)?.component
    setComponentId(String(nextComponentId))
    setStudentId('')
    setSelectedEvaluatorIds([])
    setEvaluatorFilter('')
    if (nextComp?.stage === 'DEFENSE') setEvaluationType('COMMITTEE')
    else if (nextComp?.stage === 'COLD') setEvaluationType('LECTURER')
    setFieldErrors(current => ({ ...current, componentId: undefined, studentId: undefined, evaluatorId: undefined }))
    formPanelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }

  return (
    <WorkspacePage
      size="wide"
      className="space-y-6 pb-32 academic-capability-page"
      title={readOnly ? 'Xem phân công người chấm' : 'Phân công người chấm'}
      eyebrow="Đánh giá đồ án"
      backTo={paths.admin ? '/admin/access' : '/department/portfolio'}
      backLabel={paths.admin ? 'Quản trị hệ thống' : 'Danh mục đồ án'}
      description={
        isResultPublished
          ? 'Toàn bộ phân công và kết quả chấm điểm đã chốt sau khi công bố điểm cho sinh viên.'
          : readOnly
            ? 'Theo dõi phân công theo dữ liệu học vụ đã ghi nhận.'
            : 'Chọn thành phần chấm và phân công giảng viên đủ điều kiện từ Hội đồng bảo vệ.'
      }
      action={
        <div className="flex flex-wrap items-center gap-2">
          {!paths.admin && !isResultPublished && (
            <ButtonLink to={`/department/projects/${projectId}/defense`} variant="secondary" icon="groups">
              Hội đồng bảo vệ
            </ButtonLink>
          )}
          {!paths.admin && hasColdComponent && (
            <ButtonLink to={`/department/projects/${projectId}/cold-reports`} variant="secondary" icon="inventory_2">
              Hồ sơ COLD
            </ButtonLink>
          )}
          {!paths.admin && isResultPublished && (
            <ButtonLink to={`/department/projects/${projectId}/archive-view`} variant="secondary" icon="inventory">
              Hồ sơ lưu trữ
            </ButtonLink>
          )}
          {(paths.admin || !isResultPublished) && (
            <ButtonLink to={paths.scheme} variant={showPublishCallout ? 'secondary' : 'primary'} icon="schema">
              Phương án đánh giá
            </ButtonLink>
          )}
          {showPublishCallout && (
            <ButtonLink to={paths.result} variant="primary" icon="verified">
              {isResultPublished
                ? 'Xem kết quả đã công bố'
                : canPublishResult
                  ? 'Công bố kết quả'
                  : 'Kiểm tra & Công bố kết quả'}
            </ButtonLink>
          )}
        </div>
      }
    >
    {readOnly && !capabilities.loading && !isResultPublished && <p role="status" className="rounded-lg border border-hairline bg-canvas p-3 text-sm text-ink-muted">Chế độ theo dõi: bộ môn phụ trách thực hiện phân công và thu hồi người chấm.</p>}
    {(!isResultPublished || Boolean(capabilities.error) || capabilities.loading) && (
      <ResourcePermissionNotice loading={capabilities.loading} error={capabilities.error} allowed={canManage} reason={capabilities.reasonLabel('manage_evaluators')} onRetry={capabilities.retry} />
    )}

    {error && <div ref={errorSummary} tabIndex={-1} role="alert" aria-labelledby="assignment-error-title" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><p id="assignment-error-title" className="font-semibold">Chưa thể hoàn tất thao tác</p><p className="mt-1">{error}</p><button type="button" className="mt-2 min-h-11 font-semibold underline underline-offset-4" onClick={() => void load()}>Tải lại dữ liệu</button></div>}

    {notice && (
      <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-4 text-sm text-ink shadow-xs">
        <div className="flex items-center gap-2.5">
          <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">check_circle</span>
          <span>{notice}</span>
        </div>
        {canManage && nextGapComponent && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => handleSelectComponentCard(nextGapComponent.component.id)}
          >
            Phân công tiếp: {nextGapComponent.component.name} →
          </Button>
        )}
      </div>
    )}

    {loading && <ListLoading label="Đang tải phân công…" />}

    {!loading && loaded && (
      <>
        {periodId && coverageRows.length > 0 && (
          <StatTileRow
            tiles={[
              {
                icon: 'assignment_ind',
                label: 'Độ phủ phân công',
                value: `${totalAssignedSlots}/${totalRequiredSlots}`,
                hero: true,
                tone: coverageGaps.length === 0 ? 'success' : 'warning',
                caption: coverageGaps.length === 0 ? 'Đã đủ toàn bộ vị trí chấm.' : `Còn thiếu ${totalRequiredSlots - totalAssignedSlots} vị trí người chấm.`,
              },
              {
                icon: 'fact_check',
                label: 'Thành phần đánh giá',
                value: coverageRows.length,
                tone: coverageGaps.length > 0 ? 'warning' : 'success',
                caption: coverageGaps.length > 0 ? `${coverageGaps.length} thành phần chưa đủ người chấm.` : 'Tất cả thành phần đã hoàn tất.',
              },
              {
                icon: 'how_to_reg',
                label: 'Đang hiệu lực',
                value: activeAssignments.length,
                tone: 'info',
                caption: revokedAssignmentsCount > 0 ? `${revokedAssignmentsCount} lượt đã thu hồi.` : 'Chưa có lượt thu hồi nào.',
              },
              {
                icon: 'groups',
                label: 'Hội đồng bảo vệ',
                value: committees === null ? '—' : confirmedCommittee ? `${confirmedCommittee.members.length} thành viên` : 'Chưa xác nhận',
                tone: confirmedCommittee ? 'success' : committees !== null ? 'warning' : 'neutral',
                caption: confirmedCommittee
                  ? (isResultPublished
                    ? `${confirmedCommittee.name || 'Hội đồng bảo vệ'} · Đã xác nhận.`
                    : 'Sẵn sàng chọn giảng viên chấm.')
                  : committees !== null
                    ? 'Cần xác nhận trước khi phân công.'
                    : 'Trạng thái Hội đồng bảo vệ.',
              },
            ]}
          />
        )}

        {showPublishCallout && (
          <section
            aria-label={isResultPublished ? 'Đồ án đã công bố kết quả đánh giá' : 'Sẵn sàng công bố kết quả đánh giá'}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-status-success-border bg-status-success-bg p-5 shadow-xs"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                className="material-symbols-outlined mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-status-success-border bg-card text-[22px] text-status-success-text"
                aria-hidden="true"
              >
                verified
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-base font-bold text-status-success-text">
                    {isResultPublished
                      ? 'Đã hoàn tất chấm điểm & công bố kết quả cho sinh viên'
                      : canPublishResult
                        ? 'Đã chốt điểm xong — Sẵn sàng công bố kết quả'
                        : `Đã chốt điểm ${finalizedAssignmentsCount}/${activeAssignments.length} phiếu giám khảo`}
                  </h2>
                  {activeAssignments.length > 0 && (
                    <span className="inline-flex items-center rounded-full border border-status-success-border bg-card px-2.5 py-0.5 font-mono text-xs font-bold text-status-success-text">
                      {finalizedAssignmentsCount}/{activeAssignments.length} phiếu đã chốt
                    </span>
                  )}
                  {isResultPublished && (
                    <span className="inline-flex items-center rounded-full border border-status-success-border bg-card px-2.5 py-0.5 text-xs font-semibold text-status-success-text">
                      {normalizedProjectStatus === 'ARCHIVED' ? 'Đã lưu trữ' : 'Đã công bố'}
                    </span>
                  )}
                </div>
                <p className="text-sm text-status-success-text">
                  {isResultPublished
                    ? 'Toàn bộ giám khảo đã chốt điểm và kết quả đã được công bố chính thức. Danh sách phân công bên dưới đang ở chế độ chỉ xem để đối chiếu và lưu trữ.'
                    : canPublishResult
                      ? 'Toàn bộ phiếu đánh giá đã hoàn tất chốt điểm. Mở trang Kết quả để rà soát bảng điểm tổng hợp và bấm Công bố chính thức cho sinh viên.'
                      : capabilities.reasonLabel('publish_project_result') || 'Toàn bộ giám khảo đã chốt phiếu chấm. Mở trang Kết quả để kiểm tra điều kiện cuối trước khi công bố.'}
                </p>
              </div>
            </div>
            <Link
              to={paths.result}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {isResultPublished ? 'verified' : 'publish'}
              </span>
              <span>
                {isResultPublished
                  ? 'Xem kết quả đã công bố'
                  : canPublishResult
                    ? 'Đi tới Công bố kết quả'
                    : 'Rà soát & Công bố kết quả'}
              </span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
            </Link>
          </section>
        )}

        {showReadinessStrip && (
          <section aria-label="Điều kiện tiên quyết trước khi phân công" className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-status-warning-text">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">checklist</span>
                <h2 className="font-heading text-sm font-bold">Điều kiện cần hoàn tất để tải danh sách giảng viên chấm</h2>
              </div>
              <span className="text-xs text-status-warning-text">Hoàn tất các bước bên dưới rồi quay lại bấm Tải lại</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {committees !== null && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-card p-3">
                  <div className="min-w-[200px] flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`material-symbols-outlined text-[18px] ${confirmedCommittee ? 'text-status-success-text' : 'text-status-warning-text'}`} aria-hidden="true">
                        {confirmedCommittee ? 'check_circle' : 'error'}
                      </span>
                      <p className="text-sm font-semibold text-ink">1. Hội đồng bảo vệ (CONFIRMED)</p>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {confirmedCommittee
                        ? `Đã xác nhận với ${confirmedCommittee.members.length} thành viên hợp lệ.`
                        : 'Chưa xác nhận Hội đồng bảo vệ nên hệ thống chưa thể nạp danh sách giám khảo.'}
                    </p>
                  </div>
                  {!confirmedCommittee && (
                    <Link
                      to={`/department/projects/${projectId}/defense`}
                      className="inline-flex shrink-0 min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover"
                    >
                      Mở Hội đồng →
                    </Link>
                  )}
                </div>
              )}
              {hasColdComponent && coldProgress !== null && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-card p-3">
                  <div className="min-w-[200px] flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`material-symbols-outlined text-[18px] ${coldLocked ? 'text-status-success-text' : 'text-status-warning-text'}`} aria-hidden="true">
                        {coldLocked ? 'check_circle' : 'error'}
                      </span>
                      <p className="text-sm font-semibold text-ink">2. Gói hồ sơ Chấm nguội (COLD LOCKED)</p>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {coldLocked
                        ? `Đã khóa (${coldProgress.lockedReports} báo cáo).`
                        : coldProgress.packageStatus === 'MISSING'
                          ? 'Chưa áp dụng checklist COLD cho đồ án (bắt buộc cho thành phần Chấm nguội).'
                          : `Gói COLD đang ở trạng thái ${coldProgress.packageStatus}, cần khóa trước khi phân công chấm nguội.`}
                    </p>
                  </div>
                  {!coldLocked && (
                    <Link
                      to={`/department/projects/${projectId}/cold-reports`}
                      className="inline-flex shrink-0 min-h-9 items-center rounded-lg border border-primary bg-card px-3 text-xs font-semibold text-primary hover:bg-primary-subtle"
                    >
                      Mở Hồ sơ COLD →
                    </Link>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        <div className={canManage ? 'grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_395px] xl:pr-14' : 'space-y-6'}>
          <div className="min-w-0 space-y-5">
            {periodId && coverageRows.length > 0 && (
              <section
                aria-labelledby="coverage-title"
                className={`rounded-xl border border-hairline border-l-4 bg-card p-5 text-ink shadow-xs ${coverageGaps.length > 0 ? 'border-l-[var(--color-accent-amber)]' : 'border-l-status-success-text'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`material-symbols-outlined text-[20px] ${coverageGaps.length > 0 ? 'text-status-warning-text' : 'text-status-success-text'}`} aria-hidden="true">
                        {coverageGaps.length > 0 ? 'warning' : 'check_circle'}
                      </span>
                      <h2 id="coverage-title" className="font-heading font-semibold text-ink">Độ phủ người chấm theo thành phần</h2>
                    </div>
                    {activeSchemeMeta && (
                      <p className="text-xs text-ink-muted">
                        Phương án: <strong className="font-medium text-ink-soft">{activeSchemeMeta.name} v{activeSchemeMeta.version}</strong>
                        {canManage
                          ? ' · Nhấn vào một thẻ bên dưới để chọn nhanh thành phần cần phân công.'
                          : ' · Nhấn vào một thẻ bên dưới để lọc danh sách giám khảo của thành phần đó.'}
                      </p>
                    )}
                  </div>
                  <StatusBadge tone={coverageGaps.length > 0 ? 'warning' : 'success'} label={coverageGaps.length > 0 ? `Thiếu ${coverageGaps.length} thành phần` : 'Đủ người chấm'} />
                </div>

                {coverageGaps.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-soft">Mọi thành phần đã công bố của đợt này đã đủ số người chấm theo yêu cầu.</p>
                ) : (
                  <p className="mt-2.5 text-xs text-status-warning-text">
                    Các thành phần chưa đủ người chấm sẽ chặn thao tác chốt và công bố kết quả cho tới khi hoàn tất.
                  </p>
                )}

                <div className="mt-3.5 grid gap-3 md:grid-cols-2">
                  {coverageRows.map(({ component, assigned, required, complete }) => {
                    const isSelected = canManage ? String(component.id) === componentId : String(component.id) === componentFilter
                    const pct = required > 0 ? Math.min(100, Math.round((assigned / required) * 100)) : 100
                    const majorDisplay = component.majorId ? (majorNames[component.majorId] || majorChoiceLabel(component.majorId)) : null
                    return (
                      <button
                        key={component.id}
                        type="button"
                        aria-pressed={!canManage ? isSelected : undefined}
                        onClick={() => handleSelectComponentCard(component.id)}
                        className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-primary bg-primary-subtle/40 ring-1 ring-primary/30'
                            : 'border-hairline bg-canvas/40 hover:border-primary/50 hover:bg-card'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {component.stage && (
                                <StatusBadge tone={stageBadgeTone(component.stage)} label={evaluationStageLabel(component.stage)} />
                              )}
                              <span className="rounded-md border border-hairline bg-card px-2 py-0.5 text-xs text-ink-muted">
                                {majorDisplay ?? displayLabel(component.scope)}
                              </span>
                            </div>
                            <span className={`font-mono text-xs font-semibold ${complete ? 'text-status-success-text' : 'text-status-warning-text'}`}>
                              {assigned}/{required} người chấm
                            </span>
                          </div>
                          <p className="text-sm font-semibold leading-snug text-ink">{component.name}</p>
                        </div>

                        <div className="mt-3 space-y-1.5">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                            <div
                              className={`h-full rounded-full transition-all ${complete ? 'bg-status-success-text' : 'bg-primary'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-ink-muted">
                              {component.projectWeightPercent > 0 ? `Trọng số đồ án ${component.projectWeightPercent}%` : `Trọng số SV ${component.studentWeightPercent}%`}
                            </span>
                            <span className={`font-semibold ${isSelected ? 'text-primary' : 'text-ink-soft group-hover:text-primary'}`}>
                              {canManage
                                ? (isSelected ? 'Đang chọn ✓' : complete ? 'Xem chi tiết →' : 'Phân công ngay →')
                                : (isSelected ? 'Đang lọc danh sách ✓' : 'Lọc người chấm ↓')}
                            </span>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            <section aria-labelledby="assignment-list-title" className="rounded-xl border border-hairline bg-card p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="assignment-list-title" className="font-heading font-semibold text-ink">Phân công hiện có</h2>
                  <p className="mt-0.5 text-xs text-ink-muted">Theo dõi người chấm đang được phân công, thay thế hoặc lịch sử thu hồi.</p>
                </div>
                <span className="rounded-full border border-hairline bg-canvas px-2.5 py-1 font-mono text-xs text-ink-soft">
                  {visibleAssignments.length} / {assignments.length} phân công
                </span>
              </div>

              <FilterToolbar
                embedded
                layout="stacked"
                search={listSearch}
                onSearchChange={setListSearch}
                searchLabel="Tìm phân công người chấm"
                searchPlaceholder="Tìm theo giảng viên, thành phần, sinh viên..."
                debounceMs={0}
                tabs={[
                  { value: 'ALL', label: 'Tất cả', count: assignments.length },
                  { value: 'ACTIVE', label: 'Đang hiệu lực', count: activeAssignments.length },
                  { value: 'REVOKED', label: 'Đã thu hồi', count: revokedAssignmentsCount },
                ]}
                activeTab={assignmentStatus}
                onTabChange={next => { if (!busy) setAssignmentStatus(next as AssignmentStatusFilter) }}
                tabsLabel="Lọc phân công theo trạng thái"
                controls={
                  <>
                    <label className="ft-select-wrap">
                      <span className="sr-only">Giai đoạn</span>
                      <select className="ft-select" aria-label="Lọc theo giai đoạn" value={stageFilter} onChange={e => setStageFilter(e.target.value)} disabled={busy}>
                        <option value="">Tất cả giai đoạn</option>
                        <option value="ON_GOING">Đánh giá quá trình</option>
                        <option value="COLD">Chấm hồ sơ đã khóa</option>
                        <option value="DEFENSE">Bảo vệ</option>
                      </select>
                    </label>
                    <label className="ft-select-wrap">
                      <span className="sr-only">Vai trò đánh giá</span>
                      <select className="ft-select" aria-label="Lọc theo vai trò đánh giá" value={roleFilter} onChange={e => setRoleFilter(e.target.value)} disabled={busy}>
                        <option value="">Tất cả vai trò</option>
                        <option value="LECTURER">Giảng viên</option>
                        <option value="COMMITTEE">Hội đồng bảo vệ</option>
                        <option value="SUPERVISOR">Giảng viên hướng dẫn</option>
                      </select>
                    </label>
                  </>
                }
                activeChips={listChips}
                onRemoveChip={id => {
                  if (id === 'status') setAssignmentStatus('ALL')
                  if (id === 'component') setComponentFilter('')
                  if (id === 'stage') setStageFilter('')
                  if (id === 'role') setRoleFilter('')
                }}
                onClearAll={() => { setListSearch(''); setAssignmentStatus('ALL'); setComponentFilter(''); setStageFilter(''); setRoleFilter('') }}
                hasActiveFilters={hasListFilters}
                pagination={assignmentPager.showPagination ? { page: assignmentPager.page, pages: assignmentPager.pages, total: assignmentPager.total, pageSize: assignmentPager.pageSize, busy, onPage: assignmentPager.setPage } : undefined}
              />

              {visibleAssignments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-hairline bg-canvas/40 px-4 py-8 text-center">
                  <span className="material-symbols-outlined text-[28px] text-ink-muted" aria-hidden="true">person_search</span>
                  <p className="mt-2 text-sm font-medium text-ink-soft">Chưa có người chấm phù hợp với bộ lọc này.</p>
                  {canManage && assignments.length === 0 && (
                    <p className="mt-1 text-xs text-ink-muted">Chọn một thành phần ở thẻ Độ phủ phía trên hoặc bên cột Phân công mới để bắt đầu gán giám khảo.</p>
                  )}
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-hairline">{assignmentPager.paginatedItems.map(item => {
                    const displayName = evaluatorNames[item.evaluatorId] ?? 'Giảng viên được phân công'
                    const comp = item.componentId ? componentById.get(item.componentId) : undefined
                    return (
                      <li key={item.id} className="py-4 text-sm">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            <Avatar name={displayName} size="sm" />
                            <div className="min-w-0 space-y-1">
                              <p className="font-semibold text-ink">{displayName} · {comp?.name ?? displayLabel(item.scope)}{item.studentId ? ` · ${studentChoiceLabel(item.studentId, studentNames[item.studentId])}` : ''}</p>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                                {comp?.stage && <StatusBadge tone={stageBadgeTone(comp.stage)} label={evaluationStageLabel(comp.stage)} />}
                                <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5">{displayLabel(item.evaluationType)}</span>
                                <span>{periods.find(p => p.id === item.projectPeriodId)?.name ?? 'Đợt đánh giá'}</span>
                              </div>
                              <p className="font-mono text-xs text-ink-muted">Phân công {assignedAt(item.assignedAt)}</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge tone={item.status === 'ACTIVE' ? 'success' : 'neutral'} label={item.status === 'ACTIVE' ? 'Đang hiệu lực' : 'Đã thu hồi'} />
                            {item.hasFinalizedEvaluation && (
                              <StatusBadge tone="info" label={isResultPublished ? 'Đã chốt điểm' : 'Đã chốt điểm (không thể thu hồi)'} />
                            )}
                            {canManage && item.status === 'ACTIVE' && (
                              <>
                                {item.componentId != null && item.scope !== 'UNKNOWN' && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy || Boolean(item.hasFinalizedEvaluation)}
                                    onClick={() => {
                                      setReplaceTarget(item)
                                      setReplaceEvaluatorId('')
                                      setReplaceReason('')
                                      setReplaceUpdateCommittee(true)
                                      setFieldErrors(current => ({ ...current, replaceEvaluatorId: undefined, replaceReason: undefined }))
                                    }}
                                  >
                                    Thay thế
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy || Boolean(item.hasFinalizedEvaluation)}
                                  className="text-status-error-text hover:bg-status-error-bg"
                                  onClick={() => { setRevokeTarget(item); setRevokeReason(''); setFieldErrors(current => ({ ...current, revokeReason: undefined })) }}
                                >
                                  Thu hồi
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      </li>
                    )
                  })}</ul>
                  {assignmentPager.showPagination && (
                    <div className="border-t border-hairline pt-3">
                      <Pagination
                        page={assignmentPager.page}
                        pages={assignmentPager.pages}
                        total={assignmentPager.total}
                        pageSize={assignmentPager.pageSize}
                        onPage={assignmentPager.setPage}
                        onPageSizeChange={assignmentPager.setPageSize}
                      />
                    </div>
                  )}
                </>
              )}
            </section>
          </div>

          {canManage && (
            <div className="space-y-4 xl:sticky xl:top-6">
              {showPublishCallout && allScoringDone && (
                <section
                  aria-label="Bước tiếp theo: Công bố kết quả"
                  className="rounded-xl border border-status-success-border bg-card p-5 shadow-xs space-y-3 border-t-4 border-t-status-success-text"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined mt-0.5 text-[22px] text-status-success-text" aria-hidden="true">
                      task_alt
                    </span>
                    <div>
                      <h2 className="font-heading text-sm font-bold text-ink">Bước tiếp theo: Công bố kết quả</h2>
                      <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                        Toàn bộ <strong className="text-ink">{finalizedAssignmentsCount}/{activeAssignments.length}</strong> lượt chấm đã chốt điểm. Bạn có thể chuyển sang trang Kết quả để công bố ngay.
                      </p>
                    </div>
                  </div>
                  <Link
                    to={paths.result}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">publish</span>
                    <span>{canPublishResult ? 'Công bố kết quả ngay' : 'Kiểm tra & Công bố ngay'}</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setShowFormWhenDone(v => !v)}
                    className="w-full pt-1 text-center text-xs font-semibold text-ink-muted hover:text-ink underline-offset-4 hover:underline"
                  >
                    {showFormWhenDone ? 'Ẩn biểu mẫu phân công mới' : 'Mở biểu mẫu phân công mới (nếu cần)'}
                  </button>
                </section>
              )}

              {(!allScoringDone || showFormWhenDone) && (
              <section
                ref={formPanelRef}
                aria-labelledby="new-assignment-title"
                className="rounded-xl border border-hairline bg-card p-5 shadow-xs"
              >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 id="new-assignment-title" className="font-heading font-semibold text-ink">Phân công mới</h2>
                  <p className="mt-1 text-xs leading-5 text-ink-muted">Chỉ giảng viên thuộc Hội đồng hợp lệ và không vướng xung đột GVHD/Mentor mới xuất hiện.</p>
                </div>
                {targetReady && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon="refresh"
                    aria-label="Tải lại danh sách ứng viên"
                    disabled={candidatesLoading || busy}
                    onClick={() => setCandidatesReloadKey(k => k + 1)}
                  />
                )}
              </div>

              <form className="mt-4 grid gap-4" onSubmit={submit} noValidate>
                <label className="text-sm font-medium text-ink-soft" htmlFor="evaluation-period">
                  Đợt đánh giá
                  <select
                    id="evaluation-period"
                    aria-invalid={Boolean(fieldErrors.periodId)}
                    aria-describedby={fieldErrors.periodId ? 'evaluation-period-error' : undefined}
                    className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    required
                    value={periodId}
                    onChange={event => {
                      setPeriodId(event.target.value)
                      setComponentId('')
                      setStudentId('')
                      setSelectedEvaluatorIds([])
                      setEvaluatorFilter('')
                      setCandidateBlocker(null)
                      setFieldErrors(current => ({ ...current, periodId: undefined, componentId: undefined, studentId: undefined, evaluatorId: undefined }))
                    }}
                    disabled={busy}
                  >
                    <option value="">Chọn đợt</option>
                    {periods.map(item => (
                      <option key={item.id} value={item.id} disabled={item.status !== 'ACTIVE'}>
                        {item.semesterName ? `${item.semesterName} · ` : ''}{item.name} · {displayLabel(item.status)}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.periodId && <span id="evaluation-period-error" className="mt-1 block text-xs text-status-error-text">{fieldErrors.periodId}</span>}
                </label>

                <label className="text-sm font-medium text-ink-soft" htmlFor="scheme-component">
                  Thành phần đánh giá
                  <select
                    id="scheme-component"
                    aria-invalid={Boolean(fieldErrors.componentId)}
                    aria-describedby={fieldErrors.componentId ? 'scheme-component-error' : undefined}
                    className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    required
                    value={componentId}
                    onChange={event => {
                      const nextId = event.target.value
                      const nextComp = publishedComponents.find(entry => String(entry.component.id) === nextId)?.component
                      setComponentId(nextId)
                      setStudentId('')
                      setSelectedEvaluatorIds([])
                      setEvaluatorFilter('')
                      setCandidateBlocker(null)
                      if (nextComp?.stage === 'DEFENSE') setEvaluationType('COMMITTEE')
                      else if (nextComp?.stage === 'COLD') setEvaluationType('LECTURER')
                      setFieldErrors(current => ({ ...current, componentId: undefined, studentId: undefined, evaluatorId: undefined }))
                    }}
                    disabled={busy || !periodId}
                  >
                    <option value="">Chọn thành phần đã công bố</option>
                    {coverageRows.map(({ component, assigned, required }) => (
                      <option key={component.id} value={component.id}>
                        {component.name} · {displayLabel(component.scope)}{component.majorId ? ` · ${majorChoiceLabel(component.majorId, majorNames[component.majorId])}` : ''} ({assigned}/{required})
                      </option>
                    ))}
                  </select>
                  {fieldErrors.componentId && <span id="scheme-component-error" className="mt-1 block text-xs text-status-error-text">{fieldErrors.componentId}</span>}
                </label>

                {selectedCoverage && (
                  <div className="rounded-lg border border-hairline bg-canvas/60 px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedCoverage.component.stage && (
                          <StatusBadge tone={stageBadgeTone(selectedCoverage.component.stage)} label={evaluationStageLabel(selectedCoverage.component.stage)} />
                        )}
                        <span className="font-medium text-ink-soft">
                          {selectedCoverage.component.majorId
                            ? (majorNames[selectedCoverage.component.majorId] || majorChoiceLabel(selectedCoverage.component.majorId))
                            : displayLabel(selectedCoverage.component.scope)}
                        </span>
                      </div>
                      <span className={`font-mono font-semibold ${selectedCoverage.complete ? 'text-status-success-text' : 'text-status-warning-text'}`}>
                        {selectedCoverage.assigned}/{selectedCoverage.required} đã phân công
                      </span>
                    </div>
                  </div>
                )}

                {selectedComponent?.scope === 'INDIVIDUAL' && (
                  <fieldset className="min-w-0" disabled={busy || identities.loading} aria-invalid={Boolean(fieldErrors.studentId)} aria-describedby={fieldErrors.studentId ? 'assignment-student-error' : undefined}>
                    <legend className="text-sm font-medium text-ink-soft">Chọn sinh viên cần chấm ({selectedStudentIds.length}/{eligibleStudents.length})</legend>
                    {identities.loading && <p role="status" className="mt-1 text-sm text-ink-muted">Đang tải tên sinh viên từ hồ sơ đã chốt…</p>}
                    {identities.error && <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-sm text-status-warning-text"><span>{identities.error}</span><Button type="button" size="sm" variant="secondary" onClick={identities.retry}>Thử tải lại tên sinh viên</Button></div>}
                    <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-hairline bg-canvas/40 p-2.5">
                      {eligibleStudents.map(student => {
                        const checked = selectedStudentIds.includes(student.studentId)
                        const label = `${studentChoiceLabel(student.studentId, studentNames[student.studentId])} · ${majorChoiceLabel(student.majorId, majorNames[student.majorId])}`
                        return (
                          <label key={student.studentId} className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md border px-3 py-1.5 text-sm transition-colors ${checked ? 'border-primary bg-primary-subtle font-semibold text-ink' : 'border-hairline bg-card text-ink-soft hover:border-primary/40'}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={busy || identities.loading}
                              onChange={() => {
                                const next = checked
                                  ? selectedStudentIds.filter(id => id !== student.studentId)
                                  : [...selectedStudentIds, student.studentId]
                                setStudentId(next.join(','))
                                setSelectedEvaluatorIds([])
                                setFieldErrors(current => ({ ...current, studentId: undefined, evaluatorId: undefined }))
                              }}
                            />
                            <span>{label}</span>
                          </label>
                        )
                      })}
                    </div>
                    {fieldErrors.studentId && <span id="assignment-student-error" className="mt-1 block text-xs text-status-error-text">{fieldErrors.studentId}</span>}
                  </fieldset>
                )}

                {candidateBlocker && (
                  <InlineAlert tone="warning">
                    <div className="space-y-2.5">
                      <p className="font-semibold">Chưa thể nạp danh sách người chấm</p>
                      {candidateBlocker.codes.length > 1 ? (
                        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed">
                          {candidateBlocker.codes.map(code => (
                            <li key={code}>{blockerDescription(code) || candidateBlocker.message}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs leading-relaxed">{candidateBlocker.message}</p>
                      )}
                      {!paths.admin && (
                        candidateBlocker.codes.includes('DEFENSE_COMMITTEE_REQUIRED') ||
                        candidateBlocker.codes.includes('COLD_PACKAGE_REQUIRED') ||
                        candidateBlocker.codes.includes('COLD_PACKAGE_INCOMPLETE') ||
                        candidateBlocker.codes.includes('FINAL_PACKAGE_REQUIRED')
                      ) && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {candidateBlocker.codes.includes('DEFENSE_COMMITTEE_REQUIRED') && (
                            <Link to={`/department/projects/${projectId}/defense`} className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover">
                              Mở Hội đồng bảo vệ →
                            </Link>
                          )}
                          {(candidateBlocker.codes.includes('COLD_PACKAGE_REQUIRED') || candidateBlocker.codes.includes('COLD_PACKAGE_INCOMPLETE')) && (
                            <Link to={`/department/projects/${projectId}/cold-reports`} className="inline-flex min-h-9 items-center rounded-lg border border-primary bg-card px-3 text-xs font-semibold text-primary hover:bg-primary-subtle">
                              Mở Hồ sơ COLD →
                            </Link>
                          )}
                          {candidateBlocker.codes.includes('FINAL_PACKAGE_REQUIRED') && (
                            <Link to={`/department/projects/${projectId}/final-submission`} className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover">
                              Mở Hồ sơ cuối kỳ →
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  </InlineAlert>
                )}

                <fieldset
                  className="min-w-0 space-y-2"
                  disabled={busy || candidatesLoading || !periodId || Boolean(candidateBlocker)}
                  aria-invalid={Boolean(fieldErrors.evaluatorId)}
                  aria-describedby={fieldErrors.evaluatorId ? 'evaluator-id-error' : undefined}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <legend className="text-sm font-medium text-ink-soft">
                      Người chấm
                      {targetReady && !candidateBlocker && remainingSlots > 0 && (
                        <span className="ml-1.5 rounded-full bg-primary-subtle px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                          Đã chọn {selectedEvaluatorIds.length}/{remainingSlots}
                        </span>
                      )}
                    </legend>
                    {targetReady && !candidateBlocker && (
                      <span className="text-xs text-ink-muted">
                        {candidatesLoading ? 'Đang tải…' : `${eligibleEvaluators.length} ứng viên hợp lệ`}
                      </span>
                    )}
                  </div>

                  {targetReady && !candidateBlocker && !candidatesLoading && remainingSlots > 1 && filteredEvaluators.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs">
                      <span className="text-ink-muted">Chọn tối đa {remainingSlots} người cùng lúc</span>
                      {selectedEvaluatorIds.length > 0 ? (
                        <button
                          type="button"
                          className="font-semibold text-primary hover:underline"
                          disabled={busy}
                          onClick={() => setSelectedEvaluatorIds([])}
                        >
                          Bỏ chọn ({selectedEvaluatorIds.length})
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="font-semibold text-primary hover:underline"
                          disabled={busy}
                          onClick={selectQuickRemaining}
                        >
                          Chọn nhanh {Math.min(remainingSlots, filteredEvaluators.length)} người
                        </button>
                      )}
                    </div>
                  )}

                  {eligibleEvaluators.length > 5 && !candidateBlocker && remainingSlots > 0 && (
                    <input
                      type="search"
                      className="min-h-10 w-full rounded-lg border border-hairline bg-card px-3 text-xs text-ink placeholder:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      placeholder="Lọc nhanh theo tên hoặc bộ môn…"
                      value={evaluatorFilter}
                      onChange={e => setEvaluatorFilter(e.target.value)}
                      aria-label="Lọc người chấm"
                      disabled={busy || candidatesLoading || !periodId}
                    />
                  )}

                  {!targetReady ? (
                    <p className="rounded-lg border border-dashed border-hairline bg-canvas/50 px-3 py-3 text-xs text-ink-muted">
                      Chọn đợt và thành phần đánh giá phía trên để tải danh sách ứng viên hợp lệ.
                    </p>
                  ) : candidateBlocker ? (
                    <p className="rounded-lg border border-dashed border-hairline bg-canvas/50 px-3 py-3 text-xs text-ink-muted">
                      Hoàn tất điều kiện trên rồi bấm làm mới để nạp danh sách ứng viên.
                    </p>
                  ) : candidatesLoading ? (
                    <p role="status" className="rounded-lg border border-hairline bg-canvas/50 px-3 py-3 text-xs text-ink-muted">
                      Đang tải danh sách ứng viên hợp lệ…
                    </p>
                  ) : selectedCoverage?.complete && remainingSlots === 0 ? (
                    <div className="space-y-2.5 rounded-lg border border-status-success-border bg-status-success-bg p-3 text-xs text-status-success-text">
                      <p className="font-semibold">
                        Thành phần này đã đủ người chấm ({selectedCoverage.assigned}/{selectedCoverage.required}).
                      </p>
                      <p>Dùng nút <strong>Thay thế</strong> hoặc <strong>Thu hồi</strong> ở danh sách bên trái nếu cần đổi giám khảo.</p>
                      {nextGapComponent && (
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover"
                          onClick={() => handleSelectComponentCard(nextGapComponent.component.id)}
                        >
                          Chuyển sang: {nextGapComponent.component.name} →
                        </button>
                      )}
                    </div>
                  ) : filteredEvaluators.length > 0 ? (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
                      {filteredEvaluators.map(item => {
                        const checked = selectedEvaluatorIds.includes(item.userId)
                        const capReached = !checked && remainingSlots > 1 && selectedEvaluatorIds.length >= remainingSlots
                        return (
                          <label
                            key={item.userId}
                            title={capReached ? `Đã chọn đủ ${remainingSlots} người chấm cho thành phần này` : undefined}
                            className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-xs transition-all ${
                              checked
                                ? 'border-primary bg-primary-subtle/40 ring-1 ring-primary/25 cursor-pointer'
                                : capReached
                                  ? 'border-hairline bg-canvas/40 opacity-55 cursor-not-allowed'
                                  : 'border-hairline bg-card hover:border-primary/40 hover:bg-canvas/50 cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={busy || capReached}
                              onChange={() => toggleEvaluator(item)}
                              aria-label={`${item.displayName} · ${item.departmentName}`}
                              className="h-4 w-4 shrink-0 rounded border-line-strong text-primary accent-[var(--color-primary)]"
                            />
                            <Avatar name={item.displayName} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold leading-snug text-ink break-words">{item.displayName}</p>
                              <p className="mt-0.5 text-xs leading-snug text-ink-muted break-words">{item.departmentName}</p>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                  ) : eligibleEvaluators.length > 0 ? (
                    <p className="rounded-lg border border-dashed border-hairline bg-canvas/50 px-3 py-3 text-xs text-ink-muted">
                      Không có ứng viên nào khớp từ khóa &ldquo;{evaluatorFilter}&rdquo;.
                    </p>
                  ) : null}

                  {fieldErrors.evaluatorId && <span id="evaluator-id-error" className="block text-xs text-status-error-text">{fieldErrors.evaluatorId}</span>}
                </fieldset>

                {roleOptions.length > 1 ? (
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-ink-soft" htmlFor="evaluation-type">
                      Vai trò đánh giá
                      <select
                        id="evaluation-type"
                        className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        value={evaluationType}
                        onChange={event => setEvaluationType(event.target.value as EvaluatorRole)}
                        disabled={busy || selectedEvaluatorIds.length === 0}
                      >
                        {roleOptions.map(type => <option key={type} value={type}>{displayLabel(type)}</option>)}
                      </select>
                    </label>
                    <p className="text-xs leading-relaxed text-ink-muted">
                      Nhãn phân loại biên bản (không đổi trọng số điểm): chọn <strong>Hội đồng bảo vệ</strong> cho chấm bảo vệ, hoặc <strong>Giảng viên</strong> cho chấm phản biện / chấm nguội.
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-lg border border-hairline bg-canvas/60 px-3 py-2 text-xs">
                    <span className="font-medium text-ink-muted">Vai trò đánh giá</span>
                    <span className="font-semibold text-ink">{displayLabel(roleOptions[0] ?? evaluationType)}</span>
                  </div>
                )}

                <div className="pt-1">
                  <Button
                    type="submit"
                    className="w-full justify-center"
                    disabled={busy || candidatesLoading || eligiblePeriods.length === 0 || selectedEvaluatorIds.length === 0 || remainingSlots === 0 || !targetReady || Boolean(candidateBlocker) || (selectedComponent?.scope === 'INDIVIDUAL' && identities.loading)}
                  >
                    {busy
                      ? (assignProgress && assignProgress.total > 1 ? `Đang phân công (${assignProgress.done}/${assignProgress.total})…` : 'Đang lưu…')
                      : selectedEvaluatorIds.length > 1
                        ? `Phân công ${selectedEvaluatorIds.length} người chấm`
                        : 'Phân công người chấm'}
                  </Button>
                </div>
              </form>

              {periods.length === 0 && <p className="mt-3 text-sm text-status-warning-text">Chưa có đợt đánh giá thuộc phạm vi quản lý của bạn.</p>}
              {periods.length > 0 && eligiblePeriods.length === 0 && <p className="mt-3 text-sm text-status-warning-text">Chưa có đợt đánh giá đang diễn ra để phân công.</p>}
              {periodId && publishedComponents.length === 0 && <p className="mt-3 text-sm text-status-warning-text">Đợt đã chọn chưa có phương án đánh giá được công bố.</p>}
              {targetReady && !candidatesLoading && !candidateBlocker && !selectedCoverage?.complete && eligibleEvaluators.length === 0 && (
                <div className="mt-3 space-y-2 rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text">
                  <p>Hệ thống chưa tìm thấy người chấm hợp lệ cho thành phần và đối tượng đã chọn. Các thành viên Hội đồng phù hợp có thể đã được phân công hoặc vướng xung đột lợi ích (GVHD/Mentor của đồ án).</p>
                  {!paths.admin && (
                    <Link to={`/department/projects/${projectId}/defense`} className="inline-flex font-semibold underline underline-offset-4">
                      Kiểm tra & bổ sung thành viên Hội đồng →
                    </Link>
                  )}
                </div>
              )}
            </section>
              )}
            </div>
          )}
        </div>
      </>
    )}

    {revokeTarget && (
      <Modal
        open
        title="Thu hồi phân công người chấm"
        busy={busy}
        onClose={() => { setRevokeTarget(null); setRevokeReason(''); setFieldErrors(current => ({ ...current, revokeReason: undefined })) }}
      >
        <form onSubmit={submitRevoke} className="space-y-4">
          <p className="text-sm text-ink-soft">
            Thu hồi quyền chấm của <strong className="text-ink">{evaluatorNames[revokeTarget.evaluatorId] ?? 'Giảng viên được phân công'}</strong> cho thành phần <strong className="text-ink">{componentById.get(revokeTarget.componentId ?? 0)?.name ?? displayLabel(revokeTarget.scope)}</strong>.
          </p>
          <label className="block text-sm font-medium text-ink-soft" htmlFor={`revoke-reason-${revokeTarget.id}`}>
            Lý do thu hồi
            <input
              id={`revoke-reason-${revokeTarget.id}`}
              aria-invalid={Boolean(fieldErrors.revokeReason)}
              aria-describedby={fieldErrors.revokeReason ? `revoke-reason-error-${revokeTarget.id}` : undefined}
              className="mt-1.5 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              value={revokeReason}
              onChange={event => { setRevokeReason(event.target.value); setFieldErrors(current => ({ ...current, revokeReason: undefined })) }}
              disabled={busy}
              autoFocus
            />
            {fieldErrors.revokeReason && <span id={`revoke-reason-error-${revokeTarget.id}`} className="mt-1 block text-xs text-status-error-text">{fieldErrors.revokeReason}</span>}
          </label>
          <p className="rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text">
            Thao tác này gỡ quyền chấm ngay lập tức và không thể tự khôi phục từ giao diện.
          </p>
          <div className="flex flex-wrap justify-end gap-2 border-t border-hairline pt-3">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => { setRevokeTarget(null); setRevokeReason(''); setFieldErrors(current => ({ ...current, revokeReason: undefined })) }}>Hủy</Button>
            <Button type="submit" variant="danger" disabled={busy}>{busy ? 'Đang thu hồi…' : 'Xác nhận thu hồi'}</Button>
          </div>
        </form>
      </Modal>
    )}

    {replaceTarget && (
      <Modal
        open
        title="Thu hồi & Thay thế giám khảo"
        busy={busy}
        onClose={() => { setReplaceTarget(null); setReplaceEvaluatorId(''); setReplaceReason(''); setFieldErrors(current => ({ ...current, replaceEvaluatorId: undefined, replaceReason: undefined })) }}
      >
        <form onSubmit={submitReplace} className="space-y-4">
          <p className="text-sm text-ink-soft">
            Thay thế <strong className="text-ink">{evaluatorNames[replaceTarget.evaluatorId] ?? `GV #${replaceTarget.evaluatorId}`}</strong> ở thành phần <strong className="text-ink">{componentById.get(replaceTarget.componentId ?? 0)?.name ?? displayLabel(replaceTarget.scope)}</strong> trong 1 giao dịch nguyên tử (giữ nguyên các phiếu đã chốt của giám khảo khác và kiểm tra xung đột lợi ích).
          </p>
          <label className="block text-sm font-medium text-ink-soft" htmlFor={`replace-evaluator-${replaceTarget.id}`}>
            Giảng viên thay thế
            {replaceCandidates.length > 0 || replaceCandidatesLoading ? (
              <select
                id={`replace-evaluator-${replaceTarget.id}`}
                aria-invalid={Boolean(fieldErrors.replaceEvaluatorId)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink"
                value={replaceEvaluatorId}
                disabled={busy || replaceCandidatesLoading}
                onChange={e => { setReplaceEvaluatorId(e.target.value); setFieldErrors(c => ({ ...c, replaceEvaluatorId: undefined })) }}
              >
                <option value="">{replaceCandidatesLoading ? 'Đang tải ứng viên hợp lệ…' : 'Chọn giảng viên thay thế hợp lệ'}</option>
                {replaceCandidates.map(cand => (
                  <option key={cand.userId} value={cand.userId}>
                    {cand.displayName} · {cand.departmentName}
                  </option>
                ))}
              </select>
            ) : (
              <p className="mt-1.5 rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text">
                Không có giảng viên thay thế nào thỏa mãn điều kiện phạm vi chuyên môn và quy tắc tránh xung đột lợi ích (không phải GVHD/Mentor của đồ án).
              </p>
            )}
            {fieldErrors.replaceEvaluatorId && <span className="mt-1 block text-xs text-status-error-text">{fieldErrors.replaceEvaluatorId}</span>}
          </label>
          <label className="block text-sm font-medium text-ink-soft" htmlFor={`replace-reason-${replaceTarget.id}`}>
            Lý do thay thế (bắt buộc)
            <input
              id={`replace-reason-${replaceTarget.id}`}
              aria-invalid={Boolean(fieldErrors.replaceReason)}
              className="mt-1.5 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink"
              value={replaceReason}
              onChange={e => { setReplaceReason(e.target.value); setFieldErrors(c => ({ ...c, replaceReason: undefined })) }}
              placeholder="Ví dụ: Giám khảo bận đột xuất / ốm..."
              disabled={busy}
            />
            {fieldErrors.replaceReason && <span className="mt-1 block text-xs text-status-error-text">{fieldErrors.replaceReason}</span>}
          </label>
          {(replaceTarget.stage === 'COLD' || replaceTarget.stage === 'DEFENSE') && (
            <label className="flex items-start gap-2 text-xs text-ink-soft">
              <input
                type="checkbox"
                checked={replaceUpdateCommittee}
                disabled={busy}
                onChange={e => setReplaceUpdateCommittee(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-hairline text-primary"
              />
              <span>Tự động bổ sung giảng viên thay thế vào Hội đồng bảo vệ đang hiệu lực nếu chưa có mặt (không làm thay đổi các phiếu Cold đã chốt).</span>
            </label>
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t border-hairline pt-3">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => { setReplaceTarget(null); setReplaceEvaluatorId(''); setReplaceReason('') }}>Hủy</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Đang thay thế…' : 'Xác nhận thay thế'}</Button>
          </div>
        </form>
      </Modal>
    )}

    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 shadow-xs ${
        showPublishCallout && !isResultPublished
          ? 'border-status-success-border bg-status-success-bg'
          : 'border-hairline bg-card'
      }`}
    >
      <div className="min-w-0 text-sm">
        <p className={`font-semibold ${showPublishCallout && !isResultPublished ? 'text-status-success-text' : 'text-ink'}`}>
          {isResultPublished
            ? 'Đồ án đã hoàn thành & công bố kết quả chính thức'
            : canPublishResult
              ? 'Đồ án đã sẵn sàng công bố kết quả chính thức'
              : allScoringDone
                ? `Đã chốt điểm ${finalizedAssignmentsCount}/${activeAssignments.length} lượt chấm giám khảo`
                : activeAssignments.length > 0
                  ? `Tiến độ chốt điểm giám khảo: ${finalizedAssignmentsCount}/${activeAssignments.length} lượt đã chốt`
                  : 'Kết quả đánh giá đồ án'}
        </p>
        <p className={`mt-0.5 text-xs ${showPublishCallout && !isResultPublished ? 'text-status-success-text' : 'text-ink-muted'}`}>
          {isResultPublished
            ? 'Toàn bộ điểm đánh giá đã được công bố tới sinh viên. Mở trang Kết quả hoặc Hồ sơ lưu trữ để đối chiếu.'
            : canPublishResult
              ? 'Mở trang Kết quả để xem bảng điểm tổng hợp từng sinh viên và bấm Công bố chính thức.'
              : 'Chuyển sang trang Kết quả để theo dõi tổng điểm và điều kiện công bố.'}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!paths.admin && isResultPublished && (
          <Link
            to={`/department/projects/${projectId}/archive-view`}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-4 py-2.5 text-sm font-semibold text-ink-soft transition-colors hover:border-primary/40 hover:text-primary"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">inventory</span>
            <span>Hồ sơ lưu trữ</span>
          </Link>
        )}
        <Link
          to={paths.result}
          className={
            showPublishCallout && !isResultPublished
              ? 'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-all hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
              : 'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-hairline bg-card px-4 py-2.5 text-sm font-semibold text-ink-soft transition-all hover:border-primary/40 hover:text-primary'
          }
        >
          {showPublishCallout && !isResultPublished && <span className="material-symbols-outlined text-[18px]" aria-hidden="true">publish</span>}
          <span>
            {isResultPublished
              ? 'Xem kết quả đã công bố'
              : canPublishResult
                ? 'Công bố kết quả'
                : showPublishCallout
                  ? 'Kiểm tra & Công bố kết quả'
                  : 'Xem kết quả'}
          </span>
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
        </Link>
      </div>
    </div>
  </WorkspacePage>
)
}
