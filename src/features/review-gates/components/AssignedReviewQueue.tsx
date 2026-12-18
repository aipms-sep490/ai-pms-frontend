import { useEffect, useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { AssignedReviewItem } from '../types/review-gates.types'
import { formatSessionRoleShort } from '../api/online-gate-schedule-api'
import { listStageReviewSessions, type StageReviewSessionDto } from '../../../services/api/stage-reviews.api'
import { Button } from '../../../components/ui/Button'
import { DocumentPreviewModal } from '../../../components/ui/DocumentPreviewModal'
import { EmbeddedDocumentViewer } from '../../../components/ui/EmbeddedDocumentViewer'
import { EntityIdentityStrip } from '../../../components/ui/EntityIdentityStrip'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { Modal } from '../../../components/ui/Modal'
import { Pagination } from '../../../components/ui/Pagination'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { HttpError, httpGet } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { downloadReviewGateEvidence, fetchEvidenceViaPreviewToken, getEvidenceSafePreview } from '../api/review-gates-api'
import { fetchGateEvidenceStreamPdf } from '../../../services/api/document-annotations.api'
import { EvidenceDownloadButton } from './EvidenceDownloadButton'
import type { SplitViewTarget } from './InlineEvidenceSplitViewer'
import { downloadDepartmentDocument } from '../../department-documents/department-documents-api'
import { evidenceArtifactLabel, isLinkArtifact, safeEvidenceLink } from '../utils/evidence-link'
import { requirementTypeLabel } from '../utils/review-gate-labels'
import { displayLabel } from '../../../components/ui/display-label'
import { humanizeDisciplineTag, splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'
import { dateTimeLabel } from '../../execution/execution-utils'
import { ProjectChecklistPanel } from './ProjectChecklistPanel'
import { GateAnchoredCommentsCard } from '../../projects/components/ProjectHubContainer'

interface RosterStudentIdentity {
  userId: number
  fullName: string
  studentCode?: string | null
}

function extractStudentCode(code?: string | null, email?: string | null): string | null {
  const direct = String(code ?? '').trim().toUpperCase()
  if (direct) return direct
  const match = String(email ?? '').match(/\b([A-Za-z]{2}\d{5,8})\b/)
  return match ? match[1].toUpperCase() : null
}

function formatSubmitter(name?: string | null, fallback?: string | number | null): string {
  const named = String(name ?? '').trim()
  if (named) return named
  const raw = String(fallback ?? '').trim()
  if (!raw || /^\d+$/.test(raw)) return 'Thành viên nhóm'
  return raw
}

const queueStatusLabel: Record<string, string> = {
  PENDING_REVIEW: 'Chờ thẩm định',
  IN_REVIEW: 'Đang thẩm định',
  DECIDED: 'Đã quyết định',
  REVOKED: 'Đã thu hồi',
}

type StatusFilter = 'ALL' | 'PENDING_REVIEW' | 'IN_REVIEW' | 'DECIDED' | 'REVOKED'
type SortKey = 'due-asc' | 'status-pending' | 'project-asc'

function formatScopeLabel(scope?: string | null): string {
  const cleaned = (scope ?? '').trim()
  if (!cleaned) return displayLabel(scope)
  const normalized = cleaned.toUpperCase()
  if (normalized === 'ALL' || normalized === 'PROJECT_WIDE' || normalized === 'FULL_PROJECT' || normalized === 'ENTIRE_PROJECT' || normalized === 'COMMON') {
    return 'Chung toàn nhóm'
  }
  const humanized = humanizeDisciplineTag(cleaned)
  if (humanized && humanized !== cleaned) return humanized
  return displayLabel(cleaned)
}

function itemStatusTone(status: string): 'success' | 'info' | 'warning' | 'danger' | 'neutral' {
  if (status === 'DECIDED') return 'success'
  if (status === 'IN_REVIEW') return 'info'
  if (status === 'REVOKED') return 'danger'
  return 'warning'
}

interface AssignedReviewQueueProps {
  assignments: AssignedReviewItem[]
  onVerifyEvidence: (
    assignmentId: string,
    requirementId: string,
    decision: 'ACCEPTED' | 'REJECTED',
    feedback?: string,
    concurrencyToken?: string,
  ) => Promise<void>
  onSubmitDecision: (
    assignmentId: string,
    decision: 'PASSED' | 'REVISION_REQUIRED',
    notes: string,
    concurrencyToken?: string,
  ) => Promise<void>
  onReload?: () => Promise<void> | void
  loading?: boolean
  /** Suppresses redundant internal pagination when parent page renders authoritative server pagination. */
  externalPagination?: boolean
}

export function AssignedReviewQueue({
  assignments,
  onVerifyEvidence,
  onSubmitDecision,
  onReload,
  loading = false,
  externalPagination = false,
}: AssignedReviewQueueProps) {
  const reviewNotesId = useId()
  const [selectedId, setSelectedId] = useState(assignments[0]?.id || '')
  const [notesByAssignment, setNotesByAssignment] = useState<Record<string, string>>({})
  const [feedbackInput, setFeedbackInput] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Filters
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [gateFilter, setGateFilter] = useState<string>('ALL')
  const [sortBy, setSortBy] = useState<SortKey>('status-pending')

  const [previewingArtifact, setPreviewingArtifact] = useState<{
    projectId: string
    gateCode: string
    requirementId: string
    requirementType: string
    filename: string
    version: number
    submittedBy: string
    submittedByName?: string | null
    submittedAt: string
    notes?: string | null
    linkUrl?: string | null
    downloadUrl?: string
    sizeBytes?: number
    contentType?: string
  } | null>(null)
  const [previewDocOpen, setPreviewDocOpen] = useState(false)
  const [splitTarget, setSplitTarget] = useState<SplitViewTarget | null>(null)
  const [modalDownloading, setModalDownloading] = useState(false)
  const [modalDownloadError, setModalDownloadError] = useState<string | null>(null)
  const [stageSessionsByProject, setStageSessionsByProject] = useState<Record<number, StageReviewSessionDto[]>>({})
  const [rosterByProject, setRosterByProject] = useState<Record<number, Record<number, RosterStudentIdentity>>>({})

  const downloadPreviewingArtifact = async () => {
    if (!previewingArtifact || !previewingArtifact.downloadUrl) return
    setModalDownloading(true)
    setModalDownloadError(null)
    try {
      const blob = await downloadReviewGateEvidence(
        previewingArtifact.projectId,
        previewingArtifact.gateCode,
        previewingArtifact.requirementId,
        previewingArtifact.version,
      )
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = previewingArtifact.filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setModalDownloadError(humanizeHttpError(err, 'Không thể tải tệp minh chứng.'))
    } finally {
      setModalDownloading(false)
    }
  }

  const gateCodes = useMemo(
    () => Array.from(new Set(assignments.map((a) => a.gateCode))).sort(),
    [assignments],
  )

  const statusCounts = useMemo(() => {
    const c = { ALL: assignments.length, PENDING_REVIEW: 0, IN_REVIEW: 0, DECIDED: 0, REVOKED: 0 }
    for (const a of assignments) {
      if (a.status === 'PENDING_REVIEW') c.PENDING_REVIEW += 1
      else if (a.status === 'IN_REVIEW') c.IN_REVIEW += 1
      else if (a.status === 'DECIDED') c.DECIDED += 1
      else if (a.status === 'REVOKED') c.REVOKED += 1
    }
    return c
  }, [assignments])

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = assignments.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false
      if (gateFilter !== 'ALL' && item.gateCode !== gateFilter) return false
      if (!q) return true
      return item.projectName.toLowerCase().includes(q)
        || item.projectCode.toLowerCase().includes(q)
        || item.gateCode.toLowerCase().includes(q)
        || item.gateTitle.toLowerCase().includes(q)
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'project-asc') return a.projectName.localeCompare(b.projectName, 'vi')
      if (sortBy === 'status-pending') {
        const order: Record<string, number> = { PENDING_REVIEW: 0, IN_REVIEW: 1, DECIDED: 2, REVOKED: 3 }
        const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9)
        if (diff !== 0) return diff
      }
      return (Date.parse(a.dueAt ?? '') || Number.MAX_SAFE_INTEGER) - (Date.parse(b.dueAt ?? '') || Number.MAX_SAFE_INTEGER)
    })
  }, [assignments, gateFilter, search, sortBy, statusFilter])

  const queuePager = useClientPagination(filteredAssignments, 10)

  const activeChips = [
    ...(search.trim() ? [{ id: 'search', label: 'Từ khóa', value: search.trim() }] : []),
    ...(statusFilter !== 'ALL' ? [{ id: 'status', label: 'Trạng thái', value: queueStatusLabel[statusFilter] ?? statusFilter }] : []),
    ...(gateFilter !== 'ALL' ? [{ id: 'gate', label: 'Chặng', value: gateFilter }] : []),
  ]

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('ALL')
    setGateFilter('ALL')
    setSortBy('status-pending')
  }

  const selectedItem = filteredAssignments.find((a) => a.id === selectedId) || filteredAssignments[0] || null
  const selectedProjectNumericId = selectedItem ? Number(selectedItem.projectId) : NaN

  useEffect(() => {
    if (!Number.isInteger(selectedProjectNumericId) || selectedProjectNumericId <= 0) return
    const controller = new AbortController()
    void listStageReviewSessions(selectedProjectNumericId, controller.signal)
      .then((sessions) => {
        if (controller.signal.aborted) return
        setStageSessionsByProject((prev) => ({
          ...prev,
          [selectedProjectNumericId]: Array.isArray(sessions) ? sessions : [],
        }))
      })
      .catch(() => { /* Keep queue interactive when stage review session schedule is unavailable. */ })
    return () => controller.abort()
  }, [selectedProjectNumericId])

  const needsStudentRoster = Boolean(
    selectedItem?.requirements.some(
      (req) => req.targetStudentId != null || req.scope === 'INDIVIDUAL' || req.targetCardinality === 'EACH_STUDENT',
    ),
  )

  useEffect(() => {
    if (!needsStudentRoster || !Number.isInteger(selectedProjectNumericId) || selectedProjectNumericId <= 0) return
    if (rosterByProject[selectedProjectNumericId]) return
    const controller = new AbortController()
    void httpGet<{ teamId?: number | null }>(`/projects/${selectedProjectNumericId}`, controller.signal)
      .then(async (projectDetail) => {
        if (controller.signal.aborted || !projectDetail?.teamId) return
        const team = await httpGet<{
          members?: Array<{ userId: number; fullName: string; studentCode?: string | null; mssv?: string | null; email?: string | null }>
        }>(`/teams/${projectDetail.teamId}`, controller.signal)
        if (controller.signal.aborted || !Array.isArray(team?.members)) return
        const lookup: Record<number, RosterStudentIdentity> = {}
        for (const member of team.members) {
          lookup[member.userId] = {
            userId: member.userId,
            fullName: member.fullName,
            studentCode: extractStudentCode(member.studentCode ?? member.mssv, member.email),
          }
        }
        setRosterByProject((prev) => ({ ...prev, [selectedProjectNumericId]: lookup }))
      })
      .catch(() => { /* Keep queue interactive when team roster lookup is unavailable. */ })
    return () => controller.abort()
  }, [needsStudentRoster, rosterByProject, selectedProjectNumericId])

  const publishedStageSession = useMemo(() => {
    if (!selectedItem || !Number.isInteger(selectedProjectNumericId) || selectedProjectNumericId <= 0) return null
    const sessions = stageSessionsByProject[selectedProjectNumericId] ?? []
    const targetGateInstanceId = selectedItem.gateInstanceId != null ? Number(selectedItem.gateInstanceId) : null
    const targetGateCode = (selectedItem.gateCode ?? '').trim().toUpperCase()
    return (
      sessions.find((session) => {
        if ((session.status ?? '').toUpperCase() !== 'PUBLISHED') return false
        if (targetGateInstanceId && Number(session.gateInstanceId) === targetGateInstanceId) return true
        return Boolean(targetGateCode && (session.gateCode ?? '').trim().toUpperCase() === targetGateCode)
      }) ?? null
    )
  }, [selectedItem, selectedProjectNumericId, stageSessionsByProject])

  if (assignments.length === 0) {
    return (
      <div className="ui-tactile-card p-12 text-center text-ink-muted">
        <span className="material-symbols-outlined text-4xl text-ink-muted" aria-hidden="true">task_alt</span>
        <h3 className="mt-2 font-heading text-base font-bold text-ink">Không có đợt thẩm định nào được phân công</h3>
        <p className="mt-1 text-sm">Hiện tại bạn đã hoàn tất mọi nhiệm vụ thẩm định hoặc chưa có đợt phân công mới.</p>
      </div>
    )
  }

  const isDecided = selectedItem ? (selectedItem.status === 'DECIDED' || selectedItem.status === 'REVOKED') : false
  const isGateClosed = Boolean(selectedItem && (selectedItem.gateStatus === 'PASSED' || selectedItem.gateStatus === 'FAILED'))
  const isAwaitingStudentPackage = Boolean(
    selectedItem && !isDecided && (selectedItem.gateStatus === 'LOCKED' || selectedItem.gateStatus === 'PLANNED'),
  )
  const isActionBlocked = isDecided || isGateClosed || isAwaitingStudentPackage
  const reviewNotes = selectedItem
    ? (isDecided ? (selectedItem.reviewerNotes ?? '') : (notesByAssignment[selectedItem.id] ?? ''))
    : ''
  const setReviewNotes = (value: string) => {
    if (!selectedItem) return
    setNotesByAssignment(prev => ({ ...prev, [selectedItem.id]: value }))
  }

  const mandatoryReqs = selectedItem
    ? selectedItem.requirements.filter((r) => r.isMandatory && r.verificationStatus !== 'WAIVED_WITHDRAWN')
    : []
  const acceptedMandatoryCount = selectedItem
    ? mandatoryReqs.filter((r) => {
        if (Array.isArray(r.verifications)) {
          const myVer = r.verifications.find(v => String(v.assignmentId) === String(selectedItem.id))
          if (myVer) return myVer.decision === 'ACCEPTED'
          return r.verifications.length === 0 && !r.latestArtifact && r.verificationStatus === 'ACCEPTED'
        }
        return r.verificationStatus === 'ACCEPTED'
      }).length
    : 0
  const allMandatoryAccepted = mandatoryReqs.length > 0 ? acceptedMandatoryCount === mandatoryReqs.length : true

  const isStaleConflictError = (err: unknown) => {
    if (!(err instanceof HttpError) || err.status !== 409) return false
    const code = (err.problem?.code ?? err.problem?.errorCode ?? '').toUpperCase()
    return !code || code === 'STALE_CONCURRENCY_TOKEN' || code === 'STALE_EVIDENCE_VERSION'
  }

  const handleVerify = async (requirementId: string, decision: 'ACCEPTED' | 'REJECTED') => {
    if (!selectedItem) return
    try {
      setBusy(true)
      setConflict(false)
      setActionError(null)
      setSuccessMsg(null)
      const feedback = feedbackInput[`${selectedItem.id}:${requirementId}`]?.trim()
      await onVerifyEvidence(selectedItem.id, requirementId, decision, feedback, selectedItem.concurrencyToken)
      setSuccessMsg(`Đã cập nhật trạng thái minh chứng thành ${decision === 'ACCEPTED' ? 'Chấp thuận' : 'Yêu cầu nộp lại'}.`)
    } catch (err) {
      setConflict(isStaleConflictError(err))
      setActionError(humanizeHttpError(err, 'Không thể xác minh minh chứng.'))
    } finally {
      setBusy(false)
    }
  }

  const handleDecision = async (decision: 'PASSED' | 'REVISION_REQUIRED') => {
    if (!selectedItem) return
    if (!reviewNotes.trim()) {
      setConflict(false)
      setActionError('Bắt buộc nhập nhận xét / lý do thẩm định trước khi lưu kết quả.')
      return
    }

    try {
      setBusy(true)
      setConflict(false)
      setActionError(null)
      setSuccessMsg(null)
      await onSubmitDecision(selectedItem.id, decision, reviewNotes.trim(), selectedItem.concurrencyToken)
      setSuccessMsg(`Đã lưu kết luận Phản biện Chặng thành công: ${decision === 'PASSED' ? 'Đạt' : 'Cần chỉnh sửa'}.`)
      setNotesByAssignment(prev => {
        const next = { ...prev }
        delete next[selectedItem.id]
        return next
      })
    } catch (err) {
      setConflict(isStaleConflictError(err))
      setActionError(humanizeHttpError(err, 'Không thể lưu quyết định thẩm định.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm theo tên hoặc mã đồ án, mã Chặng…"
        searchLabel="Tìm phân công thẩm định"
        activeTab={statusFilter}
        onTabChange={(value) => setStatusFilter(value as StatusFilter)}
        tabsLabel="Lọc theo trạng thái thẩm định"
        tabs={[
          { value: 'ALL', label: 'Tất cả', count: statusCounts.ALL },
          { value: 'PENDING_REVIEW', label: 'Chờ thẩm định', count: statusCounts.PENDING_REVIEW },
          { value: 'IN_REVIEW', label: 'Đang thẩm định', count: statusCounts.IN_REVIEW },
          { value: 'DECIDED', label: 'Đã quyết định', count: statusCounts.DECIDED },
          ...(statusCounts.REVOKED > 0 ? [{ value: 'REVOKED', label: 'Đã thu hồi', count: statusCounts.REVOKED }] : []),
        ]}
        controls={
          gateCodes.length > 1 ? (
            <label className="ft-select-wrap">
              <span className="sr-only">Lọc theo Chặng đánh giá</span>
              <select aria-label="Chặng đánh giá" value={gateFilter} onChange={(e) => setGateFilter(e.target.value)} className="ft-select">
                <option value="ALL">Tất cả Chặng</option>
                {gateCodes.map((code) => <option key={code} value={code}>{code.replace(/^G(\d+)$/i, 'Chặng $1')}</option>)}
              </select>
            </label>
          ) : undefined
        }
        sort={{
          value: sortBy,
          onChange: (value) => setSortBy(value as SortKey),
          options: [
            { value: 'due-asc', label: 'Hạn gần nhất' },
            { value: 'status-pending', label: 'Chờ duyệt trước' },
            { value: 'project-asc', label: 'Tên đồ án A–Z' },
          ],
        }}
        activeChips={activeChips}
        onRemoveChip={(id) => {
          if (id === 'search') setSearch('')
          if (id === 'status') setStatusFilter('ALL')
          if (id === 'gate') setGateFilter('ALL')
        }}
        onClearAll={clearFilters}
        hasActiveFilters={activeChips.length > 0}
        resultSummary={activeChips.length > 0 ? `Hiển thị ${filteredAssignments.length} / ${assignments.length} đợt thẩm định` : undefined}
      />

      {!selectedItem ? (
        <div className="ui-tactile-card p-10 text-center text-sm text-ink-muted">
          <p>Không tìm thấy đợt thẩm định phù hợp với bộ lọc hiện tại.</p>
          <Button variant="secondary" className="mt-3" onClick={clearFilters}>Xóa bộ lọc</Button>
        </div>
      ) : (
        <div className={splitTarget ? 'grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]' : 'grid grid-cols-1 items-start gap-6 lg:grid-cols-12'}>
          {splitTarget ? (
            <div className="ui-tactile-card min-w-0 overflow-hidden xl:sticky xl:top-20">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-canvas/70 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">vertical_split</span>
                  <span className="truncate text-sm font-semibold text-ink">Xem song song tài liệu minh chứng</span>
                  <span className="ui-code-pill">v{splitTarget.version}</span>
                </div>
                <IconActionButton
                  icon="close"
                  label="Đóng chế độ xem song song"
                  size="sm"
                  bordered
                  onClick={() => setSplitTarget(null)}
                />
              </div>
              {(() => {
                const fileTargets = selectedItem.requirements.filter(
                  (r) =>
                    r.latestArtifact
                    && !isLinkArtifact(r.latestArtifact)
                    && r.type !== 'LINK'
                    && r.type !== 'EXTERNAL_LINK'
                    && Boolean(r.latestArtifact.downloadUrl)
                    && r.verificationStatus !== 'QUARANTINED'
                    && r.latestArtifact.scanStatus !== 'QUARANTINED',
                )
                if (fileTargets.length <= 1) return null
                return (
                  <div
                    className="flex flex-wrap items-center gap-1.5 border-b border-hairline bg-card px-4 py-2"
                    role="tablist"
                    aria-label="Chuyển nhanh minh chứng xem song song"
                  >
                    {fileTargets.map((req) => {
                      const active = req.id === splitTarget.requirementId
                      return (
                        <button
                          key={req.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() =>
                            setSplitTarget({
                              projectId: selectedItem.projectId,
                              gateCode: selectedItem.gateCode,
                              requirementId: req.id,
                              requirementTitle: req.title,
                              filename: req.latestArtifact!.filename,
                              version: req.latestArtifact!.version,
                              contentType: req.latestArtifact!.contentType,
                            })
                          }
                          className={`inline-flex min-h-8 max-w-[240px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-primary bg-primary-subtle text-primary'
                              : 'border-hairline bg-canvas text-ink-soft hover:border-primary/40 hover:text-primary'
                          }`}
                          title={`${req.title} · ${req.latestArtifact!.filename}`}
                        >
                          <span className="material-symbols-outlined shrink-0 text-[15px]" aria-hidden="true">description</span>
                          <span className="truncate">{req.latestArtifact!.filename}</span>
                        </button>
                      )
                    })}
                  </div>
                )
              })()}
              <EmbeddedDocumentViewer
                variant="pane"
                className="border-0 rounded-none shadow-none xl:max-h-[calc(100vh-10rem)]"
                ariaLabel="Trình xem tài liệu song song"
                fileId={`${splitTarget.projectId}:${splitTarget.gateCode}:${splitTarget.requirementId}:v${splitTarget.version}`}
                heading={splitTarget.requirementTitle}
                fileName={splitTarget.filename}
                subtitle={`v${splitTarget.version}`}
                contentType={splitTarget.contentType}
                preferPdfJsViewer
                annotationContext={{
                  projectId: Number(splitTarget.projectId),
                  targetType: 'GATE_EVIDENCE',
                  targetId: Number(splitTarget.requirementId),
                  fileVersion: splitTarget.version,
                  gateCode: splitTarget.gateCode,
                  initialAnnotationId: splitTarget.initialAnnotationId ?? null,
                }}
                loadBlob={(signal) => fetchEvidenceViaPreviewToken(
                  splitTarget.projectId,
                  splitTarget.gateCode,
                  splitTarget.requirementId,
                  splitTarget.version,
                  signal,
                )}
                loadSafePreview={(signal) => getEvidenceSafePreview(
                  splitTarget.projectId,
                  splitTarget.gateCode,
                  splitTarget.requirementId,
                  splitTarget.version,
                  signal,
                )}
                loadStreamPdf={(signal) => fetchGateEvidenceStreamPdf(
                  splitTarget.projectId,
                  splitTarget.gateCode,
                  splitTarget.requirementId,
                  splitTarget.version,
                  signal,
                )}
                onDownload={async () => {
                  const blob = await downloadReviewGateEvidence(
                    splitTarget.projectId,
                    splitTarget.gateCode,
                    splitTarget.requirementId,
                    splitTarget.version,
                  )
                  const url = URL.createObjectURL(blob)
                  const anchor = document.createElement('a')
                  anchor.href = url
                  anchor.download = splitTarget.filename
                  document.body.appendChild(anchor)
                  anchor.click()
                  anchor.remove()
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
                }}
                onClose={() => setSplitTarget(null)}
                closeLabel="Đóng xem song song"
                downloadLabel="Tải gốc"
              />
            </div>
          ) : (
          /* Left Column: Assigned Queue */
          <div className="space-y-3 lg:sticky lg:top-6 lg:col-span-4">
            <div className="ui-tactile-card p-4">
              <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
                <h3 className="font-heading text-sm font-bold text-ink">
                  Hàng đợi Thẩm định ({filteredAssignments.length})
                </h3>
                {onReload && (
                  <IconActionButton
                    icon="refresh"
                    label="Tải lại hàng đợi"
                    size="sm"
                    loading={loading}
                    onClick={() => void onReload()}
                  />
                )}
              </div>
              <div className="mt-3 space-y-2.5">
                {queuePager.paginatedItems.map((item) => {
                  const isSelected = item.id === selectedItem.id
                  const itemTitle = splitProjectDisplayTitle(item.projectName)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(item.id)
                        setSplitTarget(null)
                        setActionError(null)
                        setSuccessMsg(null)
                      }}
                      className={`w-full rounded-2xl p-3.5 text-left transition-all border ${
                        isSelected
                          ? 'border-primary bg-primary-subtle/60 shadow-2xs ring-1 ring-primary/30'
                          : 'border-[var(--studio-border)] bg-card hover:border-[var(--studio-border-strong)] hover:bg-[var(--studio-surface-soft)]/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="ui-code-pill text-primary border-primary/20 bg-primary-subtle">
                          {item.gateCode}
                        </span>
                        <span className="text-xs font-semibold text-ink-muted">{formatScopeLabel(item.scope)}</span>
                      </div>
                      <h4 className="mt-2 truncate font-heading text-sm font-bold text-ink leading-snug" title={itemTitle.fullTitle}>
                        {itemTitle.shortTitle}
                      </h4>
                      {itemTitle.subtitle && (
                        <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted" title={itemTitle.fullTitle}>
                          {itemTitle.subtitle}
                        </p>
                      )}
                      <div className="mt-1.5">
                        <span className="ui-code-pill">{item.projectCode}</span>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-hairline pt-2 text-xs">
                        <span className="text-ink-muted tabular-nums">Hạn: {dateTimeLabel(item.dueAt)}</span>
                        <StatusBadge
                          tone={item.gateStatus === 'LOCKED' && item.status !== 'DECIDED' ? 'neutral' : itemStatusTone(item.status)}
                          label={
                            item.gateStatus === 'LOCKED' && item.status !== 'DECIDED'
                              ? 'Chờ Chặng trước'
                              : (queueStatusLabel[item.status] ?? displayLabel(item.status))
                          }
                        />
                      </div>
                    </button>
                  )
                })}
              </div>
              {!externalPagination && queuePager.showPagination && (
                <div className="mt-3 border-t border-hairline pt-3">
                  <Pagination
                    page={queuePager.page}
                    pages={queuePager.pages}
                    total={queuePager.total}
                    pageSize={queuePager.pageSize}
                    onPage={queuePager.setPage}
                    onPageSizeChange={queuePager.setPageSize}
                  />
                </div>
              )}
            </div>
          </div>
          )}

          {/* Right Column: Review Details & Decision */}
          <div className={splitTarget ? 'min-w-0 space-y-4' : 'space-y-4 lg:col-span-8'}>
            <div className="ui-tactile-card p-5 sm:p-6 space-y-5">
              {/* Header */}
              {(() => {
                const selectedTitle = splitProjectDisplayTitle(selectedItem.projectName)
                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h3 className="truncate font-heading text-lg font-bold text-ink" title={selectedTitle.fullTitle}>
                          {selectedTitle.shortTitle}
                        </h3>
                        {selectedTitle.subtitle && (
                          <p className="line-clamp-1 text-xs text-ink-muted" title={selectedTitle.fullTitle}>
                            {selectedTitle.subtitle}
                          </p>
                        )}
                      </div>
                      <span
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text"
                        title="Hệ thống đã xác minh không trùng Giảng viên hướng dẫn hoặc Cố vấn chuyên ngành nhằm đảm bảo độc lập thẩm định"
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">verified_user</span>
                        <span>Đã kiểm tra xung đột lợi ích</span>
                      </span>
                    </div>
                    <EntityIdentityStrip chips={[
                      { icon: 'verified', label: 'Chặng thẩm định', value: `${selectedItem.gateCode} · ${selectedItem.gateTitle}` },
                      { icon: 'topic', label: 'Đồ án', value: `${selectedItem.projectCode} · ${selectedTitle.shortTitle}` },
                      { icon: 'category', label: 'Phạm vi', value: formatScopeLabel(selectedItem.scope) },
                      { icon: 'event', label: 'Hạn thẩm định', value: dateTimeLabel(selectedItem.dueAt) },
                      { icon: 'fact_check', label: 'Trạng thái', value: queueStatusLabel[selectedItem.status] ?? displayLabel(selectedItem.status) },
                    ]} />
                  </div>
                )
              })()}

              {/* Published V5.2 Stage Review Session (with external meetingUrl or physical room) */}
              {publishedStageSession && (() => {
                const isOnlineSession = (publishedStageSession.mode ?? '').toUpperCase() === 'ONLINE'
                const externalMeetingUrl = isOnlineSession ? safeEvidenceLink(publishedStageSession.meetingUrl) : null
                return (
                  <div
                    className="rounded-xl border border-primary/25 bg-primary-subtle/50 p-4 text-xs space-y-2.5"
                    data-testid="published-stage-review-session"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-primary">
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          {isOnlineSession ? 'videocam' : 'meeting_room'}
                        </span>
                        <span>
                          {isOnlineSession
                            ? `Phiên đánh giá Chặng ${publishedStageSession.gateCode || selectedItem.gateCode} · Trực tuyến`
                            : `Phiên đánh giá Chặng ${publishedStageSession.gateCode || selectedItem.gateCode} · Trực tiếp${publishedStageSession.roomCode ? ` (Phòng ${publishedStageSession.roomCode})` : ''}`}
                        </span>
                      </div>
                      <StatusBadge tone="success" label="Đã công bố" />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 text-ink-soft">
                        <div>
                          Thời gian:{' '}
                          <strong className="text-ink">
                            {dateTimeLabel(publishedStageSession.scheduledStartAt)} → {dateTimeLabel(publishedStageSession.scheduledEndAt)}
                          </strong>
                        </div>
                        {!isOnlineSession && publishedStageSession.roomCode && (
                          <div>
                            Phòng học / địa điểm: <strong className="text-ink">{publishedStageSession.roomCode}</strong>
                          </div>
                        )}
                        {isOnlineSession && !externalMeetingUrl && (
                          <div className="text-ink-muted">Chưa cập nhật đường dẫn phòng họp trực tuyến.</div>
                        )}
                      </div>
                      {externalMeetingUrl && (
                        <a
                          href={externalMeetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">open_in_new</span>
                          <span>Mở phòng họp trực tuyến</span>
                        </a>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* Scheduled Review Gate Session (Online LiveKit or Offline Room) */}
              {!publishedStageSession && selectedItem.scheduledSession && (
                <div className="rounded-xl border border-primary/25 bg-primary-subtle/50 p-4 text-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-primary">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {selectedItem.scheduledSession.mode === 'ONLINE' ? 'videocam' : 'meeting_room'}
                      </span>
                      <span>
                        {selectedItem.scheduledSession.mode === 'ONLINE'
                          ? `Lịch họp thẩm định trực tuyến · ${selectedItem.gateCode}`
                          : `Lịch thẩm định trực tiếp · ${selectedItem.gateCode}${selectedItem.scheduledSession.roomCode ? ` (Phòng ${selectedItem.scheduledSession.roomCode})` : ''}`}
                      </span>
                    </div>
                    <StatusBadge
                      tone={selectedItem.scheduledSession.meetingStatus === 'COMPLETED' ? 'success' : 'info'}
                      label={selectedItem.scheduledSession.mode === 'ONLINE'
                        ? (selectedItem.scheduledSession.meetingStatus === 'COMPLETED' ? 'Đã hoàn tất' : 'Phòng họp trực tuyến sẵn sàng')
                        : 'Trực tiếp tại trường'}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 text-ink-soft">
                      <div>
                        Thời gian:{' '}
                        <strong className="text-ink">
                          {dateTimeLabel(selectedItem.scheduledSession.scheduledStartAt)} → {dateTimeLabel(selectedItem.scheduledSession.scheduledEndAt)}
                        </strong>
                      </div>
                      {selectedItem.scheduledSession.reviewers.length > 0 && (
                        <div>
                          Hội đồng phản biện:{' '}
                          <strong className="text-ink">
                            {selectedItem.scheduledSession.reviewers
                              .map(r => `${r.fullName} (${formatSessionRoleShort(r.sessionRole)})`)
                              .join(' · ')}
                          </strong>
                        </div>
                      )}
                    </div>
                    {selectedItem.scheduledSession.mode === 'ONLINE' && selectedItem.scheduledSession.meetingId && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/review/projects/${selectedItem.projectId}/meetings/${selectedItem.scheduledSession.meetingId}/video`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-primary-hover"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">videocam</span>
                          <span>Vào phòng họp Online</span>
                        </Link>
                        <Link
                          to={`/review/projects/${selectedItem.projectId}/meetings/${selectedItem.scheduledSession.meetingId}`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">description</span>
                          <span>Chi tiết &amp; Biên bản</span>
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Feedback & Error alerts */}
              {actionError && (
                conflict ? (
                  <div role="alert" className="rounded-lg border border-status-warning-border bg-status-warning-bg p-4 text-xs text-status-warning-text space-y-2">
                    <div className="flex items-center gap-2 font-bold text-status-warning-text">
                      <span className="material-symbols-outlined text-base" aria-hidden="true">warning</span>
                      <span>Dữ liệu vừa được cập nhật</span>
                    </div>
                    <p>
                      Hồ sơ đợt thẩm định này đã có thay đổi mới từ người dùng khác.
                      Nội dung nhận xét bạn đang soạn thảo bên dưới <strong>vẫn được giữ nguyên</strong>.
                    </p>
                    {onReload && (
                      <button
                        type="button"
                        onClick={async () => {
                          setActionError(null)
                          await onReload()
                        }}
                        className="inline-flex min-h-10 items-center rounded-lg border border-status-warning-border bg-card px-3.5 py-2 text-xs font-bold text-status-warning-text shadow-2xs transition-colors hover:bg-canvas"
                      >
                        Tải lại dữ liệu mới nhất
                      </button>
                    )}
                  </div>
                ) : (
                  <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-3 text-xs font-semibold text-status-error-text">
                    {actionError}
                  </div>
                )
              )}
              {successMsg && (
                <div role="status" className="flex items-center gap-2 rounded-lg border border-hairline border-l-4 border-l-status-success-text bg-card p-3 text-xs font-semibold text-ink shadow-2xs">
                  <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">check_circle</span>
                  <span>{successMsg}</span>
                </div>
              )}

              {isAwaitingStudentPackage && (
                <div role="status" className="flex items-start gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs font-semibold text-status-warning-text">
                  <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">hourglass_top</span>
                  <span>
                    {selectedItem.gateStatus === 'LOCKED' ? (
                      <>
                        Chặng {selectedItem.gateCode} chưa mở do Chặng trước chưa đạt. Bạn đã được phân công sẵn vào <strong>Hội đồng Phản biện cố định</strong> — các nút xác minh minh chứng và kết luận sẽ tự mở khi Chặng trước đạt và nhóm gửi hồ sơ.
                      </>
                    ) : (
                      <>
                        Nhóm sinh viên chưa bấm <strong>Gửi hồ sơ thẩm định</strong> để đóng băng gói minh chứng cho Chặng {selectedItem.gateCode}. Các nút xác minh minh chứng và kết luận sẽ mở khi Chặng chuyển sang trạng thái Đang thẩm định.
                      </>
                    )}
                  </span>
                </div>
              )}

              {/* Requirements Checklist */}
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-ink-soft">
                    Minh chứng cần xác minh ({selectedItem.requirements.length})
                  </h4>
                  <span className="whitespace-nowrap text-xs font-semibold text-ink-muted">
                    Đã duyệt: <strong className="text-status-success-text">{acceptedMandatoryCount}</strong> / {mandatoryReqs.length} bắt buộc
                  </span>
                </div>

                <div className="space-y-3">
                  {selectedItem.requirements.map((req) => {
                    const verifications = req.verifications ?? []
                    const myVerification = verifications.find(v => String(v.assignmentId) === String(selectedItem.id))
                    const acceptedCount = verifications.filter(v => v.decision === 'ACCEPTED').length
                    const requiredCount = req.requiredReviewerCount ?? 1
                    const isQuarantined = req.verificationStatus === 'QUARANTINED' || req.latestArtifact?.scanStatus === 'QUARANTINED'
                    const isWaived = req.verificationStatus === 'WAIVED_WITHDRAWN'
                    const isMissing = !req.latestArtifact && (req.verificationStatus === 'PENDING' || !req.verificationStatus)
                    const isPartialApproval = requiredCount > 1 && req.verificationStatus === 'SUBMITTED' && acceptedCount > 0 && acceptedCount < requiredCount
                    const isMyAccepted = myVerification ? myVerification.decision === 'ACCEPTED' : (!req.latestArtifact && req.verificationStatus === 'ACCEPTED')
                    const isRejected = myVerification ? myVerification.decision === 'REJECTED' : req.verificationStatus === 'REJECTED'
                    const badgeTone = isQuarantined || req.verificationStatus === 'REJECTED'
                      ? 'danger'
                      : isWaived || isMissing
                      ? 'neutral'
                      : req.verificationStatus === 'ACCEPTED'
                      ? 'success'
                      : !req.latestArtifact
                      ? 'neutral'
                      : isPartialApproval || isMyAccepted
                      ? 'info'
                      : 'warning'
                    const badgeLabel = isQuarantined
                      ? 'Bị cách ly bảo mật'
                      : isWaived
                      ? 'Miễn nộp (SV đã rút)'
                      : isMissing
                      ? 'Chưa nộp'
                      : req.verificationStatus === 'ACCEPTED'
                      ? (requiredCount > 1 ? `Đã duyệt (${acceptedCount}/${requiredCount})` : 'Đã duyệt')
                      : req.verificationStatus === 'REJECTED'
                      ? 'Yêu cầu nộp lại'
                      : !req.latestArtifact
                      ? (isAwaitingStudentPackage ? 'Chưa gửi thẩm định' : 'Chưa nộp')
                      : isPartialApproval
                      ? `${acceptedCount}/${requiredCount} phản biện đã chấp thuận · Chờ phản biện còn lại`
                      : isMyAccepted
                      ? 'Bạn đã duyệt · Chờ phản biện còn lại'
                      : 'Đã nộp · Chờ xác minh'
                    const isPerStudentReq = req.targetStudentId != null || req.scope === 'INDIVIDUAL' || req.targetCardinality === 'EACH_STUDENT'
                    const rosterStudent = req.targetStudentId != null && Number.isInteger(selectedProjectNumericId)
                      ? rosterByProject[selectedProjectNumericId]?.[req.targetStudentId]
                      : undefined
                    const resolvedStudentName = (req.targetStudentName ?? rosterStudent?.fullName ?? (isPerStudentReq ? req.latestArtifact?.submittedByName : null) ?? '').trim()
                    const resolvedStudentCode = extractStudentCode(req.targetStudentCode ?? rosterStudent?.studentCode, null)
                    const studentIdentityLabel = isPerStudentReq
                      ? (resolvedStudentName
                        ? `${resolvedStudentName}${resolvedStudentCode ? ` · ${resolvedStudentCode}` : ''}`
                        : req.targetStudentId != null
                          ? `Sinh viên #${req.targetStudentId}`
                          : 'Nộp cá nhân từng sinh viên')
                      : null
                    return (
                      <div
                        key={req.id}
                        className={`rounded-2xl border p-4 text-xs transition-all ${
                          isMyAccepted
                            ? 'border-[var(--studio-border)] border-l-4 border-l-status-success-text bg-card shadow-2xs'
                            : isRejected
                            ? 'border-[var(--studio-border)] border-l-4 border-l-status-error-text bg-card shadow-2xs'
                            : 'border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/55'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                            <strong className="text-sm font-bold text-ink">{req.title}</strong>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {studentIdentityLabel && (
                                <span
                                  data-testid={`req-student-${req.id}`}
                                  className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary-subtle px-2.5 py-0.5 text-xs font-semibold text-primary"
                                >
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">person</span>
                                  <span>{studentIdentityLabel}</span>
                                </span>
                              )}
                              <span className="ui-code-pill">{humanizeDisciplineTag(requirementTypeLabel(req.type))}</span>
                              {req.isMandatory && (
                                <span className="rounded-md border border-status-error-border bg-status-error-bg px-2 py-0.5 text-xs font-bold text-status-error-text">Bắt buộc</span>
                              )}
                            </div>
                          </div>
                          <StatusBadge tone={badgeTone} label={badgeLabel} />
                        </div>

                        {/* Submitted artifact details */}
                        {req.latestArtifact ? (
                          <div className="mt-2.5 rounded-md border border-hairline bg-card p-2.5 text-ink-soft">
                            <div className="flex items-start justify-between gap-2">
                              <span className="min-w-0 font-semibold text-ink inline-flex flex-wrap items-center gap-1.5">
                                <span>{isLinkArtifact(req.latestArtifact) || req.type === 'LINK' || req.type === 'EXTERNAL_LINK' ? 'Liên kết minh chứng:' : 'Tệp minh chứng:'}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalDownloadError(null)
                                    setPreviewingArtifact({
                                      ...req.latestArtifact!,
                                      projectId: selectedItem.projectId,
                                      gateCode: selectedItem.gateCode,
                                      requirementId: req.id,
                                      requirementType: req.type,
                                    })
                                  }}
                                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline cursor-pointer"
                                  title="Xem chi tiết phiên bản và mở tài liệu minh chứng"
                                >
                                  <span className="material-symbols-outlined text-xs" aria-hidden="true">visibility</span>
                                  <span className="break-all" title={req.latestArtifact.linkUrl ?? req.latestArtifact.filename}>{evidenceArtifactLabel(req.latestArtifact)}</span>
                                </button>
                              </span>
                              <span className="shrink-0 whitespace-nowrap rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-muted">
                                Phiên bản v{req.latestArtifact.version}
                              </span>
                            </div>
                            <div className="mt-1 text-ink-muted">
                              Nộp bởi {formatSubmitter(req.latestArtifact.submittedByName, req.latestArtifact.submittedBy)} lúc {dateTimeLabel(req.latestArtifact.submittedAt)}
                            </div>
                            {req.latestArtifact.notes && (
                              <div className="mt-1 text-ink-muted italic">
                                Giải trình: "{req.latestArtifact.notes}"
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="mt-2 text-ink-muted italic">Sinh viên chưa nộp minh chứng cho yêu cầu này.</div>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <EvidenceDownloadButton projectId={selectedItem.projectId} gateCode={selectedItem.gateCode} requirement={req} />
                          {req.latestArtifact && !isLinkArtifact(req.latestArtifact) && req.type !== 'LINK' && req.type !== 'EXTERNAL_LINK' && Boolean(req.latestArtifact.downloadUrl) && !isQuarantined && (
                            <button
                              type="button"
                              onClick={() => setSplitTarget({
                                projectId: selectedItem.projectId,
                                gateCode: selectedItem.gateCode,
                                requirementId: req.id,
                                requirementTitle: req.title,
                                filename: req.latestArtifact!.filename,
                                version: req.latestArtifact!.version,
                                contentType: req.latestArtifact!.contentType,
                              })}
                              className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/30 bg-card px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary-subtle transition-colors"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">vertical_split</span>
                              <span>Xem song song</span>
                            </button>
                          )}
                          {req.templateDocumentId && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const blob = await downloadDepartmentDocument(req.templateDocumentId!)
                                  const url = URL.createObjectURL(blob)
                                  const a = document.createElement('a')
                                  a.href = url
                                  a.download = req.templateDocumentFileName || `bieu-mau-${req.templateDocumentId}`
                                  document.body.appendChild(a)
                                  a.click()
                                  a.remove()
                                  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
                                } catch (err) {
                                  setActionError(humanizeHttpError(err, 'Không thể tải tài liệu tham khảo của Khoa.'))
                                }
                              }}
                              title="Biểu mẫu chuẩn chính thức tải trên cổng FLM; đây là tài liệu hướng dẫn tham khảo do Khoa đính kèm."
                              className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-soft hover:border-primary hover:text-primary"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">description</span>
                              <span>Tài liệu tham khảo Khoa (Biểu mẫu chuẩn xem trên FLM)</span>
                            </button>
                          )}
                        </div>

                        {/* Per-Reviewer Verifications History (non-overwriting) */}
                        {verifications.length > 0 && (
                          <ul className="mt-2.5 space-y-1.5" aria-label="Tiến trình duyệt các phản biện">
                            {verifications.map((ver) => {
                              const vAccepted = ver.decision === 'ACCEPTED'
                              const vRejected = ver.decision === 'REJECTED'
                              return (
                                <li
                                  key={`${ver.assignmentId}-${ver.reviewerId}`}
                                  className={`rounded-md border px-2.5 py-1.5 text-xs ${
                                    vAccepted
                                      ? 'border-status-success-border bg-status-success-bg/50 text-status-success-text'
                                      : vRejected
                                      ? 'border-status-error-border bg-status-error-bg/60 text-status-error-text'
                                      : 'border-hairline bg-canvas text-ink-soft'
                                  }`}
                                >
                                  <strong>[{ver.reviewerName}]</strong> · {vAccepted ? '✓ Chấp thuận' : vRejected ? '✕ Yêu cầu sửa' : ver.decision}
                                  {ver.feedback ? `: ${ver.feedback}` : ''}
                                </li>
                              )
                            })}
                          </ul>
                        )}

                        {/* Reviewer Feedback & Actions (clean read-only strip when locked/decided) */}
                        {isActionBlocked || isQuarantined || isWaived ? (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-2.5 text-xs text-ink-muted">
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">lock</span>
                              <span>
                                {isDecided || isGateClosed
                                  ? 'Đợt thẩm định đã khóa chỉnh sửa.'
                                  : isAwaitingStudentPackage
                                    ? 'Đang chờ nhóm sinh viên nộp hồ sơ Chặng.'
                                    : isQuarantined
                                      ? 'Tệp đang cách ly bảo mật, chưa thể xác minh.'
                                      : 'Hạng mục được miễn nộp.'}
                              </span>
                            </span>
                            {(myVerification?.feedback || (verifications.length === 0 && req.reviewerFeedback)) && (
                              <span className="text-ink-soft">
                                Ghi chú: {myVerification?.feedback ?? req.reviewerFeedback}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-hairline/70 pt-2.5">
                            <input
                              type="text"
                              aria-label={`Nhận xét minh chứng ${req.title}`}
                              disabled={busy || loading}
                              placeholder="Nhận xét cụ thể của bạn cho minh chứng này (tùy chọn)..."
                              value={feedbackInput[`${selectedItem.id}:${req.id}`] ?? myVerification?.feedback ?? (verifications.length === 0 ? (req.reviewerFeedback ?? '') : '')}
                              onChange={(e) =>
                                setFeedbackInput((prev) => ({ ...prev, [`${selectedItem.id}:${req.id}`]: e.target.value }))
                              }
                              className="min-h-9 flex-1 rounded-md border border-hairline bg-card px-2.5 py-1 text-xs text-ink focus:border-primary focus:outline-hidden disabled:bg-canvas disabled:text-ink-muted"
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy || loading || !req.latestArtifact || isMyAccepted}
                              onClick={() => handleVerify(req.id, 'ACCEPTED')}
                            >
                              ✓ Duyệt đạt
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busy || loading || !req.latestArtifact}
                              onClick={() => handleVerify(req.id, 'REJECTED')}
                            >
                              ✕ Yêu cầu sửa
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Decision Section */}
              <div className="border-t border-hairline pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-ink-soft">
                  Kết luận Phản biện Chặng
                </h4>
                {isDecided ? (
                  <div className={`mt-2 flex items-center gap-2 rounded-lg border p-3 text-xs font-semibold ${selectedItem.status === 'REVOKED' ? 'border-status-error-border bg-status-error-bg text-status-error-text' : 'border-hairline border-l-4 border-l-status-success-text bg-card text-ink'}`}>
                    {selectedItem.status !== 'REVOKED' && (
                      <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">verified</span>
                    )}
                    <span>
                      {selectedItem.status === 'REVOKED'
                        ? 'Phân công thẩm định này đã bị thu hồi. Quyền cập nhật đã đóng.'
                        : `Đợt thẩm định này đã ghi nhận kết luận chính thức (${selectedItem.latestDecision ? displayLabel(selectedItem.latestDecision) : 'Đã chốt'}). Quyền thẩm định đã đóng băng.`}
                    </span>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted">
                    Quyết định đạt Chặng chỉ được kích hoạt khi <strong>toàn bộ minh chứng bắt buộc</strong> đã được xác minh đạt.
                  </p>
                )}

                {isDecided || isGateClosed || isAwaitingStudentPackage ? (
                  <div className="mt-3 space-y-2.5">
                    {reviewNotes.trim() ? (
                      <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)] px-3.5 py-3 text-xs">
                        <p className="font-bold text-ink-soft">Biên bản nhận xét đã lưu</p>
                        <p className="mt-1 whitespace-pre-wrap leading-relaxed text-ink">{reviewNotes}</p>
                      </div>
                    ) : null}
                    <div className="text-xs text-ink-muted">
                      {isDecided ? (
                        <span className={`font-semibold ${selectedItem.status === 'REVOKED' ? 'text-status-error-text' : 'text-status-success-text'}`}>
                          {selectedItem.status === 'REVOKED' ? 'Phân công đã thu hồi.' : 'Đã hoàn tất phiên thẩm định.'}
                        </span>
                      ) : isAwaitingStudentPackage ? (
                        <span id="pass-eligibility-reason" className="inline-flex items-center gap-1.5 font-semibold text-status-warning-text">
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">hourglass_top</span>
                          Đang chờ nhóm sinh viên bấm Gửi hồ sơ thẩm định.
                        </span>
                      ) : (
                        <span id="pass-eligibility-reason" className="inline-flex items-center gap-1.5 font-semibold text-ink-muted">
                          Phiên đánh giá Chặng đã kết thúc và chốt chỉnh sửa.
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mt-3">
                      <label htmlFor={reviewNotesId} className="block text-xs font-bold text-ink-soft">
                        Biên bản nhận xét &amp; Đánh giá chung của Hội đồng / Giảng viên thẩm định *
                      </label>
                      <textarea
                        id={reviewNotesId}
                        rows={3}
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        placeholder="Nhập chi tiết đánh giá, căn cứ quyết định, các điểm cần nhóm lưu ý..."
                        className="mt-1 w-full rounded-lg border border-hairline bg-card p-2.5 text-xs text-ink focus:border-primary focus:outline-hidden"
                      />
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-ink-muted">
                        {!allMandatoryAccepted ? (
                          <span id="pass-eligibility-reason" className="inline-flex items-center gap-1.5 font-semibold text-status-error-text">
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">error_outline</span>
                            Chưa đủ điều kiện đạt Chặng: Còn {mandatoryReqs.length - acceptedMandatoryCount} minh chứng bắt buộc chưa duyệt đạt.
                          </span>
                        ) : (
                          <span id="pass-eligibility-reason" className="inline-flex items-center gap-1.5 font-semibold text-status-success-text">
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                            Đủ điều kiện phê duyệt đạt Chặng cho đợt thẩm định này.
                          </span>
                        )}
                      </div>

                      <div className="review-gate-decisions flex min-w-0 max-w-full flex-wrap items-center gap-2.5">
                        <Button
                          variant="danger"
                          disabled={busy || loading}
                          onClick={() => handleDecision('REVISION_REQUIRED')}
                        >
                          Yêu cầu nhóm chỉnh sửa
                        </Button>
                        <Button
                          variant="primary"
                          disabled={!allMandatoryAccepted || busy || loading}
                          aria-describedby="pass-eligibility-reason"
                          onClick={() => handleDecision('PASSED')}
                          title={!allMandatoryAccepted ? 'Cần duyệt đạt toàn bộ minh chứng bắt buộc trước' : undefined}
                        >
                          {busy ? 'Đang lưu...' : 'Xác nhận Đạt Chặng'}
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </div>
              {Number.isInteger(Number(selectedItem.projectId)) && Number(selectedItem.projectId) > 0 && (
                <div className="mt-4 space-y-4">
                  <ProjectChecklistPanel
                    key={`${selectedItem.projectId}-${selectedItem.gateCode}`}
                    projectId={Number(selectedItem.projectId)}
                    gateCode={selectedItem.gateCode}
                    hideOnNotFound
                  />
                  <GateAnchoredCommentsCard
                    key={`comments-${selectedItem.projectId}-${selectedItem.gateCode}`}
                    projectId={Number(selectedItem.projectId)}
                    gateCode={selectedItem.gateCode}
                    canCreate={!isDecided && !isGateClosed}
                    canResolve={!isDecided && !isGateClosed}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Exact Artifact Version Preview Modal */}
      {previewingArtifact && (() => {
        const isLink = isLinkArtifact(previewingArtifact) || previewingArtifact.requirementType === 'LINK' || previewingArtifact.requirementType === 'EXTERNAL_LINK'
        const safeUrl = isLink ? safeEvidenceLink(previewingArtifact.linkUrl ?? previewingArtifact.filename) : null
        const canAccessFile = !isLink && Boolean(previewingArtifact.downloadUrl)
        return (
          <>
            <Modal
              open={!previewDocOpen}
              title="Chi tiết thông tin minh chứng"
              description="Xem thông tin chi tiết phiên bản tệp đã nộp"
              onClose={() => { setPreviewingArtifact(null); setPreviewDocOpen(false); setModalDownloadError(null) }}
            >
              <div className="space-y-3 text-xs">
                <div className="rounded-lg border border-hairline bg-canvas p-3 space-y-2">
                  <div className="flex min-w-0 justify-between gap-3">
                    <span className="shrink-0 text-ink-muted">{isLink ? 'Liên kết ngoài:' : 'Tên tệp:'}</span>
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 break-all font-bold text-primary hover:underline"
                        title={previewingArtifact.linkUrl ?? previewingArtifact.filename}
                      >
                        {evidenceArtifactLabel(previewingArtifact)}
                      </a>
                    ) : canAccessFile ? (
                      <button
                        type="button"
                        onClick={() => setPreviewDocOpen(true)}
                        className="min-w-0 break-all text-right font-bold text-primary hover:underline"
                        title={previewingArtifact.filename}
                      >
                        {evidenceArtifactLabel(previewingArtifact)}
                      </button>
                    ) : (
                      <span className="min-w-0 break-all font-bold text-ink" title={previewingArtifact.linkUrl ?? previewingArtifact.filename}>{evidenceArtifactLabel(previewingArtifact)}</span>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Phiên bản thẩm định:</span>
                    <span className="rounded-md bg-primary-subtle px-2 py-0.5 font-bold text-primary">v{previewingArtifact.version}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Người nộp:</span>
                    <span className="font-semibold text-ink-soft">{formatSubmitter(previewingArtifact.submittedByName, previewingArtifact.submittedBy)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Thời gian nộp:</span>
                    <span className="font-semibold text-ink-soft">{dateTimeLabel(previewingArtifact.submittedAt)}</span>
                  </div>
                  {previewingArtifact.notes && (
                    <div className="border-t border-hairline/60 pt-2">
                      <span className="text-ink-muted block mb-0.5">Ghi chú nộp bài:</span>
                      <p className="italic text-ink-soft">"{previewingArtifact.notes}"</p>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-primary/20 bg-primary-subtle p-3 text-primary">
                  <p className="font-semibold text-xs">
                    {isLink ? 'Minh chứng dạng liên kết:' : 'Chế độ bảo mật lưu trữ:'}
                  </p>
                  <p className="mt-1 text-xs text-ink-soft">
                    {isLink
                      ? 'Minh chứng được mở ngoài hệ thống. Quyền truy cập nội dung do dịch vụ đích quản lý; không có tệp để tải từ hệ thống.'
                      : 'Tệp được tải xuống qua kết nối có xác thực. Hệ thống kiểm tra quyền truy cập và cung cấp đúng phiên bản đã nộp.'}
                  </p>
                </div>

                {modalDownloadError && (
                  <p role="alert" className="text-xs font-medium text-status-error-text">{modalDownloadError}</p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">open_in_new</span>
                      <span>Mở liên kết ngoài</span>
                    </a>
                  )}
                  {canAccessFile && (
                    <>
                      <Button variant="primary" size="sm" icon="visibility" onClick={() => setPreviewDocOpen(true)}>
                        Xem trước tài liệu
                      </Button>
                      <Button variant="secondary" size="sm" icon="download" disabled={modalDownloading} onClick={() => void downloadPreviewingArtifact()}>
                        {modalDownloading ? 'Đang tải…' : 'Tải tệp xuống'}
                      </Button>
                    </>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => { setPreviewingArtifact(null); setPreviewDocOpen(false); setModalDownloadError(null) }}>Đóng</Button>
                </div>
              </div>
            </Modal>

            {previewDocOpen && canAccessFile && (
              <DocumentPreviewModal
                open
                fileName={previewingArtifact.filename}
                fileSize={previewingArtifact.sizeBytes}
                contentType={previewingArtifact.contentType}
                loadBlob={(signal) => fetchEvidenceViaPreviewToken(
                  previewingArtifact.projectId,
                  previewingArtifact.gateCode,
                  previewingArtifact.requirementId,
                  previewingArtifact.version,
                  signal,
                )}
                loadSafePreview={(signal) => getEvidenceSafePreview(
                  previewingArtifact.projectId,
                  previewingArtifact.gateCode,
                  previewingArtifact.requirementId,
                  previewingArtifact.version,
                  signal,
                )}
                loadStreamPdf={(signal) => fetchGateEvidenceStreamPdf(
                  previewingArtifact.projectId,
                  previewingArtifact.gateCode,
                  previewingArtifact.requirementId,
                  previewingArtifact.version,
                  signal,
                )}
                annotationContext={{
                  projectId: Number(previewingArtifact.projectId),
                  targetType: 'GATE_EVIDENCE',
                  targetId: Number(previewingArtifact.requirementId),
                  fileVersion: previewingArtifact.version,
                  gateCode: previewingArtifact.gateCode,
                }}
                onDownload={() => void downloadPreviewingArtifact()}
                onClose={() => setPreviewDocOpen(false)}
              />
            )}
          </>
        )
      })()}
    </div>
  )
}
