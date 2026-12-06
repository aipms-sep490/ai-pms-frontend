import { useEffect, useId, useMemo, useState, type ChangeEvent, type DragEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useExecutionAccess } from '../execution/context/ExecutionAccessContext'
import * as api from '../../services/api/cold.api'
import type { ColdChecklist, ColdChecklistItem, ColdSubmission } from '../../services/api/cold.api'
import { getProject } from '../../services/api/projects.api'
import { HttpError } from '../../services/http/http-client'
import { coldPackageStatusLabel, coldScopeLabel, formatColdDateTime, formatFileSize } from './cold-types'
import { coldError, coldNeedsAuthoritativeRefresh } from './cold-errors'
import { ColdBadge, ColdError, ColdLoading, ColdShell } from './cold-ui'
import { Button } from '../../components/ui/Button'
import { DocumentPreviewModal } from '../../components/ui/DocumentPreviewModal'
import { getColdSubmissionFileSafePreview } from '../../services/api/office-preview.api'
import { ActionVerdict } from '../../components/ui/ActionVerdict'
import { FilterToolbar } from '../../components/ui/FilterToolbar'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { Modal } from '../../components/ui/Modal'
import { ScanStatusBadge } from '../../components/ui/ScanStatusBadge'
import { WorkspaceEmptyState } from '../../components/ui/WorkspaceState'
import { displayLabel } from '../../components/ui/display-label'
import { SubmissionPreflightPanel } from '../ai-suite/SubmissionPreflightPanel'

type StatusFilter = 'ALL' | 'MISSING' | 'DRAFT' | 'SUBMITTED' | 'LOCKED'
type RequiredFilter = 'ALL' | 'REQUIRED' | 'OPTIONAL'

const ACCEPTED_FILE_EXTENSIONS = '.pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.zip,.mp4'

function formatColdBlocker(code: string, items: ColdChecklistItem[]): string {
  const reqMatch = /^COLD_REPORT_REQUIRED:(\d+)$/i.exec(code)
  if (reqMatch) {
    const item = items.find((entry) => String(entry.id) === reqMatch[1])
    if (item) return `Còn thiếu báo cáo bắt buộc: ${item.name} (${item.reportType})`
  }
  const notSubMatch = /^COLD_REPORT_NOT_SUBMITTED:(\d+)$/i.exec(code)
  if (notSubMatch) {
    const item = items.find((entry) => String(entry.id) === notSubMatch[1])
    if (item) return `Báo cáo bắt buộc chưa bấm nộp: ${item.name} (${item.reportType})`
  }
  return code
}

function fileIconName(fileName: string): string {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.pdf')) return 'picture_as_pdf'
  if (lower.endsWith('.doc') || lower.endsWith('.docx')) return 'description'
  if (lower.endsWith('.xls') || lower.endsWith('.xlsx') || lower.endsWith('.csv')) return 'table_chart'
  if (lower.endsWith('.ppt') || lower.endsWith('.pptx')) return 'slideshow'
  if (lower.endsWith('.zip') || lower.endsWith('.rar') || lower.endsWith('.7z')) return 'folder_zip'
  if (/\.(png|jpe?g|webp|gif)$/.test(lower)) return 'image'
  if (/\.(mp4|mov|webm|mkv)$/.test(lower)) return 'movie'
  return 'draft'
}

function itemStateKey(latest: ColdSubmission | null): 'missing' | 'draft' | 'submitted' | 'locked' {
  if (!latest) return 'missing'
  if (latest.status === 'DRAFT') return 'draft'
  if (latest.status === 'SUBMITTED') return 'submitted'
  return 'locked'
}

function itemStateIcon(state: 'missing' | 'draft' | 'submitted' | 'locked'): string {
  if (state === 'locked') return 'lock'
  if (state === 'submitted') return 'check_circle'
  if (state === 'draft') return 'edit_note'
  return 'radio_button_unchecked'
}

export function ColdChecklistPage() {
  const { project, actor, routeBase, canManageStructure } = useExecutionAccess()
  return (
    <ColdChecklistBody
      key={project.id}
      projectId={project.id}
      projectCode={project.code}
      projectTitle={project.title}
      projectStatus={project.status}
      actor={actor}
      routeBase={routeBase}
      canManageStructure={canManageStructure}
    />
  )
}

/** NAV-01: Read-only Department Staff route inside DepartmentProjectLayout (without ExecutionAccessContext). */
export function DepartmentColdChecklistPage() {
  const { projectId } = useParams()
  const numericId = Number(projectId)
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    return <ColdError message="Mã đồ án không hợp lệ để xem hồ sơ Chấm nguội." />
  }
  return (
    <ColdChecklistBody
      key={numericId}
      projectId={numericId}
      projectTitle="Hồ sơ đồ án"
      actor="department"
      routeBase={`/department/projects/${numericId}`}
      canManageStructure={false}
    />
  )
}

function ColdChecklistBody({ projectId, projectCode, projectTitle, projectStatus, actor, routeBase, canManageStructure }: {
  projectId: number; projectCode?: string; projectTitle: string; projectStatus?: string; actor: string; routeBase: string; canManageStructure: boolean
}) {
  const [checklist, setChecklist] = useState<ColdChecklist | null>(null)
  const [progress, setProgress] = useState<api.ColdProgress | null>(null)
  const [fetchedProject, setFetchedProject] = useState<{ code?: string; title?: string; status?: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [notApplied, setNotApplied] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [lockConfirmOpen, setLockConfirmOpen] = useState(false)
  const [locking, setLocking] = useState(false)
  const [openingNext, setOpeningNext] = useState(false)
  const [openItemId, setOpenItemId] = useState<number | null>(null)
  const [revision, setRevision] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [requiredFilter, setRequiredFilter] = useState<RequiredFilter>('ALL')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(''); setNotApplied(false)
    Promise.all([
      api.getColdChecklist(projectId, controller.signal),
      api.getColdProgress ? api.getColdProgress(projectId, controller.signal).catch(() => null) : Promise.resolve(null),
      projectStatus ? Promise.resolve(null) : getProject(projectId).catch(() => null),
    ])
      .then(([chk, prog, proj]) => {
        if (!controller.signal.aborted) {
          setChecklist(chk)
          if (prog) setProgress(prog)
          if (proj) setFetchedProject({ code: proj.code, title: proj.title, status: proj.status })
        }
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        if (reason instanceof HttpError && reason.status === 404) {
          setChecklist(null)
          setNotApplied(true)
          setError('')
        } else {
          setError(coldError(reason))
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [projectId, projectStatus, revision])

  function reload() { setRevision((value) => value + 1) }

  function replaceItem(updated: ColdSubmission, successMessage?: string) {
    setChecklist((current) => current && {
      ...current,
      items: current.items.map((item) => item.id === updated.checklistItemId ? { ...item, latest: updated } : item),
    })
    if (successMessage) setNotice(successMessage)
    reload()
  }

  const items = checklist?.items ?? []
  const rawLockBlockers = Array.from(new Set(checklist?.blockers ?? []))
  const formattedLockBlockers = rawLockBlockers.map((code) => formatColdBlocker(code, items))
  const monitoringBlockers = rawLockBlockers
    .filter((code) => code !== 'LEADER_REQUIRED' && code !== 'COLD_PACKAGE_LOCKED')
    .map((code) => formatColdBlocker(code, items))
  const isMonitoringActor = actor !== 'student'
  const showStudentLockVerdict = Boolean(checklist && !isMonitoringActor && (canManageStructure || checklist.canLock))

  const statusCounts = useMemo(() => {
    const counts = { ALL: items.length, MISSING: 0, DRAFT: 0, SUBMITTED: 0, LOCKED: 0 }
    for (const item of items) {
      if (!item.latest) counts.MISSING += 1
      else if (item.latest.status === 'DRAFT') counts.DRAFT += 1
      else if (item.latest.status === 'SUBMITTED') counts.SUBMITTED += 1
      else counts.LOCKED += 1
    }
    return counts
  }, [items])

  const requiredStats = useMemo(() => {
    const req = items.filter((item) => item.required)
    const done = req.filter((item) => item.latest && item.latest.status !== 'DRAFT').length
    const totalSubmittedOrLocked = statusCounts.SUBMITTED + statusCounts.LOCKED
    const numerator = req.length > 0 ? done : totalSubmittedOrLocked
    const denominator = req.length > 0 ? req.length : items.length
    const pct = denominator > 0 ? Math.min(100, Math.round((numerator / denominator) * 100)) : (checklist?.status === 'LOCKED' ? 100 : 0)
    return { total: req.length, done, pct }
  }, [items, statusCounts.SUBMITTED, statusCounts.LOCKED, checklist?.status])

  const nextPendingItem = useMemo(() => {
    const isPending = (item: ColdChecklistItem) => item.canWrite && (!item.latest || item.latest.status === 'DRAFT')
    return items.find((item) => item.required && isPending(item)) ?? items.find(isPending) ?? null
  }, [items])

  async function openItemForSubmission(target: ColdChecklistItem) {
    if (openingNext) return
    setError('')
    if (target.latest?.status === 'DRAFT') {
      setOpenItemId(target.id)
      return
    }
    if (!target.latest && target.canWrite) {
      setOpeningNext(true)
      try {
        const draft = await api.saveColdDraft(target.id, { expectedLatestVersion: 0 })
        replaceItem(draft)
        setOpenItemId(target.id)
      } catch (reason) {
        setError(coldError(reason))
        if (coldNeedsAuthoritativeRefresh(reason)) reload()
      } finally {
        setOpeningNext(false)
      }
    }
  }

  async function confirmLockPackage() {
    if (!checklist || locking) return
    setLocking(true)
    setError('')
    setNotice('')
    try {
      const updated = await api.lockColdChecklist(projectId, checklist.concurrencyToken)
      setChecklist(updated)
      setLockConfirmOpen(false)
      setNotice('Đã khóa gói hồ sơ Chấm nguội (LOCKED). Khoa có thể tiến hành phân công người chấm thành phần COLD.')
      reload()
    } catch (reason) {
      setError(coldError(reason))
      setLockConfirmOpen(false)
      if (coldNeedsAuthoritativeRefresh(reason)) reload()
    } finally {
      setLocking(false)
    }
  }

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((item) => {
      if (statusFilter === 'MISSING' && item.latest) return false
      if (statusFilter === 'DRAFT' && item.latest?.status !== 'DRAFT') return false
      if (statusFilter === 'SUBMITTED' && item.latest?.status !== 'SUBMITTED') return false
      if (statusFilter === 'LOCKED' && (!item.latest || (item.latest.status !== 'LOCKED' && item.latest.status !== 'REVIEWED'))) return false
      if (requiredFilter === 'REQUIRED' && !item.required) return false
      if (requiredFilter === 'OPTIONAL' && item.required) return false
      if (!q) return true
      const reportTypeLabel = displayLabel(item.reportType).toLowerCase()
      const scopeText = coldScopeLabel(item.scope).toLowerCase()
      return item.name.toLowerCase().includes(q)
        || item.reportType.toLowerCase().includes(q)
        || reportTypeLabel.includes(q)
        || scopeText.includes(q)
    })
  }, [items, requiredFilter, search, statusFilter])

  const activeChips = [
    ...(search.trim() ? [{ id: 'search', label: 'Từ khóa', value: search.trim() }] : []),
    ...(statusFilter !== 'ALL' ? [{
      id: 'status',
      label: 'Trạng thái',
      value: ({ MISSING: 'Chưa tạo', DRAFT: 'Bản nháp', SUBMITTED: 'Đã nộp', LOCKED: 'Đã khóa' })[statusFilter],
    }] : []),
    ...(requiredFilter !== 'ALL' ? [{
      id: 'required',
      label: 'Phân loại',
      value: requiredFilter === 'REQUIRED' ? 'Bắt buộc' : 'Tùy chọn',
    }] : []),
  ]

  function removeChip(id: string) {
    if (id === 'search') setSearch('')
    if (id === 'status') setStatusFilter('ALL')
    if (id === 'required') setRequiredFilter('ALL')
  }

  function clearFilters() {
    setSearch('')
    setStatusFilter('ALL')
    setRequiredFilter('ALL')
  }

  const effectiveProjectStatus = (projectStatus ?? fetchedProject?.status ?? '').toUpperCase()
  const effectiveProjectCode = projectCode ?? fetchedProject?.code
  const effectiveProjectTitle = projectCode || !fetchedProject?.title ? projectTitle : fetchedProject.title
  const isProjectFinalized = effectiveProjectStatus === 'COMPLETED' || effectiveProjectStatus === 'ARCHIVED'

  const gradingRows = progress?.grading ?? []
  const totalRequiredEvaluators = gradingRows.reduce((sum, g) => sum + Math.max(0, g.requiredEvaluators), 0)
  const totalAssignedEvaluators = gradingRows.reduce((sum, g) => sum + Math.max(0, g.assignedEvaluators), 0)
  const totalFinalizedEvaluators = gradingRows.reduce((sum, g) => sum + Math.max(0, g.finalizedEvaluators), 0)
  const isColdGradingCompleted = Boolean(
    !isProjectFinalized
    && checklist?.status === 'LOCKED'
    && gradingRows.length > 0
    && totalRequiredEvaluators > 0
    && gradingRows.every((g) => g.requiredEvaluators > 0 && g.finalizedEvaluators >= g.requiredEvaluators),
  )
  const isColdGradingInProgress = Boolean(
    !isProjectFinalized
    && !isColdGradingCompleted
    && checklist?.status === 'LOCKED'
    && (totalAssignedEvaluators > 0 || totalFinalizedEvaluators > 0),
  )

  const isLocked = checklist?.status === 'LOCKED'
  const packageBadgeLabel = isProjectFinalized
    ? 'Đã hoàn tất & công bố'
    : isColdGradingCompleted
      ? 'Đã chấm xong'
      : isColdGradingInProgress
        ? 'Đang chấm nguội'
        : coldPackageStatusLabel(progress?.packageStatus ?? checklist?.status ?? 'OPEN')

  const summaryTitle = isProjectFinalized
    ? 'Hồ sơ Chấm nguội đã hoàn tất & lưu trữ bất biến'
    : isColdGradingCompleted
      ? `Hồ sơ Chấm nguội đã chấm hoàn tất (${totalFinalizedEvaluators}/${totalRequiredEvaluators} lượt chốt)`
      : isColdGradingInProgress
        ? `Đã phân công giám khảo Chấm nguội (${totalFinalizedEvaluators}/${totalRequiredEvaluators} lượt đã chốt)`
        : isLocked
          ? 'Gói hồ sơ Chấm nguội đã khóa — sẵn sàng chuyển hội đồng chấm'
          : requiredStats.total > 0
            ? requiredStats.done >= requiredStats.total
              ? `Đã hoàn tất ${requiredStats.done}/${requiredStats.total} báo cáo bắt buộc`
              : `Tiến độ nộp: ${requiredStats.done}/${requiredStats.total} báo cáo bắt buộc`
            : `Tiến độ nộp: ${statusCounts.SUBMITTED + statusCounts.LOCKED}/${items.length} báo cáo`

  const readyForGrading = Boolean(progress?.ready || isLocked)

  return <ColdShell
    title="Chấm nguội theo ngành"
    projectTitle={effectiveProjectTitle}
    eyebrow={effectiveProjectCode ? `Chấm nguội · ${effectiveProjectCode}` : `Chấm nguội · ${effectiveProjectTitle}`}
    backTo={actor === 'student' ? undefined : actor === 'department' ? `${routeBase}/final-submission` : `${routeBase}/workspace`}
    description={actor === 'student' ? 'Tải tệp và nộp đủ các báo cáo bắt buộc trước hạn, sau đó Trưởng nhóm khóa gói để hội đồng chấm.' : 'Theo dõi tiến độ nộp báo cáo chấm nguội của nhóm theo từng ngành và cá nhân.'}
    action={
      <Button variant="secondary" size="sm" icon="refresh" aria-label="Làm mới" onClick={reload} disabled={loading} />
    }
  >
    {loading && !checklist ? <ColdLoading /> : notApplied && !checklist ? (
      <WorkspaceEmptyState
        title="Chưa áp dụng danh mục Chấm nguội (Cold)"
        message={
          actor === 'department'
            ? 'Đồ án này chưa được gán mẫu danh mục Chấm nguội (Cold). Bộ môn chủ trì có thể áp dụng mẫu báo cáo từ trang Quản lý mẫu Chấm nguội nếu học kỳ yêu cầu chấm nguội riêng.'
            : actor === 'student'
              ? 'Khoa / Bộ môn chưa áp dụng danh mục báo cáo Chấm nguội (Cold) cho đồ án này. Bạn có thể tiếp tục chuẩn bị hồ sơ tại mục Bàn giao cuối kỳ.'
              : 'Khoa / Bộ môn chủ trì chưa áp dụng mẫu hồ sơ Chấm nguội (Cold) cho đồ án này. Bạn vẫn có thể kiểm tra trực tiếp bản nháp Final Submission và ký khóa hồ sơ Tiền-Defense.'
        }
        action={
          <Link
            className="cold-button"
            to={
              actor === 'department'
                ? '/department/cold-templates'
                : actor === 'student'
                  ? '/project/final-submission'
                  : `${routeBase}/final-submission`
            }
          >
            {actor === 'department' ? 'Mở Quản lý mẫu Chấm nguội' : 'Quay lại Gói bàn giao cuối'}
          </Link>
        }
      />
    ) : error && !checklist ? <ColdError message={error} retry={reload} /> : !checklist ? <WorkspaceEmptyState title="Chưa có checklist báo cáo" message="Hệ thống chưa trả về checklist chấm nguội cho đồ án này." /> : <>
      {error && <ColdError message={error} retry={reload} />}
      {notice && (
        <div className="mb-3">
          <InlineAlert tone="success">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{notice}</p>
              {!isMonitoringActor && !isLocked && nextPendingItem && (
                <button
                  type="button"
                  className="cold-button cold-button--compact"
                  disabled={openingNext}
                  onClick={() => void openItemForSubmission(nextPendingItem)}
                >
                  Nộp tiếp: {nextPendingItem.name} →
                </button>
              )}
            </div>
          </InlineAlert>
        </div>
      )}

      {/* Compact Readiness & Progress Hero Card */}
      <section className="cold-summary-card" aria-label="Tiến độ hồ sơ chấm nguội">
        <div className="cold-summary-top">
          <div className="cold-summary-lead">
            <div className="cold-summary-eyebrow">
              <span className={`cold-badge ${isLocked ? 'cold-badge--locked' : 'cold-badge--draft'}`}>
                {packageBadgeLabel}
              </span>
              <span className="cold-deadline-pill">
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">schedule</span>
                Hạn nộp: {formatColdDateTime(checklist.deadline)}
              </span>
              {checklist.lockedAt && (
                <span className="cold-deadline-pill cold-deadline-pill--locked">
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">verified</span>
                  Đã khóa: {formatColdDateTime(checklist.lockedAt)}
                </span>
              )}
            </div>
            <h2 className="cold-summary-title">{summaryTitle}</h2>
          </div>

          <div className="cold-summary-actions">
            {checklist.canLock && !isLocked && (
              projectStatus === 'FINAL_SUBMISSION' ? (
                <Button
                  type="button"
                  size="sm"
                  icon="lock"
                  disabled={locking}
                  onClick={() => setLockConfirmOpen(true)}
                >
                  {locking ? 'Đang khóa gói…' : 'Khóa gói chấm nguội'}
                </Button>
              ) : (
                <Link
                  className="cold-button"
                  to={actor === 'student' ? '/project/final-submission' : `${routeBase}/final-submission`}
                  title="Chuyển sang Bàn giao cuối kỳ để nộp đủ hạng mục và gửi GVHD Chính ký khóa đồng thời"
                >
                  Tiếp tục Bàn giao &amp; Gửi GVHD duyệt →
                </Link>
              )
            )}
            {!isMonitoringActor && !isLocked && !checklist.canLock && nextPendingItem && (
              <Button
                type="button"
                size="sm"
                icon="upload_file"
                disabled={openingNext}
                onClick={() => void openItemForSubmission(nextPendingItem)}
              >
                {openingNext ? 'Đang mở…' : 'Nộp báo cáo tiếp theo →'}
              </Button>
            )}
            {actor === 'department' && (
              isProjectFinalized ? (
                <>
                  <Link
                    to={`${routeBase}/archive-view`}
                    className="cold-button cold-button--secondary"
                  >
                    Hồ sơ lưu trữ
                  </Link>
                  <Link
                    to={`${routeBase}/result`}
                    className="cold-button"
                  >
                    Xem kết quả đã công bố →
                  </Link>
                </>
              ) : isColdGradingCompleted ? (
                <Link
                  to={`${routeBase}/result`}
                  className="cold-button"
                >
                  Xem điểm &amp; Công bố kết quả →
                </Link>
              ) : isColdGradingInProgress ? (
                <Link
                  to={`${routeBase}/evaluators`}
                  className="cold-button cold-button--secondary"
                >
                  Theo dõi tiến độ chấm →
                </Link>
              ) : (
                <Link
                  to={`${routeBase}/evaluators`}
                  className={isLocked ? 'cold-button' : 'cold-button cold-button--secondary'}
                >
                  {isLocked ? 'Phân công người chấm ngay →' : 'Quay lại Phân công người chấm'}
                </Link>
              )
            )}
          </div>
        </div>

        <div className="cold-progress-row">
          <div className="cold-progress-bar" role="progressbar" aria-valuenow={requiredStats.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Tỷ lệ hoàn thành báo cáo bắt buộc">
            <span className={requiredStats.pct >= 100 || isLocked ? 'is-complete' : ''} style={{ width: `${requiredStats.pct}%` }} />
          </div>
          <span className="cold-progress-pct">{requiredStats.pct}%</span>
        </div>

        <div className="cold-summary-metrics">
          <span className="cold-metric-item">Hiển thị: <strong>{progress?.visibleReports ?? items.length}</strong></span>
          <span className="cold-metric-item">Bắt buộc: <strong>{requiredStats.done}/{requiredStats.total}</strong></span>
          <span className="cold-metric-item">Đã nộp: <strong>{progress?.submittedReports ?? (statusCounts.SUBMITTED + statusCounts.LOCKED)}</strong></span>
          <span className="cold-metric-item">Đã khóa: <strong>{progress?.lockedReports ?? statusCounts.LOCKED}</strong></span>
          <span className={`cold-metric-pill ${readyForGrading ? 'cold-metric-pill--ready' : 'cold-metric-pill--pending'}`}>
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">{readyForGrading ? 'verified' : 'pending'}</span>
            {isProjectFinalized
              ? 'Kết quả: Đã chấm & công bố'
              : isColdGradingCompleted
                ? `Chấm nguội: Hoàn tất (${totalFinalizedEvaluators}/${totalRequiredEvaluators})`
                : isColdGradingInProgress
                  ? `Đang chấm: ${totalFinalizedEvaluators}/${totalRequiredEvaluators} lượt chốt`
                  : `Sẵn sàng chấm: ${readyForGrading ? 'Đạt' : 'Chưa đạt'}`}
          </span>
        </div>
      </section>

      {showStudentLockVerdict && !isLocked && (
        <div className="mb-4">
          <ActionVerdict
            actions={[{ code: 'LOCK_COLD_PACKAGE', allowed: checklist.canLock, reasons: formattedLockBlockers }]}
            actionCode="LOCK_COLD_PACKAGE"
            status="ready"
            okLabel="Đủ điều kiện khóa gói"
            blockedLabel="Chưa đủ điều kiện khóa gói"
          />
        </div>
      )}

      {isMonitoringActor && checklist && (
        <div className="mb-4">
          <InlineAlert tone={isLocked ? 'success' : 'info'}>
            <div className="space-y-2">
              <p className="font-semibold">
                {isProjectFinalized
                  ? 'Đồ án đã hoàn thành & công bố kết quả'
                  : isColdGradingCompleted
                    ? 'Hồ sơ Chấm nguội (COLD) đã được chấm hoàn tất'
                    : isColdGradingInProgress
                      ? 'Hồ sơ Chấm nguội (COLD) đang được hội đồng chấm điểm'
                      : isLocked
                        ? 'Gói hồ sơ Chấm nguội (COLD) đã khóa (LOCKED)'
                        : 'Hồ sơ Chấm nguội đang mở — chờ nhóm sinh viên nộp và khóa gói'}
              </p>
              <p className="text-xs leading-relaxed">
                {isProjectFinalized
                  ? 'Toàn bộ minh chứng Chấm nguội đã được chấm xong, chốt bất biến và lưu trữ để đối chiếu học vụ.'
                  : isColdGradingCompleted
                    ? `Tất cả giám khảo Chấm nguội đã chốt điểm (${totalFinalizedEvaluators}/${totalRequiredEvaluators} lượt). Bộ môn có thể sang màn hình Kết quả để tổng hợp và công bố điểm.`
                    : isColdGradingInProgress
                      ? `Đã phân công ${totalAssignedEvaluators}/${totalRequiredEvaluators} giám khảo Chấm nguội (${totalFinalizedEvaluators} lượt đã chốt điểm). Bộ môn có thể theo dõi tiến độ tại màn hình Phân công người chấm.`
                      : isLocked
                        ? 'Toàn bộ minh chứng Chấm nguội đã được chốt bất biến. Bộ môn có thể quay lại màn hình Phân công người chấm để gán giám khảo cho thành phần COLD.'
                        : 'Sinh viên cần tải tệp và bấm nộp đủ các báo cáo bắt buộc bên dưới, sau đó Trưởng nhóm sinh viên bấm Khóa gói chấm nguội (LOCK). Sau khi gói chuyển sang Đã khóa, Khoa mới có thể phân công người chấm thành phần COLD.'}
              </p>
              {!isLocked && monitoringBlockers.length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  {monitoringBlockers.map((reason, idx) => (
                    <li key={`${reason}-${idx}`}>{reason}</li>
                  ))}
                </ul>
              )}
            </div>
          </InlineAlert>
        </div>
      )}

      <div className="cold-panel">
        <div className="cold-panel-heading">
          <div className="cold-panel-heading-left">
            <h2>Danh sách báo cáo</h2>
            <span className="cold-count-chip">{items.length} đầu mục</span>
          </div>
          {checklist.items.length > 0 && (
            <span className="cold-panel-deadline">
              {statusCounts.SUBMITTED + statusCounts.LOCKED}/{items.length} đã nộp
            </span>
          )}
        </div>

        {checklist.items.length > 0 && (
          <div className="border-b border-hairline px-5 py-3">
            <FilterToolbar
              embedded
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder="Tìm tên hoặc loại báo cáo…"
              searchLabel="Tìm báo cáo chấm nguội"
              tabsLabel="Lọc theo trạng thái báo cáo"
              activeTab={statusFilter}
              onTabChange={(value) => setStatusFilter(value as StatusFilter)}
              tabs={[
                { value: 'ALL', label: 'Tất cả', count: statusCounts.ALL },
                { value: 'MISSING', label: 'Chưa tạo', count: statusCounts.MISSING },
                { value: 'DRAFT', label: 'Bản nháp', count: statusCounts.DRAFT },
                { value: 'SUBMITTED', label: 'Đã nộp', count: statusCounts.SUBMITTED },
                { value: 'LOCKED', label: 'Đã khóa', count: statusCounts.LOCKED },
              ]}
              controls={
                <label className="ft-select-wrap">
                  <span className="sr-only">Yêu cầu báo cáo</span>
                  <select
                    aria-label="Phân loại bắt buộc"
                    value={requiredFilter}
                    onChange={(event) => setRequiredFilter(event.target.value as RequiredFilter)}
                    className="ft-select"
                  >
                    <option value="ALL">Tất cả yêu cầu</option>
                    <option value="REQUIRED">Bắt buộc</option>
                    <option value="OPTIONAL">Tùy chọn</option>
                  </select>
                </label>
              }
              activeChips={activeChips}
              onRemoveChip={removeChip}
              onClearAll={clearFilters}
              hasActiveFilters={activeChips.length > 0}
              resultSummary={activeChips.length > 0 ? `Hiển thị ${filteredItems.length} / ${checklist.items.length} báo cáo` : undefined}
            />
          </div>
        )}

        {checklist.items.length === 0 ? (
          <WorkspaceEmptyState title="Chưa có checklist báo cáo" message="Chưa có checklist báo cáo nào được áp dụng cho đồ án này." />
        ) : filteredItems.length === 0 ? (
          <WorkspaceEmptyState
            title="Không tìm thấy báo cáo phù hợp"
            message="Thử điều chỉnh từ khóa hoặc bỏ bộ lọc trạng thái để xem đầy đủ danh sách báo cáo."
            action={<button type="button" className="cold-button cold-button--secondary" onClick={clearFilters}>Xóa bộ lọc</button>}
          />
        ) : (
          <ul className="cold-list">
            {filteredItems.map((item) => (
              <ColdItemRow
                key={item.id}
                item={item}
                editorOpen={openItemId === item.id}
                onSetEditorOpen={(open) => setOpenItemId(open ? item.id : null)}
                onChanged={replaceItem}
                onConflict={reload}
              />
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4">
        <SubmissionPreflightPanel projectId={projectId} target="COLD" />
      </div>

      {lockConfirmOpen && (
        <Modal
          open
          title="Xác nhận khóa gói hồ sơ Chấm nguội (LOCK)"
          busy={locking}
          onClose={() => setLockConfirmOpen(false)}
        >
          <div className="space-y-4 text-sm text-ink-soft">
            <p>
              Sau khi khóa gói Chấm nguội, toàn bộ các báo cáo đã nộp sẽ chuyển sang trạng thái bất biến (<strong className="text-ink">LOCKED</strong>) để Khoa phân công hội đồng chấm nguội.
            </p>
            <p className="rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text">
              Thao tác này không thể tự mở lại từ giao diện sinh viên. Hãy chắc chắn tất cả tệp báo cáo đã đầy đủ và chính xác.
            </p>
            <div className="flex flex-wrap justify-end gap-2 border-t border-hairline pt-3">
              <Button type="button" variant="secondary" disabled={locking} onClick={() => setLockConfirmOpen(false)}>Hủy</Button>
              <Button type="button" disabled={locking} onClick={() => void confirmLockPackage()}>
                {locking ? 'Đang khóa…' : 'Xác nhận khóa gói'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>}
  </ColdShell>
}

function ColdItemRow({ item, editorOpen, onSetEditorOpen, onChanged, onConflict }: {
  item: ColdChecklistItem
  editorOpen: boolean
  onSetEditorOpen: (open: boolean) => void
  onChanged: (submission: ColdSubmission, successMessage?: string) => void
  onConflict: () => void
}) {
  const noteInputId = useId()
  const [note, setNote] = useState(item.latest?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [uploadingLabel, setUploadingLabel] = useState('')
  const [dragging, setDragging] = useState(false)
  const [rowError, setRowError] = useState('')
  const latest = item.latest

  useEffect(() => { setNote(latest?.note ?? '') }, [latest?.id, latest?.note])

  async function run(action: () => Promise<ColdSubmission>, onSuccess?: (result: ColdSubmission) => void, successMessage?: string) {
    setBusy(true); setRowError('')
    try {
      const result = await action()
      onChanged(result, successMessage)
      onSuccess?.(result)
    } catch (reason) {
      setRowError(coldError(reason))
      if (coldNeedsAuthoritativeRefresh(reason)) onConflict()
    } finally {
      setBusy(false)
    }
  }

  function createDraft() {
    void run(() => api.saveColdDraft(item.id, { expectedLatestVersion: 0 }), () => onSetEditorOpen(true))
  }
  function resubmitNewVersion() {
    if (!latest) return
    void run(() => api.saveColdDraft(item.id, { expectedLatestVersion: latest.version }), () => onSetEditorOpen(true))
  }
  function saveNote() {
    if (!latest) return
    void run(() => api.saveColdDraft(item.id, { expectedLatestVersion: latest.version, note, concurrencyToken: latest.concurrencyToken }))
  }

  async function uploadFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList)
    if (files.length === 0 || !latest) return
    setBusy(true)
    setRowError('')
    let current = latest
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i]
        setUploadingLabel(files.length > 1 ? `Đang tải lên "${file.name}" (${i + 1}/${files.length})…` : `Đang tải lên "${file.name}"…`)
        current = await api.uploadColdSubmissionFile(current.id, file, current.concurrencyToken)
      }
      onChanged(current)
    } catch (reason) {
      setRowError(coldError(reason))
      if (coldNeedsAuthoritativeRefresh(reason)) onConflict()
    } finally {
      setUploadingLabel('')
      setBusy(false)
    }
  }

  function uploadFile(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files ? Array.from(event.target.files) : []
    event.target.value = ''
    if (files.length === 0) return
    void uploadFiles(files)
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (!busy) setDragging(true)
  }

  function handleDragLeave(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
    if (busy) return
    const dropped = event.dataTransfer?.files
    if (dropped && dropped.length > 0) {
      void uploadFiles(dropped)
    }
  }

  function removeFile(fileId: number) {
    if (!latest) return
    void run(() => api.removeColdSubmissionFile(latest.id, fileId, latest.concurrencyToken))
  }

  async function submit() {
    if (!latest || latest.files.length === 0) return
    const noteChanged = note !== (latest.note ?? '')
    await run(async () => {
      let current = latest
      if (noteChanged) {
        current = await api.saveColdDraft(item.id, {
          expectedLatestVersion: current.version,
          note,
          concurrencyToken: current.concurrencyToken,
        })
      }
      return api.submitColdSubmission(current.id, current.concurrencyToken)
    }, () => onSetEditorOpen(false), `Đã nộp báo cáo "${item.name}" thành công.`)
  }

  async function downloadFile(submissionId: number, fileId: number, fileName: string) {
    try {
      const blob = await api.downloadColdSubmissionFile(submissionId, fileId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = fileName
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (reason) {
      setRowError(coldError(reason))
    }
  }

  const [showHistory, setShowHistory] = useState(false)
  const [history, setHistory] = useState<ColdSubmission[] | null>(null)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [previewFile, setPreviewFile] = useState<{ id: number; fileName: string; sizeBytes: number; contentType?: string; submissionId: number } | null>(null)

  async function loadHistory() {
    setLoadingHistory(true); setHistoryError('')
    try {
      const res = await api.getColdSubmissionHistory(item.id, 1, 50)
      setHistory(res.items)
    } catch (reason) {
      setHistoryError(coldError(reason))
    } finally {
      setLoadingHistory(false)
    }
  }

  async function toggleHistory() {
    if (showHistory) {
      setShowHistory(false)
      return
    }
    setShowHistory(true)
    if (!history) {
      await loadHistory()
    }
  }

  const state = itemStateKey(latest)
  const isDraft = latest?.status === 'DRAFT'
  const canEditDraft = item.canWrite && isDraft
  const canResubmit = item.canWrite && latest?.status === 'SUBMITTED'
  const localizedReportType = displayLabel(item.reportType)
  const noteDirty = Boolean(latest && note !== (latest.note ?? ''))

  return <li className={`cold-row cold-row--${state}`}>
    <div className="cold-row-head">
      <div className="cold-row-identity">
        <span className={`cold-row-icon cold-row-icon--${state}`} aria-hidden="true">
          <span className="material-symbols-outlined text-[18px]">{itemStateIcon(state)}</span>
        </span>
        <div className="cold-row-title-wrap">
          <div className="cold-row-title-line">
            <h3>{item.name}</h3>
            <span className={`cold-req-pill ${item.required ? 'cold-req-pill--required' : 'cold-req-pill--optional'}`}>
              {item.required ? 'Bắt buộc' : 'Tùy chọn'}
            </span>
          </div>
          <div className="cold-row-meta">
            <span className="cold-code-tag">{localizedReportType}</span>
            <span>{coldScopeLabel(item.scope)}</span>
            {latest && <span className="cold-version-chip">· v{latest.version}</span>}
            {latest?.submittedAt && <span>· Đã nộp: {formatColdDateTime(latest.submittedAt)}</span>}
          </div>
        </div>
      </div>

      <div className="cold-row-state">
        {latest ? <ColdBadge status={latest.status} /> : <span className="cold-badge cold-badge--missing">Chưa có bản nào</span>}
      </div>
    </div>

    <div className="cold-row-body">
      {rowError && !editorOpen && <ColdError message={rowError} />}

      {latest?.note && (
        <p className="cold-note-preview">
          <span className="material-symbols-outlined text-[16px] text-ink-muted" aria-hidden="true">notes</span>
          <span>{latest.note}</span>
        </p>
      )}

      {latest && latest.files.length > 0 && (
        <ul className="cold-file-list">
          {latest.files.map((file) => <li key={file.id}>
            <span className="cold-file-info">
              <span className="material-symbols-outlined cold-file-icon" aria-hidden="true">{fileIconName(file.fileName)}</span>
              <button
                type="button"
                className="cold-file-name-btn"
                onClick={() => setPreviewFile({ id: file.id, fileName: file.fileName, sizeBytes: file.sizeBytes, contentType: file.contentType, submissionId: latest.id })}
              >
                {file.fileName}
              </button>
              <small>({formatFileSize(file.sizeBytes)})</small>
              <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
            </span>
            <div className="cold-inline-actions">
              <button className="cold-button cold-button--secondary cold-button--compact" type="button" onClick={() => setPreviewFile({ id: file.id, fileName: file.fileName, sizeBytes: file.sizeBytes, contentType: file.contentType, submissionId: latest.id })}>
                Xem trước
              </button>
              <button className="cold-button cold-button--secondary cold-button--compact" type="button" onClick={() => void downloadFile(latest.id, file.id, file.fileName)}>
                Tải xuống
              </button>
            </div>
          </li>)}
        </ul>
      )}

      {isDraft && latest && latest.files.length === 0 && (
        <p className="cold-draft-hint">
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">info</span>
          Chưa đính kèm tệp nào — bấm &ldquo;Chỉnh sửa &amp; nộp&rdquo; để kéo thả tệp và gửi báo cáo.
        </p>
      )}

      <div className="cold-row-actions">
        {!latest && item.canWrite && (
          <button className="cold-button" type="button" disabled={busy} onClick={createDraft}>
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">upload_file</span>
            {busy ? 'Đang khởi tạo…' : 'Tải tệp & nộp'}
          </button>
        )}
        {canEditDraft && (
          <>
            <button className="cold-button" type="button" disabled={busy} onClick={() => { setRowError(''); onSetEditorOpen(true) }}>
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">edit_document</span>
              Chỉnh sửa &amp; nộp
            </button>
            {latest && latest.files.length > 0 && (
              <button className="cold-button cold-button--secondary" type="button" disabled={busy} onClick={() => void submit()}>
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">send</span>
                Nộp ngay
              </button>
            )}
          </>
        )}
        {canResubmit && (
          <button className="cold-button cold-button--secondary" type="button" disabled={busy} onClick={resubmitNewVersion}>
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">upload</span>
            Nộp lại (tạo phiên bản mới)
          </button>
        )}
        <button
          type="button"
          className="cold-button cold-button--ghost cold-button--compact"
          onClick={() => void toggleHistory()}
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">history</span>
          {showHistory ? 'Ẩn lịch sử nộp' : 'Xem lịch sử nộp'}
        </button>
      </div>

      {showHistory && (
        <div className="cold-history-details">
          <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-ink-muted">Lịch sử các phiên bản</h4>
          {loadingHistory && <p className="text-xs text-ink-muted">Đang tải lịch sử…</p>}
          {historyError && <ColdError message={historyError} retry={() => void loadHistory()} />}
          {!historyError && history && history.length === 0 && <p className="text-xs text-ink-muted">Chưa có bản ghi lịch sử nào.</p>}
          {!historyError && history && history.length > 0 && (
            <ul className="cold-history-list">
              {history.map((sub) => (
                <li key={sub.id} className="cold-history-item">
                  <div className="cold-history-head">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">Phiên bản v{sub.version}</span>
                      <ColdBadge status={sub.status} />
                    </div>
                    <span className="text-xs text-ink-muted">{sub.submittedAt ? formatColdDateTime(sub.submittedAt) : formatColdDateTime(sub.createdAt)}</span>
                  </div>
                  {sub.note && <p className="text-xs text-ink-soft">Ghi chú: {sub.note}</p>}
                  {sub.files.length > 0 && (
                    <ul className="cold-file-list">
                      {sub.files.map((file) => (
                        <li key={file.id}>
                          <span className="cold-file-info">
                            <span className="material-symbols-outlined cold-file-icon" aria-hidden="true">{fileIconName(file.fileName)}</span>
                            <span className="font-medium text-ink">{file.fileName}</span>
                            <small>({formatFileSize(file.sizeBytes)})</small>
                          </span>
                          <div className="cold-inline-actions">
                            <button
                              type="button"
                              className="cold-button cold-button--secondary cold-button--compact"
                              onClick={() => setPreviewFile({ id: file.id, fileName: file.fileName, sizeBytes: file.sizeBytes, contentType: file.contentType, submissionId: sub.id })}
                            >
                              Xem trước
                            </button>
                            <button
                              type="button"
                              className="cold-button cold-button--secondary cold-button--compact"
                              onClick={() => void downloadFile(sub.id, file.id, file.fileName)}
                            >
                              Tải bản này
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>

    {canEditDraft && latest && editorOpen && (
      <Modal
        open={!previewFile}
        drawer
        className="cold-drawer"
        busy={busy}
        title={item.name}
        description={`${localizedReportType} · ${coldScopeLabel(item.scope)} · Phiên bản ${latest.version}`}
        onClose={() => onSetEditorOpen(false)}
      >
        <div className="cold-drawer-steps">
          <div className="cold-step-track" aria-label="Các bước nộp báo cáo">
            <span className={`cold-step-pill ${latest.files.length > 0 ? 'cold-step-pill--done' : 'cold-step-pill--active'}`}>
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">{latest.files.length > 0 ? 'check_circle' : 'looks_one'}</span>
              Đính kèm tệp
            </span>
            <span className="material-symbols-outlined text-[16px] text-ink-muted" aria-hidden="true">chevron_right</span>
            <span className={`cold-step-pill ${latest.files.length > 0 ? 'cold-step-pill--active' : ''}`}>
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">looks_two</span>
              Nộp báo cáo
            </span>
          </div>
          <span className={`cold-req-pill ${item.required ? 'cold-req-pill--required' : 'cold-req-pill--optional'}`}>
            {item.required ? 'Bắt buộc' : 'Tùy chọn'}
          </span>
        </div>

        <div className="cold-drawer-scroll">
          {rowError && <ColdError message={rowError} />}

          {/* Section 1: Drag & Drop File Upload (Primary Action) */}
          <div className="cold-drawer-section">
            <div className="cold-drawer-section-head">
              <p className="cold-drawer-label">Tệp báo cáo đính kèm ({latest.files.length})</p>
              <span className="cold-drawer-hint">Tối thiểu 1 tệp để nộp</span>
            </div>

            <label
              className={`cold-dropzone ${dragging ? 'cold-dropzone--dragging' : ''} ${busy ? 'cold-dropzone--busy' : ''}`}
              onDragEnter={handleDragOver}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <span className="cold-dropzone-icon" aria-hidden="true">
                <span className="material-symbols-outlined text-[24px]">
                  {uploadingLabel ? 'hourglass_top' : dragging ? 'file_download' : 'cloud_upload'}
                </span>
              </span>
              <span className="cold-dropzone-title">
                {uploadingLabel || (dragging ? 'Thả tệp vào đây để tải lên ngay' : 'Kéo thả tệp vào đây hoặc nhấn để chọn tệp')}
              </span>
              <span className="cold-dropzone-sub">
                Có thể chọn nhiều tệp cùng lúc. Hệ thống tự động kiểm tra an toàn tệp sau khi tải lên.
              </span>
              <div className="cold-format-pills" aria-hidden="true">
                <span>PDF</span><span>DOCX</span><span>XLSX</span><span>PPTX</span><span>Ảnh</span><span>ZIP</span><span>MP4</span>
              </div>
              <input
                type="file"
                multiple
                accept={ACCEPTED_FILE_EXTENSIONS}
                disabled={busy}
                onChange={uploadFile}
              />
            </label>

            {latest.files.length > 0 && (
              <ul className="cold-file-list">
                {latest.files.map((file) => <li key={file.id}>
                  <span className="cold-file-info">
                    <span className="material-symbols-outlined cold-file-icon" aria-hidden="true">{fileIconName(file.fileName)}</span>
                    <button
                      type="button"
                      className="cold-file-name-btn"
                      onClick={() => setPreviewFile({ id: file.id, fileName: file.fileName, sizeBytes: file.sizeBytes, contentType: file.contentType, submissionId: latest.id })}
                    >
                      {file.fileName}
                    </button>
                    <small>({formatFileSize(file.sizeBytes)})</small>
                    <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                  </span>
                  <div className="cold-inline-actions">
                    <button
                      className="cold-button cold-button--secondary cold-button--compact"
                      type="button"
                      disabled={busy}
                      onClick={() => setPreviewFile({ id: file.id, fileName: file.fileName, sizeBytes: file.sizeBytes, contentType: file.contentType, submissionId: latest.id })}
                    >
                      Xem trước
                    </button>
                    <button
                      className="cold-button cold-button--danger-ghost cold-button--compact"
                      type="button"
                      disabled={busy}
                      onClick={() => removeFile(file.id)}
                    >
                      Xóa
                    </button>
                  </div>
                </li>)}
              </ul>
            )}
          </div>

          {/* Section 2: Optional Note */}
          <div className="cold-drawer-section">
            <div className="cold-drawer-section-head">
              <label htmlFor={noteInputId} className="cold-drawer-label">Ghi chú</label>
              <span className="cold-drawer-hint">
                {noteDirty ? 'Có thay đổi chưa lưu · tự lưu khi bấm Nộp' : 'Tùy chọn · gửi kèm cho hội đồng'}
              </span>
            </div>
            <textarea
              id={noteInputId}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={busy}
              rows={3}
              placeholder="Ghi chú phạm vi báo cáo, đường dẫn minh chứng hoặc lưu ý cho hội đồng…"
              className="cold-drawer-textarea"
            />
          </div>
        </div>

        {/* Sticky Anchored Footer */}
        <div className="cold-drawer-footer">
          <div className={`cold-drawer-readiness ${latest.files.length > 0 ? 'cold-drawer-readiness--ready' : 'cold-drawer-readiness--warning'}`}>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {latest.files.length > 0 ? 'check_circle' : 'info'}
            </span>
            <span>
              {latest.files.length > 0
                ? `Đã đính kèm ${latest.files.length} tệp — sẵn sàng nộp báo cáo.`
                : 'Cần đính kèm ít nhất 1 tệp trước khi nộp báo cáo.'}
            </span>
          </div>

          <div className="cold-drawer-footer-actions">
            <button className="cold-button cold-button--ghost" type="button" disabled={busy} onClick={() => onSetEditorOpen(false)}>
              Đóng
            </button>
            <div className="cold-drawer-footer-right">
              <button className="cold-button cold-button--secondary" type="button" disabled={busy} onClick={saveNote}>
                Lưu ghi chú
              </button>
              <button className="cold-button" type="button" disabled={busy || latest.files.length === 0} onClick={() => void submit()}>
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">send</span>
                {busy && !uploadingLabel ? 'Đang nộp…' : 'Nộp báo cáo'}
              </button>
            </div>
          </div>
        </div>
      </Modal>
    )}

    {previewFile && (
      <DocumentPreviewModal
        open
        fileId={previewFile.id}
        fileName={previewFile.fileName}
        fileSize={previewFile.sizeBytes}
        contentType={previewFile.contentType}
        loadBlob={signal => api.downloadColdSubmissionFile(previewFile.submissionId, previewFile.id, signal)}
        loadSafePreview={signal => getColdSubmissionFileSafePreview(previewFile.submissionId, previewFile.id, signal)}
        onDownload={() => downloadFile(previewFile.submissionId, previewFile.id, previewFile.fileName)}
        onClose={() => setPreviewFile(null)}
      />
    )}
  </li>
}
