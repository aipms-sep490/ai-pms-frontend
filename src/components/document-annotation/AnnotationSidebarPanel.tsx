import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../ui/Button'
import { InlineAlert } from '../ui/InlineAlert'
import { Modal } from '../ui/Modal'
import { StatusBadge } from '../ui/StatusBadge'
import { getProjectMilestones } from '../../services/api/milestones.api'
import {
  addDocumentAnnotationReply,
  convertDocumentAnnotationToTask,
  deleteDocumentAnnotation,
  publishDocumentAnnotationsBatch,
  updateDocumentAnnotation,
  type AnnotationTargetType,
  type DocumentAnnotationDto,
  type RevisionChecklistDto,
} from '../../services/api/document-annotations.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import type { MilestoneDto } from '../../types/backend'

function severityLabel(severity: string): { label: string; tone: 'danger' | 'warning' | 'info' } {
  if (severity === 'MUST_FIX') return { label: 'Bắt buộc sửa', tone: 'danger' }
  if (severity === 'CLARIFY') return { label: 'Cần làm rõ', tone: 'warning' }
  return { label: 'Đề xuất', tone: 'info' }
}

function statusLabel(status: string): { label: string; tone: 'neutral' | 'warning' | 'success' | 'danger' } {
  switch (status) {
    case 'VERIFIED': return { label: 'GV đã xác nhận', tone: 'success' }
    case 'RESOLVED_BY_STUDENT': return { label: 'SV báo đã sửa', tone: 'warning' }
    case 'REOPENED': return { label: 'Mở lại', tone: 'danger' }
    default: return { label: 'Đang mở', tone: 'neutral' }
  }
}

export function AnnotationSidebarPanel({
  projectId,
  targetType,
  targetId,
  fileVersion,
  canAnnotate,
  isStudent,
  currentUserId,
  annotations,
  draftCount,
  revisionChecklist,
  activeAnnotationId,
  onSelectAnnotation,
  onRefresh,
}: {
  projectId: number
  targetType: AnnotationTargetType
  targetId: number
  fileVersion: number
  canAnnotate: boolean
  isStudent: boolean
  currentUserId?: number
  annotations: DocumentAnnotationDto[]
  draftCount: number
  revisionChecklist: RevisionChecklistDto | null
  activeAnnotationId: number | null
  onSelectAnnotation: (ann: DocumentAnnotationDto) => void
  onRefresh: () => void
}) {
  const [activeTab, setActiveTab] = useState<'current' | 'revision'>('current')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [autoCreateActionItems, setAutoCreateActionItems] = useState(true)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [resolveFor, setResolveFor] = useState<DocumentAnnotationDto | null>(null)
  const [resolutionNote, setResolutionNote] = useState('')
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({})
  const [taskModalFor, setTaskModalFor] = useState<DocumentAnnotationDto | null>(null)
  const [milestones, setMilestones] = useState<MilestoneDto[]>([])
  const [taskMilestoneId, setTaskMilestoneId] = useState('')
  const [taskTitle, setTaskTitle] = useState('')
  const [pinWeeklyFocus, setPinWeeklyFocus] = useState(true)

  useEffect(() => {
    if (!taskModalFor) return
    setTaskTitle(`[Trang ${taskModalFor.pageNumber}] ${taskModalFor.commentBody}`.slice(0, 200))
    setPinWeeklyFocus(true)
    const controller = new AbortController()
    void getProjectMilestones(projectId, controller.signal)
      .then(list => {
        if (controller.signal.aborted) return
        const eligible = list.filter(m => !['COMPLETED', 'CANCELLED'].includes(m.status))
        const target = eligible.length > 0 ? eligible : list
        setMilestones(target)
        if (target[0]) setTaskMilestoneId(String(target[0].id))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [taskModalFor, projectId])

  const handlePublishBatch = async () => {
    setPublishing(true)
    setFeedback(null)
    try {
      const res = await publishDocumentAnnotationsBatch(projectId, {
        targetType,
        targetId,
        fileVersion,
        autoCreateActionItems,
      })
      setFeedback({
        tone: 'success',
        text: `Đã gửi danh sách cần sửa (${res.publishedCount} mục) trong 1 thông báo tổng duy nhất tới nhóm.`,
      })
      onRefresh()
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể gửi danh sách góp ý.') })
    } finally {
      setPublishing(false)
    }
  }

  const handleDeleteDraft = async (ann: DocumentAnnotationDto) => {
    setBusyId(ann.id)
    setFeedback(null)
    try {
      await deleteDocumentAnnotation(projectId, ann.id)
      onRefresh()
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể xóa bản nháp.') })
    } finally {
      setBusyId(null)
    }
  }

  const handleStudentResolve = async (e: FormEvent) => {
    e.preventDefault()
    if (!resolveFor) return
    if (resolutionNote.trim().length < 5) {
      setFeedback({ tone: 'error', text: 'Vui lòng nhập giải trình khắc phục tối thiểu 5 ký tự.' })
      return
    }
    setBusyId(resolveFor.id)
    setFeedback(null)
    try {
      await updateDocumentAnnotation(projectId, resolveFor.id, {
        concurrencyToken: resolveFor.concurrencyToken,
        status: 'RESOLVED_BY_STUDENT',
        resolutionNote: resolutionNote.trim(),
      })
      setResolveFor(null)
      setResolutionNote('')
      setFeedback({ tone: 'success', text: 'Đã đánh dấu Đã khắc phục.' })
      onRefresh()
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể cập nhật trạng thái khắc phục.') })
    } finally {
      setBusyId(null)
    }
  }

  const handleLecturerVerify = async (ann: DocumentAnnotationDto, nextStatus: 'VERIFIED' | 'REOPENED') => {
    setBusyId(ann.id)
    setFeedback(null)
    try {
      await updateDocumentAnnotation(projectId, ann.id, {
        concurrencyToken: ann.concurrencyToken,
        status: nextStatus,
      })
      setFeedback({
        tone: 'success',
        text: nextStatus === 'VERIFIED' ? 'Đã xác nhận sửa đạt.' : 'Đã mở lại lỗi để nhóm chỉnh sửa tiếp.',
      })
      onRefresh()
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể cập nhật trạng thái xác nhận.') })
    } finally {
      setBusyId(null)
    }
  }

  const handleReplySubmit = async (annId: number) => {
    const body = (replyDrafts[annId] ?? '').trim()
    if (!body) return
    setBusyId(annId)
    setFeedback(null)
    try {
      await addDocumentAnnotationReply(projectId, annId, body)
      setReplyDrafts(prev => ({ ...prev, [annId]: '' }))
      onRefresh()
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể gửi phản hồi.') })
    } finally {
      setBusyId(null)
    }
  }

  const handleConvertToTask = async (e: FormEvent) => {
    e.preventDefault()
    if (!taskModalFor || !taskMilestoneId) return
    setBusyId(taskModalFor.id)
    setFeedback(null)
    try {
      const res = await convertDocumentAnnotationToTask(projectId, taskModalFor.id, {
        milestoneId: Number(taskMilestoneId),
        title: taskTitle.trim() || null,
        pinWeeklyFocus,
      })
      setTaskModalFor(null)
      setFeedback({
        tone: 'success',
        text: res.pinnedToWeeklyFocus
          ? `Đã tạo ${res.taskCode} và gắn vào ★ Trọng tâm tuần này.`
          : `Đã tạo công việc ${res.taskCode} từ góp ý tài liệu.`,
      })
      onRefresh()
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể chuyển góp ý thành công việc.') })
    } finally {
      setBusyId(null)
    }
  }

  const displayedItems = activeTab === 'revision' && revisionChecklist
    ? revisionChecklist.items
    : annotations

  return (
    <aside
      aria-label="Danh sách góp ý trực tiếp trên tài liệu"
      className="flex h-full flex-col border-l border-hairline bg-card text-xs"
    >
      <div className="border-b border-hairline p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-ink">
            Góp ý trên tài liệu ({annotations.length})
          </h3>
          {revisionChecklist && revisionChecklist.totalItems > 0 && (
            <div className="flex rounded-lg border border-hairline bg-canvas p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('current')}
                className={`rounded-md px-2 py-0.5 font-semibold ${activeTab === 'current' ? 'bg-card text-primary shadow-xs' : 'text-ink-muted'}`}
              >
                Bản v{fileVersion}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('revision')}
                className={`rounded-md px-2 py-0.5 font-semibold ${activeTab === 'revision' ? 'bg-card text-primary shadow-xs' : 'text-ink-muted'}`}
              >
                Đối chiếu v{revisionChecklist.previousVersion} ({revisionChecklist.resolvedOrVerifiedCount}/{revisionChecklist.totalItems})
              </button>
            </div>
          )}
        </div>

        {canAnnotate && draftCount > 0 && (
          <div className="rounded-lg border border-primary/30 bg-primary-subtle/50 p-2.5 space-y-2">
            <label className="flex items-center gap-1.5 text-xs text-ink-soft cursor-pointer">
              <input
                type="checkbox"
                checked={autoCreateActionItems}
                onChange={e => setAutoCreateActionItems(e.target.checked)}
              />
              <span>Tự sinh đầu việc cần làm (Action Items)</span>
            </label>
            <Button
              size="sm"
              className="w-full justify-center"
              disabled={publishing}
              onClick={() => void handlePublishBatch()}
            >
              {publishing ? 'Đang gửi…' : `Gửi danh sách cần sửa (${draftCount} mục)`}
            </Button>
          </div>
        )}

        {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}
      </div>

      <div className="flex-1 overflow-auto p-3 space-y-2.5">
        {displayedItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-ink-muted">
            {canAnnotate
              ? 'Bôi đen đoạn văn bản hoặc bật "Khoanh vùng" trên tài liệu để tạo góp ý nháp.'
              : 'Chưa có góp ý nào trên phiên bản tài liệu này.'}
          </p>
        ) : (
          displayedItems.map(ann => {
            const sev = severityLabel(ann.severity)
            const st = statusLabel(ann.status)
            const isSelected = activeAnnotationId === ann.id
            const isBusy = busyId === ann.id
            const isDraft = ann.visibility === 'DRAFT'

            return (
              <article
                key={ann.id}
                onClick={() => onSelectAnnotation(ann)}
                className={`cursor-pointer rounded-lg border p-2.5 space-y-2 transition-colors ${
                  isSelected ? 'border-primary bg-primary-subtle/25' : 'border-hairline bg-canvas/40 hover:border-line-strong'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="rounded bg-card px-1.5 py-0.5 font-mono text-xs font-bold text-ink-soft border border-hairline">
                      Tr.{ann.pageNumber}
                    </span>
                    <StatusBadge tone={sev.tone} label={sev.label} />
                    {isDraft ? (
                      <StatusBadge tone="neutral" label="Nháp riêng" />
                    ) : (
                      <StatusBadge tone={st.tone} label={st.label} />
                    )}
                  </div>
                  {isDraft && ann.authorUserId === currentUserId && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={e => {
                        e.stopPropagation()
                        void handleDeleteDraft(ann)
                      }}
                      className="text-xs font-semibold text-status-error-text hover:underline"
                    >
                      Xóa nháp
                    </button>
                  )}
                </div>

                {ann.quoteText && (
                  <blockquote className="rounded border-l-2 border-hairline bg-card px-2 py-1 text-xs italic text-ink-muted line-clamp-2">
                    “{ann.quoteText}”
                  </blockquote>
                )}

                <p className="text-xs text-ink whitespace-pre-wrap">{ann.commentBody}</p>
                <p className="text-xs text-ink-muted">
                  {ann.authorName} · {ann.authorRole === 'PRIMARY' ? 'GVHD Chính' : ann.authorRole === 'DISCIPLINE_MENTOR' ? 'Cố vấn' : 'Phản biện Chặng'}
                </p>

                {ann.resolutionNote && (
                  <div className="rounded border border-status-success-border/60 bg-status-success-bg/40 px-2 py-1.5 text-xs text-ink">
                    <strong>Giải trình SV:</strong> {ann.resolutionNote}
                  </div>
                )}

                {!isDraft && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1" onClick={e => e.stopPropagation()}>
                    {ann.linkedTaskId ? (
                      <Link
                        to={`/project/tasks?taskDetail=${ann.linkedTaskId}`}
                        className="inline-flex items-center rounded border border-hairline bg-card px-2 py-0.5 text-xs font-semibold text-primary hover:bg-primary-subtle"
                      >
                        📋 TASK-{ann.linkedTaskId}
                      </Link>
                    ) : isStudent ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setTaskModalFor(ann)}
                        className="rounded border border-hairline bg-card px-2 py-0.5 text-xs font-semibold text-ink hover:border-primary hover:text-primary"
                      >
                        Chuyển thành Task
                      </button>
                    ) : null}

                    {isStudent && (ann.status === 'OPEN' || ann.status === 'REOPENED') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setResolveFor(ann)
                          setResolutionNote(ann.resolutionNote ?? '')
                        }}
                        className="rounded bg-primary px-2 py-0.5 text-xs font-semibold text-white hover:bg-primary-hover"
                      >
                        Đã khắc phục
                      </button>
                    )}

                    {canAnnotate && ann.status === 'RESOLVED_BY_STUDENT' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleLecturerVerify(ann, 'VERIFIED')}
                          className="rounded bg-status-success-text px-2 py-0.5 text-xs font-semibold text-white hover:opacity-90"
                        >
                          Xác nhận đã sửa
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleLecturerVerify(ann, 'REOPENED')}
                          className="rounded border border-status-error-border bg-status-error-bg px-2 py-0.5 text-xs font-semibold text-status-error-text hover:opacity-90"
                        >
                          Mở lại
                        </button>
                      </>
                    )}
                  </div>
                )}

                {!isDraft && (
                  <div className="space-y-1.5 border-t border-hairline/70 pt-2" onClick={e => e.stopPropagation()}>
                    {ann.replies.map(rep => (
                      <div key={rep.id} className="rounded bg-card px-2 py-1 text-xs">
                        <strong className="text-ink">{rep.authorName}:</strong>{' '}
                        <span className="text-ink-soft">{rep.body}</span>
                      </div>
                    ))}
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={replyDrafts[ann.id] ?? ''}
                        onChange={e => setReplyDrafts(prev => ({ ...prev, [ann.id]: e.target.value }))}
                        placeholder="Trả lời tại điểm góp ý…"
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            void handleReplySubmit(ann.id)
                          }
                        }}
                        className="min-w-0 flex-1 rounded border border-hairline bg-card px-2 py-1 text-xs text-ink"
                      />
                      <button
                        type="button"
                        disabled={isBusy || !(replyDrafts[ann.id] ?? '').trim()}
                        onClick={() => void handleReplySubmit(ann.id)}
                        className="rounded border border-hairline bg-card px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-subtle disabled:opacity-50"
                      >
                        Gửi
                      </button>
                    </div>
                  </div>
                )}
              </article>
            )
          })
        )}
      </div>

      {resolveFor && (
        <Modal
          open
          title={`Báo đã khắc phục (Trang ${resolveFor.pageNumber})`}
          description="Ghi rõ nhóm đã chỉnh sửa nội dung gì để giảng viên đối chiếu nhanh trên phiên bản mới."
          onClose={() => setResolveFor(null)}
        >
          <form className="space-y-3" onSubmit={e => void handleStudentResolve(e)}>
            <textarea
              required
              minLength={5}
              maxLength={1000}
              rows={3}
              value={resolutionNote}
              onChange={e => setResolutionNote(e.target.value)}
              placeholder="Ví dụ: Đã cập nhật sơ đồ kiến trúc ở mục 3.2 trang 12 của bản v2…"
              className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setResolveFor(null)}>Hủy</Button>
              <Button type="submit" disabled={busyId === resolveFor.id}>Xác nhận Đã khắc phục</Button>
            </div>
          </form>
        </Modal>
      )}

      {taskModalFor && (
        <Modal
          open
          title="Chuyển góp ý tài liệu thành Công việc"
          description="Tạo Task trực tiếp trên TaskBoard từ điểm bôi đen này."
          onClose={() => setTaskModalFor(null)}
        >
          <form className="space-y-3" onSubmit={e => void handleConvertToTask(e)}>
            <label className="block space-y-1 text-xs font-semibold text-ink">
              <span>Tiêu đề công việc *</span>
              <input
                type="text"
                required
                value={taskTitle}
                onChange={e => setTaskTitle(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold text-ink">
              <span>Mốc đồ án *</span>
              <select
                required
                value={taskMilestoneId}
                onChange={e => setTaskMilestoneId(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
              >
                <option value="">-- Chọn mốc --</option>
                {milestones.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg/40 px-3 py-2 text-xs font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={pinWeeklyFocus}
                onChange={e => setPinWeeklyFocus(e.target.checked)}
              />
              <span>Gắn vào ★ Trọng tâm tuần này</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setTaskModalFor(null)}>Hủy</Button>
              <Button type="submit" disabled={busyId === taskModalFor.id || !taskMilestoneId}>Tạo Công việc</Button>
            </div>
          </form>
        </Modal>
      )}
    </aside>
  )
}
