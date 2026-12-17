import { useNavigate } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { useStudentJourney } from '../../../app/context'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { isActionAllowed } from '../../../types/backend'
import { getActivePrimaryAssignment } from '../../projects/utils/project-resolution.utils'
import './student-home-v4.css'

type HeroTone = 'success' | 'warning' | 'danger' | 'neutral'

interface JourneyHeaderConfig {
  badge: string
  tone: HeroTone
  title: string
  meta: string
  ctaText: string
  ctaRoute: string
  ctaIcon: string
  secondaryText?: string
  secondaryRoute?: string
  secondaryIcon?: string
}

export function StudentJourneyHero() {
  const navigate = useNavigate()
  const {
    journeyState,
    team,
    project,
    assignments,
    semester,
    period,
    profile,
    workflowContext,
    projectActions,
    error,
    profileVerificationBlocked,
    refreshAll,
  } = useStudentJourney()

  const activeSupervisor = getActivePrimaryAssignment(assignments)
  const isLeader = Boolean(team?.members.some((member) => member.userId === profile?.id && member.isLeader))
  const canEditRevision = projectActions
    ? isActionAllowed(projectActions.actions, 'edit_project_draft')
    : (team ? isLeader : true)
  const teamDisplayName = team?.name?.trim() || team?.code?.trim() || 'của bạn'
  const minTeamSize = period?.minTeamSize ?? 4
  const maxTeamSize = period?.maxTeamSize ?? 5
  const projectModeLabel = team?.academicScope?.projectMode === 'INTERDISCIPLINARY' ? 'liên ngành' : 'đơn ngành'
  const isProfileUnverified = Boolean(
    profileVerificationBlocked
    || workflowContext?.academic?.issues?.includes('ACADEMIC_PROFILE_NOT_VERIFIED')
    || workflowContext?.academic?.hasEligibleStudentProfile === false,
  )

  const getJourneyConfig = (): JourneyHeaderConfig => {
    if (error) {
      return {
        badge: 'Chưa đồng bộ dữ liệu',
        tone: 'danger',
        title: 'Không thể tải trạng thái đồ án',
        meta: error,
        ctaText: 'Thử tải lại',
        ctaRoute: '/project/home',
        ctaIcon: 'refresh',
      }
    }
    if (!team && isProfileUnverified) {
      return {
        badge: 'Chờ xác minh hồ sơ học vụ',
        tone: 'warning',
        title: 'Hồ sơ học vụ của bạn đang chờ Khoa / Bộ môn xác minh',
        meta: 'Cần Cán bộ Bộ môn xác minh hồ sơ trước khi tạo hoặc tham gia nhóm đồ án.',
        ctaText: 'Xem hồ sơ cá nhân',
        ctaRoute: '/profile',
        ctaIcon: 'badge',
        secondaryText: 'Xem danh mục đề tài',
        secondaryRoute: '/topics',
        secondaryIcon: 'menu_book',
      }
    }
    switch (journeyState) {
      case 'NO_TEAM': {
        const periodWindowState = (() => {
          if (!period) return 'none' as const
          const status = (period.status ?? '').trim().toUpperCase()
          if (status === 'CLOSED' || status === 'ENDED' || status === 'ARCHIVED' || status === 'COMPLETED') return 'closed' as const
          if (status === 'DRAFT' || status === 'UPCOMING' || status === 'SCHEDULED' || status === 'PLANNED') return 'upcoming' as const
          const now = Date.now()
          const startMs = period.startAt ? Date.parse(period.startAt) : Number.NaN
          const endMs = period.endAt ? Date.parse(period.endAt) : Number.NaN
          if (Number.isFinite(startMs) && now < startMs) return 'upcoming' as const
          if (Number.isFinite(endMs) && now > endMs) return 'closed' as const
          return 'open' as const
        })()
        return {
          badge: periodWindowState === 'open' ? 'Thành lập nhóm' : 'Chuẩn bị nhóm',
          tone: periodWindowState === 'open' ? 'success' : 'warning',
          title: 'Chưa tham gia nhóm đồ án trong học kỳ này',
          meta: periodWindowState === 'open' && period
            ? `${semester?.name ?? 'Học kỳ hiện tại'} · Đợt ${period.name} đang mở`
            : periodWindowState === 'upcoming' && period
              ? `Đợt ${period.name} (${semester?.name ?? 'hiện tại'}) chưa mở`
              : periodWindowState === 'closed' && period
                ? `Đợt ${period.name} (${semester?.name ?? 'hiện tại'}) đã đóng`
                : `${semester?.name ?? 'Học kỳ hiện tại'} · Kiểm tra kỳ đăng ký hoặc lời mời nhóm`,
          ctaText: periodWindowState === 'open' ? 'Quản lý nhóm và lời mời' : 'Xem kỳ đăng ký đồ án',
          ctaRoute: periodWindowState === 'open' ? '/team' : '/project/periods',
          ctaIcon: 'arrow_forward',
        }
      }
      case 'TEAM_FORMING':
        return {
          badge: 'Hoàn thiện nhóm',
          tone: 'warning',
          title: `Nhóm ${teamDisplayName} đang hoàn thiện thành viên`,
          meta: `${team?.members.length ?? 0}/${maxTeamSize} SV · Yêu cầu ${minTeamSize}–${maxTeamSize} SV (${projectModeLabel})`,
          ctaText: 'Kiểm tra điều kiện nhóm',
          ctaRoute: '/team',
          ctaIcon: 'checklist',
        }
      case 'TEAM_ELIGIBLE':
        return {
          badge: 'Sẵn sàng đăng ký đề cương',
          tone: 'success',
          title: 'Nhóm đã đủ điều kiện đăng ký đề cương',
          meta: `Nhóm ${teamDisplayName} · Đạt chuẩn nhân sự ${projectModeLabel}`,
          ctaText: 'Đăng ký đề cương',
          ctaRoute: '/project/register',
          ctaIcon: 'edit_document',
          secondaryText: 'Xem đề tài tham khảo',
          secondaryRoute: '/topics',
          secondaryIcon: 'menu_book',
        }
      case 'PROJECT_PENDING':
        return {
          badge: 'Khoa đang thẩm định',
          tone: 'warning',
          title: project?.title ?? 'Đề cương đang được khoa xét duyệt',
          meta: `Nhóm ${team?.code || teamDisplayName} · Chờ Bộ môn thẩm định`,
          ctaText: 'Xem tiến trình thẩm định',
          ctaRoute: '/project/status',
          ctaIcon: 'visibility',
        }
      case 'REVISION_REQUIRED':
        return {
          badge: 'Cần chỉnh sửa đề cương',
          tone: 'danger',
          title: project?.title ? `${project.title} — Cần chỉnh sửa đề cương` : 'Bộ môn yêu cầu chỉnh sửa đề cương',
          meta: canEditRevision
            ? 'Đã có phản hồi thẩm định · Cập nhật và nộp lại trước hạn.'
            : 'Đã có phản hồi thẩm định · Phối hợp cùng Trưởng nhóm cập nhật.',
          ctaText: canEditRevision ? 'Chỉnh sửa & Nộp lại ngay' : 'Xem ý kiến thẩm định',
          ctaRoute: canEditRevision ? '/project/edit' : '/project/status',
          ctaIcon: canEditRevision ? 'edit_note' : 'visibility',
          ...(canEditRevision
            ? { secondaryText: 'Xem tiến trình thẩm định', secondaryRoute: '/project/status', secondaryIcon: 'visibility' }
            : {}),
        }
      case 'PROJECT_REJECTED':
        return {
          badge: 'Kết quả thẩm định',
          tone: 'danger',
          title: 'Đề cương chưa được Bộ môn chấp thuận',
          meta: 'Xem kết quả và nhận xét từ Hội đồng thẩm định.',
          ctaText: 'Xem kết quả thẩm định',
          ctaRoute: '/project/status',
          ctaIcon: 'visibility',
        }
      case 'SUPERVISOR_PENDING': {
        const isInterdisciplinary = team?.academicScope?.projectMode === 'INTERDISCIPLINARY'
        const requiredMajorIds = (project?.majors ?? []).map((m) => m.majorId)
        const mentorSlots = projectActions?.supervisorSlots?.filter((s) => s.slot === 'DISCIPLINE_MENTOR' && s.majorId != null)
        let missingMentorMajors: NonNullable<typeof project>['majors'] = []
        if (isInterdisciplinary) {
          if (mentorSlots && mentorSlots.length > 0) {
            const missingIds = new Set(mentorSlots.filter((s) => s.state !== 'CONFIRMED').map((s) => s.majorId!))
            missingMentorMajors = (project?.majors ?? []).filter((m) => missingIds.has(m.majorId))
          } else {
            const coveredMentorMajorIds = new Set(
              assignments
                .filter((a) => !a.endedAt && a.assignmentType === 'DISCIPLINE_MENTOR' && a.majorId != null)
                .map((a) => a.majorId!),
            )
            missingMentorMajors = (project?.majors ?? []).filter((m) => !coveredMentorMajorIds.has(m.majorId))
          }
        }

        if (activeSupervisor && missingMentorMajors.length > 0 && requiredMajorIds.length > 1) {
          const missingNames = missingMentorMajors.map((m) => m.majorName || m.majorCode).join(', ')
          return {
            badge: 'Thiếu Mentor chuyên ngành',
            tone: 'warning',
            title: project?.title ?? `Cần mời Mentor (${missingNames})`,
            meta: `GVHD: ${activeSupervisor.supervisorName} · Thiếu Mentor: ${missingNames}`,
            ctaText: 'Mời Mentor chuyên ngành',
            ctaRoute: '/project/supervisor',
            ctaIcon: 'person_search',
            ...(env.workingAgreementEnabled
              ? { secondaryText: 'Xem Cam kết nhóm', secondaryRoute: '/project/agreement', secondaryIcon: 'handshake' }
              : {}),
          }
        }
        if (activeSupervisor) {
          return {
            badge: 'Chờ ký Cam kết nhóm',
            tone: 'warning',
            title: project?.title ?? 'Hoàn tất Cam kết nhóm để kích hoạt đồ án',
            meta: `GVHD: ${activeSupervisor.supervisorName} · Nhóm ${teamDisplayName}`,
            ctaText: env.workingAgreementEnabled ? 'Mở Cam kết nhóm' : 'Xem GVHD & Mentor',
            ctaRoute: env.workingAgreementEnabled ? '/project/agreement' : '/project/supervisor',
            ctaIcon: 'edit_note',
            ...(env.workingAgreementEnabled
              ? { secondaryText: 'Xem GVHD & Mentor', secondaryRoute: '/project/supervisor', secondaryIcon: 'school' }
              : {}),
          }
        }
        return {
          badge: 'Chờ chốt GVHD / Mentor',
          tone: 'success',
          title: project?.title ?? 'Đề cương đã duyệt — Chọn Giảng viên Hướng dẫn',
          meta: `Nhóm ${teamDisplayName} · Gửi lời mời giảng viên hướng dẫn`,
          ctaText: 'Chọn giảng viên hướng dẫn',
          ctaRoute: '/project/supervisor',
          ctaIcon: 'person_search',
        }
      }
      case 'FINAL_SUBMISSION':
        return {
          badge: 'Giai đoạn Bàn giao cuối kỳ',
          tone: 'warning',
          title: project?.title ?? 'Đồ án tốt nghiệp',
          meta: [
            activeSupervisor?.supervisorName ? `GVHD: ${activeSupervisor.supervisorName}` : 'GVHD: Chưa phân công',
            semester?.name,
            team ? `${team.members.length} SV` : null,
            team?.code || (team ? teamDisplayName : null),
          ].filter(Boolean).join(' · '),
          ctaText: 'Mở bàn giao cuối kỳ',
          ctaRoute: '/project/final-submission',
          ctaIcon: 'upload_file',
          secondaryText: 'Kết quả — FAP',
          secondaryRoute: '/project/result',
          secondaryIcon: 'workspace_premium',
        }
      case 'COMPLETED':
        return {
          badge: 'Đã hoàn thành đồ án',
          tone: 'success',
          title: project?.title ?? 'Đồ án tốt nghiệp',
          meta: [
            activeSupervisor?.supervisorName ? `GVHD: ${activeSupervisor.supervisorName}` : 'GVHD: Chưa phân công',
            semester?.name,
            team?.code || (team ? teamDisplayName : null),
          ].filter(Boolean).join(' · '),
          ctaText: 'Xem kết quả đồ án',
          ctaRoute: '/project/result',
          ctaIcon: 'grading',
          secondaryText: 'Hồ sơ đồ án',
          secondaryRoute: '/projects/lifecycle',
          secondaryIcon: 'folder_open',
        }
      case 'ACTIVE':
      default:
        return {
          badge: 'Đang thực hiện',
          tone: 'success',
          title: project?.title ?? 'Đồ án tốt nghiệp',
          meta: [
            activeSupervisor?.supervisorName ? `GVHD: ${activeSupervisor.supervisorName}` : 'GVHD: Chưa phân công',
            semester?.name,
            team ? `${team.members.length} SV` : null,
            team?.code || (team ? teamDisplayName : null),
          ].filter(Boolean).join(' · '),
          ctaText: 'Xem mốc và công việc',
          ctaRoute: '/project/milestones',
          ctaIcon: 'view_kanban',
          secondaryText: 'Lịch thực hiện',
          secondaryRoute: '/project/gantt',
          secondaryIcon: 'calendar_month',
        }
    }
  }

  const config = getJourneyConfig()
  const majors = project?.majors ?? []
  const chipToneClass = config.tone !== 'neutral' ? `sh-meta-chip--${config.tone}` : ''
  const dotToneClass = config.tone !== 'neutral' ? `sh-status-dot--${config.tone}` : ''

  return (
    <header className="ui-canvas-header !mb-0" aria-label="Thông tin định danh đồ án">
      <div className="ui-canvas-header__left">
        <h1 className="ui-canvas-header__title">{config.title}</h1>
        <div className="ui-canvas-header__meta">
          {project?.code && (
            <span className="sh-meta-chip sh-meta-chip--mono">{project.code}</span>
          )}
          <span className={`sh-meta-chip ${chipToneClass}`}>
            <span className={`sh-status-dot ${dotToneClass}`} aria-hidden="true" />
            <span>{config.badge}</span>
          </span>
          {majors.map((major) => (
            <span
              key={major.majorId}
              className="sh-meta-chip"
              title={major.majorName}
            >
              {major.majorCode || major.majorName}
            </span>
          ))}
          {config.meta && (
            <span className="sh-meta-summary">{config.meta}</span>
          )}
        </div>
      </div>

      <div className="ui-canvas-header__actions">
        {config.secondaryText && config.secondaryRoute && (
          <IconActionButton
            bordered
            icon={config.secondaryIcon ?? 'calendar_month'}
            label={config.secondaryText}
            onClick={() => navigate(config.secondaryRoute!)}
          />
        )}
        {!error && (
          <IconActionButton
            bordered
            icon="refresh"
            label="Tải lại"
            onClick={() => void refreshAll()}
          />
        )}
        <button
          type="button"
          onClick={() => (error ? void refreshAll() : navigate(config.ctaRoute))}
          className="sh-primary-cta"
        >
          <span className="material-symbols-outlined" aria-hidden="true">{config.ctaIcon}</span>
          <span>{config.ctaText}</span>
        </button>
      </div>
    </header>
  )
}
