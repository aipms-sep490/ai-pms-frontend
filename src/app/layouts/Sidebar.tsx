import { TOUR_ANCHOR } from '../../features/onboarding/tour-anchors'
import { useContext, useEffect, useRef, useCallback, useMemo, useState, type RefObject } from 'react'
import { Link, matchPath, useLocation, useNavigate } from 'react-router-dom'
import { getWorkspaceNavigation, type WorkspaceRouteMeta } from '../router/workspace-route-registry'
import { StudentJourneyContext } from '../context'
import { useAcademicWorkflow } from '../context/useAcademicWorkflow'
import { useWorkspaceAccess } from '../context/workspace-access'
import { useAuthSession } from '../../features/auth/context/useAuthSession'
import { getWorkspaceRole } from '../../features/auth/utils/role-access'
import { markExplicitLogout } from '../../features/auth/utils/intended-destination'
import {
  getDepartmentUrgentActions,
  getStudentNextActions,
  getSupervisorTriageQueue,
  type ActionAggregatorItem,
} from '../../features/calendar/action-aggregators-api'
import { useNotificationLive } from '../../features/notifications/NotificationLiveContext'
import '../../components/ui/page-loading.css'
import { BrandLogo } from '../../components/ui/BrandLogo'
import { getInitials } from '../../components/ui/initials'
import { SelfAvatarImage } from '../../features/auth/components/SelfAvatarImage'
import { InstantTooltip } from '../../components/ui/InstantTooltip'
import { splitProjectDisplayTitle } from '../../utils/projectDisplayTitle'

interface SidebarProps {
  isOpen: boolean
  onClose: () => void
  isCollapsed?: boolean
  onToggleCollapse?: () => void
  triggerRef?: RefObject<HTMLButtonElement | null>
}

function isWorkspaceSubrouteActive(itemPath: string, pathname: string, search: string): boolean {
  if (itemPath === '/project/profile-team') {
    return pathname === '/projects/lifecycle' || pathname === '/team' || pathname === '/team/create' || pathname === '/project/agreement'
  }
  if (itemPath === '/project/tasks') return pathname.startsWith('/project/tasks/')
  if (itemPath === '/project/milestones') return pathname.startsWith('/project/milestones/') || pathname === '/project/gantt'
  if (itemPath === '/project/meetings') return pathname.startsWith('/project/meetings/')
  if (itemPath === '/project/reports') return pathname.startsWith('/project/reports/')
  if (itemPath === '/project/rubrics') return pathname === '/project/templates'
  if (itemPath === '/project/final-handover') return pathname === '/project/result' || pathname === '/project/final-submission'
  if (itemPath === '/lecturer/projects') {
    return pathname.startsWith('/supervisor/projects/')
      || pathname.startsWith('/mentor/projects/')
      || pathname === '/mentor/workspace'
  }
  if (itemPath === '/lecturer/topics') return pathname.startsWith('/lecturer/topics/')
  if (itemPath === '/profile?tab=lecturer') {
    if (pathname === '/supervisor/profile') return true
    if (pathname === '/profile') return new URLSearchParams(search).get('tab') === 'lecturer'
    return false
  }
  if (itemPath === '/department/control-tower') {
    return pathname === '/department/portfolio' || /^\/department\/projects\/(?!review|archived|progress-matrix)/.test(pathname)
  }
  if (itemPath === '/department/projects/review') return pathname.startsWith('/department/projects/review/')
  if (itemPath === '/department/topics') return pathname.startsWith('/department/topics/')
  if (itemPath === '/department/supervisors') return pathname.startsWith('/department/supervisors/')
  if (itemPath === '/department/students') {
    return /^\/department\/students\/\d+/.test(pathname)
      || pathname === '/department/student-operations'
      || pathname === '/department/student-qualifications'
      || pathname === '/academic/profile-verifications'
  }
  if (itemPath === '/department/academic-setup') {
    return pathname === '/academic'
      || pathname === '/academic/governance'
      || pathname === '/academic/rubrics'
      || pathname === '/academic/knowledge'
      || pathname === '/academic/review-gates'
      || pathname === '/department/documents'
      || pathname === '/department/milestone-templates'
      || pathname === '/department/pre-semester-setup'
      || pathname === '/department/blueprints'
  }
  if (itemPath === '/admin/users') return pathname.startsWith('/admin/access/users')
  return false
}

function isRouteItemActive(itemPath: string, pathname: string, search: string): boolean {
  if (isWorkspaceSubrouteActive(itemPath, pathname, search)) return true
  const queryIndex = itemPath.indexOf('?')
  if (queryIndex >= 0) {
    const basePath = itemPath.slice(0, queryIndex)
    const expectedParams = new URLSearchParams(itemPath.slice(queryIndex + 1))
    if (!matchPath({ path: basePath, end: true }, pathname)) return false
    const actualParams = new URLSearchParams(search)
    for (const [k, v] of expectedParams.entries()) {
      if (actualParams.get(k) !== v) return false
    }
    return true
  }
  return Boolean(matchPath({ path: itemPath, end: itemPath === '/academic' }, pathname))
}

const SECTION_ORDER = ['student', 'lecturer', 'administration', 'governance', 'account'] as const

const SECTION_LABELS: Record<string, string> = {
  student: 'Đồ án của nhóm',
  lecturer: 'Hướng dẫn & Phản biện',
  governance: 'Quản lý học vụ',
  administration: 'Quản trị nền tảng',
  account: 'Tài khoản & Tiện ích',
}

function countMatchingActions(
  items: readonly ActionAggregatorItem[],
  predicate: (item: ActionAggregatorItem) => boolean,
): number {
  let count = 0
  for (const item of items) {
    if (predicate(item)) count += 1
  }
  return count
}

export function Sidebar({ isOpen, onClose, isCollapsed = false, onToggleCollapse, triggerRef }: SidebarProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const asideRef = useRef<HTMLElement | null>(null)
  const journey = useContext(StudentJourneyContext)
  const { academic } = useAcademicWorkflow()
  const access = useWorkspaceAccess()
  const { logout, session } = useAuthSession()
  const notificationLive = useNotificationLive()
  const [liveBadgeCounts, setLiveBadgeCounts] = useState<Record<string, number>>({})
  const role = getWorkspaceRole(session?.user)
  const { profile, semester, team, project } = journey ?? {}
  const pendingStudent = role === 'student' && access.contextStatus === 'loading'
  const unavailableStudent = role === 'student' && access.contextStatus === 'unavailable'
  const userId = session?.user?.id ?? 0
  const hasToken = Boolean(session?.accessToken)
  const activeDeptId = academic?.departments[0]?.id ?? access.departmentIds[0] ?? null
  const activeProjectId = project?.id ?? access.projectId ?? null
  const notificationSyncVersion = notificationLive?.syncVersion ?? 0

  useEffect(() => {
    if (!hasToken || !userId || access.contextStatus !== 'ready') {
      setLiveBadgeCounts({})
      return
    }
    const controller = new AbortController()
    let active = true

    const loadCounters = async () => {
      try {
        if (role === 'lecturer') {
          const queue = await getSupervisorTriageQueue(controller.signal)
          if (!active || controller.signal.aborted) return
          const items = queue?.items ?? []
          const totalInbox = queue?.totalCount ?? items.length
          const stageReviewCount = countMatchingActions(
            items,
            (item) =>
              item.kind === 'GATE_REVIEW_ASSIGNMENT'
              || item.kind === 'REVIEWER_ASSIGNMENT'
              || item.kind === 'REVIEW_GATE'
              || Boolean(item.deepLink && /\/stage-reviews|\/review-gates|\/gate-assignments/i.test(item.deepLink)),
          )
          setLiveBadgeCounts({
            'lecturer-inbox': totalInbox,
            'lecturer-stage-reviews': stageReviewCount,
          })
          return
        }

        if (role === 'student' && activeProjectId) {
          const nextActions = await getStudentNextActions(controller.signal)
          if (!active || controller.signal.aborted) return
          const items = nextActions?.items ?? []
          const reportsCount = countMatchingActions(
            items,
            (item) =>
              item.kind === 'PROGRESS_REPORT'
              || item.kind === 'PROGRESS_REVIEW'
              || Boolean(item.deepLink && /\/reports(?:\/|$)/i.test(item.deepLink)),
          )
          const peerCount = countMatchingActions(
            items,
            (item) =>
              /PEER|VOTING/i.test(item.kind)
              || Boolean(item.deepLink && /\/peer-contribution|\/peer-evaluation/i.test(item.deepLink)),
          )
          setLiveBadgeCounts({
            'student-reports': reportsCount,
            'student-peer-contribution': peerCount,
          })
          return
        }

        if (role === 'department' && activeDeptId) {
          const urgent = await getDepartmentUrgentActions(activeDeptId, controller.signal)
          if (!active || controller.signal.aborted) return
          const items = urgent?.items ?? []
          const proposalReviewCount = countMatchingActions(
            items,
            (item) =>
              /PROPOSAL|PROJECT_REVIEW|APPROVAL/i.test(item.kind)
              || Boolean(item.deepLink && /\/department\/projects\/review/i.test(item.deepLink)),
          )
          setLiveBadgeCounts({
            'governance-review': proposalReviewCount,
          })
          return
        }

        setLiveBadgeCounts({})
      } catch {
        // Silent graceful fallback when action aggregator endpoint is unavailable
        if (active && !controller.signal.aborted) setLiveBadgeCounts({})
      }
    }

    void loadCounters()
    return () => {
      active = false
      controller.abort()
    }
  }, [hasToken, userId, role, access.contextStatus, activeProjectId, activeDeptId, notificationSyncVersion])

  const roleLabel = role === 'student'
    ? team?.code?.trim() || team?.name?.trim() || (unavailableStudent ? 'Chưa tải ngữ cảnh' : 'Chưa có nhóm')
    : role === 'lecturer'
      ? 'Giảng viên'
      : role === 'department'
        ? 'Khoa / Bộ môn'
        : role === 'admin'
          ? 'Quản trị hệ thống'
          : 'Tài khoản'

  const brandSubtitle = role === 'student'
    ? semester?.name || academic?.selectedSemester?.name || 'Học kỳ hiện tại'
    : academic?.selectedSemester?.name || roleLabel

  const workspaceCode = role === 'student'
    ? project?.code?.trim() || academic?.selectedSemester?.code || 'SEP490'
    : academic?.selectedSemester?.code || academic?.organization?.code || 'AIPMS'

  const badgeScopeLabel = role === 'student'
    ? roleLabel
    : academic?.departments[0]?.code
      ? `${roleLabel} · ${academic.departments[0].code}`
      : roleLabel

  const hasReadyContext = role === 'student' ? Boolean(team) : Boolean(academic?.selectedSemester || session)
  const profileName = profile?.fullName?.trim() || session?.user.fullName || 'Tài khoản'
  const profileCode = role === 'student' ? profile?.studentCode || 'Sinh viên' : session?.user.email || 'Tài khoản'
  const profileInitials = getInitials(profileName, 'TK')
  const projectSplit = splitProjectDisplayTitle(project?.title, 'AI-PMS Studio')
  const workspacePrimaryName = role === 'student'
    ? (project?.title ? projectSplit.shortTitle : 'AI-PMS Studio')
    : role === 'lecturer'
      ? 'Không gian Giảng viên'
      : role === 'department'
        ? 'Cổng Học vụ Khoa'
        : role === 'admin'
          ? 'Quản trị Nền tảng'
          : 'AI-PMS Studio'
  const studioMembers = role === 'student' && !pendingStudent ? (team?.members ?? []) : []
  const studioVisibleMembers = studioMembers.slice(0, 5)
  const studioOverflowCount = Math.max(0, studioMembers.length - 5)
  const studioAvatarTones = ['', 'ui-avatar-dot--emerald', 'ui-avatar-dot--mkt', 'ui-avatar-dot--amber', 'ui-avatar-dot--slate'] as const

  const navigationItems = useMemo(
    () =>
      [...getWorkspaceNavigation(access)].sort(
        (a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section),
      ),
    [access],
  )

  // Open flat groups for Student (4 groups), Lecturer (2 groups), Department Staff (3 groups)
  const navigationGroups = useMemo(() => {
    const groupedSection = role === 'student'
      ? 'student'
      : role === 'lecturer'
        ? 'lecturer'
        : role === 'department'
          ? 'governance'
          : null
    const groupedItems = navigationItems.filter((item) => item.group && item.section === groupedSection)
    if (groupedItems.length === 0) return null
    const groupsMap = new Map<string, { group: string; order: number; items: WorkspaceRouteMeta[] }>()
    for (const item of groupedItems) {
      if (!item.group) continue
      const existing = groupsMap.get(item.group)
      if (existing) {
        existing.items.push(item)
      } else {
        groupsMap.set(item.group, {
          group: item.group,
          order: item.groupOrder ?? 99,
          items: [item],
        })
      }
    }
    return Array.from(groupsMap.values()).sort((a, b) => a.order - b.order)
  }, [navigationItems, role])

  const groupedIds = useMemo(
    () => new Set(navigationGroups?.flatMap(({ items }) => items.map((item) => item.id))),
    [navigationGroups],
  )
  const remainingItems = useMemo(
    () => navigationItems.filter((item) => !groupedIds.has(item.id)),
    [navigationItems, groupedIds],
  )

  const handleClose = useCallback(() => {
    onClose()
    triggerRef?.current?.focus()
  }, [onClose, triggerRef])

  const handleLogout = useCallback(async () => {
    if (window.innerWidth < 1024) handleClose()
    markExplicitLogout()
    try {
      await logout()
    } finally {
      navigate('/login', { replace: true, state: { loggedOut: true } })
    }
  }, [handleClose, logout, navigate])

  useEffect(() => {
    if (!isOpen) return
    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = originalOverflow
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const focusTimer = setTimeout(() => {
      const focusable = asideRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      focusable?.[0]?.focus()
    }, 50)

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        handleClose()
        return
      }
      if (e.key === 'Tab' && asideRef.current) {
        const focusable = asideRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, handleClose])

  const renderNavLink = (item: WorkspaceRouteMeta, isPrimaryTourAnchor: boolean) => {
    const active = isRouteItemActive(item.path, location.pathname, location.search)
    const liveCount = liveBadgeCounts[item.id] ?? 0
    const tooltipLabel = liveCount > 0 ? `${item.title} (${liveCount} mục cần xử lý)` : item.title
    return (
      <InstantTooltip key={item.id} content={tooltipLabel} side="right" disabled={!isCollapsed}>
      <Link
        to={item.path}
        title={tooltipLabel}
        aria-current={active ? 'page' : undefined}
        data-active={active || undefined}
        data-tour={isPrimaryTourAnchor ? TOUR_ANCHOR.sidebarPrimary : undefined}
        onClick={() => {
          if (window.innerWidth < 1024) handleClose()
        }}
        className={`sidebar-nav-link group relative flex items-center justify-between text-[13px] transition-colors duration-150 motion-reduce:transition-none ${
          active
            ? 'bg-primary-subtle text-primary font-semibold'
            : 'text-ink-soft font-medium hover:text-ink hover:bg-canvas'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`material-symbols-outlined text-[18px] shrink-0 ${active ? 'text-primary' : 'text-ink-muted'}`}
            aria-hidden="true"
          >
            {item.icon}
          </span>
          <span className="sidebar-item-label truncate" title={item.title}>{item.title}</span>
        </div>
        {liveCount > 0 ? (
          <>
            <span
              data-testid={`sidebar-badge-${item.id}`}
              data-badge-count={liveCount}
              className="sidebar-item-badge inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary-subtle px-1.5 font-mono text-xs font-bold text-primary tabular-nums"
              aria-hidden="true"
              title={`${liveCount} mục cần xử lý`}
            >
              {liveCount > 99 ? '99+' : liveCount}
            </span>
            <span
              className="sidebar-item-dot absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-primary"
              aria-hidden="true"
            />
          </>
        ) : item.actionDot ? (
          <>
            <span
              className="sidebar-item-badge h-2 w-2 shrink-0 rounded-full bg-danger-strong"
              aria-hidden="true"
              title="Có mục cần lưu ý"
            />
            <span
              className="sidebar-item-dot absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-danger-strong"
              aria-hidden="true"
            />
          </>
        ) : null}
      </Link>
      </InstantTooltip>
    )
  }

  return (
    <>
      {isOpen && (
        <div
          role="presentation"
          onClick={handleClose}
          className="fixed inset-0 bg-brand-navy/45 z-(--z-index-backdrop) lg:hidden transition-opacity"
        />
      )}

      <aside
        ref={asideRef}
        id="main-sidebar"
        role={isOpen ? 'dialog' : undefined}
        aria-modal={isOpen ? true : undefined}
        aria-label="Thanh điều hướng chính"
        data-tour={TOUR_ANCHOR.sidebar}
        className={`fixed left-0 top-0 bottom-0 w-[256px] max-w-[calc(100vw-48px)] z-(--z-index-drawer) flex flex-col justify-between select-none sidebar-rail ${
          isOpen ? 'drawer-open' : ''
        } ${isCollapsed ? 'is-collapsed' : ''}`}
      >
        <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">
          {/* Original BrandLogo + Sleek Compact Workspace Context Card */}
          <div className="sidebar-header-box px-3.5 pt-3 pb-2.5 border-b border-hairline/80 flex flex-col gap-2.5">
            <div className="sidebar-brand-row">
              <Link
                to={role === 'lecturer' ? '/lecturer/inbox' : role === 'department' ? '/department/control-tower' : role === 'admin' ? '/admin/users' : '/project/home'}
                className="inline-flex items-center min-w-0"
                title="AI-PMS · Hệ thống quản trị đồ án tốt nghiệp"
              >
                <BrandLogo />
              </Link>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Đóng thanh điều hướng"
                className="lg:hidden min-w-[36px] min-h-[36px] rounded-lg text-ink-muted hover:text-ink hover:bg-canvas flex items-center justify-center transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
              </button>
            </div>

            <div className="studio-workspace-card">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex min-w-0 flex-col flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {!pendingStudent && hasReadyContext && (
                      <span
                        className="w-2 h-2 rounded-full bg-academic-emerald shrink-0"
                        title="Đã đồng bộ ngữ cảnh học kỳ"
                      />
                    )}
                    <span
                      className="font-heading text-[13.5px] font-bold tracking-tight text-ink leading-tight truncate"
                      title={projectSplit.fullTitle}
                    >
                      {pendingStudent ? <span className="app-context-skeleton" aria-hidden="true" /> : workspacePrimaryName}
                    </span>
                  </div>
                  <span
                    className="mt-0.5 font-mono text-xs text-ink-muted leading-tight truncate"
                    title={pendingStudent ? undefined : `${workspaceCode} · ${badgeScopeLabel} · ${brandSubtitle}`}
                  >
                    {pendingStudent ? <span className="app-context-skeleton" aria-hidden="true" /> : `${badgeScopeLabel} · ${academic?.selectedSemester?.code || semester?.code || brandSubtitle}`}
                  </span>
                </div>
              </div>

              {studioMembers.length > 0 && (
                <Link
                  to="/project/profile-team"
                  onClick={() => { if (window.innerWidth < 1024) handleClose() }}
                  className="studio-workspace-team-row"
                  aria-label={`Xem nhóm đồ án (${studioMembers.length} thành viên)`}
                >
                  <span className="ui-avatar-stack" aria-hidden="true">
                    {studioVisibleMembers.map((member, index) => (
                      <span
                        key={member.userId}
                        className={`ui-avatar-dot ${studioAvatarTones[index % studioAvatarTones.length]}`.trim()}
                      >
                        {getInitials(member.fullName)}
                      </span>
                    ))}
                    {studioOverflowCount > 0 && (
                      <span className="ui-avatar-dot ui-avatar-dot--overflow">
                        +{studioOverflowCount}
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums shrink-0 whitespace-nowrap">{studioMembers.length} thành viên</span>
                </Link>
              )}
            </div>

            {isCollapsed && (
              <InstantTooltip content={`AIPMS · ${workspacePrimaryName} · Mở rộng (Ctrl+B)`} side="right">
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label="Mở rộng thanh điều hướng AIPMS"
                  className="sidebar-brand-mini studio-workspace-monogram min-h-10 min-w-10 h-10 w-10 transition-transform hover:scale-105"
                >
                  AI
                </button>
              </InstantTooltip>
            )}
          </div>

          {/* Open Flat Balanced Groups (Option A — 100% feature parity, tactile floating pills) */}
          <nav className="px-3 pt-1 pb-4 flex flex-col gap-1 flex-1" aria-label="Danh mục chức năng">
            {pendingStudent ? (
              <div className="app-nav-skeleton" aria-label="Đang tải điều hướng" role="status">
                {[0, 1, 2, 3, 4, 5].map((item) => <span key={item} />)}
              </div>
            ) : unavailableStudent ? (
              <div className="rounded-xl border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs leading-5 text-status-warning-text" role="alert">
                Chưa tải được ngữ cảnh đồ án. Hãy tải lại trang.
              </div>
            ) : navigationGroups && navigationGroups.length > 0 ? (
              <div className="flex flex-col gap-1">
                {navigationGroups.map(({ group, items }, groupIndex) => (
                  <div
                    key={group}
                    className={`sidebar-group-block flex flex-col ${groupIndex > 0 ? 'mt-1.5' : ''}`}
                    role="group"
                    aria-label={group}
                  >
                    <div className="sidebar-group-heading" title={group}>
                      {group}
                    </div>
                    <div className="sidebar-nav-list flex flex-col gap-0.5">
                      {items.map((item, itemIndex) => renderNavLink(item, groupIndex === 0 && itemIndex === 0))}
                    </div>
                  </div>
                ))}

                {/* Multi-role extra sections (e.g. Admin+Lecturer), if any */}
                {Array.from(new Set(remainingItems.map((item) => item.section))).map((section) => {
                  const items = remainingItems.filter((item) => item.section === section)
                  return (
                    <div key={section} className="sidebar-group-block mt-2 flex flex-col">
                      <div className="sidebar-group-heading">
                        {SECTION_LABELS[section] ?? 'Chức năng'}
                      </div>
                      <div className="sidebar-nav-list flex flex-col gap-0.5">
                        {items.map((item) => renderNavLink(item, false))}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {Array.from(new Set(navigationItems.map((item) => item.section))).map((section, sectionIdx) => {
                  const items = navigationItems.filter((item) => item.section === section)
                  return (
                    <div key={section} className={`sidebar-group-block flex flex-col ${sectionIdx > 0 ? 'mt-2' : ''}`}>
                      <div className="sidebar-group-heading">
                        {SECTION_LABELS[section] ?? 'Chức năng'}
                      </div>
                      <div className="sidebar-nav-list flex flex-col gap-0.5">
                        {items.map((item, itemIdx) => renderNavLink(item, sectionIdx === 0 && itemIdx === 0))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </nav>
        </div>

        {/* Floating Tactile Profile Pill */}
        <div data-tour={TOUR_ANCHOR.profile} className="sidebar-profile-footer">
          <div className="studio-profile-pill">
            <Link
              to="/profile"
              onClick={() => { if (window.innerWidth < 1024) handleClose() }}
              className="flex items-center gap-2.5 min-w-0 flex-1 rounded-lg p-0.5 -m-0.5 transition-colors"
              title={`${profileName} · Hồ sơ tài khoản`}
            >
              <div className="w-8 h-8 rounded-full bg-primary-subtle border border-primary/20 flex items-center justify-center font-heading font-bold text-xs text-primary relative shrink-0">
                <SelfAvatarImage key={session?.user.id} userId={session?.user.id} initials={profileInitials} />
                <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-card ${session ? 'bg-academic-emerald' : 'bg-line-strong'}`} />
              </div>
              <div className="sidebar-profile-meta flex flex-col min-w-0 flex-1">
                <span className="text-[13px] font-semibold text-ink truncate" title={profileName}>
                  {profileName}
                </span>
                <span className="font-mono text-xs text-ink-muted truncate" title={profileCode}>
                  {profileCode}
                </span>
              </div>
            </Link>
            <InstantTooltip content="Đăng xuất" side="top">
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Đăng xuất"
                className="min-h-[34px] min-w-[34px] p-1.5 text-ink-muted hover:text-ink hover:bg-canvas rounded-lg transition-colors shrink-0 flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">logout</span>
              </button>
            </InstantTooltip>
          </div>
        </div>
      </aside>
    </>
  )
}
