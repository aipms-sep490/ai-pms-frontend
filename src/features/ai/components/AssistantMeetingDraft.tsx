import { useContext, useEffect, useRef, useState } from 'react'
import { MeetingDraftContext } from '../meeting-draft-context'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronRight, X } from 'lucide-react'
import { toMeetingInput, toMeetingUtc } from '../../meetings/meeting-utils'
import type { AssistantDraft } from '../academic-ai-api'

// Keep edits with the conversation turn, even when the side panel closes.
export function AssistantMeetingDraft({ draft, editKey, host, open, onOpen, onClose, onUse }: {
  editKey?: string
  draft: AssistantDraft
  host: HTMLElement | null
  open: boolean
  onOpen: () => void
  onClose: () => void
  onUse?: (value: AssistantDraft) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const edits = useContext(MeetingDraftContext)
  const saved = editKey ? edits?.get(editKey) : undefined
  const [title, setTitle] = useState(saved?.title ?? draft.title)
  const [notes, setNotes] = useState(saved?.notes ?? draft.description)
  const [meeting, setMeeting] = useState(saved?.meeting ?? draft.meeting ?? {})
  const [start, setStart] = useState(() => saved?.start ?? toMeetingInput(meeting.startAt ?? null))
  const [end, setEnd] = useState(() => saved?.end ?? toMeetingInput(meeting.endAt ?? null))
  useEffect(() => {
    if (open && editKey) edits?.set(editKey, { title, notes, meeting, start, end })
  }, [edits, editKey, open, title, notes, meeting, start, end])
  const invalidTime = Boolean(start && end && end <= start)
  const close = () => {
    onClose()
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }
  const handoff = () => onUse?.({
    ...draft, title: title.trim(), description: notes,
    meeting: {
      ...meeting,
      startAt: start ? toMeetingUtc(start) : null,
      endAt: end ? toMeetingUtc(end) : null,
    },
  })
  return <>
    <button type="button" className="assistant-meeting-link" ref={trigger} onClick={onOpen} aria-expanded={open}>
      <CalendarDays size={21} aria-hidden="true" />
      <span><strong>{title || 'Lịch họp'}</strong><small>Bản nháp · Mở để chỉnh sửa</small></span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
    {open && host && createPortal(
      <section className="assistant-meeting-editor" aria-label="Bản nháp cuộc họp"
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
        }}>
        <header><strong>Bản nháp cuộc họp</strong>
          <button type="button" aria-label="Đóng bản nháp" onClick={close} autoFocus><X size={18} /></button>
        </header>
        <div className="assistant-meeting-fields">
          <label>Tiêu đề<input value={title} maxLength={255} onChange={e => setTitle(e.target.value)} /></label>
          <div className="assistant-meeting-times">
            <label>Bắt đầu (giờ VN)<input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} /></label>
            <label>Kết thúc (giờ VN)<input type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} /></label>
          </div>
          {invalidTime && <p role="alert">Thời gian kết thúc phải sau thời gian bắt đầu.</p>}
          <label>Hình thức
            <select value={meeting.meetingDeliveryMode ?? ''} onChange={e => {
              const mode = e.target.value as typeof meeting.meetingDeliveryMode
              setMeeting({ ...meeting, meetingDeliveryMode: mode, videoChannel: mode === 'ONSITE' ? 'NONE'
                : meeting.videoChannel === 'IN_APP_VIDEO' ? 'IN_APP_VIDEO' : 'EXTERNAL_LINK' })
            }}>
              <option value="" disabled>Chọn hình thức</option>
              <option value="ONSITE">Tại chỗ</option><option value="REMOTE">Trực tuyến</option><option value="HYBRID">Kết hợp</option>
            </select>
          </label>
          {meeting.meetingDeliveryMode !== 'REMOTE' && <label>Địa điểm<input value={meeting.location ?? ''} onChange={e => setMeeting({ ...meeting, location: e.target.value })} /></label>}
          {meeting.meetingDeliveryMode !== 'ONSITE' && (meeting.videoChannel === 'IN_APP_VIDEO'
            ? <p>Kênh đề xuất: Video trong PMS (có thể đổi tại biểu mẫu).</p>
            : <label>Liên kết họp<input type="url" value={meeting.onlineUrl ?? ''} onChange={e => setMeeting({ ...meeting, onlineUrl: e.target.value })} /></label>)}
          <label>Nội dung<ExpandingNotes value={notes} onChange={setNotes} /></label>
          {meeting.inviteAll && <p>Chọn sẵn tất cả thành viên và giảng viên được phép mời.</p>}
          {!meeting.inviteAll && meeting.inviteeNames && meeting.inviteeNames.length > 0 && (
            <p>Thành phần chọn sẵn: {meeting.inviteeNames.join(', ')}</p>
          )}
          <p>{onUse ? 'Thay đổi được giữ trong phiên chat. Chưa tạo lịch hay gửi lời mời.' : 'Mở trợ lý từ trang đồ án của sinh viên hoặc GVHD để chuyển bản nháp sang biểu mẫu.'}</p>
        </div>
        <footer><button type="button" onClick={close}>Giữ bản nháp</button>
          {onUse && <button type="button" disabled={!title.trim() || invalidTime} onClick={handoff}>Dùng bản nháp · mở biểu mẫu</button>}
        </footer>
      </section>, host)}
  </>
}

export function ExpandingNotes({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <span className="assistant-notes" data-text={value}>
    <textarea rows={1} value={value} maxLength={4000} onChange={event => onChange(event.target.value)} />
  </span>
}
