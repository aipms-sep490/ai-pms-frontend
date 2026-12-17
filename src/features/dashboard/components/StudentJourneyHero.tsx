import { useNavigate } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { useStudentJourney } from '../../../app/context'
import { isActionAllowed } from '../../../types/backend'
import { getActivePrimaryAssignment } from '../../projects/utils/project-resolution.utils'

interface JourneyStripConfig {
  badge: string
  badgeClass: string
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

  const getJourneyConfig = (): JourneyStripConfig => {
    if (error) {
      return {
        badge: 'Chưa đồng bộ dữ liệu',
        badgeClass: 'bg-status-error-bg text-status-error-text border-status-error-border',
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
        badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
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
          badge: periodWindowState === 'open' ? 'Giai đoạn 1: Thành lập nhóm' : 'Giai đoạn 1: Chuẩn bị nhóm',
          badgeClass: periodWindowState === 'open'
            ? 'bg-status-success-bg text-status-success-text border-status-success-border'
            : 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
          title: 'Chưa tham gia nhóm đồ án trong học kỳ này',
          meta: periodWindowState === 'open' && period
            ? `Học kỳ ${semester?.name ?? 'hiện tại'} · Đợt ${period.name} đang mở`
            : periodWindowState === 'upcoming' && period
              ? `Đợt ${period.name} (${semester?.name ?? 'hiện tại'}) chưa mở`
              : periodWindowState === 'closed' && period
                ? `Đợt ${period.name} (${semester?.name ?? 'hiện tại'}) đã đóng`
                : `Học kỳ ${semester?.name ?? 'hiện tại'} · Kiểm tra kỳ đăng ký hoặc lời mời nhóm`,
          ctaText: periodWindowState === 'open' ? 'Quản lý nhóm và lời mời' : 'Xem kỳ đăng ký đồ án',
          ctaRoute: periodWindowState === 'open' ? '/team' : '/project/periods',
          ctaIcon: 'arrow_forward',
        }
      }
      case 'TEAM_FORMING':
        return {
          badge: 'Giai đoạn 2: Hoàn thiện nhóm',
          badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
          title: `Nhóm ${teamDisplayName} đang hoàn thiện thành viên`,
          meta: `${team?.members.length ?? 0}/${maxTeamSize} thành viên · Yêu cầu ${minTeamSize}–${maxTeamSize} SV (${projectModeLabel})`,
          ctaText: 'Kiểm tra điều kiện nhóm',
          ctaRoute: '/team',
          ctaIcon: 'checklist',
        }
      case 'TEAM_ELIGIBLE':
        return {
          badge: 'Giai đoạn 3: Soạn thảo Đề cương',
          badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-border',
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
          badge: 'Giai đoạn 4: Khoa thẩm định',
          badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
          title: project?.title ?? 'Đề cương đang được khoa xét duyệt',
          meta: `Đang chờ Bộ môn thẩm định · Nhóm ${team?.code || teamDisplayName}`,
          ctaText: 'Xem tiến trình thẩm định',
          ctaRoute: '/project/status',
          ctaIcon: 'visibility',
        }
      case 'REVISION_REQUIRED':
        return {
          badge: 'Cần xử lý: Yêu cầu Chỉnh sửa',
          badgeClass: 'bg-status-error-bg text-status-error-text border-status-error-border',
          title: project?.title ? `${project.title} — Cần chỉnh sửa đề cương` : 'Bộ môn yêu cầu chỉnh sửa đề cương',
          meta: canEditRevision
            ? 'Đã có phản hồi thẩm định. Cập nhật và nộp lại trước thời hạn.'
            : 'Đã có phản hồi thẩm định. Phối hợp cùng Trưởng nhóm cập nhật và nộp lại.',
          ctaText: canEditRevision ? 'Chỉnh sửa & Nộp lại ngay' : 'Xem ý kiến thẩm định',
          ctaRoute: canEditRevision ? '/project/edit' : '/project/status',
          ctaIcon: canEditRevision ? 'edit_note' : 'visibility',
          ...(canEditRevision ? { secondaryText: 'Xem tiến trình thẩm định', secondaryRoute: '/project/status', secondaryIcon: 'visibility' } : {}),
        }
      case 'PROJECT_REJECTED':
        return {
          badge: 'Kết quả thẩm định',
          badgeClass: 'bg-status-error-bg text-status-error-text border-status-error-border',
          title: 'Đề cương chưa được Bộ môn chấp thuận',
          meta: 'Xem kết quả và lịch sử nhận xét từ Hội đồng thẩm định.',
          ctaText: 'Xem kết quả thẩm định',
          ctaRoute: '/project/status',
          ctaIcon: 'visibility',
        }
      case 'SUPERVISOR_PENDING': {
        const isInterdisciplinary = team?.academicScope?.projectMode === 'INTERDISCIPLINARY'
        const requiredMajorIds = (project?.majors ?? []).map(m => m.majorId)
        const mentorSlots = projectActions?.supervisorSlots?.filter(s => s.slot === 'DISCIPLINE_MENTOR' && s.majorId != null)
        let missingMentorMajors: NonNullable<typeof project>['majors'] = []
        if (isInterdisciplinary) {
          if (mentorSlots && mentorSlots.length > 0) {
            const missingIds = new Set(mentorSlots.filter(s => s.state !== 'CONFIRMED').map(s => s.majorId!))
            missingMentorMajors = (project?.majors ?? []).filter(m => missingIds.has(m.majorId))
          } else {
            const coveredMentorMajorIds = new Set(
              assignments
                .filter(a => !a.endedAt && a.assignmentType === 'DISCIPLINE_MENTOR' && a.majorId != null)
                .map(a => a.majorId!),
            )
            missingMentorMajors = (project?.majors ?? []).filter(m => !coveredMentorMajorIds.has(m.majorId))
          }
        }

        if (activeSupervisor && missingMentorMajors.length > 0 && requiredMajorIds.length > 1) {
          const missingNames = missingMentorMajors.map(m => m.majorName || m.majorCode).join(', ')
          return {
            badge: 'Thiếu Mentor chuyên ngành',
            badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
            title: project?.title ?? `Cần mời Mentor (${missingNames})`,
            meta: `GVHD chính: ${activeSupervisor.supervisorName} · Còn thiếu Mentor: ${missingNames}`,
            ctaText: 'Mời Mentor chuyên ngành',
            ctaRoute: '/project/supervisor',
            ctaIcon: 'person_search',
            ...(env.workingAgreementEnabled ? { secondaryText: 'Xem Cam kết nhóm', secondaryRoute: '/project/agreement', secondaryIcon: 'handshake' } : {}),
          }
        }
        if (activeSupervisor) {
          return {
            badge: 'Chờ ký Cam kết nhóm',
            badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
            title: project?.title ?? 'Hoàn tất Cam kết nhóm để kích hoạt đồ án',
            meta: `GVHD: ${activeSupervisor.supervisorName} · Nhóm ${teamDisplayName} cần ký Cam kết làm việc`,
            ctaText: env.workingAgreementEnabled ? 'Mở Cam kết nhóm' : 'Xem GVHD & Mentor',
            ctaRoute: env.workingAgreementEnabled ? '/project/agreement' : '/project/supervisor',
            ctaIcon: 'edit_note',
            ...(env.workingAgreementEnabled ? { secondaryText: 'Xem GVHD & Mentor', secondaryRoute: '/project/supervisor', secondaryIcon: 'school' } : {}),
          }
        }
        return {
          badge: 'Chờ chốt GVHD / Mentor',
          badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-border',
          title: project?.title ?? 'Đề cương đã duyệt — Chọn Giảng viên Hướng dẫn',
          meta: `Nhóm ${teamDisplayName} · Gửi lời mời giảng viên có chuyên môn phù hợp`,
          ctaText: 'Chọn giảng viên hướng dẫn',
          ctaRoute: '/project/supervisor',
          ctaIcon: 'person_search',
        }
      }
      case 'FINAL_SUBMISSION':
        return {
          badge: 'Giai đoạn Bàn giao cuối kỳ',
          badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
          title: project?.title ?? 'Đồ án tốt nghiệp',
          meta: `GVHD: ${activeSupervisor?.supervisorName ?? 'Chưa phân công'} · ${semester?.name ?? 'Học kỳ hiện tại'} · ${team?.members.length ?? 0} SV · ${team?.code || teamDisplayName}`,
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
          badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-border',
          title: project?.title ?? 'Đồ án tốt nghiệp',
          meta: `GVHD: ${activeSupervisor?.supervisorName ?? 'Chưa phân công'} · ${semester?.name ?? 'Học kỳ hiện tại'} · ${team?.code || teamDisplayName}`,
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
          badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-border',
          title: project?.title ?? 'Đồ án tốt nghiệp',
          meta: `GVHD: ${activeSupervisor?.supervisorName ?? 'Chưa phân công'} · ${semester?.name ?? 'Học kỳ hiện tại'} · ${team?.members.length ?? 0} SV · ${team?.code || teamDisplayName}`,
          ctaText: 'Xem mốc và công việc',
          ctaRoute: '/project/milestones',
          ctaIcon: 'view_kanban',
          secondaryText: 'Lịch thực hiện',
          secondaryRoute: '/project/gantt',
          secondaryIcon: 'view_timeline',
        }
    }
  }

  const config = getJourneyConfig()
  const majors = project?.majors ?? []

  return (
    <header className="ws-identity-strip" aria-label="Thông tin định danh đồ án">
      <div className="ws-identity-strip__main">
        <div className="ws-identity-strip__top">
          {project?.code && (
            <span className="ws-page-header__pill font-mono font-bold text-ink">
              {project.code}
            </span>
          )}
          <span className={`inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-semibold whitespace-nowrap ${config.badgeClass}`}>
            {config.badge}
          </span>
          {majors.map((major) => (
            <span
              key={major.majorId}
              className="ws-page-header__pill"
              title={major.majorName}
            >
              {major.majorCode || major.majorName}
            </span>
          ))}
        </div>

        <h1 className="ws-identity-strip__title">{config.title}</h1>

        <div className="ws-identity-strip__meta">
          <span>{config.meta}</span>
          {profile?.fullName && (
            <span>
              · SV: <strong className="font-semibold text-ink-soft">{profile.fullName}</strong>
              {profile.studentCode ? ` (${profile.studentCode})` : ''}
            </span>
          )}
        </div>
      </div>

      <div className="ws-identity-strip__actions">
        {config.secondaryText && config.secondaryRoute && (
          <button
            type="button"
            onClick={() => navigate(config.secondaryRoute!)}
            aria-label={config.secondaryText}
            title={config.secondaryText}
            className="ws-icon-btn ws-icon-btn--bordered"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {config.secondaryIcon ?? 'open_in_new'}
            </span>
          </button>
        )}
        {!error && (
          <button
            type="button"
            onClick={() => void refreshAll()}
            aria-label="Làm mới trạng thái đồ án"
            title="Làm mới trạng thái đồ án"
            className="ws-icon-btn ws-icon-btn--bordered"
          >
            <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => (error ? void refreshAll() : navigate(config.ctaRoute))}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">{config.ctaIcon}</span>
          <span>{config.ctaText}</span>
        </button>
      </div>
    </header>
  )
}
