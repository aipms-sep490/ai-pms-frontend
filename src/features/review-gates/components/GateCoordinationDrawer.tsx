import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import type { BadgeTone } from '../../../components/ui/status-badge-tone'
import { useActionConfirmation } from '../../../components/ui/useActionConfirmation'
import { getProject } from '../../../services/api/projects.api'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  assignGateReviewer,
  getGateAssignments,
  getGateReviewerCandidates,
  getGateRoundScopeConsensus,
  getReviewGateOverrideCapability,
  getStudentReviewTimeline,
  overrideReviewGate,
  recordGateRoundScopeDecision,
  reopenReviewGate,
  revokeGateReviewer,
} from '../api/review-gates-api'
import type {
  GateAssignmentSummary,
  GateReviewerCandidate,
  GateRoundConsensus,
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

interface ConsensusScopeOption {
  value: string
  normalizedKey: string
  label: string
  decision: string
  notes: string | null
  concurrencyToken: string | null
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

function normalizeScopeKey(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.toUpperCase().startsWith('MAJOR:')) {
    return trimmed.slice('MAJOR:'.length).trim()
  }
  return trimmed.toUpperCase() === 'COMMON' ? 'COMMON' : trimmed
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
  const gateCodes = useMemo(() => Object.keys(project.gateStatuses), [project.gateStatuses])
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
  const [candidates, setCandidates] = useState<GateReviewerCandidate[]>([])
  const [majors, setMajors] = useState<Array<{ majorId: number; majorName: string }>>([])
  const [selectedMajorId, setSelectedMajorId] = useState<string>('')
  const [selectedReviewerId, setSelectedReviewerId] = useState<string>('')
  const [sessionRole, setSessionRole] = useState<'MEMBER' | 'CHAIR' | 'SECRETARY'>('MEMBER')
  const [candidateSearch, setCandidateSearch] = useState('')
  const [showAssignFormWhenFull, setShowAssignFormWhenFull] = useState(false)

  const [revokingId, setRevokingId] = useState<number | null>(null)
  const [revokeReason, setRevokeReason] = useState('')

  const [consensus, setConsensus] = useState<GateRoundConsensus | null>(null)
  const [scopeChoice, setScopeChoice] = useState('')
  const [scopeDecision, setScopeDecision] = useState<'REVISION_REQUIRED' | 'PASSED'>('REVISION_REQUIRED')
  const [scopeNotes, setScopeNotes] = useState('')
  const [showConsensusFormWhenPassed, setShowConsensusFormWhenPassed] = useState(false)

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
      const [projDetail, cap, timeline, assignList] = await Promise.all([
        getProject(Number(project.projectId)).catch(() => null),
        getReviewGateOverrideCapability(project.projectId).catch(() => ({ canOverrideGate: false })),
        getStudentReviewTimeline(project.projectId).catch(() => null),
        getGateAssignments(project.projectId, selectedGateCode).catch(() => []),
      ])

      const projectMajors = projDetail?.majors?.map(m => ({ majorId: m.majorId, majorName: m.majorName })) ?? []
      setMajors(projectMajors)
      const defaultMajor = projectMajors[0]?.majorId ? String(projectMajors[0].majorId) : ''
      setSelectedMajorId(prev => (prev && projectMajors.some(m => String(m.majorId) === prev) ? prev : defaultMajor))

      setCanOverrideGate(cap.canOverrideGate)
      const matchedGate = timeline?.gates.find(g => g.code === selectedGateCode) ?? null
      setGateInstance(matchedGate)
      setAssignments(assignList)

      if (project.mode === 'INTERDISCIPLINARY') {
        const roundConsensus = await getGateRoundScopeConsensus(project.projectId, selectedGateCode).catch(() => null)
        setConsensus(roundConsensus)
      } else {
        setConsensus(null)
      }
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể tải dữ liệu điều phối cổng thẩm định.'))
    } finally {
      setLoading(false)
    }
  }, [isNumericProject, project.mode, project.projectId, selectedGateCode])

  useEffect(() => {
    setShowAssignFormWhenFull(false)
    setShowConsensusFormWhenPassed(false)
    setRevokingId(null)
    setRevokeReason('')
    void loadGateData()
  }, [loadGateData])

  // Build deterministic list of ALL participating scopes for POL-02 consensus (fixes empty dropdown when decisions = [])
  const consensusScopeOptions = useMemo<ConsensusScopeOption[]>(() => {
    const decisionByKey = new Map<string, GateRoundConsensus['decisions'][number]>()
    for (const d of consensus?.decisions ?? []) {
      decisionByKey.set(normalizeScopeKey(d.scope), d)
    }

    const result: ConsensusScopeOption[] = []
    const seenKeys = new Set<string>()

    for (const m of majors) {
      const key = String(m.majorId)
      seenKeys.add(key)
      const matched = decisionByKey.get(key)
      result.push({
        value: matched ? matched.scope : key,
        normalizedKey: key,
        label: m.majorName,
        decision: matched?.decision ?? 'PENDING',
        notes: matched?.notes ?? null,
        concurrencyToken: matched?.concurrencyToken ?? null,
      })
    }

    for (const d of consensus?.decisions ?? []) {
      const key = normalizeScopeKey(d.scope)
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      result.push({
        value: d.scope,
        normalizedKey: key,
        label: key === 'COMMON' ? 'Phạm vi chung (Liên ngành)' : d.scope,
        decision: d.decision,
        notes: d.notes ?? null,
        concurrencyToken: d.concurrencyToken ?? null,
      })
    }

    return result
  }, [consensus, majors])

  useEffect(() => {
    if (consensusScopeOptions.length === 0) {
      setScopeChoice('')
      return
    }
    setScopeChoice(prev => {
      if (prev && consensusScopeOptions.some(opt => opt.value === prev)) return prev
      const pendingOpt = consensusScopeOptions.find(opt => opt.decision === 'PENDING')
      return pendingOpt?.value ?? consensusScopeOptions[0].value
    })
  }, [consensusScopeOptions])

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
        setSelectedReviewerId(prev =>
          res.items.some(c => String(c.userId) === prev) ? prev : (res.items[0] ? String(res.items[0].userId) : ''),
        )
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
    const wasAlreadyAssigned = assignments.some(a => a.status !== 'REVOKED' && a.reviewerId === reviewerIdNum)
    const majorNum = project.mode === 'INTERDISCIPLINARY' && selectedMajorId ? Number(selectedMajorId) : null
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await assignGateReviewer({
        projectId: project.projectId,
        gateCode: selectedGateCode,
        reviewerId: reviewerIdNum,
        scope: majorNum ? 'MAJOR_SPECIFIC' : 'COMMON',
        majorId: majorNum,
        studentId: null,
        concurrencyToken: gateInstance?.concurrencyToken ?? null,
        sessionRole,
      })
      const reviewerLabel = selectedCandidate?.fullName ?? 'phản biện'
      setNotice(
        wasAlreadyAssigned
          ? `Đã cập nhật phân công của ${reviewerLabel} cho cổng ${selectedGateCode}.`
          : `Đã phân công ${reviewerLabel} vào Hội đồng Phản biện cổng ${selectedGateCode} thành công.`,
      )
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

  async function handleRevoke(item: GateAssignmentSummary) {
    if (revokeReason.trim().length < 5) {
      setError('Vui lòng nhập lý do thu hồi phân công (tối thiểu 5 ký tự).')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await revokeGateReviewer(item.id, {
        concurrencyToken: item.concurrencyToken,
        reason: revokeReason.trim(),
      })
      setRevokingId(null)
      setRevokeReason('')
      setNotice(`Đã thu hồi phân công của ${item.reviewerName}.`)
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể thu hồi phân công phản biện.'))
    } finally {
      setBusy(false)
    }
  }

  async function handleRecordScopeDecision() {
    if (!scopeChoice) {
      setError('Vui lòng chọn phạm vi chuyên ngành.')
      return
    }
    if (scopeDecision === 'REVISION_REQUIRED' && scopeNotes.trim().length < 5) {
      setError('Vui lòng nhập nhận xét yêu cầu chỉnh sửa (tối thiểu 5 ký tự) cho phạm vi chuyên ngành.')
      return
    }
    const selectedOption = consensusScopeOptions.find(opt => opt.value === scopeChoice)
    const roundNumber = consensus?.roundNumber ?? gateInstance?.latestRoundNumber ?? 1
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const updated = await recordGateRoundScopeDecision(project.projectId, selectedGateCode, {
        scope: scopeChoice,
        roundNumber,
        decision: scopeDecision,
        notes: scopeNotes.trim() || null,
        concurrencyToken: selectedOption?.concurrencyToken ?? null,
      })
      setConsensus(updated)
      setScopeNotes('')
      setNotice('Đã ghi nhận quyết định chuyên môn của Khoa cho vòng hiện tại.')
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể ghi nhận quyết định vòng chuyên ngành.'))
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
      setError('Dữ liệu phiên bản cổng chưa sẵn sàng. Vui lòng bấm Tải lại trước khi gửi.')
      return
    }
    const confirmed = await requestConfirmation({
      title: `Xác nhận Lead Override (${selectedGateCode} → ${gateStatusLabels[overrideDecision]})?`,
      description: `Thao tác này ghi đè trạng thái cổng ${selectedGateCode} thành "${gateStatusLabels[overrideDecision]}" và được lưu vào nhật ký kiểm toán.`,
      confirmLabel: 'Xác nhận Override',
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
      setNotice(`Đã thực hiện Lead Override cho cổng ${selectedGateCode} (${gateStatusLabels[overrideDecision]}).`)
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        setError('Dữ liệu cổng vừa được người khác cập nhật (409). Lý do của bạn vẫn được giữ nguyên — hãy bấm Tải lại trước khi gửi.')
      } else {
        setError(humanizeHttpError(err, 'Không thể thực hiện Lead Override.'))
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleReopen() {
    if (reopenReason.trim().length < 20) {
      setError('Lý do mở lại cổng đã khóa bắt buộc từ 20 ký tự trở lên.')
      return
    }
    if (!gateInstance?.concurrencyToken) {
      setError('Dữ liệu phiên bản cổng chưa sẵn sàng. Vui lòng bấm Tải lại trước khi gửi.')
      return
    }
    const confirmed = await requestConfirmation({
      title: `Mở lại cổng ${selectedGateCode} đã khóa?`,
      description: 'Cổng sẽ chuyển về trạng thái Cần chỉnh sửa để nhóm nộp vòng mới; thao tác được lưu vào nhật ký kiểm toán.',
      confirmLabel: 'Xác nhận mở lại cổng',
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
      setNotice(`Đã mở lại cổng ${selectedGateCode} về trạng thái Cần chỉnh sửa.`)
      await loadGateData()
      await onChanged?.()
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể mở lại cổng thẩm định.'))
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
  const passedReviewersCount = activeAssignments.filter(a => a.latestDecision === 'PASSED').length
  const currentRound = consensus?.roundNumber ?? gateInstance?.latestRoundNumber ?? 1
  const passedScopesCount = consensusScopeOptions.filter(
    o => o.decision === 'PASSED' || o.decision === 'OVERRIDDEN_PASS',
  ).length
  const revisionScopesCount = consensusScopeOptions.filter(o => o.decision === 'REVISION_REQUIRED').length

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
                Điều phối cổng:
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
              <span className="text-xs font-bold text-ink">Điều phối cổng {selectedGateCode}</span>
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
            Cổng {selectedGateCode} chưa mở do cổng trước chưa đạt. Chưa thể phân công hoặc mở chấm cổng này.
          </div>
        )}
        {gateStatus === 'PLANNED' && (
          <div className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
            Nhóm sinh viên chưa bấm <strong>Gửi hồ sơ thẩm định</strong> (chưa đóng băng gói hồ sơ). Bạn có thể phân công trước hội đồng cố định, nhưng Phản biện chỉ được chấm sau khi nhóm nộp hồ sơ cổng.
          </div>
        )}

        {activeAssignments.length > 0 ? (
          <ul className="space-y-2">
            {activeAssignments.map(item => {
              const statusMeta = reviewStatusMeta(item.latestDecision ?? item.status)
              const roleLabel = SESSION_ROLE_LABELS[item.sessionRole] ?? item.sessionRole
              const scopeLabel = item.majorName || ASSIGNMENT_SCOPE_LABELS[item.scope] || item.scope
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
                    <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2.5">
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
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="rounded-xl border border-dashed border-line-strong bg-canvas px-3.5 py-3 text-xs text-ink-muted">
            Chưa có phản biện nào được phân công cho cổng {selectedGateCode}. Chọn ứng viên bên dưới để gán.
          </div>
        )}

        {isGateLocked ? (
          <div className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink-muted">
            Cổng {selectedGateCode} đã kết thúc ({gateStatusLabels[gateStatus] ?? gateStatus}). Không thể phân công thêm hoặc thu hồi phản biện trừ khi Khoa chủ trì mở lại cổng.
          </div>
        ) : isPanelFull && !showAssignFormWhenFull ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">
            <span className="font-medium">
              Đã đủ 2/2 phản biện cho cổng {selectedGateCode}. Thu hồi một phản biện ở trên nếu cần thay đổi.
            </span>
            <button
              type="button"
              onClick={() => setShowAssignFormWhenFull(true)}
              className="font-bold underline hover:opacity-80"
            >
              Mở form gán bổ sung
            </button>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink">Phân công thêm phản biện</span>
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
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {project.mode === 'INTERDISCIPLINARY' && majors.length > 0 && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-ink-soft">Chuyên ngành phản biện</span>
                  <select
                    value={selectedMajorId}
                    onChange={e => setSelectedMajorId(e.target.value)}
                    className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                  >
                    {majors.map(m => (
                      <option key={m.majorId} value={String(m.majorId)}>
                        {m.majorName}
                      </option>
                    ))}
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
            {isSelectedCandidateAlreadyAssigned && selectedCandidate && (
              <div className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
                <strong>{selectedCandidate.fullName}</strong> đã có trong Hội đồng Phản biện cổng {selectedGateCode}. Nếu muốn phân công phản biện thứ hai, hãy chọn chuyên ngành khác hoặc giảng viên khác.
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
                      {c.fullName} ({c.email}){c.isOnFixedProjectPanel ? ' ★ Hội đồng cố định' : ''}{assignedReviewerIds.has(c.userId) ? ' · Đã gán cổng này' : ''}
                    </option>
                  ))
                )}
              </select>
              <Button size="sm" disabled={busy || !selectedReviewerId || gateStatus === 'LOCKED'} onClick={() => void handleAssign()}>
                Gán phản biện
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Block 2: Dual-Dept Consensus & Participating Scope Veto (POL-02) */}
      {project.mode === 'INTERDISCIPLINARY' && (
        <section className="rounded-xl border border-hairline bg-card p-4 shadow-2xs space-y-3.5" aria-label="Đồng thuận và phủ quyết hai Khoa">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary">
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">handshake</span>
              </span>
              <div>
                <h4 className="text-sm font-bold text-ink">2. Đồng thuận &amp; Phủ quyết chuyên môn 2 Khoa (POL-02)</h4>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Kết quả phản biện từng chuyên ngành ở mục 1 được tự động đồng bộ vào vòng {currentRound}. Bộ môn chỉ cần thao tác khi muốn phủ quyết yêu cầu chỉnh sửa hoặc ghi nhận ý kiến bổ sung.
                </p>
              </div>
            </div>
            {consensusScopeOptions.length > 0 && (
              <StatusBadge
                tone={
                  consensus?.allRequiredScopesPassed
                    ? 'success'
                    : revisionScopesCount > 0
                      ? 'warning'
                      : 'neutral'
                }
                label={
                  consensus?.allRequiredScopesPassed
                    ? `Đã đồng thuận (${passedScopesCount}/${consensusScopeOptions.length})`
                    : revisionScopesCount > 0
                      ? 'Có yêu cầu sửa'
                      : `Chờ đồng thuận (${passedScopesCount}/${consensusScopeOptions.length})`
                }
              />
            )}
          </div>

          {consensus?.consolidatedRevisionFeedback && (
            <div className="rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text">
              <strong className="block font-bold">Tổng hợp yêu cầu sửa vòng {consensus.roundNumber}:</strong>
              <p className="mt-1">{consensus.consolidatedRevisionFeedback}</p>
            </div>
          )}

          {/* Per-Major Consensus Status Grid */}
          {consensusScopeOptions.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {consensusScopeOptions.map(opt => {
                const badge = reviewStatusMeta(opt.decision)
                const isSelected = scopeChoice === opt.value
                return (
                  <button
                    key={opt.normalizedKey}
                    type="button"
                    onClick={() => setScopeChoice(opt.value)}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      isSelected
                        ? 'border-primary bg-primary-subtle/40 ring-1 ring-primary/30'
                        : 'border-hairline bg-canvas hover:border-line-strong'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-xs font-bold text-ink leading-snug">{opt.label}</strong>
                      <StatusBadge tone={badge.tone} label={badge.label} />
                    </div>
                    {opt.notes ? (
                      <p className="mt-1.5 line-clamp-2 text-xs text-ink-soft">{opt.notes}</p>
                    ) : (
                      <p className="mt-1.5 text-xs text-ink-muted">Chưa ghi nhận ý kiến chuyên ngành.</p>
                    )}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-line-strong bg-canvas p-3 text-xs text-ink-muted">
              {loading
                ? 'Đang tải danh sách chuyên ngành tham gia của đồ án...'
                : 'Chưa tải được danh sách chuyên ngành của đồ án. Bấm Tải lại để thử lại.'}
            </div>
          )}

          {/* Decision Form (collapsed when all participating scopes already passed, expandable for veto/adjustment) */}
          {(gateStatus === 'LOCKED' || gateStatus === 'PLANNED' || gateStatus === 'FAILED') ? (
            <div className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink-muted">
              {gateStatus === 'FAILED'
                ? `Cổng ${selectedGateCode} đã kết thúc (Không đạt). Cần Khoa chủ trì mở lại cổng trước khi ghi nhận đồng thuận mới.`
                : `Nhóm sinh viên chưa gửi gói hồ sơ thẩm định cho cổng ${selectedGateCode}. Mục đồng thuận 2 Khoa sẽ mở ngay khi nhóm nộp gói hồ sơ.`}
            </div>
          ) : consensus?.allRequiredScopesPassed && !showConsensusFormWhenPassed ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">
              <span className="font-medium">
                Cả {consensusScopeOptions.length} chuyên ngành đã đồng thuận Đạt cho vòng {currentRound} — không cần xác nhận lại.
              </span>
              <button
                type="button"
                onClick={() => {
                  setScopeDecision('REVISION_REQUIRED')
                  setShowConsensusFormWhenPassed(true)
                }}
                className="font-bold underline hover:opacity-80"
              >
                Mở form phủ quyết / điều chỉnh
              </button>
            </div>
          ) : (
          <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-3">
            {consensus?.allRequiredScopesPassed && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">Phủ quyết / Điều chỉnh quyết định chuyên ngành</span>
                <button
                  type="button"
                  onClick={() => setShowConsensusFormWhenPassed(false)}
                  className="text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Thu gọn
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-soft">Chuyên ngành ra quyết định</span>
                <select
                  aria-label="Phạm vi Khoa quyết định"
                  value={scopeChoice}
                  disabled={consensusScopeOptions.length === 0}
                  onChange={e => setScopeChoice(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink disabled:opacity-60"
                >
                  {consensusScopeOptions.length === 0 ? (
                    <option value="">Chưa có phạm vi chuyên ngành</option>
                  ) : (
                    consensusScopeOptions.map(opt => (
                      <option key={opt.normalizedKey} value={opt.value}>
                        {opt.label}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-soft">Kết luận chuyên môn</span>
                <select
                  aria-label="Quyết định vòng chuyên ngành"
                  value={scopeDecision}
                  onChange={e => setScopeDecision(e.target.value as 'REVISION_REQUIRED' | 'PASSED')}
                  className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                >
                  <option value="REVISION_REQUIRED">Phủ quyết: Yêu cầu chỉnh sửa</option>
                  <option value="PASSED">Xác nhận Đạt phạm vi</option>
                </select>
              </label>
            </div>

            {scopeDecision === 'PASSED' && passedReviewersCount < 2 && (
              <div className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
                Lưu ý: Cổng G1–G3 yêu cầu đủ 2 phản biện đánh giá <strong>Đã đạt</strong> (hiện tại {passedReviewersCount}/2) trước khi Khoa xác nhận Đạt phạm vi. Nếu cần ngoại lệ học vụ, Khoa Chủ trì dùng mục <strong>3. Hòa giải / Duyệt vượt</strong> bên dưới.
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-soft">
                Nhận xét chuyên môn {scopeDecision === 'REVISION_REQUIRED' ? '(bắt buộc)' : '(tùy chọn)'}
              </span>
              <textarea
                rows={2}
                aria-label="Nhận xét chuyên môn vòng cổng"
                value={scopeNotes}
                onChange={e => setScopeNotes(e.target.value)}
                placeholder="Nhập nhận xét chuyên môn hoặc yêu cầu chỉnh sửa cụ thể cho nhóm..."
                className="w-full rounded-lg border border-line-strong bg-card px-2.5 py-2 text-xs text-ink"
              />
            </label>
            <div className="flex justify-end">
              <Button size="sm" variant="primary" disabled={busy || !scopeChoice} onClick={() => void handleRecordScopeDecision()}>
                Ghi nhận quyết định chuyên ngành
              </Button>
            </div>
          </div>
          )}
        </section>
      )}

      {/* Block 3: Lead Override / FAILED / Reopen (Lead Department ONLY) */}
      {canOverrideGate && (
        <section className="rounded-xl border border-primary/30 bg-card p-4 shadow-2xs space-y-3.5" aria-label="Hòa giải và mở lại cổng dành cho Khoa chủ trì">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary">
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">gavel</span>
            </span>
            <div>
              <h4 className="text-sm font-bold text-primary">3. Hòa giải / Duyệt vượt / Mở lại cổng (Khoa Chủ trì)</h4>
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
                  aria-label="Kết luận Lead Override"
                  value={overrideDecision}
                  onChange={e => setOverrideDecision(e.target.value as 'PASSED' | 'REVISION_REQUIRED' | 'FAILED')}
                  className="min-h-9 w-full rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs text-ink"
                >
                  <option value="PASSED">Thông qua cổng (Đạt)</option>
                  <option value="REVISION_REQUIRED">Yêu cầu chỉnh sửa và nộp lại</option>
                  <option value="FAILED">Đánh không đạt cổng</option>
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
                  aria-label="Lý do Override"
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
                  Thực hiện Lead Override
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-3">
              <p className="text-xs font-semibold text-ink">
                Cổng {selectedGateCode} đang bị khóa ({gateStatusLabels[gateStatus]}). Để cho nhóm nộp lại vòng sửa, Khoa Chủ trì có thể mở lại cổng có kiểm toán:
              </p>
              <label className="block space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-soft">Lý do mở lại cổng (tối thiểu 20 ký tự)</span>
                  <span className={`text-xs font-semibold tabular-nums ${reopenReason.trim().length >= 20 ? 'text-status-success-text' : 'text-ink-muted'}`}>
                    {reopenReason.trim().length}/20 ký tự
                  </span>
                </div>
                <textarea
                  rows={2}
                  aria-label="Lý do mở lại cổng"
                  value={reopenReason}
                  onChange={e => setReopenReason(e.target.value)}
                  placeholder="Nêu rõ lý do học vụ cần mở lại cổng đã khóa..."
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
                  Mở lại cổng (Reopen)
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
