import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useExecutionAccess } from '../execution/context/ExecutionAccessContext'
import { createMeeting, createMeetingSeries } from '../../services/api/meetings.api'
import type { CreateMeeting } from './meeting-types'
import { meetingError, mustRefreshAfterError } from './meeting-utils'
import { MeetingError, MeetingLoading, MeetingShell } from './meeting-ui'
import { MeetingScheduleForm } from './MeetingScheduleForm'
import { MeetingUnsavedNotice } from './MeetingUnsavedNotice'
import { useMeetingCandidates } from './useMeetingCandidates'
import { canUseProjectExecutionAction } from '../execution/execution-authority'
import { readAssistantMeetingDraft } from './assistant-meeting-draft'

export function CreateMeetingPage() {
  const access = useExecutionAccess()
  return <CreateMeetingView key={`${access.project.id}:${access.currentUserId}`} />
}

function CreateMeetingView() {
  const access = useExecutionAccess()
  const { project, routeBase, currentUserId } = access
  const canSchedule = canUseProjectExecutionAction(access, 'schedule_meeting')
  const scheduleCap = access.executionCapabilities?.get('schedule_meeting')
  const scheduleBlockedMessage = project.status === 'FINAL_SUBMISSION'
    ? 'Đồ án đã khóa bàn giao cuối kỳ nên hệ thống tạm khóa lên lịch họp mới — chỉ cho phép xem lại lịch sử. Nếu cần tiếp tục thực hiện và tạo lịch họp, Khoa/Bộ môn cần mở lại hồ sơ tại trang Gói bàn giao cuối.'
    : project.status === 'COMPLETED' || project.status === 'ARCHIVED'
      ? 'Đồ án đã kết thúc giai đoạn thực hiện nên chỉ cho phép xem lại lịch sử cuộc họp, không thể lên lịch họp mới.'
      : access.readOnly || project.status !== 'ACTIVE' || scheduleCap?.reasons.includes('PROJECT_NOT_ACTIVE')
        ? 'Đồ án hiện chưa ở trạng thái Đang thực hiện nên chưa thể lên lịch họp mới.'
        : access.executionCapabilities?.status === 'unavailable'
          ? 'Chưa tải được trạng thái quyền thao tác của đồ án lúc này. Vui lòng tải lại trang và thử lại.'
          : 'Bạn chưa có quyền lên lịch họp cho đồ án này.'
  const navigate = useNavigate()
  const location = useLocation()
  const [draftState, setDraftState] = useState(() => ({ key: location.key, draft: readAssistantMeetingDraft(location.state?.assistantDraft, project.id) }))
  useEffect(() => {
    if (!location.state?.assistantDraft) return
    const draft = readAssistantMeetingDraft(location.state.assistantDraft, project.id)
    if (draft) setDraftState({ key: location.key, draft })
    navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate, project.id])
  const candidates = useMeetingCandidates(project.id, project.teamId, canSchedule)
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const alive = useRef(true)
  const [error, setError] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const [dirty, setDirty] = useState(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  async function save(body: CreateMeeting) {
    if (!canSchedule || locked.current || uncertain) return
    locked.current = true; setBusy(true); setError('')
    try {
      const { recurrence, occurrenceCount, ...schedule } = body
      if (recurrence && recurrence !== 'NONE') {
        await createMeetingSeries(project.id, { meeting: schedule, recurrence, occurrenceCount: occurrenceCount ?? 1 })
        if (alive.current) navigate(`${routeBase}/meetings`, { replace: true })
      } else {
        const meeting = await createMeeting(project.id, schedule)
        if (alive.current) navigate(`${routeBase}/meetings/${meeting.id}`, { replace: true })
      }
    } catch (reason) {
      if (alive.current) { setError(meetingError(reason)); setUncertain(mustRefreshAfterError(reason)) }
    } finally { locked.current = false; if (alive.current) setBusy(false) }
  }

  return (
    <MeetingShell
      title="Lên lịch họp"
      description="Đặt lịch họp nhanh cho nhóm và giảng viên hướng dẫn theo giờ Việt Nam."
      projectTitle={project.title}
      backTo={`${routeBase}/meetings`}
      backLabel="Danh sách cuộc họp"
    >
      <MeetingUnsavedNotice dirty={dirty} busy={busy} />
      {access.executionCapabilities?.status === 'loading' ? (
        <MeetingLoading />
      ) : !canSchedule ? (
        <MeetingError message={scheduleBlockedMessage} />
      ) : (
        <>
          {error && <MeetingError message={error} />}
          {uncertain && (
            <p className="mtg-notice">
              Tạm khóa gửi lại để tránh tạo lịch trùng. Quay về danh sách và kiểm tra lịch vừa tạo trước khi mở một biểu mẫu mới.
            </p>
          )}
          <MeetingScheduleForm
            key={draftState.key}
            initialDraft={draftState.draft}
            busy={busy}
            locked={uncertain || ((!!draftState.draft?.meeting?.inviteAll || (draftState.draft?.meeting?.inviteeUserIds?.length ?? 0) > 0 || (draftState.draft?.meeting?.inviteeNames?.length ?? 0) > 0) && (candidates.loading || !!candidates.error))}
            currentUserId={currentUserId}
            candidates={candidates.data}
            candidatesLoading={candidates.loading}
            candidatesError={candidates.error}
            candidatesNotice={candidates.notice}
            onRetryCandidates={candidates.retry}
            cancelTo={`${routeBase}/meetings`}
            onSave={save}
            onDirty={() => setDirty(true)}
          />
        </>
      )}
    </MeetingShell>
  )
}
