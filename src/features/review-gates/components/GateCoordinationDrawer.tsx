import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { AcademicWorkflowContext } from '../../../app/context/academic-workflow-context'
import { Button } from '../../../components/ui/Button'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import type { BadgeTone } from '../../../components/ui/status-badge-tone'
import { useActionConfirmation } from '../../../components/ui/useActionConfirmation'
import { getProject } from '../../../services/api/projects.api'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  assignGatePanel,
  assignGateReviewer,
  getGateAssignments,
  getGateReviewerCandidates,
  getReviewGateOverrideCapability,
  getStudentReviewTimeline,
  overrideReviewGate,
  reopenReviewGate,
  revokeGateReviewer,
} from '../api/review-gates-api'
import type {
  GateAssignmentSummary,
  GateReviewerCandidate,
  ProjectReviewMatrixRow,
  StudentGateInstance,
} from '../types/review-gates.types'
import { gateStatusLabels } from '../utils/review-gate-labels'

interface GateCoordinationDrawerProps {
  project: ProjectReviewMatrixRow
  selectedGateCode?: string
  onSelectGateCode?: (gateCode: string) => void
  onChanged?: () => Promise<void> | void
}

const SESSION_ROLE_LABELS: Record<string, string> = {
  MEMBER: 'Ủy viên phản biện',
  CHAIR: 'Chủ tọa',
  SECRETARY: 'Thư ký',
}

const ASSIGNMENT_SCOPE_LABELS: Record<string, string> = {
  MAJOR_SPECIFIC: 'Theo chuyên ngành',
  COMMON: 'Phạm vi chung',
}

const REVIEW_STATUS_META: Record<string, { label: string; tone: BadgeTone }> = {
  PASSED: { label: 'Đã đạt', tone: 'success' },
  OVERRIDDEN_PASS: { label: 'Khoa chủ trì duyệt vượt', tone: 'success' },
  REVISION_REQUIRED: { label: 'Yêu cầu chỉnh sửa', tone: 'warning' },
  FAILED: { label: 'Không đạt', tone: 'danger' },
  PENDING_REVIEW: { label: 'Chờ phản biện', tone: 'neutral' },
  ACTIVE: { label: 'Đã phân công', tone: 'neutral' },
  ASSIGNED: { label: 'Đã phân công', tone: 'neutral' },
  IN_PROGRESS: { label: 'Đang thẩm định', tone: 'warning' },
  SUBMITTED: { label: 'Đã nộp nhận xét', tone: 'success' },
  PENDING: { label: 'Chưa quyết định', tone: 'neutral' },
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'PB'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function reviewStatusMeta(status?: string | null): { label: string; tone: BadgeTone } {
  if (!status) return { label: 'Chờ phản biện', tone: 'neutral' }
  return REVIEW_STATUS_META[status.toUpperCase()] ?? { label: status, tone: 'neutral' }
}

export function GateCoordinationDrawer({
  project,
  selectedGateCode: controlledGateCode,
  onSelectGateCode,
  onChanged,
}: GateCoordinationDrawerProps) {
  const academicContext = useContext(AcademicWorkflowContext)
  const actorDepartmentIds = useMemo(
    () => new Set((academicContext?.academic?.departments ?? []).map(d => d.id)),
    [academicContext?.academic?.departments],
  )
  const gateCodes = useMemo(
    () => Object.keys(project.gateStatuses).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [project.gateStatuses],
  )
  const openGateCodes = useMemo(
    () => gateCodes.filter(code => {
      const st = project.gateStatuses[code]
      return st !== 'PASSED' && st !== 'FAILED'
    }),
    [gateCodes, project.gateStatuses],
  )
  const [internalGateCode, setInternalGateCode] = useState<string>(gateCodes[0] || 'G1')
  const isControlled = controlledGateCode !== undefined
  const selectedGateCode = isControlled && controlledGateCode ? controlledGateCode : internalGateCode

  const handleChangeGateCode = (next: string) => {
    if (onSelectGateCode) onSelectGateCode(next)
    if (!isControlled) setInternalGateCode(next)
  }

  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const feedbackRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if ((notice || error) && typeof feedbackRef.current?.scrollIntoView === 'function') {
      feedbackRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [notice, error])

  const [assignments, setAssignments] = useState<GateAssignmentSummary[]>([])
  const [assignmentsByGate, setAssignmentsByGate] = useState<Record<string, GateAssignmentSummary[]>>({})
  const [candidates, setCandidates] = useState<GateReviewerCandidate[]>([])
  const [majors, setMajors] = useState<Array<{ majorId: number; majorName: string; departmentId?: number | null }>>([])
  const [selectedMajorId, setSelectedMajorId] = useState<string>('')
  const [selectedReviewerId, setSelectedReviewerId] = useState<string>('')
  const [sessionRole, setSessionRole] = useState<'MEMBER' | 'CHAIR' | 'SECRETARY'>('MEMBER')
  const [secondReviewerId, setSecondReviewerId] = useState<string | null>(null)
  const [secondSessionRole, setSecondSessionRole] = useState<'MEMBER' | 'CHAIR' | 'SECRETARY'>('MEMBER')
  const [applyToAllGates, setApplyToAllGates] = useState<boolean>(true)
  const [candidateSearch, setCandidateSearch] = useState('')
  const [showAssignFormWhenFull, setShowAssignFormWhenFull] = useState(false)

  const [revokingId, setRevokingId] = useState<number | null>(null)
  const [revokeReason, setRevokeReason] = useState('')
  const [revokeAcrossUnfinishedGates, setRevokeAcrossUnfinishedGates] = useState<boolean>(true)

  const [canOverrideGate, setCanOverrideGate] = useState(false)
  const [gateInstance, setGateInstance] = useState<StudentGateInstance | null>(null)
  const [overrideDecision, setOverrideDecision] = useState<'PASSED' | 'REVISION_REQUIRED' | 'FAILED'>('PASSED')
  const [overrideReason, setOverrideReason] = useState('')
  const [reopenReason, setReopenReason] = useState('')

  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
  const inRouter = useInRouterContext()
  const isNumericProject = /^\d+$/.test(project.projectId)

  useEffect(() => {
    if (isControlled) return
    setInternalGateCode(prev => (gateCodes.includes(prev) ? prev : gateCodes[0] || 'G1'))
  }, [isControlled, project.projectId, gateCodes])

  const loadGateData = useCallback(async () => {
    if (!isNumericProject || !selectedGateCode) return
    setLoading(true)
    setError(null)
    try {
      const codesToFetch = gateCodes.includes(selectedGateCode) ? gateCodes : [selectedGateCode, ...gateCodes]
      const [projDetail, cap, timeline, allGateAssignments] = await Promise.all([
        getProject(Number(project.projectId)).catch(() => null),
        getReviewGateOverrideCapability(project.projectId).catch(() => ({ canOverrideGate: false })),
        getStudentReviewTimeline(project.projectId).catch(() => null),
        Promise.all(
          codesToFetch.map(async code => [code, await getGateAssignments(project.projectId, code).catch(() => [])] as const),
        ),
      ])

      const projectMajors = projDetail?.majors?.map(m => ({
        majorId: m.majorId,
        majorName: m.majorName,
        departmentId: m.departmentId ?? null,
      })) ?? []
      setMajors(projectMajors)
      const deptMatchedMajor = actorDepartmentIds.size > 0
        ? projectMajors.find(m => m.departmentId != null && actorDepartmentIds.has(m.departmentId))
        : undefined
      const defaultMajor = (deptMatchedMajor ?? projectMajors[0])?.majorId
        ? String((deptMatchedMajor ?? projectMajors[0]).majorId)
        : ''
      setSelectedMajorId(prev => (prev && projectMajors.some(m => String(m.majorId) === prev) ? prev : defaultMajor))

      setCanOverrideGate(cap.canOverrideGate)
      const matchedGate = timeline?.gates.find(g => g.code === selectedGateCode) ?? null
      setGateInstance(matchedGate)
      const byGate: Record<string, GateAssignmentSummary[]> = {}
      for (const [code, list] of allGateAssignments) {
        byGate[code] = list
      }
      setAssignmentsByGate(byGate)
      setAssignments(byGate[selectedGateCode] ?? [])
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể tải dữ liệu điều phối Phiên đánh giá Chặng.'))
    } finally {
      setLoading(false)
    }
  }, [actorDepartmentIds, gateCodes, isNumericProject, project.projectId, selectedGateCode])

  useEffect(() => {
    setShowAssignFormWhenFull(false)
    setRevokingId(null)
    setRevokeReason('')
    setRevokeAcrossUnfinishedGates(true)
    void loadGateData()
  }, [loadGateData])

  useEffect(() => {
    if (!isNumericProject || !selectedGateCode) return
    let active = true
    const majorNum = project.mode === 'INTERDISCIPLINARY' && selectedMajorId ? Number(selectedMajorId) : undefined
    void getGateReviewerCandidates(project.projectId, selectedGateCode, {
      majorId: majorNum,
      search: candidateSearch.trim() || undefined,
      page: 1,
      pageSize: 30,
    })
      .then(res => {
        if (!active) return
        setCandidates(res.items)
        let resolvedFirst = ''
        setSelectedReviewerId(prev => {
          resolvedFirst = res.items.some(c => String(c.userId) === prev)
            ? prev
            : (res.items[0] ? String(res.items[0].userId) : '')
          return resolvedFirst
        })
        setSecondReviewerId(prev => {
          if (prev === '') return ''
          const first = resolvedFirst || (res.items[0] ? String(res.items[0].userId) : '')
          if (prev && prev !== first && res.items.some(c => String(c.userId) === prev)) return prev
          const fallbackSecond = res.items.find(c => String(c.userId) !== first)
          return fallbackSecond ? String(fallbackSecond.userId) : ''
        })
      })
      .catch(() => {
        if (active) setCandidates([])
      })
    return () => { active = false }
  }, [isNumericProject, project.mode, project.projectId, selectedGateCode, selectedMajorId, candidateSearch])

  async function handleAssign() {
    if (!selectedReviewerId) {
      setError('Vui lòng chọn phản biện hợp lệ trước khi phân công.')
      return
    }
    const reviewerIdNum = Number(selectedReviewerId)
    const selectedCandidate = candidates.find(c => c.userId === reviewerIdNum)
    const activeCount = assignments.filter(a => a.status !== 'REVOKED').length
    const canAssignTwo = project.mode === 'SINGLE_MAJOR' && activeCount === 0
    const secondIdNum = canAssignTwo && secondReviewerId ? Number(secondReviewerId) : null
    if (secondIdNum && secondIdNum === reviewerIdNum) {
      setError('Vui lòng chọn 2 giảng viên khác nhau cho Hội đồng Phản biện.')
      return
    }
    const effectiveApplyAll = applyToAllGates && openGateCodes.length > 1
    const wasAlreadyAssigned = assignments.some(a => a.status !== 'REVOKED' && a.reviewerId === reviewerIdNum)
    const majorNum = project.mode === 'INTERDISCIPLINARY' && selectedMajorId ? Number(selectedMajorId) : null
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (secondIdNum) {
        const secondCandidate = candidates.find(c => c.userId === secondIdNum)
        const result = await assignGatePanel(project.projectId, {
          reviewers: [
            { reviewerId: reviewerIdNum, scope: 'COMMON', majorId: null, studentId: null, sessionRole },
            { reviewerId: secondIdNum, scope: 'COMMON', majorId: null, studentId: null, sessionRole: secondSessionRole },
          ],
          gateCodes: effectiveApplyAll ? undefined : [selectedGateCode],
          applyToAllOpenGates: effectiveApplyAll,
        })
        const appliedLabel = result?.appliedGateCodes?.length
          ? result.appliedGateCodes.join(', ')
          : (effectiveApplyAll ? openGateCodes.join(', ') : selectedGateCode)
        const firstLabel = selectedCandidate?.fullName ?? 'Phản biện 1'
        const secondLabel = secondCandidate?.fullName ?? 'Phản biện 2'
        setNotice(`Đã phân công 2 phản biện (${firstLabel} và ${secondLabel}) cho các Chặng ${appliedLabel} thành công.`)
      } else {
        await assignGateReviewer({
          projectId: project.projectId,
          gateCode: selectedGateCode,
          reviewerId: reviewerIdNum,
          scope: majorNum ? 'MAJOR_SPECIFIC' : 'COMMON',
          majorId: majorNum,
          studentId: null,
          concurrencyToken: gateInstance?.concurrencyToken ?? null,
          sessionRole,
          applyToAllGates: effectiveApplyAll,
        })
        const reviewerLabel = selectedCandidate?.fullName ?? 'phản biện'
        if (effectiveApplyAll) {
          setNotice(
            wasAlreadyAssigned
              ? `Đã đồng bộ phân công của ${reviewerLabel} cho các Chặng ${openGateCodes.join(', ')}.`
              : `Đã phân công ${reviewerLabel} vào Hội đồng Phản biện cho các Chặng ${openGateCodes.join(', ')} thành công.`,
          )
        } else {
          setNotice(
            wasAlreadyAssigned
              ? `Đã cập nhật phân công của ${reviewerLabel} cho Chặng ${selectedGateCode}.`
              : `Đã phân công ${reviewerLabel} vào Hội đồng Phản biện Chặng ${selectedGateCode} thành công.`,
          )
        }
      }
      setCandidateSearch('')
      setShowAssignFormWhenFull(false)
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể phân công phản biện.'))
    } finally {
      setBusy(false)
    }
  }

  async function handleSyncCurrentPanelToAllGates() {
    const currentActive = assignments.filter(a => a.status !== 'REVOKED')
    if (currentActive.length === 0 || openGateCodes.length <= 1) return
    const syncable = project.mode === 'INTERDISCIPLINARY' && actorDepartmentIds.size > 0
      ? currentActive.filter(a => {
          const majorMeta = majors.find(m => m.majorId === a.majorId)
          return majorMeta?.departmentId == null || actorDepartmentIds.has(majorMeta.departmentId)
        })
      : currentActive
    if (syncable.length === 0) {
      setError('Không có phản biện thuộc thẩm quyền Khoa của bạn để đồng bộ.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await assignGatePanel(project.projectId, {
        reviewers: syncable.map(a => ({
          reviewerId: a.reviewerId,
          scope: a.scope,
          majorId: a.majorId ?? null,
          studentId: a.studentId ?? null,
          sessionRole: a.sessionRole,
        })),
        applyToAllOpenGates: true,
      })
      const appliedLabel = result?.appliedGateCodes?.length ? result.appliedGateCodes.join(', ') : openGateCodes.join(', ')
      setNotice(`Đã đồng bộ Hội đồng Phản biện sang toàn bộ các Chặng ${appliedLabel} thành công.`)
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể đồng bộ Hội đồng Phản biện sang các Chặng còn lại.'))
    } finally {
      setBusy(false)
    }
  }

  async function handleRevoke(item: GateAssignmentSummary) {
    if (revokeReason.trim().length < 5) {
      setError('Vui lòng nhập lý do thu hồi phân công (tối thiểu 5 ký tự).')
      return
    }
    const reviewerOpenGates = openGateCodes.filter(code =>
      (assignmentsByGate[code] ?? []).some(
        a => a.reviewerId === item.reviewerId && a.status !== 'REVOKED' && a.status !== 'DECIDED',
      ),
    )
    const shouldRevokeAll = revokeAcrossUnfinishedGates && reviewerOpenGates.length > 1
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await revokeGateReviewer(item.id, {
        concurrencyToken: item.concurrencyToken,
        reason: revokeReason.trim(),
        revokeAcrossUnfinishedGates: shouldRevokeAll,
      })
      setRevokingId(null)
      setRevokeReason('')
      setNotice(
        shouldRevokeAll
          ? `Đã thu hồi phân công của ${item.reviewerName} trên các Chặng ${reviewerOpenGates.join(', ')}.`
          : `Đã thu hồi phân công của ${item.reviewerName}.`,
      )
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể thu hồi phân công phản biện.'))
    } finally {
      setBusy(false)
    }
  }

  async function handleOverride() {
    if (overrideReason.trim().length < 20) {
      setError('Lý do hòa giải / duyệt vượt bắt buộc từ 20 ký tự trở lên.')
      return
    }
    if (!gateInstance?.concurrencyToken) {
      setError('Dữ liệu phiên bản Chặng chưa sẵn sàng. Vui lòng bấm Tải lại trước khi gửi.')
      return
    }
    const confirmed = await requestConfirmation({
      title: `Xác nhận quyết định Khoa chủ trì (${selectedGateCode} → ${gateStatusLabels[overrideDecision]})?`,
      description: `Thao tác này cập nhật trạng thái Chặng ${selectedGateCode} thành "${gateStatusLabels[overrideDecision]}" và được lưu vào nhật ký kiểm toán.`,
      confirmLabel: 'Xác nhận quyết định',
      danger: overrideDecision === 'FAILED',
    })
    if (confirmed === null) return

    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await overrideReviewGate(project.projectId, selectedGateCode, {
        decision: overrideDecision,
        reason: overrideReason.trim(),
        concurrencyToken: gateInstance.concurrencyToken,
      })
      setOverrideReason('')
      setNotice(`Đã áp dụng quyết định của Khoa chủ trì cho Chặng ${selectedGateCode} (${gateStatusLabels[overrideDecision]}).`)
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        setError('Dữ liệu Chặng vừa được người khác cập nhật (409). Lý do của bạn vẫn được giữ nguyên — hãy bấm Tải lại trước khi gửi.')
      } else {
        setError(humanizeHttpError(err, 'Không thể áp dụng quyết định của Khoa chủ trì.'))
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleReopen() {
    if (reopenReason.trim().length < 20) {
      setError('Lý do mở lại Chặng đã khóa bắt buộc từ 20 ký tự trở lên.')
      return
    }
    if (!gateInstance?.concurrencyToken) {
      setError('Dữ liệu phiên bản Chặng chưa sẵn sàng. Vui lòng bấm Tải lại trước khi gửi.')
      return
    }
    const confirmed = await requestConfirmation({
      title: `Mở lại Chặng ${selectedGateCode} đã khóa?`,
      description: 'Chặng sẽ chuyển về trạng thái Cần chỉnh sửa để nhóm nộp vòng mới; thao tác được lưu vào nhật ký kiểm toán.',
      confirmLabel: 'Xác nhận mở lại Chặng',
      danger: true,
    })
    if (confirmed === null) return

    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await reopenReviewGate(project.projectId, selectedGateCode, {
        reason: reopenReason.trim(),
        concurrencyToken: gateInstance.concurrencyToken,
      })
      setReopenReason('')
      setNotice(`Đã mở lại Chặng ${selectedGateCode} về trạng thái Cần chỉnh sửa.`)
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể mở lại Phiên đánh giá Chặng.'))
    } finally {
      setBusy(false)
    }
  }

  if (!isNumericProject) {
    return null
  }

  const activeAssignments = assignments.filter(a => a.status !== 'REVOKED')
  const assignedReviewerIds = new Set(activeAssignments.map(a => a.reviewerId))
  const selectedCandidate = candidates.find(c => String(c.userId) === selectedReviewerId) ?? null
  const isSelectedCandidateAlreadyAssigned = Boolean(
    selectedCandidate && assignedReviewerIds.has(selectedCandidate.userId),
  )
  const gateStatus = gateInstance?.status ?? project.gateStatuses[selectedGateCode]
  const isGateLocked = gateStatus === 'PASSED' || gateStatus === 'FAILED'
  const isPanelFull = activeAssignments.length >= 2
  const canAssignTwoAtOnce = project.mode === 'SINGLE_MAJOR' && activeAssignments.length === 0
  const secondSlotCandidates = candidates.filter(c => String(c.userId) !== selectedReviewerId)
  const effectiveApplyAll = applyToAllGates && openGateCodes.length > 1
  const openGateRangeLabel = openGateCodes.length > 1
    ? `${openGateCodes[0]}–${openGateCodes[openGateCodes.length - 1]}`
    : selectedGateCode
  const hasUnsyncedOpenGates = openGateCodes.length > 1 && activeAssignments.some(item => {
    const canManageItem = project.mode !== 'INTERDISCIPLINARY'
      || actorDepartmentIds.size === 0
      || (() => {
        const majorMeta = majors.find(m => m.majorId === item.majorId)
        return majorMeta?.departmentId == null || actorDepartmentIds.has(majorMeta.departmentId)
      })()
    if (!canManageItem) return false
    return openGateCodes.some(
      code => !(assignmentsByGate[code] ?? []).some(a => a.reviewerId === item.reviewerId && a.status !== 'REVOKED'),
    )
  })
  const assignButtonLabel = canAssignTwoAtOnce && secondReviewerId
    ? (effectiveApplyAll ? `Phân công 2 phản biện (${openGateRangeLabel})` : `Phân công 2 phản biện (${selectedGateCode})`)
    : (effectiveApplyAll ? `Gán phản biện (${openGateRangeLabel})` : 'Gán phản biện')
  const currentRound = gateInstance?.latestRoundNumber ?? 1

  return (
    <div className="space-y-4 border-t border-hairline pt-4">
      {confirmationDialog}

      {/* Coordination Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-canvas px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {inRouter && (
            <Link
              to={`/department/projects/${project.projectId}/governance`}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-hairline bg-card px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary-subtle"
            >
              Mở hồ sơ đồ án
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">arrow_forward</span>
            </Link>
          )}
          {!isControlled ? (
            <>
              <label htmlFor="coord-gate-select" className="text-xs font-bold text-ink">
                Điều phối Chặng:
              </label>
              <select
                id="coord-gate-select"
                value={selectedGateCode}
                onChange={e => handleChangeGateCode(e.target.value)}
                className="min-h-9 rounded-lg border border-hairline bg-card px-2.5 py-1 text-xs font-semibold text-ink"
              >
                {gateCodes.map(code => (
                  <option key={code} value={code}>
                    {code} ({gateStatusLabels[project.gateStatuses[code]] ?? project.gateStatuses[code]})
                  </option>
                ))}
              </select>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">tune</span>
              <span className="text-xs font-bold text-ink">Điều phối Chặng {selectedGateCode}</span>
              <span className="text-xs text-ink-muted">·</span>
              <span className="text-xs font-semibold text-ink-soft">
                {gateStatusLabels[gateStatus] ?? gateStatus}
              </span>
              <span className="rounded-full border border-hairline bg-card px-2 py-0.5 text-xs font-semibold text-ink-muted">
                Vòng {currentRound}
              </span>
            </div>
          )}
        </div>
        <Button size="sm" variant="secondary" disabled={loading || busy} onClick={() => void loadGateData()}>
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">refresh</span>
          {loading ? 'Đang tải…' : 'Tải lại'}
        </Button>
      </div>

      <div ref={feedbackRef}>
        {notice && (
          <div role="status" className="flex items-start justify-between gap-2 rounded-xl border border-status-success-border bg-status-success-bg p-3 text-xs font-semibold text-status-success-text">
            <span className="flex items-start gap-2">
              <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">check_circle</span>
              <span>{notice}</span>
            </span>
            <button type="button" aria-label="Đóng thông báo điều phối" onClick={() => setNotice(null)} className="shrink-0 opacity-75 hover:opacity-100">
              ✕
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="flex items-start justify-between gap-2 rounded-xl border border-status-error-border bg-status-error-bg p-3 text-xs font-semibold text-status-error-text">
            <span className="flex items-start gap-2">
              <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">error</span>
              <span>{error}</span>
            </span>
            <button type="button" aria-label="Đóng lỗi điều phối" onClick={() => setError(null)} className="shrink-0 opacity-75 hover:opacity-100">
              ✕
            </button>
          </div>
        )}
      </div>

      {/* Block 1: Reviewer Assignment & Revocation */}
      <section className="rounded-xl border border-hairline bg-card p-4 shadow-2xs space-y-3.5" aria-label="Phân công và thu hồi phản biện">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary">
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">groups</span>
            </span>
            <div>
              <h4 className="text-sm font-bold text-ink">1. Hội đồng Phản biện ({selectedGateCode})</h4>
              <p className="mt-0.5 text-xs text-ink-muted">
                {project.mode === 'INTERDISCIPLINARY'
                  ? 'Liên ngành: tối đa 1 phản biện/chuyên ngành (2 phản biện cố định suốt G1–G3).'
                  : 'Đơn ngành: tối đa 2 phản biện cùng ngành/khoa (tự động lọc xung đột lợi ích).'}
              </p>
            </div>
          </div>
          <StatusBadge tone={isPanelFull ? 'success' : 'warning'} label={`${activeAssignments.length}/2 phản biện`} />
        </div>

        {gateStatus === 'LOCKED' && (
          <div className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs font-medium text-status-warning-text">
            Chặng {selectedGateCode} chưa mở do Chặng trước chưa đạt. Bạn vẫn có thể phân công trước Hội đồng Phản biện cố định cho cả 3 Chặng ({openGateCodes.join(', ')}); Phản biện chỉ được chấm sau khi Chặng mở và nhóm gửi hồ sơ.
          </div>
        )}
        {gateStatus === 'PLANNED' && (
          <div className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
            Nhóm sinh viên chưa bấm <strong>Gửi hồ sơ thẩm định</strong> (chưa đóng băng gói hồ sơ). Bạn có thể phân công trước hội đồng cố định cho cả 3 Chặng, nhưng Phản biện chỉ được chấm sau khi nhóm nộp hồ sơ Chặng.
          </div>
        )}

        {activeAssignments.length > 0 ? (
          <ul className="space-y-2">
            {activeAssignments.map(item => {
              const statusMeta = reviewStatusMeta(item.latestDecision ?? item.status)
              const roleLabel = SESSION_ROLE_LABELS[item.sessionRole] ?? item.sessionRole
              const scopeLabel = item.majorName || ASSIGNMENT_SCOPE_LABELS[item.scope] || item.scope
              const reviewerOpenGates = openGateCodes.filter(code =>
                (assignmentsByGate[code] ?? []).some(
                  a => a.reviewerId === item.reviewerId && a.status !== 'REVOKED' && a.status !== 'DECIDED',
                ),
              )
              return (
                <li key={item.id} className="rounded-xl border border-hairline bg-canvas p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-xs font-bold text-primary">
                        {initialsOf(item.reviewerName)}
                      </span>
                      <div className="min-w-0">
                        <strong className="block truncate text-xs font-bold text-ink">{item.reviewerName}</strong>
                        <span className="block text-xs text-ink-muted">
                          {scopeLabel} · {roleLabel}
                        </span>
                        {gateCodes.length > 1 && (
                          <div className="mt-1 flex flex-wrap items-center gap-1" aria-label={`Phủ Chặng của ${item.reviewerName}`}>
                            {gateCodes.map(code => {
                              const assignedOnCode = (assignmentsByGate[code] ?? []).some(
                                a => a.reviewerId === item.reviewerId && a.status !== 'REVOKED',
                              )
                              return (
                                <span
                                  key={code}
                                  className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold border ${
                                    assignedOnCode
                                      ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                                      : 'border-hairline bg-card text-ink-muted'
                                  }`}
                                >
                                  {code}{assignedOnCode ? ' ✓' : ''}
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge tone={statusMeta.tone} label={statusMeta.label} />
                      {item.status !== 'DECIDED' && item.status !== 'REVOKED' && !isGateLocked && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRevokingId(revokingId === item.id ? null : item.id)
                            setRevokeReason('')
                            setRevokeAcrossUnfinishedGates(true)
                          }}
                          className="min-h-8 rounded-lg border border-status-error-border bg-card px-2.5 py-1 text-xs font-semibold text-status-error-text transition-colors hover:bg-status-error-bg disabled:opacity-50"
                        >
                          {revokingId === item.id ? 'Đóng' : 'Thu hồi'}
                        </button>
                      )}
                    </div>
                  </div>
                  {item.reviewerNotes && (
                    <p className="rounded-lg border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink-soft">
                      <strong className="text-ink">Nhận xét phản biện:</strong> {item.reviewerNotes}
                    </p>
                  )}
                  {revokingId === item.id && (
                    <div className="space-y-2 border-t border-hairline pt-2.5">
                      {reviewerOpenGates.length > 1 && (
                        <label className="flex items-center gap-2 text-xs text-ink-soft cursor-pointer">
                          <input
                            type="checkbox"
                            checked={revokeAcrossUnfinishedGates}
                            onChange={e => setRevokeAcrossUnfinishedGates(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-line-strong text-primary"
                          />
                          <span>
                            Thu hồi đồng thời trên các Chặng chưa chấm (<strong>{reviewerOpenGates.join(', ')}</strong>)
                          </span>
                        </label>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label={`Lý do thu hồi ${item.reviewerName}`}
                          value={revokeReason}
                          onChange={e => setRevokeReason(e.target.value)}
                          placeholder="Nhập lý do thu hồi phân công (tối thiểu 5 ký tự)..."
                          className="min-h-9 flex-1 rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                        />
                        <Button size="sm" variant="danger" disabled={busy} onClick={() => void handleRevoke(item)}>
                          Xác nhận thu hồi
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="rounded-xl border border-dashed border-line-strong bg-canvas px-3.5 py-3 text-xs text-ink-muted">
            Chưa có phản biện nào được phân công cho Chặng {selectedGateCode}. Chọn ứng viên bên dưới để phân công 1 lần cho cả {openGateCodes.length > 1 ? `${openGateCodes.length} Chặng (${openGateCodes.join(', ')})` : `Chặng ${selectedGateCode}`}.
          </div>
        )}

        {hasUnsyncedOpenGates && !isGateLocked && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary-subtle/50 px-3 py-2 text-xs text-ink">
            <span>
              Hội đồng hiện tại chưa được đồng bộ hết sang các Chặng <strong>{openGateCodes.join(', ')}</strong>.
            </span>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleSyncCurrentPanelToAllGates()}>
              Đồng bộ cho cả {openGateRangeLabel}
            </Button>
          </div>
        )}

        {isGateLocked ? (
          <div className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink-muted">
            Chặng {selectedGateCode} đã kết thúc ({gateStatusLabels[gateStatus] ?? gateStatus}). Không thể phân công thêm hoặc thu hồi phản biện trừ khi Khoa chủ trì mở lại Chặng.
          </div>
        ) : isPanelFull && !showAssignFormWhenFull ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">
            <span className="font-medium">
              Đã đủ 2/2 phản biện cho Chặng {selectedGateCode}. Thu hồi một phản biện ở trên nếu cần thay đổi.
            </span>
            <button
              type="button"
              onClick={() => setShowAssignFormWhenFull(true)}
              className="font-bold underline hover:opacity-80"
            >
              Mở biểu mẫu gán bổ sung
            </button>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink">
                {canAssignTwoAtOnce
                  ? 'Phân công Hội đồng Phản biện (1 lần cho cả 3 Chặng)'
                  : 'Phân công thêm phản biện'}
              </span>
              {isPanelFull && (
                <button
                  type="button"
                  onClick={() => setShowAssignFormWhenFull(false)}
                  className="text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Thu gọn
                </button>
              )}
            </div>
            {openGateCodes.length > 1 && (
              <label className="flex items-start gap-2 rounded-lg border border-primary/20 bg-primary-subtle/40 px-3 py-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Áp dụng đồng thời cho tất cả các Chặng 1–3 chưa kết thúc"
                  checked={applyToAllGates}
                  onChange={e => setApplyToAllGates(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-line-strong text-primary"
                />
                <span>
                  <strong>Áp dụng 1 lần cho cả {openGateCodes.length} Chặng ({openGateCodes.join(', ')})</strong>
                  <span className="block text-ink-muted">
                    Gán cố định Hội đồng Phản biện cho các Chặng chưa kết thúc (kể cả Chặng chưa mở); bỏ chọn nếu chỉ muốn gán riêng Chặng {selectedGateCode}.
                  </span>
                </span>
              </label>
            )}
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-soft">Tìm ứng viên phản biện</span>
              <input
                type="text"
                value={candidateSearch}
                onChange={e => setCandidateSearch(e.target.value)}
                placeholder="Tìm theo họ tên hoặc email giảng viên (đã tự động lọc xung đột)..."
                className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
              />
            </label>
            {canAssignTwoAtOnce ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_170px]">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-ink-soft">Phản biện 1 (bắt buộc)</span>
                    <select
                      aria-label="Ứng viên phản biện 1"
                      value={selectedReviewerId}
                      onChange={e => {
                        const nextFirst = e.target.value
                        setSelectedReviewerId(nextFirst)
                        if (secondReviewerId && secondReviewerId === nextFirst) {
                          const alt = candidates.find(c => String(c.userId) !== nextFirst)
                          setSecondReviewerId(alt ? String(alt.userId) : '')
                        }
                      }}
                      className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                    >
                      {candidates.length === 0 ? (
                        <option value="">Không có ứng viên phù hợp (hoặc bị loại do xung đột lợi ích)</option>
                      ) : (
                        candidates.map(c => (
                          <option key={c.userId} value={String(c.userId)}>
                            {c.fullName} ({c.email}){c.isOnFixedProjectPanel ? ' ★ Hội đồng cố định' : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-ink-soft">Vai trò phiên 1</span>
                    <select
                      aria-label="Vai trò phiên phản biện 1"
                      value={sessionRole}
                      onChange={e => setSessionRole(e.target.value as 'MEMBER' | 'CHAIR' | 'SECRETARY')}
                      className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                    >
                      <option value="MEMBER">Ủy viên phản biện</option>
                      <option value="CHAIR">Chủ tọa</option>
                      <option value="SECRETARY">Thư ký</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_170px]">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-ink-soft">Phản biện 2 (gán cùng lúc)</span>
                    <select
                      aria-label="Ứng viên phản biện 2"
                      value={secondReviewerId ?? ''}
                      onChange={e => setSecondReviewerId(e.target.value)}
                      className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                    >
                      <option value="">— Chỉ phân công 1 phản biện trước —</option>
                      {secondSlotCandidates.map(c => (
                        <option key={c.userId} value={String(c.userId)}>
                          {c.fullName} ({c.email}){c.isOnFixedProjectPanel ? ' ★ Hội đồng cố định' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-ink-soft">Vai trò phiên 2</span>
                    <select
                      aria-label="Vai trò phiên phản biện 2"
                      value={secondSessionRole}
                      disabled={!secondReviewerId}
                      onChange={e => setSecondSessionRole(e.target.value as 'MEMBER' | 'CHAIR' | 'SECRETARY')}
                      className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink disabled:opacity-50"
                    >
                      <option value="MEMBER">Ủy viên phản biện</option>
                      <option value="CHAIR">Chủ tọa</option>
                      <option value="SECRETARY">Thư ký</option>
                    </select>
                  </label>
                </div>
                <div className="flex justify-end">
                  <Button size="sm" disabled={busy || !selectedReviewerId} onClick={() => void handleAssign()}>
                    {assignButtonLabel}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {project.mode === 'INTERDISCIPLINARY' && majors.length > 0 && (
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-ink-soft">Chuyên ngành phản biện</span>
                      <select
                        value={selectedMajorId}
                        onChange={e => setSelectedMajorId(e.target.value)}
                        className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                      >
                        {majors.map(m => {
                          const isOtherDept = actorDepartmentIds.size > 0 && m.departmentId != null && !actorDepartmentIds.has(m.departmentId)
                          return (
                            <option key={m.majorId} value={String(m.majorId)}>
                              {m.majorName}{isOtherDept ? ' (Khoa phối hợp)' : ''}
                            </option>
                          )
                        })}
                      </select>
                    </label>
                  )}
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-ink-soft">Vai trò trong phiên</span>
                    <select
                      value={sessionRole}
                      onChange={e => setSessionRole(e.target.value as 'MEMBER' | 'CHAIR' | 'SECRETARY')}
                      className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                    >
                      <option value="MEMBER">Ủy viên phản biện</option>
                      <option value="CHAIR">Chủ tọa</option>
                      <option value="SECRETARY">Thư ký</option>
                    </select>
                  </label>
                </div>
                {isSelectedCandidateAlreadyAssigned && selectedCandidate && (
                  <div className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
                    <strong>{selectedCandidate.fullName}</strong> đã có trong Hội đồng Phản biện Chặng {selectedGateCode}. Nếu muốn phân công phản biện thứ hai, hãy chọn chuyên ngành khác hoặc giảng viên khác.
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Ứng viên phản biện hợp lệ"
                    value={selectedReviewerId}
                    onChange={e => setSelectedReviewerId(e.target.value)}
                    className="min-h-9 flex-1 rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                  >
                    {candidates.length === 0 ? (
                      <option value="">Không có ứng viên phù hợp (hoặc bị loại do xung đột lợi ích)</option>
                    ) : (
                      candidates.map(c => (
                        <option key={c.userId} value={String(c.userId)}>
                          {c.fullName} ({c.email}){c.isOnFixedProjectPanel ? ' ★ Hội đồng cố định' : ''}{assignedReviewerIds.has(c.userId) ? ' · Đã gán Chặng này' : ''}
                        </option>
                      ))
                    )}
                  </select>
                  <Button size="sm" disabled={busy || !selectedReviewerId} onClick={() => void handleAssign()}>
                    {assignButtonLabel}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Block 2: Lead Override / FAILED / Reopen (Lead Department ONLY) */}
      {canOverrideGate && (
        <section className="rounded-xl border border-primary/30 bg-card p-4 shadow-2xs space-y-3.5" aria-label="Hòa giải và mở lại Chặng dành cho Khoa chủ trì">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary">
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">gavel</span>
            </span>
            <div>
              <h4 className="text-sm font-bold text-primary">2. Hòa giải / Duyệt vượt / Mở lại Chặng (Khoa Chủ trì)</h4>
              <p className="mt-0.5 text-xs text-ink-soft">
                Chỉ hiển thị cho Khoa Chủ trì. Bắt buộc nhập lý do tối thiểu 20 ký tự và tự động lưu nhật ký kiểm toán.
              </p>
            </div>
          </div>

          {!isGateLocked ? (
            <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-soft">Kết luận của Khoa Chủ trì</span>
                <select
                  aria-label="Kết luận của Khoa Chủ trì"
                  value={overrideDecision}
                  onChange={e => setOverrideDecision(e.target.value as 'PASSED' | 'REVISION_REQUIRED' | 'FAILED')}
                  className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                >
                  <option value="PASSED">Thông qua Chặng (Đạt)</option>
                  <option value="REVISION_REQUIRED">Yêu cầu chỉnh sửa và nộp lại</option>
                  <option value="FAILED">Đánh không đạt Chặng</option>
                </select>
              </label>
              <label className="block space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-soft">Lý do hòa giải / duyệt vượt (tối thiểu 20 ký tự)</span>
                  <span className={`text-xs font-semibold tabular-nums ${overrideReason.trim().length >= 20 ? 'text-status-success-text' : 'text-ink-muted'}`}>
                    {overrideReason.trim().length}/20 ký tự
                  </span>
                </div>
                <textarea
                  rows={2}
                  aria-label="Lý do hòa giải / duyệt vượt"
                  value={overrideReason}
                  onChange={e => setOverrideReason(e.target.value)}
                  placeholder="Nêu rõ căn cứ biên bản hòa giải hoặc lý do học vụ..."
                  className="w-full rounded-lg border border-line-strong bg-card px-2.5 py-2 text-xs text-ink"
                />
              </label>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant={overrideDecision === 'FAILED' ? 'danger' : 'primary'}
                  disabled={busy || overrideReason.trim().length < 20}
                  onClick={() => void handleOverride()}
                >
                  Áp dụng quyết định Khoa chủ trì
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-3">
              <p className="text-xs font-semibold text-ink">
                Chặng {selectedGateCode} đang bị khóa ({gateStatusLabels[gateStatus]}). Để cho nhóm nộp lại vòng sửa, Khoa Chủ trì có thể mở lại Chặng có kiểm toán:
              </p>
              <label className="block space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-soft">Lý do mở lại Chặng (tối thiểu 20 ký tự)</span>
                  <span className={`text-xs font-semibold tabular-nums ${reopenReason.trim().length >= 20 ? 'text-status-success-text' : 'text-ink-muted'}`}>
                    {reopenReason.trim().length}/20 ký tự
                  </span>
                </div>
                <textarea
                  rows={2}
                  aria-label="Lý do mở lại Chặng"
                  value={reopenReason}
                  onChange={e => setReopenReason(e.target.value)}
                  placeholder="Nêu rõ lý do học vụ cần mở lại Chặng đã khóa..."
                  className="w-full rounded-lg border border-line-strong bg-card px-2.5 py-2 text-xs text-ink"
                />
              </label>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy || reopenReason.trim().length < 20}
                  onClick={() => void handleReopen()}
                >
                  Mở lại Chặng
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
