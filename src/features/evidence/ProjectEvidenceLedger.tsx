import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BackLink } from '../../components/ui/BackLink'
import { displayLabel } from '../../components/ui/display-label'
import { DocumentPreviewModal } from '../../components/ui/DocumentPreviewModal'
import { useEmbeddedWorkspace } from '../../components/ui/EmbeddedWorkspaceContext'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { ListLoading } from '../../components/ui/ListLoading'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Table } from '../../components/ui/Table'
import { getFileSafePreview } from '../../services/api/office-preview.api'
import { httpGetBlob, HttpError } from '../../services/http/http-client'
import { useExecutionAccess } from '../execution/context/ExecutionAccessContext'
import { getProjectEvidence, type ProjectEvidence, type ProjectEvidenceQuery } from '../projects/api/project-governance-api'
import { useProjectDisciplineScope } from '../projects/hooks/useProjectDisciplineScope'
import { getEvidenceReviews, getEvidenceReviewTarget, reviewEvidence } from './evidence-review-api'
import type { EvidenceReview, EvidenceReviewDecision, EvidenceReviewTarget } from './evidence-review-types'
import { humanizeDisciplineTag, splitProjectDisplayTitle } from '../../utils/projectDisplayTitle'
import './evidence-ledger.css'

const sourceTypes = ['TASK', 'DELIVERABLE', 'MEETING', 'PROGRESS_REPORT', 'FILE'] as const
const verificationStatuses = ['PENDING', 'UNKNOWN', 'VERIFIED', 'REJECTED'] as const
const sourceLabels: Record<(typeof sourceTypes)[number], string> = {
  TASK: 'Công việc',
  DELIVERABLE: 'Hạng mục bàn giao',
  MEETING: 'Cuộc họp',
  PROGRESS_REPORT: 'Báo cáo tiến độ',
  FILE: 'Tệp',
}
const verificationLabels: Record<string, string> = {
  PENDING: 'Chờ xác minh',
  UNKNOWN: 'Chưa xác định',
  VERIFIED: 'Đã xác minh',
  REJECTED: 'Bị từ chối',
}
const verificationTone = (status: string): 'success' | 'danger' | 'warning' | 'neutral' => {
  if (status === 'VERIFIED') return 'success'
  if (status === 'REJECTED') return 'danger'
  if (status === 'PENDING') return 'warning'
  return 'neutral'
}
const pageSize = 20
const LEDGER_HELP_TEXT = 'Minh chứng thực hiện tự động ghi nhận sản phẩm bàn giao, báo cáo tuần, biên bản họp đã khóa và lịch sử thẩm định (bất biến, chỉ đọc).'

type Filters = Pick<ProjectEvidenceQuery, 'sourceType' | 'majorId' | 'verificationStatus'>
type EvidenceSort = 'newest' | 'oldest'

export function ProjectEvidenceLedgerPage() {
  const access = useExecutionAccess()
  const scope = useProjectDisciplineScope(access.project)
  if (access.actor === 'mentor' && !access.supervisor?.majorId) {
    return <p role="alert">Chưa xác định được ngành hướng dẫn. Hãy tải lại hồ sơ phân công.</p>
  }
  return (
    <>
      {scope.loading && <p role="status" className="mb-4 text-sm">Đang tải phạm vi ngành…</p>}
      {scope.error && (
        <p role="status" className="mb-4 text-sm text-ink-muted">
          {scope.error} Bộ lọc ngành tạm thời chưa khả dụng.{' '}
          <button type="button" className="min-h-11 underline" onClick={scope.retry}>
            Tải lại phạm vi ngành
          </button>
        </p>
      )}
      <ProjectEvidenceLedger
        projectId={access.project.id}
        projectLabel={splitProjectDisplayTitle(access.project.title, access.project.code ?? 'Đồ án tốt nghiệp').shortTitle}
        routeBase={access.routeBase}
        majors={scope.majors}
        lockedMajorId={access.actor === 'mentor' ? access.supervisor?.majorId ?? undefined : undefined}
        actor={access.actor}
      />
    </>
  )
}

/** Listing is read-only; review decisions are written via BE-13 (project-evidence/{id}/reviews).
 * `actor` is presentation-only (hides the review toggle for students, who have no
 * review-history API access at all) — the server remains the sole review authority. */
interface LedgerProps {
  projectId: number
  projectLabel?: string
  routeBase: string
  majors?: { majorId: number; majorName: string }[]
  lockedMajorId?: number
  actor?: 'student' | 'supervisor' | 'mentor' | 'reviewer'
}

export function ProjectEvidenceLedger(props: LedgerProps) {
  return <EvidenceLedger key={`${props.projectId}:${props.routeBase}:${props.lockedMajorId ?? ''}`} {...props} />
}

function EvidenceLedger({ projectId, projectLabel, routeBase, majors = [], lockedMajorId, actor }: LedgerProps) {
  const isEmbedded = useEmbeddedWorkspace()
  const [filters, setFilters] = useState<Filters>({ majorId: lockedMajorId })
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<EvidenceSort>('newest')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<{ items: ProjectEvidence[]; totalCount: number; totalPages: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const helpRef = useRef<HTMLDivElement | null>(null)
  const helpId = useId()
  const sequence = useRef(0)

  useEffect(() => {
    if (!helpOpen) return
    const onDown = (event: MouseEvent) => {
      if (!helpRef.current?.contains(event.target as Node)) setHelpOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHelpOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [helpOpen])

  const query = useMemo(() => ({ ...filters, page, pageSize }), [filters, page])
  const load = useCallback(async () => {
    const request = ++sequence.current
    setLoading(true); setResult(null); setError(null)
    try {
      const next = await getProjectEvidence(projectId, query)
      if (request !== sequence.current) return
      setResult(next)
      setError(null)
    } catch (reason) {
      if (request === sequence.current) setError(messageFor(reason))
    } finally {
      if (request === sequence.current) setLoading(false)
    }
  }, [projectId, query])

  useEffect(() => { const requests = sequence; void load(); return () => { requests.current++ } }, [load])

  const changeMajor = (value: string) => {
    if (lockedMajorId) return
    const majorId = value ? Number(value) : undefined
    if (majorId !== undefined && !majors.some(item => item.majorId === majorId)) return
    setFilters(current => ({ ...current, majorId }))
    setPage(1)
  }

  const changeFilter = (key: keyof Omit<Filters, 'majorId'>, value: string) => {
    setFilters(current => ({ ...current, [key]: value || undefined }))
    setPage(1)
  }

  const clearAll = () => {
    setFilters({ majorId: lockedMajorId })
    setSearch('')
    setSortBy('newest')
    setPage(1)
  }

  const majorMap = useMemo(() => Object.fromEntries(majors.map(item => [item.majorId, item.majorName])), [majors])
  const totalPages = result?.totalPages ?? 1

  const visibleItems = useMemo(() => {
    const items = result?.items ?? []
    const q = search.trim().toLowerCase()
    const filtered = q ? items.filter(item =>
      `${item.sourceTitle ?? ''} ${item.notes ?? ''} ${item.submittedByName ?? ''} ${sourceLabels[item.sourceType as keyof typeof sourceLabels] ?? ''}`.toLowerCase().includes(q),
    ) : items
    return [...filtered].sort((a, b) => {
      const diff = new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      return sortBy === 'oldest' ? -diff : diff
    })
  }, [result, search, sortBy])

  const hasActiveFilters = Boolean(
    filters.sourceType || filters.verificationStatus || (!lockedMajorId && filters.majorId) || search.trim() || sortBy !== 'newest' || lockedMajorId,
  )

  return (
    <div className="workspace-page workspace-flat workspace-page--wide ev-page">
      {!isEmbedded ? (
        <header className="ui-canvas-header">
          <div className="ui-canvas-header__left">
            {actor && actor !== 'student' && (
              <BackLink className="ev-back-link" fallback={`${routeBase}/workspace`} exact>
                <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
                <span>Tổng quan đồ án</span>
              </BackLink>
            )}
            <div className="ev-header-title-row">
              <h1 className="ui-canvas-header__title">Minh chứng thực hiện</h1>
              <span className="ev-readonly-badge">
                <span className="material-symbols-outlined" aria-hidden="true">lock</span>
                <span>Chỉ đọc</span>
              </span>
              {result && (
                <span className="ws-page-header__pill">{result.totalCount} minh chứng</span>
              )}
              {projectLabel && (
                <span className="ws-page-header__pill" title={projectLabel}>{projectLabel}</span>
              )}
              <div className="ev-help-wrap" ref={helpRef}>
                <button
                  type="button"
                  className="ev-help-btn"
                  aria-label="Giải thích minh chứng thực hiện"
                  aria-expanded={helpOpen}
                  aria-controls={helpId}
                  title={LEDGER_HELP_TEXT}
                  onClick={() => setHelpOpen(open => !open)}
                >
                  ?
                </button>
                {helpOpen ? (
                  <div id={helpId} role="tooltip" className="ev-help-popover">
                    {LEDGER_HELP_TEXT}
                  </div>
                ) : (
                  <span id={helpId} className="sr-only">{LEDGER_HELP_TEXT}</span>
                )}
              </div>
            </div>
            <p className="m-0 text-sm text-ink-muted">
              Tổng hợp minh chứng tự động từ công việc, sản phẩm bàn giao, báo cáo tuần và biên bản họp đã khóa.
            </p>
          </div>
          <div className="ui-canvas-header__actions">
            <IconActionButton
              icon="refresh"
              label="Tải lại"
              bordered
              disabled={loading}
              onClick={() => void load()}
            />
          </div>
        </header>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <IconActionButton
            icon="refresh"
            label="Tải lại"
            bordered
            disabled={loading}
            onClick={() => void load()}
          />
        </div>
      )}

      <section className="ui-sheet" aria-label="Lọc minh chứng">
        <div className="ui-sheet__bar">
          <div className="ui-sheet__bar-group">
            <div className="ev-search">
              <span className="material-symbols-outlined ev-search__icon" aria-hidden="true">search</span>
              <input
                type="search"
                aria-label="Tìm minh chứng"
                placeholder="Tìm tiêu đề, ghi chú…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="ev-search__clear"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => setSearch('')}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">close</span>
                </button>
              )}
            </div>
          </div>

          <div className="ui-sheet__bar-group">
            <select
              className="ev-select"
              aria-label="Nguồn"
              value={filters.sourceType ?? ''}
              onChange={event => changeFilter('sourceType', event.target.value)}
            >
              <option value="">Tất cả nguồn</option>
              {sourceTypes.map(value => (
                <option key={value} value={value}>{sourceLabels[value]}</option>
              ))}
            </select>

            <select
              className="ev-select"
              aria-label="Trạng thái xác minh"
              value={filters.verificationStatus ?? ''}
              onChange={event => changeFilter('verificationStatus', event.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              {verificationStatuses.map(value => (
                <option key={value} value={value}>{verificationLabels[value]}</option>
              ))}
            </select>

            <select
              className="ev-select"
              aria-label="Ngành"
              value={String(filters.majorId ?? '')}
              disabled={Boolean(lockedMajorId) || !majors.length}
              onChange={event => changeMajor(event.target.value)}
            >
              {!lockedMajorId && <option value="">Tất cả ngành</option>}
              {lockedMajorId && !majors.some(item => item.majorId === lockedMajorId) && (
                <option value={lockedMajorId}>Ngành hướng dẫn</option>
              )}
              {majors.map(item => (
                <option key={item.majorId} value={item.majorId}>{item.majorName}</option>
              ))}
            </select>

            <select
              className="ev-select"
              aria-label="Sắp xếp"
              value={sortBy}
              onChange={e => setSortBy(e.target.value as EvidenceSort)}
            >
              <option value="newest">Mới gửi nhất</option>
              <option value="oldest">Cũ nhất</option>
            </select>

            {hasActiveFilters && (
              <button type="button" className="ev-clear-btn" onClick={clearAll}>
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-4">
            <InlineAlert
              tone="error"
              action={
                <button
                  type="button"
                  onClick={() => void load()}
                  className="inline-flex min-h-8 items-center rounded-md px-2.5 py-1 text-xs font-bold text-primary hover:bg-card/80"
                >
                  Thử lại
                </button>
              }
            >
              {error}
            </InlineAlert>
          </div>
        )}

        {loading && <ListLoading label="Đang tải minh chứng…" />}

        {!loading && !error && result && visibleItems.length === 0 && (
          <div className="ui-empty-calm">
            <span className="material-symbols-outlined" aria-hidden="true">fact_check</span>
            <h2 className="ws-h2">Chưa có minh chứng phù hợp</h2>
            <p className="m-0 text-sm text-ink-muted">Hãy thử điều chỉnh bộ lọc. Trạng thái xác minh được đồng bộ trực tiếp từ hệ thống.</p>
          </div>
        )}

        {!loading && !error && visibleItems.length > 0 && (
          <EvidenceTable
            projectId={projectId}
            items={visibleItems}
            majorMap={majorMap}
            routeBase={routeBase}
            actor={actor}
            onReviewed={() => void load()}
          />
        )}

        {!loading && !error && result && result.totalPages > 1 && (
          <nav aria-label="Phân trang minh chứng" className="ev-sheet-footer">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(current => current - 1)}
              className="ev-pager-btn"
            >
              Trang trước
            </button>
            <span aria-live="polite">
              Trang {page} / {totalPages} · {result.totalCount} minh chứng
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(current => current + 1)}
              className="ev-pager-btn"
            >
              Trang sau
            </button>
          </nav>
        )}
      </section>
    </div>
  )
}

function EvidenceTable({
  projectId,
  items,
  majorMap,
  routeBase,
  actor,
  onReviewed,
}: {
  projectId: number
  items: ProjectEvidence[]
  majorMap: Record<number, string>
  routeBase: string
  actor?: 'student' | 'supervisor' | 'mentor' | 'reviewer'
  onReviewed: () => void
}) {
  const [previewTarget, setPreviewTarget] = useState<{ fileName: string; apiPath: string } | null>(null)
  const [openReviewIds, setOpenReviewIds] = useState<Record<number, boolean>>({})
  const [mountedReviewIds, setMountedReviewIds] = useState<Record<number, boolean>>({})

  const toggleReview = (evidenceId: number) => {
    setMountedReviewIds(current => (current[evidenceId] ? current : { ...current, [evidenceId]: true }))
    setOpenReviewIds(current => ({ ...current, [evidenceId]: !current[evidenceId] }))
  }

  const downloadApiPath = async (apiPath: string, fileName: string) => {
    const blob = await httpGetBlob(apiPath.startsWith('/api/v1/') ? apiPath.slice('/api/v1'.length) : apiPath)
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  return (
    <div aria-label="Danh sách minh chứng">
      <div className="ui-table-wrap">
        <Table className="ui-table ev-table">
          <thead>
            <tr>
              <th>Minh chứng</th>
              <th>Trạng thái &amp; Thời gian</th>
              <th className="ui-table__actions-col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => {
              const target = sourcePath(routeBase, item)
              const isProtected = target ? isProtectedSource(target) : false
              const sourceTypeLabel = Object.hasOwn(sourceLabels, item.sourceType)
                ? sourceLabels[item.sourceType as keyof typeof sourceLabels]
                : (humanizeDisciplineTag(item.sourceType) !== item.sourceType
                  ? humanizeDisciplineTag(item.sourceType)
                  : displayLabel(item.sourceType))
              const titleLabel = `${sourceTypeLabel}${item.sourceTitle ? `: ${item.sourceTitle}` : ''}`
              const fileDisplayName = item.sourceTitle || `minh-chung-${item.sourceId}`
              const visual = evidenceVisual(item.sourceType, item.sourceTitle)
              const isReviewOpen = Boolean(openReviewIds[item.id])
              const majorLabel = item.majorName
                ? humanizeDisciplineTag(item.majorName)
                : (item.majorId ? humanizeDisciplineTag(majorMap[item.majorId] ?? 'Chuyên ngành') : 'Chưa phân loại ngành')
              const classificationLabel = item.classification
                ? (humanizeDisciplineTag(item.classification) !== item.classification
                    ? humanizeDisciplineTag(item.classification)
                    : displayLabel(item.classification))
                : 'Chưa phân loại'

              return (
                <Fragment key={item.id}>
                  <tr>
                    <td>
                      <div className="ev-primary-cell">
                        <span className="ui-file-tile" data-kind={visual.kind}>
                          <span className="material-symbols-outlined" aria-hidden="true">{visual.icon}</span>
                        </span>
                        <div className="ev-primary-copy">
                          {target ? (
                            isProtected ? (
                              <button
                                type="button"
                                onClick={() => setPreviewTarget({ fileName: fileDisplayName, apiPath: target })}
                                className="ev-title-link"
                              >
                                {titleLabel}
                              </button>
                            ) : (
                              <Link to={target} className="ev-title-link">
                                {titleLabel}
                              </Link>
                            )
                          ) : (
                            <p className="ev-title-static">{titleLabel}</p>
                          )}
                          <p className="ev-provenance">
                            {majorLabel}
                            {' · '}
                            {classificationLabel}
                            {' · '}
                            {item.submittedByName ?? 'Thành viên đồ án'}
                          </p>
                          {item.notes && <p className="ev-note">{item.notes}</p>}
                        </div>
                      </div>
                    </td>

                    <td>
                      <div className="ev-status-cell">
                        <StatusBadge
                          tone={verificationTone(item.verificationStatus)}
                          label={verificationLabels[item.verificationStatus as keyof typeof verificationLabels] ?? displayLabel(item.verificationStatus)}
                        />
                        <span className="ev-date">{formatDate(item.submittedAt)}</span>
                      </div>
                    </td>

                    <td className="ui-table__actions-col">
                      <div className="ui-icon-group">
                        {target ? (
                          isProtected ? (
                            <>
                              <IconActionButton
                                icon="visibility"
                                label="Xem trước"
                                tone="primary"
                                onClick={() => setPreviewTarget({ fileName: fileDisplayName, apiPath: target })}
                              />
                              <ProtectedSourceDownloadButton path={target} fileName={fileDisplayName} />
                            </>
                          ) : (
                            <IconActionButton
                              icon="open_in_new"
                              label="Mở nguồn"
                              tone="primary"
                              to={target}
                            />
                          )
                        ) : null}

                        {actor && (
                          <IconActionButton
                            icon={isReviewOpen ? 'expand_less' : actor === 'student' ? 'history' : 'rate_review'}
                            label={actor === 'student' ? 'Lịch sử thẩm định' : 'Duyệt minh chứng'}
                            tone={isReviewOpen ? 'primary' : 'neutral'}
                            aria-expanded={isReviewOpen}
                            onClick={() => toggleReview(item.id)}
                          />
                        )}
                      </div>
                    </td>
                  </tr>

                  {actor && mountedReviewIds[item.id] && (
                    <tr className="ev-drawer-row" hidden={!isReviewOpen}>
                      <td colSpan={3}>
                        <EvidenceReviewDrawer
                          evidenceId={item.id}
                          readOnly={actor === 'student'}
                          onReviewed={onReviewed}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </Table>
      </div>

      {previewTarget && (() => {
        const fileMatch = /\/api\/v1\/files\/(\d+)\/download/i.exec(previewTarget.apiPath)
        const matchedFileId = fileMatch ? Number(fileMatch[1]) : null
        return (
          <DocumentPreviewModal
            open
            fileId={matchedFileId ?? undefined}
            fileName={previewTarget.fileName}
            loadBlob={(signal) => httpGetBlob(previewTarget.apiPath.startsWith('/api/v1/') ? previewTarget.apiPath.slice('/api/v1'.length) : previewTarget.apiPath, { signal })}
            loadSafePreview={matchedFileId != null ? (signal) => getFileSafePreview(matchedFileId, signal) : undefined}
            annotationContext={matchedFileId != null ? {
              projectId,
              targetType: 'PROJECT_FILE',
              targetId: matchedFileId,
              fileVersion: 1,
            } : undefined}
            preferPdfJsViewer
            onDownload={() => void downloadApiPath(previewTarget.apiPath, previewTarget.fileName)}
            onClose={() => setPreviewTarget(null)}
          />
        )
      })()}
    </div>
  )
}

const reviewDecisionLabels: Record<string, string> = {
  ACCEPTED: 'Đã chấp nhận',
  CHANGES_REQUESTED: 'Cần bổ sung',
  REJECTED: 'Từ chối',
}

function EvidenceReviewDrawer({
  evidenceId,
  readOnly = false,
  onReviewed,
}: {
  evidenceId: number
  readOnly?: boolean
  onReviewed: () => void
}) {
  const [target, setTarget] = useState<EvidenceReviewTarget | null>(null)
  const [history, setHistory] = useState<EvidenceReview[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [decision, setDecision] = useState<EvidenceReviewDecision>('ACCEPTED')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setLoading(true); setError('')
    if (readOnly) {
      getEvidenceReviews(evidenceId, 1, 20)
        .then((historyResult) => { setHistory(historyResult.items) })
        .catch((reason_: unknown) => setError(reason_ instanceof HttpError && reason_.status === 403 ? 'Minh chứng này nằm ngoài phạm vi ngành của bạn.' : 'Không tải được lịch sử thẩm định. Hãy thử lại.'))
        .finally(() => setLoading(false))
      return
    }
    Promise.all([getEvidenceReviewTarget(evidenceId), getEvidenceReviews(evidenceId, 1, 20)])
      .then(([targetResult, historyResult]) => { setTarget(targetResult); setHistory(historyResult.items) })
      .catch((reason_: unknown) => setError(reason_ instanceof HttpError && reason_.status === 403 ? 'Bạn không có quyền duyệt minh chứng này.' : 'Không tải được dữ liệu duyệt. Hãy thử lại.'))
      .finally(() => setLoading(false))
  }, [evidenceId, readOnly])

  useEffect(() => {
    load()
  }, [load])

  async function submit() {
    if (readOnly || !target || !reason.trim()) return
    setBusy(true); setError('')
    try {
      await reviewEvidence(evidenceId, {
        sourceVersionId: target.sourceVersionId,
        expectedSourceVersion: target.sourceVersion,
        expectedLatestReviewId: target.latestReviewId,
        decision,
        reason: reason.trim(),
      })
      setReason('')
      load()
      onReviewed()
    } catch (reason_) {
      if (reason_ instanceof HttpError && reason_.status === 409) { load(); return }
      setError(reason_ instanceof HttpError && reason_.status === 403 ? 'Bạn không có quyền duyệt minh chứng này.' : 'Không ghi được kết quả duyệt. Hãy thử lại.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ev-review-drawer">
      {loading && <p role="status" className="m-0 text-sm text-ink-muted">Đang tải…</p>}
      {error && <p role="alert" className="m-0 text-sm text-status-error-text">{error}</p>}
      {!loading && history && history.length > 0 && (
        <ul className="ev-review-list">
          {history.map((review) => (
            <li key={review.id}>
              <span className="font-semibold text-ink">{reviewDecisionLabels[review.decision] ?? review.decision}</span>
              <span className="text-ink-muted"> · {formatDate(review.reviewedAt)}</span>
              <p className="mt-1 mb-0 text-ink-soft">{review.reason}</p>
            </li>
          ))}
        </ul>
      )}
      {!loading && history && history.length === 0 && readOnly && !error && (
        <p className="m-0 text-sm text-ink-muted">Chưa có nhận xét thẩm định từ GVHD hoặc Mentor.</p>
      )}
      {!readOnly && !loading && target && !target.canReview && (
        <p className="m-0 text-sm text-ink-muted">{target.denialReason ?? 'Chưa thể duyệt minh chứng này.'}</p>
      )}
      {!readOnly && !loading && target?.canReview && (
        <div className="ev-review-form">
          <label>
            Kết quả
            <select value={decision} disabled={busy} onChange={(event) => setDecision(event.target.value as EvidenceReviewDecision)}>
              <option value="ACCEPTED">Đã chấp nhận</option>
              <option value="CHANGES_REQUESTED">Cần bổ sung</option>
              <option value="REJECTED">Từ chối</option>
            </select>
          </label>
          <label className="min-w-48 flex-1">
            Lý do
            <input value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} />
          </label>
          <button
            type="button"
            className="min-h-9 whitespace-nowrap rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
            disabled={busy || !reason.trim()}
            onClick={() => void submit()}
          >
            Ghi kết quả duyệt
          </button>
        </div>
      )}
    </div>
  )
}

function sourcePath(routeBase: string, item: ProjectEvidence): string | null {
  const sourceUrl = (item as ProjectEvidence & { sourceUrl?: string | null }).sourceUrl
  if (sourceUrl) return sourceUrl
  const isMentorRoute = routeBase.startsWith('/mentor/')
  switch (item.sourceType) {
    case 'TASK': return `${routeBase}/tasks/${item.sourceId}`
    case 'MEETING': return `${routeBase}/meetings/${item.sourceId}`
    case 'PROGRESS_REPORT': return `${routeBase}/reports/${item.sourceId}`
    case 'DELIVERABLE': return isMentorRoute ? null : `${routeBase}/deliverables`
    case 'FILE': return isMentorRoute ? null : `${routeBase}/files`
    default: return null
  }
}

function isProtectedSource(path: string) {
  return path.startsWith('/api/')
}

function ProtectedSourceDownloadButton({ path, fileName }: { path: string; fileName: string }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const download = async () => {
    setBusy(true); setFailed(false)
    try {
      const blob = await httpGetBlob(path.startsWith('/api/v1/') ? path.slice('/api/v1'.length) : path)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <IconActionButton
      icon="download"
      label={failed ? 'Tải lại tệp' : 'Tải xuống'}
      tone={failed ? 'warning' : 'neutral'}
      loading={busy}
      onClick={() => void download()}
    />
  )
}

function evidenceVisual(sourceType: string, sourceTitle?: string | null): { icon: string; kind: 'pdf' | 'sheet' | 'archive' | 'doc' } {
  const lower = sourceTitle?.toLowerCase() ?? ''
  if (sourceType === 'FILE') {
    if (lower.endsWith('.pdf')) return { icon: 'picture_as_pdf', kind: 'pdf' }
    if (/\.(xlsx?|csv)$/.test(lower)) return { icon: 'table_chart', kind: 'sheet' }
    if (/\.(zip|rar|7z)$/.test(lower)) return { icon: 'folder_zip', kind: 'archive' }
    return { icon: 'description', kind: 'doc' }
  }
  if (sourceType === 'DELIVERABLE') return { icon: 'inventory_2', kind: 'doc' }
  if (sourceType === 'PROGRESS_REPORT') return { icon: 'summarize', kind: 'sheet' }
  if (sourceType === 'MEETING') return { icon: 'event_note', kind: 'archive' }
  return { icon: 'task_alt', kind: 'doc' }
}

function messageFor(reason: unknown): string {
  if (reason instanceof HttpError) {
    const code = reason.problem?.code ?? reason.problem?.errorCode
    if (code === 'ASSIGNMENT_REVOKED') return 'Phân công của bạn đã bị thu hồi hoặc hết hiệu lực (ASSIGNMENT_REVOKED).'
    if (code === 'SCOPE_ACCESS_DENIED') return 'Minh chứng này nằm ngoài phạm vi ngành được phân công (SCOPE_ACCESS_DENIED).'
    if (reason.status === 403) return 'Hệ thống không cấp quyền xem minh chứng của đồ án này.'
    if (reason.status === 404) return 'Không tìm thấy đồ án hoặc minh chứng được yêu cầu.'
  }
  return 'Không thể tải minh chứng. Hãy thử lại.'
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
}
