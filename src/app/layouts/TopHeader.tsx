import { TOUR_ANCHOR } from '../../features/onboarding/tour-anchors'
import { useCallback, useContext, useEffect, useRef, useState, type RefObject } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { getBreadcrumbForPath } from '../router/routes.config'
import { useAcademicWorkflow } from '../context/useAcademicWorkflow'
import { StudentJourneyContext } from '../context/StudentJourneyContext'
import { useWorkspaceAccess } from '../context/workspace-access'
import { getWorkspaceRole } from '../../features/auth/utils/role-access'
import { useAuthSession } from '../../features/auth/context/useAuthSession'
import { getNotifications, getUnreadCount, markAllNotificationsRead, markNotificationRead, type NotificationItem } from '../../features/notifications/notifications-api'
import { emitNotificationsChanged, useNotificationLive } from '../../features/notifications/NotificationLiveContext'
import { NotificationRow, NotificationEmpty, NotificationLoading } from '../../features/notifications/NotificationRow'
import { QuickNavigation } from '../../components/ui/QuickNavigation'
import { TourLauncher } from '../../features/onboarding/TourLauncher'
import { useChat } from '../../features/chat/ChatProvider'
import { env } from '../config/env'
import { toggleAssistant, toggleChatDock } from '../../features/ai/assistant-dock-events'
import { getProjectExternalPortals, type ExternalPortalsDto } from '../../services/api/external-portals.api'
import { InstantTooltip } from '../../components/ui/InstantTooltip'
import { getInitials } from '../../components/ui/initials'
import { splitProjectDisplayTitle } from '../../utils/projectDisplayTitle'

const DEFAULT_FPTU_PORTALS: ExternalPortalsDto = {
  flmUrl: 'https://flm.fpt.edu.vn',
  eduNextUrl: 'https://fu-edunext.fpt.edu.vn',
  fapUrl: 'https://fap.fpt.edu.vn',
  flmLabel: 'FLM · Biểu mẫu chuẩn',
  eduNextLabel: 'EduNext · Nộp bản cuối',
  fapLabel: 'FAP · Điểm & Kết quả',
}

function safePortalUrl(raw: string | null | undefined, fallback: string): string {
  const trimmed = raw?.trim()
  if (!trimmed) return fallback
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : fallback
  } catch {
    return fallback
  }
}

interface TopHeaderProps {
  onToggleMobileMenu: () => void
  isMobileMenuOpen: boolean
  isSidebarCollapsed?: boolean
  onToggleSidebarCollapsed?: () => void
  triggerRef?: RefObject<HTMLButtonElement | null>
}

export function TopHeader({
  onToggleMobileMenu,
  isMobileMenuOpen,
  isSidebarCollapsed = false,
  onToggleSidebarCollapsed,
  triggerRef,
}: TopHeaderProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { academic } = useAcademicWorkflow()
  const journey = useContext(StudentJourneyContext)
  const workspaceAccess = useWorkspaceAccess()
  const selectedSemester = academic?.selectedSemester
  const { session } = useAuthSession()
  const { unreadCount: chatUnread, chatDenied } = useChat()
  const live = useNotificationLive()
  const [fallbackUnreadCount, setFallbackUnreadCount] = useState<number | null>(null)
  const [fallbackUnreadStale, setFallbackUnreadStale] = useState(false)
  const unreadCount = live ? live.unreadCount : fallbackUnreadCount
  const unreadStale = live ? live.unreadStale : fallbackUnreadStale
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [portalsOpen, setPortalsOpen] = useState(false)
  const [portalsFetch, setPortalsFetch] = useState<{
    projectId: number
    status: 'loading' | 'ready' | 'fallback'
    data: ExternalPortalsDto
  } | null>(null)
  const [portalsRetrySeq, setPortalsRetrySeq] = useState(0)
  const [preview, setPreview] = useState<NotificationItem[]>([])
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [previewFilter, setPreviewFilter] = useState<'all' | 'unread'>('unread')
  const previewFilterRef = useRef<'all' | 'unread'>(previewFilter)
  previewFilterRef.current = previewFilter
  const [previewBusy, setPreviewBusy] = useState(false)
  const previewRequest = useRef(0)
  const previewForegroundRef = useRef(false)
  const previewMutation = useRef<Promise<void>>(Promise.resolve())
  const lastSyncRef = useRef(live?.syncVersion ?? 0)
  const notificationRef = useRef<HTMLDivElement | null>(null)
  const notificationTriggerRef = useRef<HTMLButtonElement | null>(null)
  const portalsRef = useRef<HTMLDivElement | null>(null)
  const portalsTriggerRef = useRef<HTMLButtonElement | null>(null)
  const userId = session?.user.id

  const routeProjectMatch = location.pathname.match(/^\/(?:supervisor|mentor|department)\/projects\/(\d+)(?:\/|$)/)?.[1]
  const activeProjectId = routeProjectMatch ? Number(routeProjectMatch) : (journey?.project?.id ?? null)
  const currentProjectPortals = activeProjectId && portalsFetch?.projectId === activeProjectId ? portalsFetch : null
  const portalsLoading = Boolean(activeProjectId && (!currentProjectPortals || currentProjectPortals.status === 'loading'))
  const portalsFallback = Boolean(activeProjectId && currentProjectPortals?.status === 'fallback')
  const activePortals = currentProjectPortals?.data ?? DEFAULT_FPTU_PORTALS

  useEffect(() => {
    if (live || !userId) return
    let active = true
    const refresh = () => {
      void getUnreadCount()
        .then(count => { if (active) { setFallbackUnreadCount(count); setFallbackUnreadStale(false) } })
        .catch(() => { if (active) setFallbackUnreadStale(true) })
    }
    refresh()
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') refresh() }
    const timer = window.setInterval(refreshWhenVisible, 10_000)
    window.addEventListener('ai-pms:notifications-changed', refresh)
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('ai-pms:notifications-changed', refresh)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [live, userId])

  const loadPreview = useCallback(async (filter = previewFilter, opts?: { silent?: boolean }) => {
    if (opts?.silent && previewForegroundRef.current) return
    const id = ++previewRequest.current
    if (!opts?.silent) {
      previewForegroundRef.current = true
      setPreviewLoading(true)
    }
    setPreviewError('')
    try {
      const result = await getNotifications(1, filter === 'unread' ? false : undefined)
      if (id === previewRequest.current) setPreview(result.items.slice(0, 8))
    } catch {
      if (id === previewRequest.current && !opts?.silent) {
        setPreviewError('Không thể tải thông báo. Hãy thử lại.')
        setPreview([])
      }
    } finally {
      if (id === previewRequest.current) {
        if (!opts?.silent) previewForegroundRef.current = false
        setPreviewLoading(false)
      }
    }
  }, [previewFilter])

  useEffect(() => {
    if (!notificationOpen || !live) return
    return live.registerLiveView()
  }, [live, notificationOpen])

  useEffect(() => {
    const version = live?.syncVersion ?? 0
    if (version === lastSyncRef.current) return
    lastSyncRef.current = version
    if (notificationOpen && !previewBusy) {
      void loadPreview(previewFilter, { silent: true })
    }
  }, [live?.syncVersion, loadPreview, notificationOpen, previewBusy, previewFilter])

  useEffect(() => {
    if (!notificationOpen) return
    const closeOutside = (event: MouseEvent) => {
      if (!notificationRef.current?.contains(event.target as Node)) setNotificationOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotificationOpen(false)
        notificationTriggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', closeOutside)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOutside)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [notificationOpen])

  useEffect(() => {
    if (!portalsOpen) return
    const closeOutside = (event: MouseEvent) => {
      if (!portalsRef.current?.contains(event.target as Node)) setPortalsOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPortalsOpen(false)
        portalsTriggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', closeOutside)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOutside)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [portalsOpen])

  useEffect(() => {
    if (!portalsOpen || !activeProjectId) return
    if (portalsRetrySeq === 0 && portalsFetch?.projectId === activeProjectId && portalsFetch.status === 'ready') return
    const controller = new AbortController()
    setPortalsFetch((prev) => ({
      projectId: activeProjectId,
      status: 'loading',
      data: prev?.projectId === activeProjectId ? prev.data : DEFAULT_FPTU_PORTALS,
    }))
    void getProjectExternalPortals(activeProjectId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setPortalsFetch({
            projectId: activeProjectId,
            status: 'ready',
            data: res ?? DEFAULT_FPTU_PORTALS,
          })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPortalsFetch({
            projectId: activeProjectId,
            status: 'fallback',
            data: DEFAULT_FPTU_PORTALS,
          })
        }
      })
    return () => controller.abort()
  }, [portalsOpen, activeProjectId, portalsRetrySeq]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleNotifications = () => {
    setPortalsOpen(false)
    if (!notificationOpen) void loadPreview(previewFilter)
    setNotificationOpen(!notificationOpen)
  }

  const handleOpenChat = () => {
    setPortalsOpen(false)
    setNotificationOpen(false)
    const isFullPageChat = location.pathname === '/messages' || location.pathname.startsWith('/messages/')
    if (isFullPageChat) return
    if (env.isMockMode || !env.chatEnabled || chatDenied) {
      navigate('/messages')
      return
    }
    toggleChatDock()
  }

  const handleOpenAssistant = () => {
    setPortalsOpen(false)
    setNotificationOpen(false)
    if (location.pathname === '/academic/assistant') return
    if (env.isMockMode) {
      navigate('/academic/assistant')
      return
    }
    toggleAssistant()
  }

  const readPreview = (item: NotificationItem) => {
    if (item.isRead) return Promise.resolve()
    setPreview((current) =>
      previewFilterRef.current === 'unread'
        ? current.filter((entry) => entry.id !== item.id)
        : current.map((entry) =>
            entry.id === item.id ? { ...entry, isRead: true, readAt: entry.readAt ?? new Date().toISOString() } : entry,
          ),
    )
    if (!live) {
      setFallbackUnreadCount((current) => (current === null ? null : Math.max(0, current - 1)))
    }
    const pending = previewMutation.current.catch(() => {}).then(async () => {
      try {
        if (live) {
          await live.markReadOptimistic(item.id, true)
        } else {
          await markNotificationRead(item.id)
          emitNotificationsChanged()
        }
        void loadPreview(previewFilterRef.current, { silent: true })
      } catch (reason) {
        setPreview((current) => {
          if (previewFilterRef.current === 'unread') {
            if (current.some((entry) => entry.id === item.id)) return current
            return [{ ...item, isRead: false, readAt: null }, ...current]
              .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
              .slice(0, 8)
          }
          return current.map((entry) =>
            entry.id === item.id ? { ...entry, isRead: false, readAt: null } : entry,
          )
        })
        if (!live) {
          setFallbackUnreadCount((current) => (current === null ? null : current + 1))
        }
        setPreviewError('Chưa đánh dấu được thông báo. Hãy thử lại.')
        throw reason
      }
    })
    previewMutation.current = pending
    return pending
  }

  const readAllPreview = () => {
    const pending = previewMutation.current.catch(() => {}).then(async () => {
      setPreviewBusy(true)
      try {
        await markAllNotificationsRead()
        await loadPreview(previewFilter, { silent: true })
        emitNotificationsChanged()
      } catch (reason) {
        setPreviewError('Chưa đánh dấu tất cả là đã đọc. Hãy thử lại.')
        throw reason
      } finally {
        setPreviewBusy(false)
      }
    })
    previewMutation.current = pending
    return pending
  }

  const role = getWorkspaceRole(session?.user)
  const pendingStudent = role === 'student' && workspaceAccess.contextStatus === 'loading'
  const unavailableStudent = role === 'student' && workspaceAccess.contextStatus === 'unavailable'
  const projectShortTitle = role === 'student' && journey?.project?.title
    ? splitProjectDisplayTitle(journey.project.title).shortTitle
    : null
  const teamLabel = role === 'student'
    ? projectShortTitle || journey?.team?.code || journey?.team?.name || (unavailableStudent ? 'Chưa tải ngữ cảnh' : 'Chưa có nhóm')
    : session?.user.fullName || 'Tài khoản'

  const teamMembers = role === 'student' && !pendingStudent ? (journey?.team?.members ?? []) : []
  const visibleHeaderMembers = teamMembers.slice(0, 5)
  const overflowHeaderMembers = Math.max(0, teamMembers.length - 5)
  const avatarTones = ['', 'ui-avatar-dot--emerald', 'ui-avatar-dot--mkt', 'ui-avatar-dot--amber', 'ui-avatar-dot--slate'] as const

  return (
    <header className="app-top-header sticky top-0 z-30 px-3 sm:px-5 md:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        <button
          ref={triggerRef}
          type="button"
          onClick={onToggleMobileMenu}
          aria-label={isMobileMenuOpen ? 'Đóng thanh điều hướng' : 'Mở thanh điều hướng'}
          aria-expanded={isMobileMenuOpen}
          aria-controls="main-sidebar"
          className="lg:hidden min-w-[38px] min-h-[38px] -ml-1 text-ink-muted hover:text-ink rounded-xl hover:bg-canvas flex items-center justify-center transition-colors"
        >
          <span className="material-symbols-outlined text-[21px] shrink-0" aria-hidden="true">
            {isMobileMenuOpen ? 'close' : 'menu'}
          </span>
        </button>

        {onToggleSidebarCollapsed && (
          <>
            <InstantTooltip content={isSidebarCollapsed ? 'Mở rộng thanh điều hướng (Ctrl+B)' : 'Thu gọn thanh điều hướng (Ctrl+B)'}>
              <button
                type="button"
                onClick={onToggleSidebarCollapsed}
                aria-label={isSidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
                aria-expanded={!isSidebarCollapsed}
                aria-controls="main-sidebar"
                className="hidden lg:inline-flex min-h-9 min-w-9 h-9 w-9 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-card hover:text-ink shrink-0"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  {isSidebarCollapsed ? 'left_panel_open' : 'left_panel_close'}
                </span>
              </button>
            </InstantTooltip>
            <span aria-hidden="true" className="hidden lg:block h-4 w-px bg-hairline shrink-0" />
          </>
        )}

        <nav
          aria-label="Đường dẫn trang hiện tại"
          data-tour={TOUR_ANCHOR.breadcrumb}
          className="flex items-center gap-1.5 text-[13px] text-ink-muted font-sans truncate"
        >
          {!pendingStudent && teamLabel.trim() ? (
            <>
              <span className="font-medium text-ink-muted hidden sm:inline shrink-0 truncate max-w-[180px]">{teamLabel}</span>
              <span aria-hidden="true" className="text-line-strong hidden sm:inline shrink-0 select-none font-semibold">›</span>
            </>
          ) : selectedSemester?.code ? (
            <>
              <span className="font-mono text-xs font-semibold text-ink-muted hidden sm:inline shrink-0">{selectedSemester.code}</span>
              <span aria-hidden="true" className="text-line-strong hidden sm:inline shrink-0 select-none font-semibold">›</span>
            </>
          ) : null}
          <span className="text-ink font-semibold truncate max-w-[200px] sm:max-w-xs md:max-w-none">
            {getBreadcrumbForPath(location.pathname)}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {unavailableStudent && (
          <span className="hidden md:inline text-xs text-status-warning-text mr-1" role="alert">
            Chưa tải được ngữ cảnh đồ án
          </span>
        )}
        <QuickNavigation access={workspaceAccess} />

        {/* Show compact team avatar pill in TopHeader only when Sidebar is collapsed */}
        {isSidebarCollapsed && teamMembers.length > 0 && (
          <InstantTooltip content={`Nhóm đồ án · ${teamMembers.length} thành viên`}>
            <Link
              to="/project/profile-team"
              className="hidden md:inline-flex items-center gap-2 rounded-full border border-hairline bg-card px-2 py-1 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/40 hover:text-primary shrink-0"
              aria-label={`Xem nhóm đồ án (${teamMembers.length} thành viên)`}
            >
              <span className="ui-avatar-stack" aria-hidden="true">
                {visibleHeaderMembers.map((member, index) => (
                  <span
                    key={member.userId}
                    className={`ui-avatar-dot ${avatarTones[index % avatarTones.length]}`.trim()}
                  >
                    {getInitials(member.fullName)}
                  </span>
                ))}
                {overflowHeaderMembers > 0 && (
                  <span className="ui-avatar-dot ui-avatar-dot--overflow">
                    +{overflowHeaderMembers}
                  </span>
                )}
              </span>
              <span className="tabular-nums">{teamMembers.length}</span>
            </Link>
          </InstantTooltip>
        )}

        {/* Cổng FPTU sleek icon popover (FLM / EduNext / FAP) */}
        <div className="relative" ref={portalsRef}>
          <InstantTooltip content="Cổng FPTU (FLM · EduNext · FAP)">
            <button
              ref={portalsTriggerRef}
              type="button"
              onClick={() => { setNotificationOpen(false); setPortalsOpen(open => !open) }}
              aria-haspopup="menu"
              aria-expanded={portalsOpen}
              aria-controls="fptu-portals-popover"
              aria-label="Cổng FPTU"
              className={`ws-icon-btn ${portalsOpen ? 'bg-primary-subtle text-primary' : ''}`}
            >
              <span className="material-symbols-outlined" aria-hidden="true">school</span>
            </button>
          </InstantTooltip>
          {portalsOpen && (
            <div
              id="fptu-portals-popover"
              role="menu"
              aria-label="Liên kết cổng trường FPTU"
              className="ws-portals-popover"
            >
              <div className="ws-portals-popover__heading">
                Cổng trường Đại học FPT{selectedSemester?.code ? ` · ${selectedSemester.code}` : ''}
              </div>
              {portalsLoading ? (
                <div role="status" className="flex items-center gap-2 px-2.5 py-3 text-xs text-ink-muted">
                  <span className="material-symbols-outlined text-[16px] animate-spin" aria-hidden="true">progress_activity</span>
                  <span>Đang tải đường dẫn cổng FPTU của đồ án…</span>
                </div>
              ) : (
                <>
                  {portalsFallback && (
                    <div role="status" className="mx-1 mb-1.5 flex items-center justify-between gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-2.5 py-1.5 text-xs text-status-warning-text">
                      <span>Chưa tải được cấu hình riêng — đang dùng địa chỉ mặc định FPTU.</span>
                      <button
                        type="button"
                        onClick={() => setPortalsRetrySeq(seq => seq + 1)}
                        className="shrink-0 font-semibold underline underline-offset-2 hover:opacity-80"
                      >
                        Thử lại
                      </button>
                    </div>
                  )}
                  <a
                    role="menuitem"
                    href={safePortalUrl(activePortals.flmUrl, DEFAULT_FPTU_PORTALS.flmUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPortalsOpen(false)}
                    className="ws-portals-item"
                  >
                    <span>
                      {activePortals.flmLabel || 'FLM · Biểu mẫu chuẩn'}
                      <span className="ws-portals-item__sub">Tài liệu &amp; biểu mẫu chính thức</span>
                    </span>
                    <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
                  </a>
                  <a
                    role="menuitem"
                    href={safePortalUrl(activePortals.eduNextUrl, DEFAULT_FPTU_PORTALS.eduNextUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPortalsOpen(false)}
                    className="ws-portals-item"
                  >
                    <span>
                      {activePortals.eduNextLabel || 'EduNext · Nộp bản cuối'}
                      <span className="ws-portals-item__sub">Nộp hồ sơ &amp; sản phẩm tốt nghiệp</span>
                    </span>
                    <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
                  </a>
                  <a
                    role="menuitem"
                    href={safePortalUrl(activePortals.fapUrl, DEFAULT_FPTU_PORTALS.fapUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPortalsOpen(false)}
                    className="ws-portals-item"
                  >
                    <span>
                      {activePortals.fapLabel || 'FAP · Điểm & Kết quả'}
                      <span className="ws-portals-item__sub">Tra cứu kết quả học tập chính thức</span>
                    </span>
                    <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
                  </a>
                </>
              )}
            </div>
          )}
        </div>

        {role !== 'admin' && (
          <InstantTooltip content="Lịch tổng hợp">
            <Link
              to="/calendar"
              aria-label="Lịch tổng hợp"
              className="ws-icon-btn"
            >
              <span className="material-symbols-outlined" aria-hidden="true">calendar_month</span>
            </Link>
          </InstantTooltip>
        )}

        {!chatDenied && (
          <InstantTooltip content={chatUnread > 0 ? `Tin nhắn (${chatUnread} chưa đọc)` : 'Tin nhắn'}>
            <button
              type="button"
              data-chat-trigger
              onClick={handleOpenChat}
              aria-label={chatUnread > 0 ? `Tin nhắn, ${chatUnread} chưa đọc` : 'Tin nhắn'}
              className="ws-icon-btn"
            >
              <span className="material-symbols-outlined" aria-hidden="true">chat</span>
              {chatUnread > 0 && (
                <span aria-hidden="true" className="ws-icon-btn__badge">
                  {chatUnread > 99 ? '99+' : chatUnread}
                </span>
              )}
            </button>
          </InstantTooltip>
        )}

        {env.academicAiAssistantEnabled && (
          <InstantTooltip content="Trợ lý AI (Alt+A)">
            <button
              type="button"
              data-assistant-trigger
              onClick={handleOpenAssistant}
              aria-label="Trợ lý AI (Alt+A)"
              className="ws-icon-btn text-assistant-primary"
            >
              <span className="material-symbols-outlined" aria-hidden="true">auto_awesome</span>
            </button>
          </InstantTooltip>
        )}

        <TourLauncher />

        <div className="relative" ref={notificationRef}>
          <InstantTooltip content="Thông báo">
            <button
              ref={notificationTriggerRef}
              type="button"
              data-tour={TOUR_ANCHOR.notifications}
              onClick={toggleNotifications}
              aria-expanded={notificationOpen}
              aria-controls="notification-preview"
              aria-label={unreadCount === null ? 'Mở thông báo học vụ' : `Mở thông báo học vụ, ${unreadCount} chưa đọc${unreadStale ? ', đang chờ đồng bộ' : ''}`}
              className="ws-icon-btn"
            >
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">notifications</span>
              {unreadCount !== null && unreadCount > 0 && (
                <span aria-hidden="true" className="ws-icon-btn__badge">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          </InstantTooltip>
          {notificationOpen && (
            <section id="notification-preview" aria-label="Thông báo mới" className="notification-popover">
              <div className="notification-popover-header">
                <div className="notification-popover-title-wrap">
                  <h2>Thông báo</h2>
                  {unreadCount !== null && unreadCount > 0 && (
                    <span className="notification-popover-count">{unreadCount > 99 ? '99+' : unreadCount}</span>
                  )}
                  <span
                    className={`notification-live-badge ${unreadStale ? 'notification-live-badge--stale' : ''}`}
                    title={unreadStale ? 'Đang chờ kết nối lại để đồng bộ tự động' : 'Tự động cập nhật khi mở'}
                  >
                    <span className="notification-live-dot" aria-hidden="true" />
                    <span>{unreadStale ? 'Chờ đồng bộ' : 'Trực tiếp'}</span>
                  </span>
                </div>
                <div className="notification-popover-actions">
                  <InstantTooltip content="Làm mới">
                    <button
                      type="button"
                      className="notification-icon-btn"
                      aria-label="Làm mới"
                      disabled={previewLoading || previewBusy}
                      onClick={() => { emitNotificationsChanged(); void loadPreview(previewFilter) }}
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">refresh</span>
                    </button>
                  </InstantTooltip>
                  <InstantTooltip content="Đóng (Esc)">
                    <button
                      type="button"
                      className="notification-icon-btn"
                      aria-label="Đóng bảng thông báo"
                      onClick={() => { setNotificationOpen(false); notificationTriggerRef.current?.focus() }}
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
                    </button>
                  </InstantTooltip>
                </div>
              </div>
              <div className="notification-toolbar">
                <div className="notification-tabs" role="group" aria-label="Lọc thông báo nhanh">
                  {(['unread', 'all'] as const).map(value => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={previewFilter === value}
                      disabled={previewBusy}
                      onClick={() => { setPreviewFilter(value); void loadPreview(value) }}
                    >
                      {value === 'unread' ? 'Chưa đọc' : 'Tất cả'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="notification-action"
                  disabled={previewLoading || previewBusy || (unreadCount ?? 0) === 0}
                  onClick={() => void readAllPreview().catch(() => {})}
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">done_all</span>
                  <span>Đọc hết</span>
                </button>
              </div>
              {previewError && (
                <p role="alert" className="notification-error">
                  <span>{previewError}</span>
                  <button type="button" disabled={previewLoading || previewBusy} onClick={() => void loadPreview(previewFilter)}>Tải lại</button>
                </p>
              )}
              <div className="notification-popover-scroll">
                {previewLoading ? (
                  <NotificationLoading />
                ) : preview.length ? (
                  <ul className="notification-list">
                    {preview.map(item => (
                      <NotificationRow
                        key={item.id}
                        item={item}
                        busy={previewBusy}
                        compact
                        headingLevel="h3"
                        onRead={() => readPreview(item)}
                        onNavigate={() => setNotificationOpen(false)}
                      />
                    ))}
                  </ul>
                ) : !previewError ? (
                  <NotificationEmpty unread={previewFilter === 'unread'} />
                ) : null}
              </div>
              <Link to="/notifications" onClick={() => setNotificationOpen(false)} className="notification-popover-footer">
                <span>Xem tất cả thông báo</span>
                <span aria-hidden="true">→</span>
              </Link>
            </section>
          )}
        </div>
        <span className="sr-only" role="status" aria-atomic="true">
          {unreadCount === null ? '' : unreadCount === 0 ? 'Không có thông báo chưa đọc.' : `${unreadCount} thông báo chưa đọc.`}
        </span>
      </div>
    </header>
  )
}
