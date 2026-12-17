import { useState, type FormEvent } from 'react'
import { attendanceStatuses, type AttendanceStatus, type MeetingDetail, type MeetingNotes } from './meeting-types'

function isValidOptionalHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function MeetingNotesForm({ meeting, initialNotes, busy, locked = false, onSave, onDirty, onCancel }: {
  initialNotes?: string; meeting: MeetingDetail; busy: boolean; locked?: boolean; onSave: (body: MeetingNotes) => Promise<void>; onDirty: () => void; onCancel: () => void
}) {
  const [notes, setNotes] = useState(initialNotes ?? meeting.meetingNotes ?? '')
  const [minutes, setMinutes] = useState(meeting.minutes ?? '')
  const [decisions, setDecisions] = useState(meeting.decisions ?? '')
  const [blockers, setBlockers] = useState(meeting.blockers ?? '')
  const [recordingUrl, setRecordingUrl] = useState(meeting.recordingUrl ?? '')
  const [urlError, setUrlError] = useState('')
  const [attendances, setAttendances] = useState<Record<number, AttendanceStatus>>({})

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || locked) return
    if (!isValidOptionalHttpsUrl(recordingUrl)) {
      setUrlError('Đường dẫn bản ghi cuộc họp phải bắt đầu bằng https:// hợp lệ.')
      return
    }
    setUrlError('')
    const trimmedNotes = notes.trim()
    const trimmedMinutes = minutes.trim()
    const trimmedDecisions = decisions.trim()
    const trimmedBlockers = blockers.trim()
    const trimmedRecording = recordingUrl.trim()
    const payload: MeetingNotes = {
      meetingNotes: trimmedNotes || null,
      attendances: Object.entries(attendances).map(([userId, attendanceStatus]) => ({ userId: Number(userId), attendanceStatus })),
      ...(trimmedMinutes || meeting.minutes != null ? { minutes: trimmedMinutes || null } : {}),
      ...(trimmedDecisions || meeting.decisions != null ? { decisions: trimmedDecisions || null } : {}),
      ...(trimmedBlockers || meeting.blockers != null ? { blockers: trimmedBlockers || null } : {}),
      ...(trimmedRecording || meeting.recordingUrl != null ? { recordingUrl: trimmedRecording || null } : {}),
    }
    void onSave(payload)
  }

  return (
    <form className="mtg-form" noValidate onSubmit={submit}>
      <fieldset disabled={busy || locked} className="space-y-4">
        <label>
          Biên bản &amp; kết luận
          <textarea
            rows={5}
            value={notes}
            onChange={(event) => { setNotes(event.target.value); onDirty() }}
            placeholder="Tóm tắt nội dung đã trao đổi, kết quả chính và mốc tiếp theo…"
          />
        </label>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="md:col-span-2">
            Nội dung biên bản chi tiết (tùy chọn)
            <textarea
              rows={3}
              value={minutes}
              onChange={(event) => { setMinutes(event.target.value); onDirty() }}
              placeholder="Ghi nhận chi tiết từng nội dung thảo luận trong buổi họp…"
            />
          </label>
          <label>
            Quyết định thống nhất (tùy chọn)
            <textarea
              rows={3}
              value={decisions}
              onChange={(event) => { setDecisions(event.target.value); onDirty() }}
              placeholder="Các phương án hoặc thay đổi đã thống nhất sau buổi họp…"
            />
          </label>
          <label>
            Vướng mắc / Điểm nghẽn (tùy chọn)
            <textarea
              rows={3}
              value={blockers}
              onChange={(event) => { setBlockers(event.target.value); onDirty() }}
              placeholder="Các trở ngại kỹ thuật, chuyên môn hoặc cần hỗ trợ…"
            />
          </label>
          <label className="md:col-span-2">
            Liên kết bản ghi cuộc họp (tùy chọn · https://)
            <input
              type="url"
              value={recordingUrl}
              aria-invalid={Boolean(urlError) || undefined}
              onChange={(event) => {
                setRecordingUrl(event.target.value)
                setUrlError('')
                onDirty()
              }}
              placeholder="https://drive.google.com/... hoặc liên kết bản ghi hình/âm thanh"
            />
            {urlError && <span role="alert" className="text-xs font-medium text-status-error-text">{urlError}</span>}
          </label>
        </div>

        <fieldset className="mtg-attendance">
          <legend>Điểm danh người tham gia</legend>
          {meeting.participants.length === 0 && <p className="mtg-help">Chưa có người tham gia để điểm danh.</p>}
          {meeting.participants.map((participant) => (
            <label key={participant.userId}>
              {participant.fullName}
              <select
                value={attendances[participant.userId] ?? participant.attendanceStatus ?? ''}
                onChange={(event) => {
                  setAttendances({ ...attendances, [participant.userId]: event.target.value as AttendanceStatus })
                  onDirty()
                }}
              >
                <option value="" disabled>Chưa cập nhật</option>
                {Object.entries(attendanceStatuses).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>
          ))}
        </fieldset>

        <div className="mtg-form-actions">
          <button type="button" className="mtg-button mtg-button--secondary" onClick={onCancel}>Đóng chỉnh sửa</button>
          <button type="submit" className="mtg-button">{locked ? 'Không thể lưu lúc này' : busy ? 'Đang lưu…' : 'Lưu biên bản & điểm danh'}</button>
        </div>
      </fieldset>
    </form>
  )
}
