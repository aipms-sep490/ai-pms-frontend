import { useCallback, useEffect, useState } from 'react'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  addPinnedResource,
  convertHubMessageToDecision,
  convertHubMessageToTask,
  createAnchoredComment,
  deletePinnedResource,
  getHubChannel,
  getInternalHeatmap,
  getProjectHealthPulse,
  listAnchoredComments,
  listPinnedResources,
  postHubChannelMessage,
  resolveAnchoredComment,
  type AnchoredComment,
  type HubChannelDto,
  type HubChannelScope,
  type InternalContributionHeatmap,
  type PinnedResource,
  type ProjectHealthPulse,
} from '../api/project-hub-api'
import { ProjectHubPanel } from './ProjectHubPanel'

export function ProjectHubContainer({
  projectId,
  gateCode = 'G1',
  canPin = false,
  canResolve = false,
  canCreateComment = false,
  isStudent = false,
  currentUserId = null,
}: {
  projectId: number
  gateCode?: string
  canPin?: boolean
  canResolve?: boolean
  canCreateComment?: boolean
  isStudent?: boolean
  currentUserId?: number | null
}) {
  const [selectedGate, setSelectedGate] = useState(gateCode)
  const [pinnedResources, setPinnedResources] = useState<PinnedResource[]>([])
  const [anchoredComments, setAnchoredComments] = useState<AnchoredComment[]>([])
  const [heatmap, setHeatmap] = useState<InternalContributionHeatmap | null>(null)
  const [healthPulse, setHealthPulse] = useState<ProjectHealthPulse | null>(null)
  const [channelScope, setChannelScope] = useState<HubChannelScope>('GENERAL')
  const [channelData, setChannelData] = useState<HubChannelDto | null>(null)
  const [pinnedError, setPinnedError] = useState<string | null>(null)
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [heatmapError, setHeatmapError] = useState<string | null>(null)
  const [channelError, setChannelError] = useState<string | null>(null)
  const [hasAnyReady, setHasAnyReady] = useState(false)

  useEffect(() => {
    setSelectedGate(gateCode)
  }, [gateCode])

  const loadPinned = useCallback(async (signal?: AbortSignal) => {
    try {
      const pins = await listPinnedResources(projectId, signal)
      if (signal?.aborted) return
      setPinnedResources(pins)
      setPinnedError(null)
      setHasAnyReady(true)
    } catch (reason) {
      if (signal?.aborted) return
      setPinnedError(humanizeHttpError(reason, 'Chưa tải được tài nguyên ghim.'))
    }
  }, [projectId])

  const loadComments = useCallback(async (gate: string, signal?: AbortSignal) => {
    try {
      const comments = await listAnchoredComments(projectId, gate, signal)
      if (signal?.aborted) return
      setAnchoredComments(comments)
      setCommentsError(null)
      setHasAnyReady(true)
    } catch (reason) {
      if (signal?.aborted) return
      if (reason instanceof HttpError && reason.status === 404) {
        setAnchoredComments([])
        setCommentsError(null)
        return
      }
      setCommentsError(humanizeHttpError(reason, 'Chưa tải được góp ý neo minh chứng.'))
    }
  }, [projectId])

  const loadHeatmap = useCallback(async (signal?: AbortSignal) => {
    try {
      const map = await getInternalHeatmap(projectId, 4, signal)
      if (signal?.aborted) return
      setHeatmap(map)
      setHeatmapError(null)
      setHasAnyReady(true)
    } catch (reason) {
      if (signal?.aborted) return
      setHeatmapError(humanizeHttpError(reason, 'Chưa tải được bản đồ hoạt động nội bộ.'))
    }
  }, [projectId])

  const loadPulse = useCallback(async (signal?: AbortSignal) => {
    if (isStudent) return // BE restricts /hub/health-pulse to Staff/Supervisor/Mentor (403 for Student)
    try {
      const pulse = await getProjectHealthPulse(projectId, signal)
      if (signal?.aborted) return
      setHealthPulse(pulse)
      setHasAnyReady(true)
    } catch {
      // Optional signal
    }
  }, [projectId, isStudent])

  const loadChannel = useCallback(async (scope: HubChannelScope, signal?: AbortSignal) => {
    try {
      const data = await getHubChannel(projectId, scope, signal)
      if (signal?.aborted) return
      setChannelData(data)
      setChannelError(null)
      setHasAnyReady(true)
    } catch (reason) {
      if (signal?.aborted) return
      setChannelData(null)
      setChannelError(
        reason instanceof HttpError && reason.status === 403
          ? `Bạn không thuộc phạm vi chuyên môn để truy cập kênh ${scope}.`
          : humanizeHttpError(reason, 'Chưa tải được kênh trao đổi.'),
      )
    }
  }, [projectId])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      loadPinned(controller.signal),
      loadHeatmap(controller.signal),
      loadPulse(controller.signal),
    ])
    return () => { controller.abort() }
  }, [loadPinned, loadHeatmap, loadPulse])

  useEffect(() => {
    const controller = new AbortController()
    void loadComments(selectedGate, controller.signal)
    return () => { controller.abort() }
  }, [loadComments, selectedGate])

  useEffect(() => {
    const controller = new AbortController()
    void loadChannel(channelScope, controller.signal)
    return () => { controller.abort() }
  }, [loadChannel, channelScope])

  // Fault-isolated render: render Hub as long as ANY section loaded (never vanish completely just because heatmap failed!)
  if (!hasAnyReady) return null

  return (
    <ProjectHubPanel
      pinnedResources={pinnedResources}
      anchoredComments={anchoredComments}
      heatmap={heatmap}
      healthPulse={healthPulse}
      gateCode={selectedGate}
      onGateCodeChange={setSelectedGate}
      isStudent={isStudent}
      currentUserId={currentUserId}
      pinnedError={pinnedError}
      commentsError={commentsError}
      heatmapError={heatmapError}
      onRetryPinned={() => void loadPinned()}
      onRetryComments={() => void loadComments(selectedGate)}
      onRetryHeatmap={() => void loadHeatmap()}
      onAddPinnedResource={canPin ? async (input) => {
        const added = await addPinnedResource(projectId, input)
        setPinnedResources((prev) => [added, ...prev])
      } : undefined}
      onDeletePinnedResource={canPin ? async (resourceId) => {
        await deletePinnedResource(projectId, resourceId)
        setPinnedResources((prev) => prev.filter(r => r.id !== resourceId))
      } : undefined}
      onCreateAnchoredComment={canCreateComment ? async (input) => {
        const created = await createAnchoredComment(projectId, selectedGate, input)
        setAnchoredComments((prev) => [created, ...prev])
      } : undefined}
      onResolveComment={canResolve ? async (commentId) => {
        const updated = await resolveAnchoredComment(projectId, selectedGate, commentId)
        setAnchoredComments((prev) => prev.map((c) => (c.id === commentId ? updated : c)))
      } : undefined}
      activeChannelScope={channelScope}
      channelData={channelData}
      channelError={channelError}
      onSelectChannelScope={setChannelScope}
      onPostChannelMessage={canPin ? async (body) => {
        const created = await postHubChannelMessage(projectId, channelScope, { body })
        setChannelData(prev => prev ? { ...prev, messages: [...prev.messages, created] } : prev)
      } : undefined}
      onPromoteMessageToTask={canPin ? async (messageId, body) => {
        const res = await convertHubMessageToTask(projectId, messageId, { title: body.slice(0, 120) })
        return res.alreadyExisted
          ? `Tin nhắn đã được liên kết với công việc #${res.taskId}.`
          : `Đã tạo công việc #${res.taskId} ("${res.title}") từ tin nhắn.`
      } : undefined}
      onPromoteMessageToDecision={canPin ? async (messageId, body) => {
        const res = await convertHubMessageToDecision(projectId, messageId, { content: body })
        return res.alreadyExisted
          ? `Tin nhắn đã được ghi nhận ở quyết định #${res.decisionId}.`
          : `Đã ghi nhận quyết định #${res.decisionId} từ tin nhắn.`
      } : undefined}
    />
  )
}

export function GateAnchoredCommentsCard({
  projectId,
  gateCode,
  canCreate = false,
  canResolve = false,
}: {
  projectId: number
  gateCode: string
  canCreate?: boolean
  canResolve?: boolean
}) {
  const [comments, setComments] = useState<AnchoredComment[]>([])
  const [anchorRef, setAnchorRef] = useState('Hồ sơ Gate')
  const [severity, setSeverity] = useState<'INFO' | 'WARNING' | 'CRITICAL'>('CRITICAL')
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const list = await listAnchoredComments(projectId, gateCode)
      setComments(Array.isArray(list) ? list : [])
      setError(null)
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 404) {
        setComments([])
        return
      }
      setError(humanizeHttpError(reason, 'Không thể tải góp ý neo minh chứng của cổng.'))
    }
  }, [projectId, gateCode])

  useEffect(() => {
    void load()
  }, [load])

  const handleCreate = async () => {
    if (!anchorRef.trim() || !content.trim()) return
    setBusy(true); setError(null); setNotice(null)
    try {
      const created = await createAnchoredComment(projectId, gateCode, {
        anchorRef: anchorRef.trim(),
        severity,
        content: content.trim(),
      })
      setComments(prev => [created, ...prev])
      setContent('')
      setNotice(severity === 'CRITICAL'
        ? 'Đã tạo góp ý CRITICAL (sẽ chặn nộp lại Gate cho tới khi được đánh dấu đã xử lý).'
        : 'Đã ghi nhận góp ý neo minh chứng.')
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tạo góp ý neo minh chứng.'))
    } finally {
      setBusy(false)
    }
  }

  const handleResolve = async (commentId: number) => {
    setBusy(true); setError(null); setNotice(null)
    try {
      const updated = await resolveAnchoredComment(projectId, gateCode, commentId)
      setComments(prev => prev.map(c => c.id === commentId ? updated : c))
      setNotice('Đã xác nhận xử lý góp ý.')
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể đánh dấu đã xử lý góp ý này.'))
    } finally {
      setBusy(false)
    }
  }

  const openCritical = comments.filter(c => c.severity === 'CRITICAL' && c.status === 'OPEN').length

  return (
    <section className="rounded-xl border border-hairline bg-card p-4 space-y-3" aria-label="Góp ý neo minh chứng Gate">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-ink">Góp ý neo minh chứng ({gateCode})</h3>
        {openCritical > 0 && (
          <span className="rounded border border-status-error-border bg-status-error-bg px-2 py-0.5 text-xs font-semibold text-status-error-text">
            {openCritical} CRITICAL đang mở
          </span>
        )}
      </div>
      {error && <p role="alert" className="rounded border border-status-error-border bg-status-error-bg px-2.5 py-1.5 text-xs text-status-error-text">{error}</p>}
      {notice && <p role="status" className="rounded border border-status-success-border bg-status-success-bg px-2.5 py-1.5 text-xs text-status-success-text">{notice}</p>}
      {comments.length === 0 ? (
        <p className="text-xs text-ink-muted">Chưa có góp ý neo nào cho cổng {gateCode}.</p>
      ) : (
        <ul className="space-y-1.5 text-xs">
          {comments.map(c => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-canvas p-2.5">
              <div>
                <span className="font-semibold text-ink">[{c.severity}] {c.anchorRef}</span>
                <p className="text-ink-soft">{c.content}</p>
              </div>
              {c.status === 'OPEN' && canResolve ? (
                <button type="button" disabled={busy} onClick={() => void handleResolve(c.id)} className="min-h-9 rounded border border-primary px-2.5 text-xs font-semibold text-primary">
                  Xác nhận đã sửa
                </button>
              ) : (
                <span className="font-semibold text-status-success-text">{c.status}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {canCreate && (
        <div className="grid gap-2 pt-1 sm:grid-cols-12">
          <input
            aria-label="Vị trí neo trên tài liệu"
            value={anchorRef}
            onChange={e => setAnchorRef(e.target.value)}
            placeholder="VD: Báo cáo §3.1"
            className="sm:col-span-3 min-h-10 rounded border border-hairline bg-canvas px-2 text-xs text-ink"
          />
          <select
            aria-label="Mức độ nghiêm trọng"
            value={severity}
            onChange={e => setSeverity(e.target.value as typeof severity)}
            className="sm:col-span-3 min-h-10 rounded border border-hairline bg-canvas px-2 text-xs text-ink"
          >
            <option value="CRITICAL">CRITICAL (chặn nộp Gate)</option>
            <option value="WARNING">WARNING</option>
            <option value="INFO">INFO</option>
          </select>
          <input
            aria-label="Nội dung góp ý phản biện"
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder="Mô tả lỗi cần nhóm khắc phục…"
            className="sm:col-span-4 min-h-10 rounded border border-hairline bg-canvas px-2 text-xs text-ink"
          />
          <button
            type="button"
            disabled={busy || !anchorRef.trim() || !content.trim()}
            onClick={() => void handleCreate()}
            className="sm:col-span-2 min-h-10 rounded-lg bg-primary px-3 text-xs font-semibold text-white disabled:opacity-50"
          >
            Thêm góp ý
          </button>
        </div>
      )}
    </section>
  )
}

export function ProjectHeatmapCompact({ projectId }: { projectId: number }) {
  const [heatmap, setHeatmap] = useState<InternalContributionHeatmap | null>(null)

  useEffect(() => {
    let active = true
    void getInternalHeatmap(projectId, 4)
      .then((res) => { if (active) setHeatmap(res) })
      .catch(() => { /* optional reference */ })
    return () => { active = false }
  }, [projectId])

  if (!heatmap || heatmap.members.length === 0) return null

  return (
    <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h4 className="text-xs font-bold text-ink">Nhịp độ đóng góp ({heatmap.weeks} tuần gần nhất)</h4>
        {heatmap.silentMemberIds.length > 0 && (
          <span className="rounded border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
            {heatmap.silentMemberIds.length} thành viên chưa có hoạt động &gt; 10 ngày
          </span>
        )}
      </div>
      <div className="space-y-1.5">
        {heatmap.members.map((m) => (
          <div key={m.userId} className="rounded border border-hairline bg-card px-2.5 py-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <strong className="truncate text-ink">{m.fullName}</strong>
              <span className="font-mono font-semibold text-primary">Tổng: {m.totalActions}</span>
            </div>
            {m.isSilentMember && (
              <p className="mt-0.5 text-xs font-semibold text-status-warning-text">
                Cần hỗ trợ — chưa có hoạt động &gt; 10 ngày
              </p>
            )}
            <div className="mt-1 flex flex-wrap gap-1">
              {m.weeklyCounts.map((count, idx) => (
                <span key={idx} className="rounded border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink-soft">
                  T{idx + 1}: {count}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
