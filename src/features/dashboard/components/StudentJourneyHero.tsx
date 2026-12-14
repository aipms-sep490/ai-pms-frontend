import { useNavigate } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { useStudentJourney } from '../../../app/context'
import { isActionAllowed } from '../../../types/backend'
import { getActivePrimaryAssignment } from '../../projects/utils/project-resolution.utils'

export function StudentJourneyHero() {
  const navigate = useNavigate()
  const { journeyState, team, project, assignments, semester, period, profile, workflowContext, projectActions, error, profileVerificationBlocked, refreshAll } = useStudentJourney()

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

  const getJourneyConfig = () => {
    if (error) {
      return {
        badge: 'Chưa đồng bộ dữ liệu',
        badgeClass: 'bg-status-error-bg text-status-error-text border-status-error-border',
        title: 'Không thể tải trạng thái đồ án',
        desc: error,
        icon: 'cloud_off',
        iconBg: 'bg-danger-strong text-white',
        ctaText: 'Thử tải lại',
        ctaRoute: '/project/workspace',
        ctaIcon: 'refresh',
      }
    }
    if (!team && isProfileUnverified) {
      return {
        badge: 'Chờ xác minh hồ sơ học vụ',
        badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
        title: 'Hồ sơ học vụ của bạn đang chờ Khoa / Bộ môn xác minh',
        desc: 'Tài khoản sinh viên vừa tạo cần Cán bộ Bộ môn xác minh hồ sơ học vụ trước khi tạo hoặc tham gia nhóm đồ án. Trong thời gian chờ, bạn vẫn có thể cập nhật hồ sơ cá nhân, xem danh mục đề tài và tài liệu tham khảo.',
        icon: 'verified_user',
        iconBg: 'bg-warning-strong text-white',
        ctaText: 'Xem hồ sơ cá nhân',
        ctaRoute: '/profile',
        ctaIcon: 'badge',
        secondaryText: 'Xem danh mục đề tài',
        secondaryRoute: '/topics',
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
          title: 'Bạn chưa tham gia nhóm đồ án nào trong học kỳ này',
          desc: periodWindowState === 'open' && period
            ? `Học kỳ ${semester?.name ?? 'hiện tại'} đang mở đợt đăng ký (${period.name}). Hãy tạo nhóm mới hoặc kiểm tra lời mời từ các nhóm khác.`
            : periodWindowState === 'upcoming' && period
              ? `Đợt đăng ký (${period.name}) cho học kỳ ${semester?.name ?? 'hiện tại'} chưa tới thời gian mở. Bạn có thể xem chi tiết kỳ đăng ký và chuẩn bị nhóm trước.`
              : periodWindowState === 'closed' && period
                ? `Đợt đăng ký (${period.name}) của học kỳ ${semester?.name ?? 'hiện tại'} đã kết thúc. Hãy kiểm tra kỳ đăng ký hoặc liên hệ cán bộ bộ môn để được hỗ trợ.`
                : `Hiện chưa ghi nhận đợt đăng ký đang mở cho học kỳ ${semester?.name ?? 'hiện tại'}. Bạn có thể kiểm tra thông tin kỳ đăng ký hoặc quản lý lời mời nhóm.`,
          icon: 'group_add',
          iconBg: 'bg-primary text-white',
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
          desc: `Hiện có ${team?.members.length ?? 0}/${maxTeamSize} thành viên. Quy chế yêu cầu từ ${minTeamSize} đến ${maxTeamSize} thành viên ${projectModeLabel}. Hãy hoàn thiện đội hình và kiểm tra điều kiện để mở cổng đăng ký đề tài.`,
          icon: 'diversity_3',
          iconBg: 'bg-warning-strong text-white',
          ctaText: 'Kiểm tra điều kiện nhóm',
          ctaRoute: '/team',
          ctaIcon: 'checklist',
        }
      case 'TEAM_ELIGIBLE':
        return {
          badge: 'Giai đoạn 3: Soạn thảo Đề cương',
          badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-border',
          title: 'Nhóm đã đủ điều kiện để đăng ký đề cương',
          desc: `Nhóm ${teamDisplayName} đã đạt chuẩn nhân sự ${projectModeLabel}. Bạn có thể tham khảo danh mục đề tài gợi ý từ Khoa hoặc trực tiếp soạn thảo đề cương mới.`,
          icon: 'assignment_turned_in',
          iconBg: 'bg-primary text-white',
          ctaText: 'Đăng ký đề cương',
          ctaRoute: '/project/register',
          ctaIcon: 'edit_document',
          secondaryText: 'Xem đề tài tham khảo',
          secondaryRoute: '/topics',
        }
      case 'PROJECT_PENDING':
        return {
          badge: 'Giai đoạn 4: Khoa thẩm định',
          badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
          title: 'Đề cương đang được khoa xét duyệt',
          desc: `Đề tài "${project?.title ?? 'Đang tải...'}" (Mã: ${project?.code ?? 'CP...'}) đã được nộp thành công lên Bộ môn. Vui lòng theo dõi thông báo và trạng thái thẩm định.`,
          icon: 'hourglass_top',
          iconBg: 'bg-warning-strong text-white',
          ctaText: 'Xem tiến trình thẩm định',
          ctaRoute: '/project/status',
          ctaIcon: 'visibility',
        }
      case 'REVISION_REQUIRED':
        return {
          badge: 'Cần xử lý: Yêu cầu Chỉnh sửa',
          badgeClass: 'bg-status-error-bg text-status-error-text border-status-error-border motion-safe:animate-pulse',
          title: 'Bộ môn yêu cầu nhóm chỉnh sửa lại đề cương đồ án',
          desc: canEditRevision
            ? 'Đề cương của bạn đã có phản hồi từ Hội đồng thẩm định. Vui lòng đọc kỹ ý kiến nhận xét của Bộ môn, cập nhật nội dung và nộp lại trước thời hạn.'
            : 'Đề cương của nhóm đã có phản hồi từ Hội đồng thẩm định. Hãy xem ý kiến nhận xét và phối hợp cùng Trưởng nhóm cập nhật, nộp lại trước thời hạn.',
          icon: 'warning',
          iconBg: 'bg-danger-strong text-white',
          ctaText: canEditRevision ? 'Chỉnh sửa & Nộp lại ngay' : 'Xem ý kiến thẩm định',
          ctaRoute: canEditRevision ? '/project/edit' : '/project/status',
          ctaIcon: canEditRevision ? 'edit_note' : 'visibility',
          ...(canEditRevision ? { secondaryText: 'Xem tiến trình thẩm định', secondaryRoute: '/project/status' } : {}),
        }
      case 'PROJECT_REJECTED':
        return {
          badge: 'Kết quả thẩm định',
          badgeClass: 'bg-status-error-bg text-status-error-text border-status-error-border',
          title: 'Đề cương chưa được Bộ môn chấp thuận',
          desc: 'Xem kết quả và toàn bộ lịch sử thẩm định của đề cương. Bạn có thể theo dõi nhận xét tại đây.',
          icon: 'assignment_late',
          iconBg: 'bg-danger-strong text-white',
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
            badge: 'Giai đoạn 4: Thiếu Mentor chuyên ngành',
            badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
            title: `Đã có GVHD chính · Còn thiếu Mentor chuyên ngành (${missingNames})`,
            desc: `Đồ án liên ngành đã có GVHD chính (${activeSupervisor.supervisorName}) kiêm nhiệm chuyên ngành của thầy/cô. Nhóm chỉ cần xác nhận thêm Mentor chuyên ngành cho ${missingNames} trước khi hoàn tất kích hoạt.`,
            icon: 'school',
            iconBg: 'bg-warning-strong text-white',
            ctaText: 'Mời Mentor chuyên ngành',
            ctaRoute: '/project/supervisor',
            ctaIcon: 'person_search',
            ...(env.workingAgreementEnabled ? { secondaryText: 'Xem Cam kết nhóm', secondaryRoute: '/project/agreement' } : {}),
          }
        }
        if (activeSupervisor) {
          return {
            badge: 'Giai đoạn 4: Chờ ký Cam kết nhóm',
            badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
            title: 'Đề cương & GVHD đã xác nhận! Hãy hoàn tất Cam kết nhóm',
            desc: `GVHD ${activeSupervisor.supervisorName} đã xác nhận hướng dẫn nhóm ${teamDisplayName}. Tất cả thành viên cần ký Cam kết nhóm để đồ án tự động kích hoạt sang Đang thực hiện.`,
            icon: 'handshake',
            iconBg: 'bg-warning-strong text-white',
            ctaText: env.workingAgreementEnabled ? 'Mở Cam kết nhóm' : 'Xem GVHD & Mentor',
            ctaRoute: env.workingAgreementEnabled ? '/project/agreement' : '/project/supervisor',
            ctaIcon: 'edit_note',
            ...(env.workingAgreementEnabled ? { secondaryText: 'Xem GVHD & Mentor', secondaryRoute: '/project/supervisor' } : {}),
          }
        }
        return {
          badge: 'Giai đoạn 4: Chờ chốt GVHD / Mentor',
          badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-border',
          title: 'Đề cương đã được duyệt! Hãy chọn Giảng viên Hướng dẫn',
          desc: `Đề tài của nhóm ${teamDisplayName} đã thông qua vòng thẩm định của Bộ môn. Bước tiếp theo là gửi yêu cầu tới giảng viên có chuyên môn phù hợp.`,
          icon: 'school',
          iconBg: 'bg-primary text-white',
          ctaText: 'Chọn giảng viên hướng dẫn',
          ctaRoute: '/project/supervisor',
          ctaIcon: 'person_search',
        }
      }
      case 'FINAL_SUBMISSION':
        return {
          badge: 'Giai đoạn Bàn giao cuối kỳ',
          badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-border',
          title: `Đồ án: ${project?.title ?? 'Đang cập nhật thông tin'}`,
          desc: `GVHD: ${activeSupervisor?.supervisorName ?? 'Chưa phân công'} • Học kỳ: ${semester?.name ?? 'Chưa xác định'} • Thành viên: ${team?.members.length ?? 0} bạn • Nhóm: ${team?.code || teamDisplayName}`,
          icon: 'inventory_2',
          iconBg: 'bg-warning-strong text-white',
          ctaText: 'Mở bàn giao cuối kỳ',
          ctaRoute: '/project/final-submission',
          ctaIcon: 'upload_file',
          secondaryText: 'Kết quả — FAP',
          secondaryRoute: '/project/result',
        }
      case 'COMPLETED':
        return {
          badge: 'Đã hoàn thành đồ án',
          badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-border',
          title: `Đồ án: ${project?.title ?? 'Đang cập nhật thông tin'}`,
          desc: `GVHD: ${activeSupervisor?.supervisorName ?? 'Chưa phân công'} • Học kỳ: ${semester?.name ?? 'Chưa xác định'} • Nhóm: ${team?.code || teamDisplayName}`,
          icon: 'workspace_premium',
          iconBg: 'bg-primary text-white',
          ctaText: 'Xem kết quả đồ án',
          ctaRoute: '/project/result',
          ctaIcon: 'grading',
          secondaryText: 'Hồ sơ đồ án',
          secondaryRoute: '/projects/lifecycle',
        }
      case 'ACTIVE':
      default:
        return {
          badge: 'Giai đoạn Thực hiện: Đang hoạt động',
          badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-border',
          title: `Đồ án: ${project?.title ?? 'Đang cập nhật thông tin'}`,
          desc: `GVHD: ${activeSupervisor?.supervisorName ?? 'Chưa phân công'} • Học kỳ: ${semester?.name ?? 'Chưa xác định'} • Thành viên: ${team?.members.length ?? 0} bạn • Nhóm: ${team?.code || teamDisplayName}`,
          icon: 'rocket_launch',
          iconBg: 'bg-primary text-white',
          ctaText: 'Xem mốc và công việc',
          ctaRoute: '/project/milestones',
          ctaIcon: 'view_kanban',
          secondaryText: 'Lịch thực hiện',
          secondaryRoute: '/project/gantt',
        }
    }
  }

  const config = getJourneyConfig()

  return (
    <section className="flex flex-col justify-between gap-6 workspace-surface p-6 md:flex-row md:items-center">
      <div className="flex items-start gap-4 min-w-0 max-w-3xl">
        <div className={`w-12 h-12 rounded-2xl ${config.iconBg} flex items-center justify-center font-bold text-xl shrink-0 shadow-sm mt-0.5`}>
          <span className="material-symbols-outlined text-[26px]">{config.icon}</span>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${config.badgeClass}`}>
              {config.badge}
            </span>
            <span className="text-xs text-ink-muted font-mono">
              SV: {profile?.fullName ?? 'Sinh viên'}{profile?.studentCode ? ` (${profile.studentCode})` : ''}
            </span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">{config.title}</h2>
          <p className="text-xs text-ink-muted leading-relaxed">{config.desc}</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
        {config.secondaryText && config.secondaryRoute && (
          <button
            type="button"
            onClick={() => navigate(config.secondaryRoute!)}
            className="rounded-lg border border-hairline bg-card px-4 py-2.5 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/30 hover:bg-primary-subtle"
          >
            {config.secondaryText}
          </button>
        )}
        <button
          type="button"
          onClick={() => error ? void refreshAll() : navigate(config.ctaRoute)}
          className="flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-primary-hover"
        >
          <span className="material-symbols-outlined text-[18px]">{config.ctaIcon}</span>
          {config.ctaText}
        </button>
      </div>
    </section>
  )
}

