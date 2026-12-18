import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { InstantTooltip } from '../../../components/ui/InstantTooltip'
import { ExecutionAccessContext } from '../../execution/context/ExecutionAccessContext'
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

type WidgetStatus = 'loading' | 'ready' | 'error'
export type ProjectHubSection = 'pulse' | 'pins' | 'comments' | 'channel' | 'heatmap'
const ALL_SECTIONS: readonly ProjectHubSection[] = ['pulse', 'pins', 'comments', 'channel', 'heatmap']

function filterHeatmapByMentorMajor(
  heatmap: InternalContributionHeatmap | null,
  mentorMajorId: number | null,
): InternalContributionHeatmap | null {
  if (!heatmap) return null
  if (mentorMajorId == null || mentorMajorId <= 0) return heatmap
  const filteredMembers = heatmap.members.filter(
    (member) => member.majorId != null && Number(member.majorId) === Number(mentorMajorId),
  )
  const visibleUserIds = new Set(filteredMembers.map((member) => member.userId))
  return {
    ...heatmap,
    members: filteredMembers,
    silentMemberIds: heatmap.silentMemberIds.filter((id) => visibleUserIds.has(id)),
  }
}

export function ProjectHubContainer({
  projectId,
  gateCode = 'G1',
  canPin = false,
  canChat = canPin,
  canResolve = false,
  canCreateComment = false,
  isStudent = false,
  currentUserId = null,
  mentorMajorId,
  sections = ALL_SECTIONS,
}: {
  projectId: number
  gateCode?: string
  canPin?: boolean
  canChat?: boolean
  canResolve?: boolean
  canCreateComment?: boolean
  isStudent?: boolean
  currentUserId?: number | null
  mentorMajorId?: number | null
  sections?: readonly ProjectHubSection[]
}) {
  const showPulse = sections.includes('pulse') && !isStudent
  const showPins = sections.includes('pins')
  const showComments = sections.includes('comments')
  const showChannel = sections.includes('channel')
  const showHeatmap = sections.includes('heatmap')
  const executionAccess = useContext(ExecutionAccessContext)
  const effectiveMentorMajorId = mentorMajorId !== undefined
    ? mentorMajorId
    : (executionAccess && (executionAccess.actor === 'mentor' || executionAccess.supervisor?.assignmentType === 'DISCIPLINE_MENTOR')
        ? (executionAccess.supervisor?.majorId ?? null)
        : null)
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
  const [pulseError, setPulseError] = useState<string | null>(null)
  const [channelError, setChannelError] = useState<string | null>(null)
  const [pinnedStatus, setPinnedStatus] = useState<WidgetStatus | 'skipped'>(showPins ? 'loading' : 'skipped')
  const [commentsStatus, setCommentsStatus] = useState<WidgetStatus | 'skipped'>(showComments ? 'loading' : 'skipped')
  const [heatmapStatus, setHeatmapStatus] = useState<WidgetStatus | 'skipped'>(showHeatmap ? 'loading' : 'skipped')
  const [pulseStatus, setPulseStatus] = useState<WidgetStatus | 'skipped'>(showPulse ? 'loading' : 'skipped')
  const [channelStatus, setChannelStatus] = useState<WidgetStatus | 'skipped'>(showChannel ? 'loading' : 'skipped')
  const [settledProjectId, setSettledProjectId] = useState<number | null>(null)

  useEffect(() => {
    setSelectedGate(gateCode)
  }, [gateCode])

  // Reset all widget states cleanly whenever projectId changes so stale data from Project A never leaks into Project B
  useEffect(() => {
    setPinnedResources([])
    setAnchoredComments([])
    setHeatmap(null)
    setHealthPulse(null)
    setChannelData(null)
    setChannelScope('GENERAL')
    setPinnedError(null)
    setCommentsError(null)
    setHeatmapError(null)
    setPulseError(null)
    setChannelError(null)
    setPinnedStatus(showPins ? 'loading' : 'skipped')
    setCommentsStatus(showComments ? 'loading' : 'skipped')
    setHeatmapStatus(showHeatmap ? 'loading' : 'skipped')
    setPulseStatus(showPulse ? 'loading' : 'skipped')
    setChannelStatus(showChannel ? 'loading' : 'skipped')
    setSettledProjectId(null)
  }, [projectId, isStudent, showPins, showComments, showHeatmap, showPulse, showChannel])

  const loadPinned = useCallback(async (signal?: AbortSignal) => {
    setPinnedStatus('loading')
    setPinnedError(null)
    try {
      const pins = await listPinnedResources(projectId, signal)
      if (signal?.aborted) return
      setPinnedResources(Array.isArray(pins) ? pins : [])
      setPinnedError(null)
      setPinnedStatus('ready')
    } catch (reason) {
      if (signal?.aborted) return
      setPinnedResources([])
      setPinnedError(humanizeHttpError(reason, 'Chưa tải được tài nguyên ghim.'))
      setPinnedStatus('error')
    }
  }, [projectId])

  const loadComments = useCallback(async (gate: string, signal?: AbortSignal) => {
    setCommentsStatus('loading')
    setCommentsError(null)
    try {
      const comments = await listAnchoredComments(projectId, gate, signal)
      if (signal?.aborted) return
      setAnchoredComments(Array.isArray(comments) ? comments : [])
      setCommentsError(null)
      setCommentsStatus('ready')
    } catch (reason) {
      if (signal?.aborted) return
      if (reason instanceof HttpError && reason.status === 404) {
        setAnchoredComments([])
        setCommentsError(null)
        setCommentsStatus('ready')
        return
      }
      setAnchoredComments([])
      setCommentsError(humanizeHttpError(reason, 'Chưa tải được góp ý neo minh chứng.'))
      setCommentsStatus('error')
    }
  }, [projectId])

  const loadHeatmap = useCallback(async (signal?: AbortSignal) => {
    setHeatmapStatus('loading')
    setHeatmapError(null)
    try {
      const map = await getInternalHeatmap(projectId, 4, signal)
      if (signal?.aborted) return
      setHeatmap(map && Array.isArray(map.members) ? map : null)
      setHeatmapError(null)
      setHeatmapStatus('ready')
    } catch (reason) {
      if (signal?.aborted) return
      setHeatmap(null)
      setHeatmapError(humanizeHttpError(reason, 'Chưa tải được dữ liệu hoạt động nhóm gần đây.'))
      setHeatmapStatus('error')
    }
  }, [projectId])

  const loadPulse = useCallback(async (signal?: AbortSignal) => {
    if (isStudent) {
      setHealthPulse(null)
      setPulseError(null)
      setPulseStatus('skipped')
      return
    }
    setPulseStatus('loading')
    setPulseError(null)
    try {
      const pulse = await getProjectHealthPulse(projectId, signal)
      if (signal?.aborted) return
      setHealthPulse(pulse)
      setPulseError(null)
      setPulseStatus('ready')
    } catch (reason) {
      if (signal?.aborted) return
      setHealthPulse(null)
      setPulseError(humanizeHttpError(reason, 'Chưa tải được tín hiệu sức khỏe đồ án (Health Pulse).'))
      setPulseStatus('error')
    }
  }, [projectId, isStudent])

  const loadChannel = useCallback(async (scope: HubChannelScope, signal?: AbortSignal) => {
    setChannelStatus('loading')
    setChannelError(null)
    try {
      const data = await getHubChannel(projectId, scope, signal)
      if (signal?.aborted) return
      setChannelData(data && Array.isArray(data.messages) ? data : null)
      setChannelError(null)
      setChannelStatus('ready')
    } catch (reason) {
      if (signal?.aborted) return
      setChannelData(null)
      setChannelError(
        reason instanceof HttpError && reason.status === 403
          ? `Bạn không thuộc phạm vi chuyên môn để truy cập kênh ${scope}.`
          : humanizeHttpError(reason, 'Chưa tải được kênh trao đổi.'),
      )
      setChannelStatus('error')
    }
  }, [projectId])

  useEffect(() => {
    const controller = new AbortController()
    const jobs: Promise<void>[] = []
    if (showPins) jobs.push(loadPinned(controller.signal))
    if (showHeatmap) jobs.push(loadHeatmap(controller.signal))
    if (showPulse) jobs.push(loadPulse(controller.signal))
    void Promise.all(jobs)
    return () => { controller.abort() }
  }, [loadPinned, loadHeatmap, loadPulse, showPins, showHeatmap, showPulse])

  useEffect(() => {
    if (!showComments) return
    const controller = new AbortController()
    void loadComments(selectedGate, controller.signal)
    return () => { controller.abort() }
  }, [loadComments, selectedGate, showComments])

  useEffect(() => {
    if (!showChannel) return
    const controller = new AbortController()
    void loadChannel(channelScope, controller.signal)
    return () => { controller.abort() }
  }, [loadChannel, channelScope, showChannel])

  const retryAll = useCallback(() => {
    if (showPins) void loadPinned()
    if (showComments) void loadComments(selectedGate)
    if (showHeatmap) void loadHeatmap()
    if (showPulse) void loadPulse()
    if (showChannel) void loadChannel(channelScope)
  }, [loadPinned, loadComments, selectedGate, loadHeatmap, loadPulse, loadChannel, channelScope, showPins, showComments, showHeatmap, showPulse, showChannel])

  const scopedHeatmap = useMemo(
    () => filterHeatmapByMentorMajor(heatmap, effectiveMentorMajorId),
    [heatmap, effectiveMentorMajorId],
  )

  const activeStatuses = [
    showPins ? pinnedStatus : 'skipped',
    showComments ? commentsStatus : 'skipped',
    showHeatmap ? heatmapStatus : 'skipped',
    showPulse ? pulseStatus : 'skipped',
    showChannel ? channelStatus : 'skipped',
  ].filter((s): s is WidgetStatus => s !== 'skipped')

  useEffect(() => {
    if (settledProjectId !== projectId && activeStatuses.some(s => s !== 'loading')) {
      setSettledProjectId(projectId)
    }
  }, [activeStatuses, projectId, settledProjectId])

  const hasLoadedOnce = settledProjectId === projectId
  const isInitialLoading = !hasLoadedOnce && activeStatuses.length > 0 && activeStatuses.every(s => s === 'loading')
  const allWidgetsFailed = activeStatuses.length > 1 && activeStatuses.every(s => s === 'error')

  if (isInitialLoading) {
    return (
      <section
        aria-label="Đang tải Trung tâm đồ án"
        aria-busy="true"
        className="space-y-3 rounded-xl border border-hairline bg-card p-4"
      >
        <div className="h-4 w-48 animate-pulse rounded bg-canvas" />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="h-20 animate-pulse rounded-lg border border-hairline bg-canvas" />
          <div className="h-20 animate-pulse rounded-lg border border-hairline bg-canvas" />
        </div>
        <div className="h-24 animate-pulse rounded-lg border border-hairline bg-canvas" />
      </section>
    )
  }

  return (
    <ProjectHubPanel
      sections={sections}
      pinnedResources={pinnedResources}
      anchoredComments={anchoredComments}
      heatmap={scopedHeatmap}
      healthPulse={healthPulse}
      gateCode={selectedGate}
      onGateCodeChange={setSelectedGate}
      isStudent={isStudent}
      currentUserId={currentUserId}
      pinnedError={pinnedError}
      commentsError={commentsError}
      heatmapError={heatmapError}
      heatmapLoading={heatmapStatus === 'loading'}
      pulseError={pulseError}
      onRetryPinned={() => void loadPinned()}
      onRetryComments={() => void loadComments(selectedGate)}
      onRetryHeatmap={() => void loadHeatmap()}
      onRetryPulse={() => void loadPulse()}
      onRetryChannel={() => void loadChannel(channelScope)}
      allWidgetsFailed={allWidgetsFailed}
      onRetryAll={retryAll}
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
      onPostChannelMessage={canChat ? async (body) => {
        const created = await postHubChannelMessage(projectId, channelScope, { body })
        setChannelData(prev => prev ? { ...prev, messages: [...prev.messages, created] } : prev)
      } : undefined}
      onPromoteMessageToTask={canChat ? async (messageId, body) => {
        const res = await convertHubMessageToTask(projectId, messageId, { title: body.slice(0, 120) })
        return res.alreadyExisted
          ? `Tin nhắn đã được liên kết với công việc #${res.taskId}.`
          : `Đã tạo công việc #${res.taskId} ("${res.title}") từ tin nhắn.`
      } : undefined}
      onPromoteMessageToDecision={canChat ? async (messageId, body) => {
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
  const [anchorRef, setAnchorRef] = useState('Hồ sơ Chặng')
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
      setError(humanizeHttpError(reason, 'Không thể tải góp ý neo minh chứng của Chặng.'))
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
        ? 'Đã tạo góp ý nghiêm trọng (sẽ chặn nộp lại Chặng cho tới khi được đánh dấu đã xử lý).'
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
    <section className="rounded-xl border border-hairline bg-card p-4 space-y-3" aria-label="Góp ý neo minh chứng Chặng">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-ink">Góp ý neo minh chứng ({gateCode})</h3>
        {openCritical > 0 && (
          <span className="rounded border border-status-error-border bg-status-error-bg px-2 py-0.5 text-xs font-semibold text-status-error-text">
            {openCritical} góp ý nghiêm trọng đang mở
          </span>
        )}
      </div>
      {error && <p role="alert" className="rounded border border-status-error-border bg-status-error-bg px-2.5 py-1.5 text-xs text-status-error-text">{error}</p>}
      {notice && <p role="status" className="rounded border border-status-success-border bg-status-success-bg px-2.5 py-1.5 text-xs text-status-success-text">{notice}</p>}
      {comments.length === 0 ? (
        <p className="text-xs text-ink-muted">Chưa có góp ý neo nào cho Chặng {gateCode}.</p>
      ) : (
        <ul className="space-y-1.5 text-xs">
          {comments.map(c => {
            const sevLabel = c.severity === 'CRITICAL' ? 'Nghiêm trọng' : c.severity === 'WARNING' ? 'Cần lưu ý' : 'Ghi chú'
            const statusLabel = c.status === 'RESOLVED' ? 'Đã xử lý' : c.status === 'OPEN' ? 'Đang mở' : c.status
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-canvas p-2.5">
                <div>
                  <span className="font-semibold text-ink">[{sevLabel}] {c.anchorRef}</span>
                  <p className="text-ink-soft">{c.content}</p>
                </div>
                {c.status === 'OPEN' && canResolve ? (
                  <button type="button" disabled={busy} onClick={() => void handleResolve(c.id)} className="min-h-9 rounded border border-primary px-2.5 text-xs font-semibold text-primary">
                    Xác nhận đã sửa
                  </button>
                ) : (
                  <span className="font-semibold text-status-success-text">{statusLabel}</span>
                )}
              </li>
            )
          })}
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
            <option value="CRITICAL">Nghiêm trọng (chặn nộp Chặng)</option>
            <option value="WARNING">Cần lưu ý</option>
            <option value="INFO">Thông tin</option>
          </select>
          <input
            aria-label="Nội dung góp ý thẩm định"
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

export function ProjectHeatmapCompact({ projectId, mentorMajorId }: { projectId: number; mentorMajorId?: number | null }) {
  const executionAccess = useContext(ExecutionAccessContext)
  const effectiveMentorMajorId = mentorMajorId !== undefined
    ? mentorMajorId
    : (executionAccess && (executionAccess.actor === 'mentor' || executionAccess.supervisor?.assignmentType === 'DISCIPLINE_MENTOR')
        ? (executionAccess.supervisor?.majorId ?? null)
        : null)
  const [rawHeatmap, setRawHeatmap] = useState<InternalContributionHeatmap | null>(null)
  const [expandedMemberId, setExpandedMemberId] = useState<number | null>(null)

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

  useEffect(() => {
    let active = true
    void getInternalHeatmap(projectId, 4)
      .then((res) => { if (active) setRawHeatmap(res) })
      .catch(() => { /* optional reference */ })
    return () => { active = false }
  }, [projectId])

  const heatmap = useMemo(
    () => filterHeatmapByMentorMajor(rawHeatmap, effectiveMentorMajorId),
    [rawHeatmap, effectiveMentorMajorId],
  )

  if (!heatmap || heatmap.members.length === 0) return null

  return (
    <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-ink">Hoạt động nhóm {heatmap.weeks} tuần gần nhất</h4>
        {heatmap.silentMemberIds.length > 0 && (
          <span className="rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning-text">
            {heatmap.silentMemberIds.length} thành viên chưa có hoạt động &gt; 10 ngày
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2">
        {heatmap.members.map((m) => (
          <article
            key={m.userId}
            className="flex h-full min-w-0 flex-col justify-between gap-2.5 rounded-[14px] border border-[var(--studio-border)] bg-card px-4 py-3.5 text-xs"
          >
            <div className="space-y-1">
              <div className="relative flex min-w-0 items-center justify-between gap-2.5" data-member-name-disclosure>
                <InstantTooltip content={m.fullName}>
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate rounded text-left text-sm font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    title={m.fullName}
                    aria-expanded={expandedMemberId === m.userId}
                    onClick={() => setExpandedMemberId(prev => (prev === m.userId ? null : m.userId))}
                  >
                    {m.fullName}
                  </button>
                </InstantTooltip>
                <span className="shrink-0 whitespace-nowrap rounded-full border border-primary/25 bg-primary-subtle px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-primary">
                  {m.totalActions} hoạt động
                </span>
                {expandedMemberId === m.userId && (
                  <div
                    role="status"
                    className="absolute left-0 top-full z-20 mt-1 max-w-full rounded-lg border border-[var(--studio-border-strong)] bg-card px-3 py-1.5 text-xs font-semibold text-ink shadow-md break-words"
                  >
                    {m.fullName}
                  </div>
                )}
              </div>
              {m.isSilentMember && (
                <p
                  className="m-0 truncate text-xs font-semibold text-status-warning-text"
                  title="Cần hỗ trợ — chưa có hoạt động > 10 ngày"
                >
                  Cần hỗ trợ — chưa có hoạt động &gt; 10 ngày
                </p>
              )}
            </div>
            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, m.weeklyCounts.length || 4)}, minmax(0, 1fr))` }}
            >
              {m.weeklyCounts.map((count, idx) => (
                <div
                  key={idx}
                  className="flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-hairline bg-canvas px-1.5 py-1.5 text-center font-mono text-xs tabular-nums"
                  title={`Tuần ${idx + 1}: ${count} hoạt động`}
                >
                  <span className="text-ink-muted">T{idx + 1}</span>
                  <strong className={count > 0 ? 'font-bold text-ink' : 'font-medium text-ink-muted'}>{count}</strong>
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
