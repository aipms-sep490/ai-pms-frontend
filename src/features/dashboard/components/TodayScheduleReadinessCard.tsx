import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { HttpError } from '../../../services/http/http-client'
import { getMeetings } from '../../../services/api/meetings.api'
import { meetingDate, safeMeetingUrl } from '../../meetings/meeting-utils'
import type { Meeting } from '../../meetings/meeting-types'
import { useProjectExecutionCapabilities } from '../../execution/hooks/useProjectExecutionCapabilities'
import type { FinalHandoverLockStatusDto } from '../../final-submission/final-submission-api'
import type { StudentReviewTimelineDto } from '../../review-gates/types/review-gates.types'

export interface TodayScheduleReadinessCardProps {
  projectId: number
  projectStatus?: string | null
  reviewTimeline?: StudentReviewTimelineDto | null
  handoverStatus?: FinalHandoverLockStatusDto | null
  taskProgress?: number | null
  weeklyReportsLast14Days?: number | null
  needsEdunextReceipt?: boolean
  canUpdateEdunextReceipt?: boolean
  refreshNonce?: number
}

const VN_TZ = 'Asia/Ho_Chi_Minh'

function formatTodayBadge(now: Date): string {
  const day = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', timeZone: VN_TZ }).format(now)
  const monthNum = new Intl.DateTimeFormat('vi-VN', { month: 'numeric', timeZone: VN_TZ }).format(now)
  const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: VN_TZ }).format(now)
  const capitalizedWeekday = weekday.charAt(0).toLocaleUpperCase('vi-VN') + weekday.slice(1)
  return `${day} Th${monthNum} · ${capitalizedWeekday}`
}

function vnDayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: VN_TZ,
  }).format(date)
}

function formatMeetingClock(startAt: string, now: Date): string {
  const date = meetingDate(startAt)
  if (Number.isNaN(date.getTime())) return '--:--'
  const time = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: VN_TZ,
  }).format(date)
  if (vnDayKey(date) === vnDayKey(now)) return time
  const shortDate = new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    timeZone: VN_TZ,
  }).format(date)
  return `${shortDate} · ${time}`
}

function meetingChannelLabel(meeting: Meeting): string {
  const safeUrl = safeMeetingUrl(meeting.onlineUrl)
  if (safeUrl) {
    const host = new URL(safeUrl).hostname.toLowerCase()
    if (host === 'meet.google.com') return 'Google Meet'
    if (host === 'teams.microsoft.com' || host === 'teams.live.com') return 'Microsoft Teams'
    if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'Zoom'
    return 'Họp trực tuyến'
  }
  if (meeting.location?.trim()) return meeting.location.trim()
  if (meeting.videoChannel === 'IN_APP_VIDEO') return 'Phòng họp trực tuyến AIPMS'
  if (meeting.meetingDeliveryMode === 'REMOTE') return 'Họp trực tuyến'
  if (meeting.meetingDeliveryMode === 'HYBRID') return 'Kết hợp trực tiếp & trực tuyến'
  return 'Lịch họp nhóm'
}

export function pickNextScheduledMeeting(items: Meeting[], now: Date = new Date()): Meeting | null {
  if (!Array.isArray(items) || items.length === 0) return null
  const nowMs = now.getTime()

  const upcoming = items
    .filter((item) => {
      if (!item || item.status !== 'SCHEDULED' || !item.startAt) return false
      const startMs = meetingDate(item.startAt).getTime()
      if (!Number.isFinite(startMs)) return false
      const endMs = item.endAt ? meetingDate(item.endAt).getTime() : Number.NaN
      const activeUntilMs = Number.isFinite(endMs) ? endMs : startMs
      return activeUntilMs >= nowMs
    })
    .sort((a, b) => meetingDate(a.startAt).getTime() - meetingDate(b.startAt).getTime())

  return upcoming[0] ?? null
}

type FetchResultState = {
  requestKey: string
  status: 'ready' | 'denied' | 'error'
  meeting: Meeting | null
  errorMessage: string | null
}

export function TodayScheduleReadinessCard({
  projectId,
  projectStatus,
  reviewTimeline,
  handoverStatus,
  taskProgress,
  weeklyReportsLast14Days,
  needsEdunextReceipt = false,
  canUpdateEdunextReceipt = false,
  refreshNonce = 0,
}: TodayScheduleReadinessCardProps) {
  const prefersReducedMotion = useReducedMotion()
  const [localRetrySeq, setLocalRetrySeq] = useState(0)
  const [fetchState, setFetchState] = useState<FetchResultState | null>(null)

  const normalizedStatus = (projectStatus ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const isActiveProject = normalizedStatus === 'ACTIVE'
  const executionCapabilities = useProjectExecutionCapabilities(
    projectId > 0 && isActiveProject ? projectId : undefined,
  )
  const canScheduleMeeting = isActiveProject && executionCapabilities.get('schedule_meeting').allowed

  const requestKey = `${projectId}:${refreshNonce}:${localRetrySeq}`

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()
    const fromToday = vnDayKey(new Date())

    void getMeetings(
      projectId,
      { status: 'SCHEDULED', from: fromToday, page: 1, pageSize: 10 },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return
        setFetchState({
          requestKey,
          status: 'ready',
          meeting: pickNextScheduledMeeting(res?.items ?? []),
          errorMessage: null,
        })
      })
      .catch((reason) => {
        if (controller.signal.aborted) return
        const isDenied = reason instanceof HttpError && reason.status === 403
        setFetchState({
          requestKey,
          status: isDenied ? 'denied' : 'error',
          meeting: null,
          errorMessage: isDenied
            ? 'Bạn không có quyền xem lịch họp của đồ án.'
            : 'Không thể tải lịch họp sắp tới.',
        })
      })

    return () => controller.abort()
  }, [projectId, requestKey])

  const now = useMemo(() => new Date(), [])
  const todayBadge = useMemo(() => formatTodayBadge(now), [now])

  const currentFetch = fetchState?.requestKey === requestKey ? fetchState : null
  const isLoadingMeetings = Boolean(projectId > 0 && !currentFetch)
  const nextMeeting = currentFetch?.status === 'ready' ? currentFetch.meeting : null
  const safeOnlineUrl = nextMeeting ? safeMeetingUrl(nextMeeting.onlineUrl) : null

  // Backend-authoritative defense readiness (AGENTS.md Rule #1 & #3)
  const blockingReasons = reviewTimeline?.capabilities?.blockingReasons ?? []
  const blockingReasonsCount = blockingReasons.length
  const backendReadinessKnown = reviewTimeline != null && reviewTimeline.isDefenseReady != null
  const isBackendDefenseReady = reviewTimeline?.isDefenseReady === true && blockingReasonsCount === 0

  const gates = reviewTimeline?.gates ?? []
  const passedGatesCount = gates.filter((g) => g.status === 'PASSED').length
  const g3Passed = gates.some((g) => g.code.toUpperCase() === 'G3' && g.status === 'PASSED')
  const allGatesPassed = gates.length > 0 && (g3Passed || passedGatesCount === gates.length)

  const allRequirements = gates.flatMap((g) => g.requirements ?? [])
  const acceptedRequirements = allRequirements.filter((r) => r.verificationStatus === 'ACCEPTED').length
  const totalRequirements = allRequirements.length
  const evidenceSatisfied = totalRequirements > 0 && acceptedRequirements >= totalRequirements

  const hasEdunextReceipt = Boolean(
    handoverStatus?.edunextReceipt?.receiptCode || handoverStatus?.edunextReceipt?.submissionUrl,
  )

  const readinessItems = [
    {
      key: 'defense-verdict',
      status: !backendReadinessKnown
        ? ('pending' as const)
        : isBackendDefenseReady
          ? ('done' as const)
          : ('warning' as const),
      title: !backendReadinessKnown
        ? 'Trạng thái điều kiện bảo vệ do hệ thống tổng hợp theo 3 Chặng'
        : isBackendDefenseReady
          ? 'Hệ thống xác nhận đủ điều kiện bảo vệ'
          : blockingReasonsCount > 0
            ? `Còn ${blockingReasonsCount} mục cần hoàn tất: ${blockingReasons.join('; ')}`
            : 'Chưa đủ điều kiện bảo vệ theo đánh giá Chặng',
      to: '/project/stages',
      content: (
        <span>
          {!backendReadinessKnown
            ? 'Điều kiện bảo vệ'
            : isBackendDefenseReady
              ? 'Đủ điều kiện bảo vệ'
              : blockingReasonsCount > 0
                ? `Còn ${blockingReasonsCount} điều kiện chặn`
                : 'Chưa đủ điều kiện'}
        </span>
      ),
    },
    {
      key: 'gates',
      status: allGatesPassed ? ('done' as const) : ('pending' as const),
      title: gates.length > 0 ? `Đã đạt ${passedGatesCount}/${gates.length} Chặng đánh giá` : 'Theo dõi tiến độ Chặng G1–G3',
      to: '/project/stages',
      content: (
        <span>
          {gates.length > 0 ? `Chặng ${passedGatesCount}/${gates.length}` : 'Chặng G1–G3'}
        </span>
      ),
    },
    {
      key: 'evidence',
      status: evidenceSatisfied ? ('done' as const) : ('pending' as const),
      title: totalRequirements > 0 ? `${acceptedRequirements}/${totalRequirements} minh chứng Chặng đã duyệt` : 'Chưa có yêu cầu minh chứng Chặng',
      to: '/project/stages',
      content: (
        <span>
          {totalRequirements > 0 ? `${acceptedRequirements}/${totalRequirements} Minh chứng` : 'Minh chứng Chặng'}
        </span>
      ),
    },
    {
      key: 'progress',
      status: 'info' as const,
      title:
        weeklyReportsLast14Days != null && weeklyReportsLast14Days > 0
          ? `Chỉ số tham khảo · ${weeklyReportsLast14Days} báo cáo tuần trong 14 ngày gần nhất`
          : 'Chỉ số tiến độ công việc hiện tại (tham khảo)',
      to: '/project/reports',
      content:
        taskProgress != null ? (
          <span>
            Tiến độ <strong className="sh-readiness-metric">{Math.round(taskProgress)}%</strong>
          </span>
        ) : (
          <span>Báo cáo tuần</span>
        ),
    },
    {
      key: 'edunext',
      status: hasEdunextReceipt
        ? ('done' as const)
        : needsEdunextReceipt
          ? ('warning' as const)
          : ('pending' as const),
      title: hasEdunextReceipt
        ? 'Đã ghi nhận biên nhận nộp bài EduNext'
        : canUpdateEdunextReceipt
          ? 'Cập nhật mã biên nhận nộp bài trên cổng EduNext'
          : 'Xem trạng thái biên nhận nộp bài EduNext (Trưởng nhóm cập nhật)',
      to: '/project/final-handover',
      content: <span>Biên nhận EduNext</span>,
    },
  ]

  return (
    <motion.section
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
      className="ui-tactile-card sh-card"
      aria-labelledby="today-readiness-heading"
    >
      <div className="sh-card__head">
        <h2 id="today-readiness-heading" className="sh-card__title">
          Lịch hôm nay &amp; Điều kiện bảo vệ
        </h2>
        <span className="sh-date-pill">{todayBadge}</span>
      </div>

      <div className="sh-card__body sh-schedule-body">
        {isLoadingMeetings ? (
          <div className="sh-meeting-box sh-meeting-box--skeleton" aria-busy="true" aria-label="Đang tải lịch họp sắp tới">
            <div className="sh-skeleton-line sh-skeleton-line--wide" />
            <div className="sh-skeleton-line sh-skeleton-line--narrow" />
          </div>
        ) : currentFetch && (currentFetch.status === 'error' || currentFetch.status === 'denied') ? (
          <div role="alert" className="sh-meeting-error">
            <div className="sh-meeting-empty__copy">
              <span className="material-symbols-outlined" aria-hidden="true">
                {currentFetch.status === 'denied' ? 'lock' : 'error_outline'}
              </span>
              <span>{currentFetch.errorMessage}</span>
            </div>
            {currentFetch.status === 'error' && (
              <IconActionButton
                icon="refresh"
                label="Thử tải lại lịch họp"
                tone="danger"
                size="sm"
                bordered
                onClick={() => setLocalRetrySeq((seq) => seq + 1)}
              />
            )}
          </div>
        ) : nextMeeting ? (
          <div className="sh-meeting-box">
            <div className="sh-meeting-box__copy">
              <div className="sh-meeting-box__top">
                <span className="sh-meeting-box__time">{formatMeetingClock(nextMeeting.startAt, now)}</span>
                <span className="sh-meeting-box__dash" aria-hidden="true">—</span>
                <Link
                  to={`/project/meetings/${nextMeeting.id}`}
                  className="sh-meeting-box__title"
                  title={nextMeeting.title}
                >
                  {nextMeeting.title}
                </Link>
              </div>
              <p className="sh-meeting-box__meta">
                <span>{meetingChannelLabel(nextMeeting)}</span>
                {nextMeeting.participantCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{nextMeeting.participantCount} thành viên tham gia</span>
                  </>
                )}
              </p>
            </div>

            {safeOnlineUrl ? (
              <IconActionButton
                icon="videocam"
                label="Tham gia cuộc họp trực tuyến"
                href={safeOnlineUrl}
                tone="primary"
                className="sh-meeting-box__btn"
              />
            ) : (
              <IconActionButton
                icon="videocam"
                label="Mở chi tiết cuộc họp"
                to={`/project/meetings/${nextMeeting.id}`}
                tone="primary"
                className="sh-meeting-box__btn"
              />
            )}
          </div>
        ) : (
          <div className="sh-meeting-empty">
            <div className="sh-meeting-empty__copy">
              <span className="material-symbols-outlined sh-meeting-empty__icon" aria-hidden="true">
                event_available
              </span>
              <span>Không có lịch họp sắp tới</span>
            </div>
            {projectId > 0 && (
              <IconActionButton
                icon={canScheduleMeeting ? 'add' : 'calendar_month'}
                label={canScheduleMeeting ? 'Đặt lịch họp mới' : 'Xem lịch họp đồ án'}
                to={canScheduleMeeting ? '/project/meetings/new' : '/project/meetings'}
                tone="primary"
                bordered
              />
            )}
          </div>
        )}

        <ul className="sh-readiness-list" aria-label="Checklist điều kiện bảo vệ">
          {readinessItems.map((item) => {
            const iconName =
              item.status === 'done'
                ? 'check_circle'
                : item.status === 'info'
                  ? 'analytics'
                  : 'radio_button_unchecked'
            return (
              <li key={item.key} className={`sh-readiness-item sh-readiness-item--${item.status}`}>
                <Link to={item.to} title={item.title} className="sh-readiness-link">
                  <span className="material-symbols-outlined sh-readiness-icon" aria-hidden="true">
                    {iconName}
                  </span>
                  {item.content}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </motion.section>
  )
}
