import { Link, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { env } from '../../../app/config/env'
import { useStudentJourney } from '../../../app/context'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { isActionAllowed } from '../../../types/backend'
import { humanizeDisciplineTag, splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'
import { getActivePrimaryAssignment } from '../../projects/utils/project-resolution.utils'
import './student-home-v4.css'

type HeroTone = 'success' | 'warning' | 'danger' | 'neutral'

export interface HeroKpiMetrics {
  taskProgress: number | null
  academicProgress: number | null
  currentGateCode?: string | null
  isCurrentGatePassed?: boolean
  acceptedRequirements: number
  totalRequirements: number
}

export interface Journey15WeekStep {
  label: string
  weeks: string
  detail: string
  route: string
}

export interface StudentJourneyHeroProps {
  kpiMetrics?: HeroKpiMetrics | null
  needsEdunextReceipt?: boolean
  canUpdateEdunextReceipt?: boolean
  journeySteps?: readonly Journey15WeekStep[]
  journeyStepIndex?: number
  showJourneyTrack?: boolean
}

interface JourneyHeaderConfig {
  badge: string
  tone: HeroTone
  title: string
  titleTooltip?: string
  subtitle: string
  ctaText: string
  ctaRoute: string
  ctaIcon: string
  secondaryText?: string
  secondaryRoute?: string
  secondaryIcon?: string
}

export function StudentJourneyHero({
  kpiMetrics = null,
  needsEdunextReceipt = false,
  canUpdateEdunextReceipt,
  journeySteps,
  journeyStepIndex = 0,
  showJourneyTrack = false,
}: StudentJourneyHeroProps = {}) {
  const navigate = useNavigate()
  const prefersReducedMotion = useReducedMotion()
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
  const effectiveCanUpdateEdunext = canUpdateEdunextReceipt !== undefined ? canUpdateEdunextReceipt : isLeader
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

  const splitTitle = splitProjectDisplayTitle(project?.title)
  const hasRealProjectTitle = Boolean(project?.title?.trim())

  const projectSubtitleFallback = [
    semester?.name,
    team ? `${team.members.length} thành viên` : null,
    activeSupervisor?.supervisorName ? `GVHD: ${activeSupervisor.supervisorName}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const conciseProjectSubtitle =
    splitTitle.subtitle
    || project?.description?.trim()
    || project?.objectives?.trim()
    || projectSubtitleFallback

  const getJourneyConfig = (): JourneyHeaderConfig => {
    if (error) {
      return {
        badge: 'Chưa đồng bộ dữ liệu',
        tone: 'danger',
        title: 'Không thể tải trạng thái đồ án',
        subtitle: error,
        ctaText: 'Thử tải lại',
        ctaRoute: '/project/home',
        ctaIcon: 'refresh',
      }
    }
    if (!team && isProfileUnverified) {
      return {
        badge: 'Chờ xác minh hồ sơ học vụ',
        tone: 'warning',
        title: 'Hồ sơ học vụ đang chờ Khoa / Bộ môn xác minh',
        subtitle: 'Cần Cán bộ Bộ môn xác minh hồ sơ trước khi tạo hoặc tham gia nhóm đồ án.',
        ctaText: 'Xem hồ sơ cá nhân',
        ctaRoute: '/profile',
        ctaIcon: 'arrow_forward',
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
          subtitle: periodWindowState === 'open' && period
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
          subtitle: `${team?.members.length ?? 0}/${maxTeamSize} SV · Yêu cầu ${minTeamSize}–${maxTeamSize} SV (${projectModeLabel})`,
          ctaText: 'Kiểm tra điều kiện nhóm',
          ctaRoute: '/team',
          ctaIcon: 'arrow_forward',
        }
      case 'TEAM_ELIGIBLE':
        return {
          badge: 'Sẵn sàng đăng ký đề cương',
          tone: 'success',
          title: 'Nhóm đã đủ điều kiện đăng ký đề cương',
          subtitle: `Nhóm ${teamDisplayName} · Đạt chuẩn nhân sự ${projectModeLabel}`,
          ctaText: 'Đăng ký đề cương',
          ctaRoute: '/project/register',
          ctaIcon: 'arrow_forward',
          secondaryText: 'Xem đề tài tham khảo',
          secondaryRoute: '/topics',
          secondaryIcon: 'menu_book',
        }
      case 'PROJECT_PENDING':
        return {
          badge: 'Khoa đang thẩm định',
          tone: 'warning',
          title: hasRealProjectTitle ? splitTitle.shortTitle : 'Đề cương đang được khoa xét duyệt',
          titleTooltip: hasRealProjectTitle ? splitTitle.fullTitle : undefined,
          subtitle: splitTitle.subtitle
            ? `${splitTitle.subtitle} · Chờ Bộ môn thẩm định`
            : `Nhóm ${team?.code || teamDisplayName} · Chờ Bộ môn thẩm định`,
          ctaText: 'Xem tiến trình thẩm định',
          ctaRoute: '/project/status',
          ctaIcon: 'arrow_forward',
        }
      case 'REVISION_REQUIRED':
        return {
          badge: 'Cần chỉnh sửa đề cương',
          tone: 'danger',
          title: hasRealProjectTitle ? splitTitle.shortTitle : 'Bộ môn yêu cầu chỉnh sửa đề cương',
          titleTooltip: hasRealProjectTitle ? splitTitle.fullTitle : undefined,
          subtitle: canEditRevision
            ? 'Đã có phản hồi thẩm định · Cập nhật và nộp lại trước hạn.'
            : 'Đã có phản hồi thẩm định · Phối hợp cùng Trưởng nhóm cập nhật.',
          ctaText: canEditRevision ? 'Chỉnh sửa & Nộp lại ngay' : 'Xem ý kiến thẩm định',
          ctaRoute: canEditRevision ? '/project/edit' : '/project/status',
          ctaIcon: 'arrow_forward',
          ...(canEditRevision
            ? { secondaryText: 'Xem tiến trình thẩm định', secondaryRoute: '/project/status', secondaryIcon: 'visibility' }
            : {}),
        }
      case 'PROJECT_REJECTED':
        return {
          badge: 'Kết quả thẩm định',
          tone: 'danger',
          title: 'Đề cương chưa được Bộ môn chấp thuận',
          subtitle: 'Xem kết quả và nhận xét từ Hội đồng thẩm định.',
          ctaText: 'Xem kết quả thẩm định',
          ctaRoute: '/project/status',
          ctaIcon: 'arrow_forward',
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
            title: hasRealProjectTitle ? splitTitle.shortTitle : `Cần mời Mentor (${missingNames})`,
            titleTooltip: hasRealProjectTitle ? splitTitle.fullTitle : undefined,
            subtitle: `GVHD: ${activeSupervisor.supervisorName} · Thiếu Mentor: ${missingNames}`,
            ctaText: 'Mời Mentor chuyên ngành',
            ctaRoute: '/project/supervisor',
            ctaIcon: 'arrow_forward',
            ...(env.workingAgreementEnabled
              ? { secondaryText: 'Xem Cam kết nhóm', secondaryRoute: '/project/agreement', secondaryIcon: 'handshake' }
              : {}),
          }
        }
        if (activeSupervisor) {
          return {
            badge: 'Chờ ký Cam kết nhóm',
            tone: 'warning',
            title: hasRealProjectTitle ? splitTitle.shortTitle : 'Hoàn tất Cam kết nhóm để kích hoạt đồ án',
            titleTooltip: hasRealProjectTitle ? splitTitle.fullTitle : undefined,
            subtitle: `GVHD: ${activeSupervisor.supervisorName} · Nhóm ${teamDisplayName}`,
            ctaText: env.workingAgreementEnabled ? 'Mở Cam kết nhóm' : 'Xem GVHD & Mentor',
            ctaRoute: env.workingAgreementEnabled ? '/project/agreement' : '/project/supervisor',
            ctaIcon: 'arrow_forward',
            ...(env.workingAgreementEnabled
              ? { secondaryText: 'Xem GVHD & Mentor', secondaryRoute: '/project/supervisor', secondaryIcon: 'school' }
              : {}),
          }
        }
        return {
          badge: 'Chờ chốt GVHD / Mentor',
          tone: 'success',
          title: hasRealProjectTitle ? splitTitle.shortTitle : 'Đề cương đã duyệt — Chọn GVHD',
          titleTooltip: hasRealProjectTitle ? splitTitle.fullTitle : undefined,
          subtitle: `Nhóm ${teamDisplayName} · Gửi lời mời giảng viên hướng dẫn`,
          ctaText: 'Chọn giảng viên hướng dẫn',
          ctaRoute: '/project/supervisor',
          ctaIcon: 'arrow_forward',
        }
      }
      case 'FINAL_SUBMISSION':
        return {
          badge: 'Giai đoạn Bàn giao cuối kỳ',
          tone: 'warning',
          title: splitTitle.shortTitle,
          titleTooltip: splitTitle.fullTitle,
          subtitle: conciseProjectSubtitle || 'Hoàn tất hồ sơ bàn giao và biên nhận nộp bài cuối kỳ.',
          ctaText: 'Mở bàn giao cuối kỳ',
          ctaRoute: '/project/final-submission',
          ctaIcon: 'arrow_forward',
        }
      case 'COMPLETED':
        return {
          badge: 'Đã hoàn thành đồ án',
          tone: 'success',
          title: splitTitle.shortTitle,
          titleTooltip: splitTitle.fullTitle,
          subtitle: conciseProjectSubtitle || 'Đồ án đã hoàn tất và sẵn sàng xem kết quả công bố.',
          ctaText: 'Xem kết quả đồ án',
          ctaRoute: '/project/result',
          ctaIcon: 'arrow_forward',
        }
      case 'ACTIVE':
      default:
        return {
          badge: 'Đang thực hiện',
          tone: 'success',
          title: splitTitle.shortTitle,
          titleTooltip: splitTitle.fullTitle,
          subtitle: conciseProjectSubtitle || 'Theo dõi tiến độ thực hiện và các chặng đánh giá của đồ án.',
          ctaText: 'Xem mốc và công việc',
          ctaRoute: '/project/milestones',
          ctaIcon: 'arrow_forward',
        }
    }
  }

  const config = getJourneyConfig()
  const majors = project?.majors ?? []
  const isExecutionStage = journeyState === 'ACTIVE' || journeyState === 'FINAL_SUBMISSION' || journeyState === 'COMPLETED'
  const chipToneClass = config.tone !== 'neutral' ? `sh-meta-chip--${config.tone}` : ''
  const dotToneClass = config.tone !== 'neutral' ? `sh-status-dot--${config.tone}` : ''

  // Compact single major tag (e.g. "CNTT · Marketing") — zero pill crowd in the hero header.
  const compactMajorTag = (() => {
    if (majors.length === 0) return null
    const names = majors
      .map((m) => humanizeDisciplineTag(m.majorCode?.trim() || m.majorName?.trim()))
      .filter(Boolean)
    const unique = [...new Set(names)]
    return unique.length > 0 ? unique.join(' · ') : null
  })()

  const majorTooltip = (() => {
    if (majors.length === 0) return undefined
    const fullNames = majors.map((m) => m.majorName?.trim() || m.majorCode?.trim()).filter(Boolean)
    const parts = [
      fullNames.length > 1 ? `Liên ngành: ${fullNames.join(' & ')}` : fullNames[0],
      activeSupervisor?.supervisorName ? `GVHD: ${activeSupervisor.supervisorName}` : null,
    ].filter(Boolean)
    return parts.join(' · ') || undefined
  })()

  // Only team leaders get the primary EduNext receipt update CTA; non-leader members get view/coordination CTA.
  const showEdunextActionStrip = Boolean(needsEdunextReceipt && !error)
  const showLeaderEdunextCta = Boolean(showEdunextActionStrip && effectiveCanUpdateEdunext)
  const primaryCtaText = showLeaderEdunextCta
    ? 'Cập nhật biên nhận EduNext'
    : showEdunextActionStrip
      ? 'Xem trạng thái bàn giao'
      : config.ctaText
  const primaryCtaRoute = showEdunextActionStrip ? '/project/final-handover' : config.ctaRoute
  const primaryCtaIcon = error ? 'refresh' : 'arrow_forward'

  const showKpis = Boolean(!error && kpiMetrics && isExecutionStage)
  const currentGate = kpiMetrics?.currentGateCode?.trim()
  const isGatePassed = Boolean(kpiMetrics?.isCurrentGatePassed)
  const academicKpiLabel = isGatePassed && currentGate
    ? `Đạt Chặng ${currentGate}`
    : currentGate
      ? `Tiến độ (${currentGate})`
      : 'Học vụ'
  const showHeroSubtitle = Boolean(config.subtitle && (!isExecutionStage || error || !hasRealProjectTitle))

  const hasJourneySteps = Boolean(showJourneyTrack && !error && journeySteps && journeySteps.length > 0)
  const activeStep = hasJourneySteps
    ? journeySteps![Math.min(Math.max(0, journeyStepIndex), journeySteps!.length - 1)]
    : null

  return (
    <motion.header
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="ui-command-hero sh-command-hero"
      aria-label="Thông tin định danh đồ án"
    >
      <div className="sh-command-hero__top">
        <div className="sh-command-hero__identity">
          <h1 className="sh-command-hero__title" title={config.titleTooltip ?? config.title}>
            {config.title}
          </h1>

          <div className="sh-command-hero__meta">
            <span className={`sh-meta-chip ${chipToneClass}`}>
              <span className={`sh-status-dot ${dotToneClass}`} aria-hidden="true" />
              <span>{config.badge}</span>
            </span>
            {compactMajorTag && (
              <span className="sh-major-tag" title={majorTooltip}>
                {compactMajorTag}
              </span>
            )}
          </div>

          {showHeroSubtitle && (
            <p className="sh-command-hero__subtitle" title={config.subtitle}>
              {config.subtitle}
            </p>
          )}
        </div>

        <div className="sh-command-hero__right">
          {showKpis && kpiMetrics && (
            <div className="sh-command-kpis" role="list" aria-label="Chỉ số tiến độ đồ án">
              <div className="sh-command-kpi" role="listitem">
                <span className="sh-command-kpi__value">
                  {kpiMetrics.taskProgress != null ? `${Math.round(kpiMetrics.taskProgress)}%` : '—'}
                </span>
                <span className="sh-command-kpi__label">Tiến độ</span>
              </div>

              <div className="sh-command-kpi" role="listitem">
                <span
                  className={`sh-command-kpi__value ${
                    isGatePassed || (kpiMetrics.academicProgress != null && kpiMetrics.academicProgress >= 100)
                      ? 'sh-command-kpi__value--success'
                      : ''
                  }`}
                >
                  {kpiMetrics.academicProgress != null ? `${Math.round(kpiMetrics.academicProgress)}%` : '—'}
                </span>
                <span className="sh-command-kpi__label">{academicKpiLabel}</span>
              </div>

              <div className="sh-command-kpi" role="listitem">
                <span className="sh-command-kpi__value">
                  {kpiMetrics.totalRequirements > 0
                    ? `${kpiMetrics.acceptedRequirements}/${kpiMetrics.totalRequirements}`
                    : '—'}
                </span>
                <span className="sh-command-kpi__label">Minh chứng</span>
              </div>
            </div>
          )}

          {!showEdunextActionStrip && (
            <div className="sh-command-hero__actions">
              {!isExecutionStage && config.secondaryText && config.secondaryRoute && (
                <IconActionButton
                  bordered
                  icon={config.secondaryIcon ?? 'visibility'}
                  label={config.secondaryText}
                  onClick={() => navigate(config.secondaryRoute!)}
                />
              )}

              <button
                type="button"
                onClick={() => (error ? void refreshAll() : navigate(primaryCtaRoute))}
                className="sh-primary-cta"
              >
                <span>{primaryCtaText}</span>
                <span className="material-symbols-outlined" aria-hidden="true">{primaryCtaIcon}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {hasJourneySteps && journeySteps && activeStep && (
        <nav className="sh-command-hero__journey" aria-labelledby="journey-15w-heading">
          <h2 id="journey-15w-heading" className="sr-only">
            Hành trình đồ án 15 tuần
          </h2>
          <span className="sr-only">Đang ở: {activeStep.label}</span>

          <ol className="sh-journey-track" aria-label="Sáu chặng hành trình đồ án 15 tuần">
            {journeySteps.map((step, index) => {
              const done = index < journeyStepIndex
              const active = index === journeyStepIndex
              const state = done ? 'done' : active ? 'current' : 'upcoming'
              return (
                <li key={step.label} className="sh-journey-step" data-state={state}>
                  <Link
                    to={step.route}
                    title={`${step.weeks} ${step.label} — ${step.detail}`}
                    aria-current={active ? 'step' : undefined}
                    className="sh-journey-step__link"
                  >
                    <span className="sh-journey-step__bar" aria-hidden="true" />
                    <span className="sh-journey-step__body">
                      <span className="sh-journey-step__row">
                        <span className="sh-journey-step__indicator" aria-hidden="true">
                          {done ? (
                            <span className="material-symbols-outlined sh-journey-step__check">
                              check_circle
                            </span>
                          ) : (
                            <span className="sh-journey-step__dot" />
                          )}
                        </span>
                        <span className="sh-journey-step__label">{step.label}</span>
                      </span>
                      <span className="sh-journey-step__weeks">{step.weeks}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ol>
        </nav>
      )}

      {showEdunextActionStrip && (
        <div className="sh-command-hero__action-strip" role="region" aria-label="Bước chốt điều kiện bảo vệ">
          <div className="sh-hero-strip__copy">
            <span className="sh-hero-strip__icon" aria-hidden="true">
              <span className="material-symbols-outlined">assignment_turned_in</span>
            </span>
            <p className="sh-hero-strip__text">
              <strong className="sh-hero-strip__lead">Chưa cập nhật biên nhận EduNext:</strong>{' '}
              <span>
                {showLeaderEdunextCta
                  ? 'Ghi nhận mã biên nhận nộp bài trên cổng EduNext'
                  : 'Nhắc Trưởng nhóm cập nhật mã biên nhận EduNext'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate(primaryCtaRoute)}
            className="sh-primary-cta sh-primary-cta--compact"
          >
            <span>{primaryCtaText}</span>
            <span className="material-symbols-outlined" aria-hidden="true">{primaryCtaIcon}</span>
          </button>
        </div>
      )}
    </motion.header>
  )
}
