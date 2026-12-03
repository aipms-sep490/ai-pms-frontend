import { useState } from 'react'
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
  IT: '# Nhánh IT',
  MKT: '# Nhánh MKT',
}

export function ProjectHubPanel({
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
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  const openCriticalCount = anchoredComments.filter(c => c.severity === 'CRITICAL' && c.status === 'OPEN').length
  const pulseStyle = healthPulse ? PULSE_BADGE[healthPulse.status] : null

  async function handlePin() {
    if (!onAddPinnedResource || !title.trim() || !url.trim()) return
    setBusy(true); setActionError(null); setActionNotice(null)
    try {
      await onAddPinnedResource({ resourceType, title: title.trim(), url: url.trim() })
      setTitle('')
      setUrl('')
      setActionNotice('Đã ghim tài nguyên mới.')
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Không thể ghim tài nguyên.'))
    } finally { setBusy(false) }
  }

  async function handleDeletePin(resourceId: number) {
    if (!onDeletePinnedResource) return
    setBusy(true); setActionError(null); setActionNotice(null)
    try {
      await onDeletePinnedResource(resourceId)
      setActionNotice('Đã gỡ tài nguyên ghim.')
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Không thể gỡ tài nguyên ghim.'))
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

  return (
    <section className="space-y-4 rounded-xl border border-hairline bg-card p-4" aria-label="All-in-One Project Hub">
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
          <span className="font-semibold">Không thể tải dữ liệu Project Hub. Vui lòng thử lại.</span>
          <button
            type="button"
            onClick={onRetryAll}
            className="min-h-9 rounded-md border border-status-error-border bg-card px-3 py-1 font-semibold text-status-error-text hover:bg-canvas"
          >
            Thử lại toàn bộ
          </button>
        </div>
      )}

      {healthPulse && pulseStyle ? (
        <div className={`rounded-lg border p-3 ${pulseStyle.cls}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="inline-flex items-center gap-2 text-sm">
              <span>Health Pulse:</span>
              <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${pulseStyle.pill}`}>{pulseStyle.label}</span>
            </strong>
            <span className="text-xs text-ink-soft">
              Evidence READY: {healthPulse.signals.evidenceReadyPercent ?? 'N/A'}% · Blocked &gt; 48h: {healthPulse.signals.blockedOver48hCount} · Báo cáo 14d: {healthPulse.signals.weeklyReportsLast14Days}
            </span>
          </div>
          <p className="mt-1 text-xs">{healthPulse.summary}</p>
        </div>
      ) : !isStudent && pulseError ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
          <span>{pulseError}</span>
          {onRetryPulse && (
            <button type="button" onClick={onRetryPulse} aria-label="Thử lại Health Pulse" className="font-semibold underline">
              Thử lại
            </button>
          )}
        </div>
      ) : null}

      {/* 1. Pinned Resources (Spec Vault) */}
      <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
        <h3 className="text-xs font-bold text-ink">Kho tài nguyên ghim (Spec Vault)</h3>
        {pinnedError ? (
          <div className="flex items-center justify-between gap-2 rounded border border-status-warning-border bg-status-warning-bg px-2.5 py-2 text-xs text-status-warning-text">
            <span>{pinnedError}</span>
            {onRetryPinned && <button type="button" onClick={onRetryPinned} className="font-semibold underline">Thử lại</button>}
          </div>
        ) : (
          <ul className="space-y-1 text-xs">
            {pinnedResources.map(res => (
              <li key={res.id} className="flex items-center justify-between gap-2 rounded bg-card px-2.5 py-1.5">
                <span className="font-semibold text-ink">[{res.resourceType}] {res.title}</span>
                <div className="flex items-center gap-2">
                  <a href={res.url} target="_blank" rel="noreferrer" className="text-primary underline">Mở liên kết</a>
                  {onDeletePinnedResource && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Gỡ tài nguyên ${res.title}`}
                      onClick={() => void handleDeletePin(res.id)}
                      className="text-xs font-medium text-status-error-text hover:underline"
                    >
                      Gỡ
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {onAddPinnedResource && (
          <div className="grid gap-2 pt-1 sm:grid-cols-4">
            <select aria-label="Loại tài nguyên" className="min-h-11 rounded border border-hairline bg-card px-2 text-xs" value={resourceType} onChange={e => setResourceType(e.target.value as typeof resourceType)}>
              <option value="FIGMA">FIGMA</option><option value="DRIVE">DRIVE</option><option value="DOC">DOC</option><option value="REPO_LINK">REPO_LINK</option><option value="OTHER">OTHER</option>
            </select>
            <input aria-label="Tiêu đề tài nguyên ghim" className="min-h-11 rounded border border-hairline bg-card px-2 text-xs" placeholder="Tên tài liệu…" value={title} onChange={e => setTitle(e.target.value)} />
            <input aria-label="URL tài nguyên ghim" className="min-h-11 rounded border border-hairline bg-card px-2 text-xs" placeholder="https://…" value={url} onChange={e => setUrl(e.target.value)} />
            <button type="button" disabled={busy || !title.trim() || !url.trim()} className="min-h-11 rounded-lg bg-primary px-3 text-xs font-semibold text-white disabled:opacity-50" onClick={() => void handlePin()}>Ghim tài nguyên</button>
          </div>
        )}
      </div>

      {/* 2. Anchored Comments (with G1/G2/G3 switcher + create form + ACL-safe resolve) */}
      <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-bold text-ink">Góp ý neo minh chứng (Anchored Comments)</h3>
            {onGateCodeChange && (
              <div className="inline-flex rounded-md border border-hairline bg-card p-0.5 text-xs" role="group" aria-label="Chọn cổng góp ý">
                {(['G1', 'G2', 'G3'] as const).map(code => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={gateCode === code}
                    onClick={() => onGateCodeChange(code)}
                    className={`rounded px-2 py-0.5 font-semibold ${gateCode === code ? 'bg-primary text-white' : 'text-ink-soft hover:text-ink'}`}
                  >
                    {code}
                  </button>
                ))}
              </div>
            )}
          </div>
          {openCriticalCount > 0 && (
            <span className="rounded border border-status-error-border bg-status-error-bg px-2 py-0.5 text-xs font-semibold text-status-error-text">
              {openCriticalCount} CRITICAL chưa giải quyết (chặn nộp Gate)
            </span>
          )}
        </div>

        {commentsError ? (
          <div className="flex items-center justify-between gap-2 rounded border border-status-warning-border bg-status-warning-bg px-2.5 py-2 text-xs text-status-warning-text">
            <span>{commentsError}</span>
            {onRetryComments && <button type="button" onClick={onRetryComments} className="font-semibold underline">Thử lại</button>}
          </div>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {anchoredComments.map(comment => {
              const studentBlockedFromCritical = isStudent && comment.severity === 'CRITICAL' && (currentUserId == null || comment.createdBy !== currentUserId)
              return (
                <li key={comment.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-card p-2">
                  <div>
                    <span className="font-semibold text-ink">[{comment.severity}] {comment.anchorRef}</span>
                    <p className="text-ink-soft">{comment.content}</p>
                  </div>
                  {comment.status === 'OPEN' && onResolveComment && !studentBlockedFromCritical ? (
                    <button type="button" disabled={busy} className="min-h-11 rounded border border-primary px-3 text-xs font-semibold text-primary disabled:opacity-50" onClick={() => void handleResolve(comment.id)}>
                      Đánh dấu đã xử lý
                    </button>
                  ) : comment.status === 'OPEN' && studentBlockedFromCritical ? (
                    <span className="rounded border border-status-warning-border bg-status-warning-bg px-2 py-1 text-xs font-semibold text-status-warning-text">
                      Chờ GVHD / Phản biện xác nhận
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-status-success-text">{comment.status}</span>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {onCreateAnchoredComment && (
          <div className="grid gap-2 pt-1 sm:grid-cols-12">
            <input
              aria-label="Vị trí neo góp ý"
              className="sm:col-span-3 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
              placeholder="VD: Trang 12 / Mục 3.2"
              value={anchorRef}
              onChange={e => setAnchorRef(e.target.value)}
            />
            <select
              aria-label="Mức độ góp ý"
              className="sm:col-span-2 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
              value={commentSeverity}
              onChange={e => setCommentSeverity(e.target.value as typeof commentSeverity)}
            >
              <option value="INFO">INFO</option>
              <option value="WARNING">WARNING</option>
              {!isStudent && <option value="CRITICAL">CRITICAL (chặn Gate)</option>}
            </select>
            <input
              aria-label="Nội dung góp ý neo"
              className="sm:col-span-5 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
              placeholder="Nhập góp ý gắn với vị trí tài liệu…"
              value={commentContent}
              onChange={e => setCommentContent(e.target.value)}
            />
            <button
              type="button"
              disabled={busy || !anchorRef.trim() || !commentContent.trim()}
              onClick={() => void handleCreateComment()}
              className="sm:col-span-2 min-h-10 rounded-lg bg-primary px-3 text-xs font-semibold text-white disabled:opacity-50"
            >
              Gửi góp ý
            </button>
          </div>
        )}
      </div>

      {/* 3. 3-Channel Context Chat + Convert to Task/Decision */}
      {onSelectChannelScope && activeChannelScope && (
        <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-ink">Kênh trao đổi theo chuyên môn (Context Chat)</h3>
            <div className="inline-flex rounded-md border border-hairline bg-card p-0.5 text-xs" role="group" aria-label="Chọn kênh chuyên môn">
              {(['GENERAL', 'IT', 'MKT'] as const).map(scope => (
                <button
                  key={scope}
                  type="button"
                  aria-pressed={activeChannelScope === scope}
                  onClick={() => onSelectChannelScope(scope)}
                  className={`rounded px-2.5 py-0.5 font-semibold ${activeChannelScope === scope ? 'bg-primary text-white' : 'text-ink-soft hover:text-ink'}`}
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
                <button type="button" onClick={onRetryChannel} aria-label="Thử lại kênh trao đổi" className="font-semibold underline">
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
                  (channelData?.messages ?? []).map(msg => (
                    <li key={msg.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-card px-2.5 py-1.5">
                      <span className="text-ink">{msg.body}</span>
                      <div className="flex items-center gap-1.5">
                        {onPromoteMessageToTask && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true); setActionError(null); setActionNotice(null)
                              try { setActionNotice(await onPromoteMessageToTask(msg.id, msg.body)) }
                              catch (r) { setActionError(humanizeHttpError(r, 'Không thể chuyển tin nhắn thành Task.')) }
                              finally { setBusy(false) }
                            }}
                            className="rounded border border-hairline px-2 py-0.5 text-xs font-medium text-ink-soft hover:text-ink"
                          >
                            Chuyển thành Task
                          </button>
                        )}
                        {onPromoteMessageToDecision && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true); setActionError(null); setActionNotice(null)
                              try { setActionNotice(await onPromoteMessageToDecision(msg.id, msg.body)) }
                              catch (r) { setActionError(humanizeHttpError(r, 'Không thể ghi thành Quyết định.')) }
                              finally { setBusy(false) }
                            }}
                            className="rounded border border-hairline px-2 py-0.5 text-xs font-medium text-ink-soft hover:text-ink"
                          >
                            Ghi Quyết định
                          </button>
                        )}
                      </div>
                    </li>
                  ))
                )}
              </ul>
              {onPostChannelMessage && (
                <div className="flex gap-2 pt-1">
                  <input
                    aria-label="Tin nhắn kênh chuyên môn"
                    className="min-h-10 flex-1 rounded border border-hairline bg-card px-2.5 text-xs text-ink"
                    placeholder={`Nhắn vào kênh ${CHANNEL_LABELS[activeChannelScope]}…`}
                    value={channelInput}
                    onChange={e => setChannelInput(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={busy || !channelInput.trim()}
                    onClick={() => void handleSendChannelMessage()}
                    className="min-h-10 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Gửi
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 4. Internal Contribution Heatmap (Fault-Isolated!) */}
      {(heatmap || heatmapError) && (
        <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-ink">
              Bản đồ hoạt động nội bộ {heatmap ? `(${heatmap.weeks} tuần)` : ''}
            </h3>
            {heatmap && heatmap.silentMemberIds.length > 0 && (
              <span className="rounded border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
                {heatmap.silentMemberIds.length} thành viên chưa có hoạt động &gt; 10 ngày
              </span>
            )}
          </div>
          {heatmapError ? (
            <div className="flex items-center justify-between gap-2 rounded border border-status-warning-border bg-status-warning-bg px-2.5 py-2 text-xs text-status-warning-text">
              <span>{heatmapError}</span>
              {onRetryHeatmap && <button type="button" onClick={onRetryHeatmap} className="font-semibold underline">Thử lại</button>}
            </div>
          ) : heatmap ? (
            <div className="space-y-1.5">
              {heatmap.members.map(member => (
                <div key={member.userId} className="flex flex-wrap items-center justify-between gap-2 rounded bg-card px-2.5 py-2 text-xs">
                  <div>
                    <strong className="text-ink">{member.fullName}</strong>
                    {member.isSilentMember && <span className="ml-2 font-semibold text-status-warning-text">Cần hỗ trợ — chưa có hoạt động &gt; 10 ngày</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {member.weeklyCounts.map((count, idx) => (
                      <span key={idx} className="rounded border border-hairline bg-canvas px-2 py-0.5 text-xs text-ink">
                        W{idx + 1}: {count}
                      </span>
                    ))}
                    <strong className="ml-1 text-ink">Tổng: {member.totalActions}</strong>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}
