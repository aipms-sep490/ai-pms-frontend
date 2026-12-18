import { useEffect, useState, type CSSProperties } from 'react'
import { InstantTooltip } from '../../../components/ui/InstantTooltip'
import { Modal } from '../../../components/ui/Modal'
import { dateTimeLabel } from '../../execution/execution-utils'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import type {
  AnchoredComment,
  HubChannelDto,
  HubChannelScope,
  InternalContributionHeatmap,
  PinnedResource,
  ProjectHealthPulse,
} from '../api/project-hub-api'

const PULSE_BADGE: Record<ProjectHealthPulse['status'], { label: string; cls: string; pill: string }> = {
  GREEN: { label: 'Ổn định', cls: 'border-hairline border-l-4 border-l-status-success-text bg-card text-ink', pill: 'border-status-success-border bg-status-success-bg text-status-success-text' },
  YELLOW: { label: 'Cần theo dõi', cls: 'border-status-warning-border bg-status-warning-bg text-status-warning-text', pill: 'border-status-warning-border bg-card text-status-warning-text' },
  RED: { label: 'Rủi ro cao', cls: 'border-status-error-border bg-status-error-bg text-status-error-text', pill: 'border-status-error-border bg-card text-status-error-text' },
  INSUFFICIENT_DATA: { label: 'Chưa đủ dữ liệu', cls: 'border-hairline bg-canvas text-ink-muted', pill: 'border-hairline bg-card text-ink-muted' },
}

const CHANNEL_LABELS: Record<HubChannelScope, string> = {
  GENERAL: '# Chung',
  IT: '# Nhánh CNTT',
  MKT: '# Nhánh Marketing',
}

const RESOURCE_TYPE_LABELS: Record<PinnedResource['resourceType'], string> = {
  FIGMA: 'Thiết kế (Figma)',
  DRIVE: 'Lưu trữ (Drive)',
  DOC: 'Tài liệu',
  REPO_LINK: 'Mã nguồn',
  OTHER: 'Khác',
}

const SEVERITY_LABELS: Record<AnchoredComment['severity'], string> = {
  INFO: 'Thông tin',
  WARNING: 'Cần lưu ý',
  CRITICAL: 'Nghiêm trọng',
}

const COMMENT_STATUS_LABELS: Record<AnchoredComment['status'], string> = {
  OPEN: 'Chưa xử lý',
  RESOLVED: 'Đã xử lý',
}

function getSafeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null
  } catch {
    return null
  }
}

function activityHeatClasses(count: number | null, maxCount: number): { cell: string; label: string; value: string } {
  if (count === null) {
    return {
      cell: 'border-dashed border-hairline bg-canvas text-ink-muted',
      label: 'text-ink-muted',
      value: 'font-medium text-ink-muted',
    }
  }
  if (count <= 0) {
    return {
      cell: 'border-hairline bg-canvas text-ink-muted',
      label: 'text-ink-muted',
      value: 'font-medium text-ink-muted',
    }
  }
  const ratio = maxCount > 0 ? count / maxCount : 0
  if (ratio >= 0.75) {
    return {
      cell: 'border-primary bg-primary text-white',
      label: 'text-white',
      value: 'font-bold text-white',
    }
  }
  if (ratio >= 0.4) {
    return {
      cell: 'border-status-success-border bg-status-success-bg text-status-success-text',
      label: 'text-status-success-text',
      value: 'font-bold text-status-success-text',
    }
  }
  return {
    cell: 'border-primary/25 bg-primary-subtle text-primary',
    label: 'text-primary',
    value: 'font-semibold text-primary',
  }
}

export function ProjectHubPanel({
  sections,
  pinnedResources,
  anchoredComments,
  heatmap,
  healthPulse,
  gateCode = 'G1',
  onGateCodeChange,
  isStudent = false,
  currentUserId,
  pinnedError,
  commentsError,
  heatmapError,
  heatmapLoading = false,
  pulseError,
  onRetryPinned,
  onRetryComments,
  onRetryHeatmap,
  onRetryPulse,
  onRetryChannel,
  allWidgetsFailed = false,
  onRetryAll,
  onAddPinnedResource,
  onDeletePinnedResource,
  onCreateAnchoredComment,
  onResolveComment,
  activeChannelScope,
  channelData,
  channelError,
  onSelectChannelScope,
  onPostChannelMessage,
  onPromoteMessageToTask,
  onPromoteMessageToDecision,
}: {
  sections?: readonly ('pulse' | 'pins' | 'comments' | 'channel' | 'heatmap')[]
  pinnedResources: PinnedResource[]
  anchoredComments: AnchoredComment[]
  heatmap?: InternalContributionHeatmap | null
  healthPulse?: ProjectHealthPulse | null
  gateCode?: string
  onGateCodeChange?: (nextGate: string) => void
  isStudent?: boolean
  currentUserId?: number | null
  pinnedError?: string | null
  commentsError?: string | null
  heatmapError?: string | null
  heatmapLoading?: boolean
  pulseError?: string | null
  onRetryPinned?: () => void
  onRetryComments?: () => void
  onRetryHeatmap?: () => void
  onRetryPulse?: () => void
  onRetryChannel?: () => void
  allWidgetsFailed?: boolean
  onRetryAll?: () => void
  onAddPinnedResource?: (input: { resourceType: string; title: string; url: string }) => Promise<void>
  onDeletePinnedResource?: (resourceId: number) => Promise<void>
  onCreateAnchoredComment?: (input: { anchorRef: string; severity: 'INFO' | 'WARNING' | 'CRITICAL'; content: string }) => Promise<void>
  onResolveComment?: (commentId: number) => Promise<void>
  activeChannelScope?: HubChannelScope
  channelData?: HubChannelDto | null
  channelError?: string | null
  onSelectChannelScope?: (scope: HubChannelScope) => void
  onPostChannelMessage?: (body: string) => Promise<void>
  onPromoteMessageToTask?: (messageId: number, body: string) => Promise<string>
  onPromoteMessageToDecision?: (messageId: number, body: string) => Promise<string>
}) {
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [resourceType, setResourceType] = useState<'FIGMA' | 'DRIVE' | 'DOC' | 'REPO_LINK' | 'OTHER'>('FIGMA')
  const [anchorRef, setAnchorRef] = useState('Mục 1.1')
  const [commentSeverity, setCommentSeverity] = useState<'INFO' | 'WARNING' | 'CRITICAL'>('WARNING')
  const [commentContent, setCommentContent] = useState('')
  const [channelInput, setChannelInput] = useState('')
  const [deletePinTarget, setDeletePinTarget] = useState<PinnedResource | null>(null)
  const [expandedMemberId, setExpandedMemberId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  useEffect(() => {
    if (expandedMemberId === null) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpandedMemberId(null)
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!(event.target as HTMLElement | null)?.closest('[data-member-name-disclosure]')) {
        setExpandedMemberId(null)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [expandedMemberId])

  const showPulse = !sections || sections.includes('pulse')
  const showPins = !sections || sections.includes('pins')
  const showComments = !sections || sections.includes('comments')
  const showChannel = !sections || sections.includes('channel')
  const showHeatmap = !sections || sections.includes('heatmap')
  const isHeatmapOnly = Boolean(sections && sections.length === 1 && sections[0] === 'heatmap')
  const safeComments = Array.isArray(anchoredComments) ? anchoredComments : []
  const openCriticalCount = safeComments.filter(c => c.severity === 'CRITICAL' && c.status === 'OPEN').length
  const pulseStyle = healthPulse ? PULSE_BADGE[healthPulse.status] : null

  async function handlePin() {
    if (!onAddPinnedResource || !title.trim() || !url.trim()) return
    const safeUrl = getSafeExternalUrl(url)
    if (!safeUrl) {
      setActionError('Đường dẫn tài liệu phải bắt đầu bằng http:// hoặc https:// hợp lệ.')
      return
    }
    setBusy(true); setActionError(null); setActionNotice(null)
    try {
      await onAddPinnedResource({ resourceType, title: title.trim(), url: url.trim() })
      setTitle('')
      setUrl('')
      setActionNotice('Đã ghim tài liệu tham chiếu mới.')
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Không thể ghim tài liệu tham chiếu.'))
    } finally { setBusy(false) }
  }

  async function handleDeletePin(resourceId: number) {
    if (!onDeletePinnedResource) return
    setBusy(true); setActionError(null); setActionNotice(null)
    try {
      await onDeletePinnedResource(resourceId)
      setDeletePinTarget(null)
      setActionNotice('Đã gỡ tài liệu tham chiếu.')
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Không thể gỡ tài liệu tham chiếu.'))
    } finally { setBusy(false) }
  }

  async function handleCreateComment() {
    if (!onCreateAnchoredComment || !anchorRef.trim() || !commentContent.trim()) return
    setBusy(true); setActionError(null); setActionNotice(null)
    try {
      await onCreateAnchoredComment({
        anchorRef: anchorRef.trim(),
        severity: commentSeverity,
        content: commentContent.trim(),
      })
      setCommentContent('')
      setActionNotice('Đã thêm góp ý neo minh chứng.')
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Không thể tạo góp ý neo minh chứng.'))
    } finally { setBusy(false) }
  }

  async function handleResolve(commentId: number) {
    if (!onResolveComment) return
    setBusy(true); setActionError(null); setActionNotice(null)
    try {
      await onResolveComment(commentId)
      setActionNotice('Đã đánh dấu xử lý góp ý.')
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Không có quyền đánh dấu đã xử lý cho góp ý này.'))
    } finally { setBusy(false) }
  }

  async function handleSendChannelMessage() {
    if (!onPostChannelMessage || !channelInput.trim()) return
    setBusy(true); setActionError(null); setActionNotice(null)
    try {
      await onPostChannelMessage(channelInput.trim())
      setChannelInput('')
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Không thể gửi tin nhắn kênh chuyên môn.'))
    } finally { setBusy(false) }
  }

  if (isHeatmapOnly && !heatmap && !heatmapError && !heatmapLoading && !actionError && !actionNotice && !allWidgetsFailed) {
    return null
  }

  return (
    <section
      className={isHeatmapOnly ? 'ui-tactile-card overflow-hidden' : 'space-y-4 rounded-xl border border-hairline bg-card p-4'}
      aria-label={isHeatmapOnly ? 'Hoạt động nhóm theo tuần' : 'Trung tâm phối hợp đồ án'}
    >
      {actionError && (
        <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-xs font-medium text-status-error-text">
          {actionError}
        </div>
      )}
      {actionNotice && (
        <p role="status" className="rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs font-medium text-status-success-text">
          {actionNotice}
        </p>
      )}

      {allWidgetsFailed && onRetryAll && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2.5 text-xs text-status-error-text">
          <span className="font-semibold">Không thể tải dữ liệu Trung tâm phối hợp đồ án. Vui lòng thử lại.</span>
          <button
            type="button"
            onClick={onRetryAll}
            className="min-h-11 rounded-md border border-status-error-border bg-card px-3 py-1.5 font-semibold text-status-error-text hover:bg-canvas"
          >
            Thử lại toàn bộ
          </button>
        </div>
      )}

      {showPulse && (healthPulse && pulseStyle ? (
        <div className={`rounded-lg border p-3 ${pulseStyle.cls}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="inline-flex items-center gap-2 text-sm">
              <span>Chỉ số sức khỏe đồ án:</span>
              <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${pulseStyle.pill}`}>{pulseStyle.label}</span>
            </strong>
            <span className="text-xs text-ink-soft">
              Minh chứng sẵn sàng: {healthPulse.signals.evidenceReadyPercent != null ? `${healthPulse.signals.evidenceReadyPercent}%` : 'Chưa có'} · Vướng mắc &gt; 48h: {healthPulse.signals.blockedOver48hCount} · Báo cáo 14 ngày: {healthPulse.signals.weeklyReportsLast14Days}
            </span>
          </div>
          <p className="mt-1 text-xs">{healthPulse.summary}</p>
        </div>
      ) : !isStudent && pulseError ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
          <span>{pulseError}</span>
          {onRetryPulse && (
            <button type="button" onClick={onRetryPulse} aria-label="Thử lại chỉ số sức khỏe đồ án" className="min-h-11 px-2 font-semibold underline">
              Thử lại
            </button>
          )}
        </div>
      ) : null)}

      {/* 1. Pinned Resources */}
      {showPins && <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
        <h3 className="text-xs font-bold text-ink">Tài liệu tham chiếu</h3>
        {pinnedError ? (
          <div className="flex items-center justify-between gap-2 rounded border border-status-warning-border bg-status-warning-bg px-2.5 py-2 text-xs text-status-warning-text">
            <span>{pinnedError}</span>
            {onRetryPinned && <button type="button" onClick={onRetryPinned} className="min-h-11 px-2 font-semibold underline">Thử lại</button>}
          </div>
        ) : pinnedResources.length === 0 ? (
          <p className="rounded border border-dashed border-hairline bg-card px-3 py-2.5 text-xs text-ink-muted">
            Chưa có tài liệu tham chiếu nào được ghim.
          </p>
        ) : (
          <ul className="space-y-1 text-xs">
            {pinnedResources.map(res => {
              const safeUrl = getSafeExternalUrl(res.url)
              return (
                <li key={res.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-card px-2.5 py-1.5">
                  <span className="font-semibold text-ink">
                    [{RESOURCE_TYPE_LABELS[res.resourceType] ?? res.resourceType}] {res.title}
                  </span>
                  <div className="flex items-center gap-2">
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center px-1.5 text-primary underline"
                      >
                        Mở liên kết
                      </a>
                    ) : (
                      <span
                        className="rounded border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-medium text-status-warning-text"
                        title={res.url}
                      >
                        Liên kết không hợp lệ (đã chặn)
                      </span>
                    )}
                    {onDeletePinnedResource && (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Gỡ tài nguyên ${res.title}`}
                        onClick={() => setDeletePinTarget(res)}
                        className="min-h-11 px-2 text-xs font-medium text-status-error-text hover:underline"
                      >
                        Gỡ
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {onAddPinnedResource && (
          <div className="grid gap-2 pt-1 sm:grid-cols-4">
            <select aria-label="Loại tài nguyên" className="min-h-11 rounded border border-hairline bg-card px-2 text-xs" value={resourceType} onChange={e => setResourceType(e.target.value as typeof resourceType)}>
              <option value="FIGMA">Thiết kế (Figma)</option>
              <option value="DRIVE">Lưu trữ (Drive)</option>
              <option value="DOC">Tài liệu</option>
              <option value="REPO_LINK">Mã nguồn</option>
              <option value="OTHER">Khác</option>
            </select>
            <input aria-label="Tiêu đề tài nguyên ghim" className="min-h-11 rounded border border-hairline bg-card px-2 text-xs" placeholder="Tên tài liệu…" value={title} onChange={e => setTitle(e.target.value)} />
            <input aria-label="URL tài nguyên ghim" className="min-h-11 rounded border border-hairline bg-card px-2 text-xs" placeholder="https://…" value={url} onChange={e => setUrl(e.target.value)} />
            <button type="button" disabled={busy || !title.trim() || !url.trim()} className="min-h-11 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50" onClick={() => void handlePin()}>Ghim tài nguyên</button>
          </div>
        )}
      </div>}

      {/* 2. Anchored Comments (with G1/G2/G3 switcher + create form + ACL-safe resolve) */}
      {showComments && <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-bold text-ink">Nhận xét ghim theo tiêu chí</h3>
            {onGateCodeChange && (
              <div className="inline-flex rounded-md border border-hairline bg-card p-0.5 text-xs" role="group" aria-label="Chọn Chặng góp ý">
                {(['G1', 'G2', 'G3'] as const).map(code => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={gateCode === code}
                    onClick={() => onGateCodeChange(code)}
                    className={`min-h-9 rounded px-2.5 py-1 font-semibold ${gateCode === code ? 'bg-primary text-white' : 'text-ink-soft hover:text-ink'}`}
                  >
                    {code}
                  </button>
                ))}
              </div>
            )}
          </div>
          {openCriticalCount > 0 && (
            <span className="rounded border border-status-error-border bg-status-error-bg px-2 py-0.5 text-xs font-semibold text-status-error-text">
              {openCriticalCount} góp ý nghiêm trọng chưa giải quyết (chặn nộp Chặng)
            </span>
          )}
        </div>

        {commentsError ? (
          <div className="flex items-center justify-between gap-2 rounded border border-status-warning-border bg-status-warning-bg px-2.5 py-2 text-xs text-status-warning-text">
            <span>{commentsError}</span>
            {onRetryComments && <button type="button" onClick={onRetryComments} className="min-h-11 px-2 font-semibold underline">Thử lại</button>}
          </div>
        ) : anchoredComments.length === 0 ? (
          <p className="rounded border border-dashed border-hairline bg-card px-3 py-2.5 text-xs text-ink-muted">
            Chưa có nhận xét ghim nào cho Chặng {gateCode}.
          </p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {anchoredComments.map(comment => {
              const studentBlockedFromCritical = isStudent && comment.severity === 'CRITICAL' && (currentUserId == null || comment.createdBy !== currentUserId)
              return (
                <li key={comment.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-card p-2">
                  <div>
                    <span className="font-semibold text-ink">
                      [{SEVERITY_LABELS[comment.severity] ?? comment.severity}] {comment.anchorRef}
                    </span>
                    <p className="text-ink-soft">{comment.content}</p>
                  </div>
                  {comment.status === 'OPEN' && onResolveComment && !studentBlockedFromCritical ? (
                    <button type="button" disabled={busy} className="min-h-11 rounded border border-primary px-3 text-xs font-semibold text-primary hover:bg-primary-subtle disabled:opacity-50" onClick={() => void handleResolve(comment.id)}>
                      Đánh dấu đã xử lý
                    </button>
                  ) : comment.status === 'OPEN' && studentBlockedFromCritical ? (
                    <span className="rounded border border-status-warning-border bg-status-warning-bg px-2 py-1 text-xs font-semibold text-status-warning-text">
                      Chờ GVHD / Thẩm định xác nhận
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-status-success-text">{COMMENT_STATUS_LABELS[comment.status] ?? comment.status}</span>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {onCreateAnchoredComment && (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                aria-label="Vị trí neo góp ý"
                className="min-h-10 min-w-0 w-full rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                placeholder="VD: Trang 12 / Mục 3.2"
                value={anchorRef}
                onChange={e => setAnchorRef(e.target.value)}
              />
              <select
                aria-label="Mức độ góp ý"
                className="min-h-10 min-w-0 w-full rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                value={commentSeverity}
                onChange={e => setCommentSeverity(e.target.value as typeof commentSeverity)}
              >
                <option value="INFO">Thông tin</option>
                <option value="WARNING">Cần lưu ý</option>
                {!isStudent && <option value="CRITICAL">Nghiêm trọng (chặn Chặng)</option>}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                aria-label="Nội dung góp ý neo"
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                placeholder="Nhập góp ý gắn với vị trí tài liệu…"
                value={commentContent}
                onChange={e => setCommentContent(e.target.value)}
              />
              <button
                type="button"
                disabled={busy || !anchorRef.trim() || !commentContent.trim()}
                onClick={() => void handleCreateComment()}
                className="min-h-10 shrink-0 whitespace-nowrap rounded-lg bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
              >
                Gửi góp ý
              </button>
            </div>
          </div>
        )}
      </div>}

      {/* 3. 3-Channel Context Chat + Convert to Task/Decision */}
      {showChannel && onSelectChannelScope && activeChannelScope && (
        <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-ink">Trao đổi theo ngữ cảnh</h3>
            <div className="inline-flex rounded-md border border-hairline bg-card p-0.5 text-xs" role="group" aria-label="Chọn kênh chuyên môn">
              {(['GENERAL', 'IT', 'MKT'] as const).map(scope => (
                <button
                  key={scope}
                  type="button"
                  aria-pressed={activeChannelScope === scope}
                  onClick={() => onSelectChannelScope(scope)}
                  className={`min-h-9 rounded px-2.5 py-1 font-semibold ${activeChannelScope === scope ? 'bg-primary text-white' : 'text-ink-soft hover:text-ink'}`}
                >
                  {CHANNEL_LABELS[scope]}
                </button>
              ))}
            </div>
          </div>
          {channelError ? (
            <div className="flex items-center justify-between gap-2 rounded border border-status-warning-border bg-status-warning-bg px-2.5 py-2 text-xs text-status-warning-text">
              <span>{channelError}</span>
              {onRetryChannel && (
                <button type="button" onClick={onRetryChannel} aria-label="Thử lại kênh trao đổi" className="min-h-11 px-2 font-semibold underline">
                  Thử lại
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="max-h-44 space-y-1.5 overflow-y-auto text-xs">
                {(channelData?.messages ?? []).length === 0 ? (
                  <li className="text-ink-muted">Chưa có tin nhắn nào trong kênh {CHANNEL_LABELS[activeChannelScope]}.</li>
                ) : (
                  (channelData?.messages ?? []).map(msg => {
                    const senderLabel = currentUserId != null && msg.senderId === currentUserId
                      ? 'Bạn'
                      : `Thành viên #${msg.senderId}`
                    return (
                      <li key={msg.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-card px-2.5 py-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                            <strong className="text-ink-soft">{senderLabel}</strong>
                            <time dateTime={msg.createdAt}>{dateTimeLabel(msg.createdAt)}</time>
                          </div>
                          <p className="text-ink break-words">{msg.body}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {onPromoteMessageToTask && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true); setActionError(null); setActionNotice(null)
                                try { setActionNotice(await onPromoteMessageToTask(msg.id, msg.body)) }
                                catch (r) { setActionError(humanizeHttpError(r, 'Không thể chuyển tin nhắn thành công việc.')) }
                                finally { setBusy(false) }
                              }}
                              className="min-h-11 rounded border border-hairline bg-card px-2.5 py-1 text-xs font-medium text-ink-soft hover:bg-canvas hover:text-ink"
                            >
                              Chuyển thành công việc
                            </button>
                          )}
                          {onPromoteMessageToDecision && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true); setActionError(null); setActionNotice(null)
                                try { setActionNotice(await onPromoteMessageToDecision(msg.id, msg.body)) }
                                catch (r) { setActionError(humanizeHttpError(r, 'Không thể ghi thành quyết định.')) }
                                finally { setBusy(false) }
                              }}
                              className="min-h-11 rounded border border-hairline bg-card px-2.5 py-1 text-xs font-medium text-ink-soft hover:bg-canvas hover:text-ink"
                            >
                              Ghi Quyết định
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })
                )}
              </ul>
              {onPostChannelMessage && (
                <div className="flex gap-2 pt-1">
                  <input
                    aria-label="Tin nhắn kênh chuyên môn"
                    className="min-h-11 flex-1 rounded border border-hairline bg-card px-2.5 text-xs text-ink"
                    placeholder={`Nhắn vào kênh ${CHANNEL_LABELS[activeChannelScope]}…`}
                    value={channelInput}
                    onChange={e => setChannelInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void handleSendChannelMessage()
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy || !channelInput.trim()}
                    onClick={() => void handleSendChannelMessage()}
                    className="min-h-11 rounded-lg bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
                  >
                    Gửi
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 4. Weekly Team Activity Matrix (Full-width row per member — zero odd-member orphan void) */}
      {showHeatmap && (heatmap || heatmapError || heatmapLoading) && (
        <div className={isHeatmapOnly ? '' : 'space-y-3 rounded-xl border border-hairline bg-canvas p-4'}>
          <div className={isHeatmapOnly ? 'ui-sheet__bar' : 'flex flex-wrap items-center justify-between gap-2'}>
            <div className="min-w-0">
              <h3 className={isHeatmapOnly ? 'ui-sheet__title' : 'text-sm font-bold text-ink'}>
                {heatmap ? `Hoạt động nhóm ${heatmap.weeks} tuần gần nhất` : 'Hoạt động nhóm gần đây'}
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                Tổng hợp thao tác công việc, báo cáo, tệp và cuộc họp của từng thành viên theo từng tuần để theo dõi nhịp độ phối hợp.
              </p>
            </div>
            {heatmap && heatmap.silentMemberIds.length > 0 && (
              <span className="shrink-0 rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning-text">
                {heatmap.silentMemberIds.length} thành viên chưa có hoạt động &gt; 10 ngày
              </span>
            )}
          </div>
          {heatmapLoading && !heatmap ? (
            <div className={isHeatmapOnly ? 'ui-sheet__body' : ''}>
              <div
                role="status"
                aria-busy="true"
                className="flex items-center gap-2 rounded-lg border border-hairline bg-canvas px-3.5 py-4 text-xs font-medium text-ink-muted"
              >
                <span className="h-3.5 w-3.5 motion-safe:animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
                <span>Đang tải hoạt động nhóm gần đây…</span>
              </div>
            </div>
          ) : heatmapError ? (
            <div className={isHeatmapOnly ? 'ui-sheet__body' : ''}>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
                <span>{heatmapError}</span>
                {onRetryHeatmap && <button type="button" onClick={onRetryHeatmap} className="min-h-11 px-2 font-semibold underline">Thử lại</button>}
              </div>
            </div>
          ) : heatmap ? (() => {
            const weekCount = Math.max(1, heatmap.weeks || heatmap.members[0]?.weeklyCounts.length || 4)
            const maxWeeklyCount = Math.max(0, ...heatmap.members.flatMap(member => member.weeklyCounts.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))))
            const matrixGridCols = `minmax(170px, 1.35fr) repeat(${weekCount}, minmax(48px, 1fr)) 124px`

            if (heatmap.members.length === 0) {
              return (
                <div className={isHeatmapOnly ? 'ui-sheet__body' : ''}>
                  <p className="rounded-lg border border-dashed border-hairline bg-card px-4 py-6 text-center text-xs text-ink-muted">
                    Chưa có dữ liệu hoạt động thành viên trong {weekCount} tuần gần nhất.
                  </p>
                </div>
              )
            }

            return (
              <div className={isHeatmapOnly ? '@container overflow-x-auto' : '@container overflow-x-auto rounded-[14px] border border-[var(--studio-border)] bg-card'}>
                <div
                  className="hidden items-center gap-2 border-b border-[var(--studio-border)] bg-[var(--studio-surface-soft)] px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-ink-muted @[600px]:grid"
                  style={{ gridTemplateColumns: matrixGridCols }}
                  aria-hidden="true"
                >
                  <span>Thành viên</span>
                  {Array.from({ length: weekCount }, (_, idx) => (
                    <span key={idx} className="text-center whitespace-nowrap">Tuần {idx + 1}</span>
                  ))}
                  <span className="text-right whitespace-nowrap">Tổng hoạt động</span>
                </div>
                <ul className="divide-y divide-[var(--studio-border)]" aria-label={`Hoạt động thành viên trong ${weekCount} tuần gần nhất`}>
                  {heatmap.members.map(member => (
                    <li
                      key={member.userId}
                      className="grid min-h-[54px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 bg-card px-4 py-3 transition-colors hover:bg-[var(--studio-surface-soft)] @[600px]:gap-x-2 @[600px]:gap-y-0 @[600px]:[grid-template-columns:var(--hub-matrix-cols)]"
                      style={{ '--hub-matrix-cols': matrixGridCols } as CSSProperties}
                    >
                      <div className="col-start-1 row-start-1 min-w-0 space-y-1">
                        <div className="relative flex min-w-0 flex-wrap items-center gap-2" data-member-name-disclosure>
                          <InstantTooltip content={member.fullName}>
                            <button
                              type="button"
                              className="min-w-0 max-w-full truncate rounded text-left text-sm font-bold text-ink hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                              title={member.fullName}
                              aria-expanded={expandedMemberId === member.userId}
                              onClick={() => setExpandedMemberId(prev => (prev === member.userId ? null : member.userId))}
                            >
                              {member.fullName}
                            </button>
                          </InstantTooltip>
                          {member.isSilentMember && (
                            <span
                              className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text"
                              title="Cần hỗ trợ — chưa có hoạt động > 10 ngày"
                            >
                              <span className="material-symbols-outlined shrink-0 text-[13px]" aria-hidden="true">schedule</span>
                              <span className="truncate">Cần hỗ trợ — chưa có hoạt động &gt; 10 ngày</span>
                            </span>
                          )}
                          {expandedMemberId === member.userId && (
                            <div
                              role="status"
                              className="absolute left-0 top-full z-20 mt-1 max-w-full rounded-lg border border-[var(--studio-border-strong)] bg-card px-3 py-1.5 text-xs font-semibold text-ink shadow-md break-words"
                            >
                              {member.fullName}
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        className="col-span-2 row-start-2 grid gap-1.5 @[600px]:contents"
                        style={{ gridTemplateColumns: `repeat(${weekCount}, minmax(0, 1fr))` }}
                      >
                        {Array.from({ length: weekCount }, (_, idx) => {
                          const raw = idx < member.weeklyCounts.length ? member.weeklyCounts[idx] : null
                          const count = typeof raw === 'number' && Number.isFinite(raw) ? raw : null
                          const heat = activityHeatClasses(count, maxWeeklyCount)
                          return (
                            <div
                              key={idx}
                              className={`flex min-h-9 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-center font-mono text-xs tabular-nums ${heat.cell}`}
                              title={count === null ? `Tuần ${idx + 1}: Chưa có dữ liệu` : `Tuần ${idx + 1}: ${count} hoạt động`}
                            >
                              <span className={`@[600px]:hidden ${heat.label}`} aria-hidden="true">T{idx + 1}</span>
                              <span className="sr-only">Tuần {idx + 1}: </span>
                              <strong className={heat.value}>{count === null ? '—' : count}</strong>
                              <span className="sr-only">{count === null ? ' chưa có dữ liệu' : ' hoạt động'}</span>
                            </div>
                          )
                        })}
                      </div>

                      <div className="col-start-2 row-start-1 justify-self-end @[600px]:col-start-auto @[600px]:row-start-auto">
                        <span className="inline-flex shrink-0 whitespace-nowrap rounded-full border border-primary/25 bg-primary-subtle px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-primary">
                          {member.totalActions} hoạt động
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })() : null}
        </div>
      )}

      {deletePinTarget && (
        <Modal
          open
          title="Gỡ tài liệu tham chiếu?"
          description={`Bạn có chắc muốn gỡ "${deletePinTarget.title}" khỏi danh sách tài liệu tham chiếu của đồ án?`}
          busy={busy}
          onClose={() => setDeletePinTarget(null)}
        >
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeletePinTarget(null)}
              className="min-h-11 rounded-lg border border-hairline bg-card px-4 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeletePin(deletePinTarget.id)}
              className="min-h-11 rounded-lg bg-danger-strong px-4 text-xs font-semibold text-white hover:bg-danger-strong-hover disabled:opacity-50"
            >
              {busy ? 'Đang gỡ…' : 'Xác nhận gỡ'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
