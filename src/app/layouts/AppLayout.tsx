import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { MeetingDraftContext, type MeetingEdits } from '../../features/ai/meeting-draft-context'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { env } from '../config/env'
import { getWorkspaceRole } from '../../features/auth/utils/role-access'
import { useChat } from '../../features/chat/ChatProvider'
import { useEntranceMotion } from '../../components/ui/useEntranceMotion'
import { Sidebar } from './Sidebar'
import { TopHeader } from './TopHeader'
import { ChatDock } from '../../features/chat/ChatDock'
import { AssistantDock } from '../../features/ai/AssistantDock'
import '../../features/projects/pages/collaboration-workspace.css'
import './app-shell.css'
import '../../components/ui/workspace-system.css'
import { useAuthSession } from '../../features/auth/context/useAuthSession'
import { NotificationLiveProvider } from '../../features/notifications/NotificationLiveContext'
import { TourProvider } from '../../features/onboarding/TourProvider'
import { InstantTooltipProvider } from '../../components/ui/InstantTooltip'

export function AppLayout() {
  const location = useLocation()
  const { session } = useAuthSession()
  const isFullPageChat = location.pathname === '/messages' || location.pathname.startsWith('/messages/') || location.pathname === '/academic/assistant'
  const isImmersiveVideoRoom = /^\/(?:project|supervisor\/projects\/\d+|mentor\/projects\/\d+\/majors\/\d+)\/meetings\/\d+\/video(?:\/|$)/.test(location.pathname)
  const entrance = useEntranceMotion<HTMLElement>(location.pathname)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('aipms.sidebar.collapsed')
      if (saved === '1') return true
      if (saved === '0') return false
      // Smart compact-laptop auto-collapse (1024px–1366px) only when user has no saved preference
      // and matchMedia is available (preserving JSDOM test behavior where matchMedia is undefined).
      if (typeof window.matchMedia === 'function') {
        return window.matchMedia('(min-width: 1024px) and (max-width: 1366px)').matches
      }
      return false
    } catch { return false }
  })
  const hamburgerTriggerRef = useRef<HTMLButtonElement | null>(null)

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen((prev) => !prev)
  }

  const closeMobileMenu = () => {
    setIsMobileMenuOpen(false)
  }

  const toggleSidebarCollapsed = useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev
      try { window.localStorage.setItem('aipms.sidebar.collapsed', next ? '1' : '0') } catch { /* ignore storage errors */ }
      return next
    })
  }, [])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia('(min-width: 1024px) and (max-width: 1366px)')
    if (!mql || typeof mql.addEventListener !== 'function') return
    const onMediaChange = (event: MediaQueryListEvent) => {
      try {
        const saved = window.localStorage.getItem('aipms.sidebar.collapsed')
        if (saved === '1' || saved === '0') return
        setIsSidebarCollapsed(event.matches)
      } catch {
        setIsSidebarCollapsed(event.matches)
      }
    }
    mql.addEventListener('change', onMediaChange)
    return () => mql.removeEventListener('change', onMediaChange)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'b') {
        const target = event.target as HTMLElement | null
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
        event.preventDefault()
        toggleSidebarCollapsed()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleSidebarCollapsed])

  if (isImmersiveVideoRoom) {
    return (
      <TourProvider>
        <main
          id="main-content"
          tabIndex={-1}
          data-experience="enhanced"
          className="w-full h-dvh min-h-screen overflow-hidden font-sans antialiased"
        >
          <Outlet />
        </main>
      </TourProvider>
    )
  }

  return (
    <InstantTooltipProvider delayDuration={110}>
    <TourProvider>
    <NotificationLiveProvider>
    <MeetingDraftSession key={session?.user.id}>
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-white focus:font-semibold focus:rounded-lg focus:shadow-md focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-primary"
    >
      Bỏ qua tới nội dung chính
    </a>
    <div className={`min-h-screen text-ink flex font-sans antialiased collaboration-shell ${isSidebarCollapsed ? 'is-sidebar-collapsed' : ''}`}>
      {/* 1. Frameless Warm Linen Navigation Rail & Mobile Drawer */}
      <Sidebar
        isOpen={isMobileMenuOpen}
        onClose={closeMobileMenu}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
        triggerRef={hamburgerTriggerRef}
      />

      {/* 2. Floating Elevated Daylight Studio Workspace Sheet */}
      <div className="app-workspace flex-1 flex flex-col min-w-0 min-h-screen">
        <div className="app-workspace-sheet">
        {/* Integrated Translucent Studio Header */}
        <TopHeader
          key={session?.user.id ?? 'anonymous'}
          isMobileMenuOpen={isMobileMenuOpen}
          onToggleMobileMenu={toggleMobileMenu}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebarCollapsed={toggleSidebarCollapsed}
          triggerRef={hamburgerTriggerRef}
        />

        {/* Page Content Outlet */}
        {session?.user.mustChangePassword && (
          <div
            role="alert"
            className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg px-4 py-3 text-sm text-status-warning-text sm:mx-6 lg:mx-8"
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">password</span>
              <span>
                Tài khoản đang sử dụng mật khẩu tạm / mật khẩu ban đầu. Vui lòng đổi mật khẩu mới ngay để bảo mật tài khoản.
              </span>
            </div>
            {location.pathname !== '/profile/security' && (
              <Link
                to="/profile/security"
                className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                Đổi mật khẩu ngay
              </Link>
            )}
          </div>
        )}
        <main
          id="main-content"
          tabIndex={-1}
          ref={entrance}
          data-experience="enhanced"
          className={`app-page-content flex-1 ${isFullPageChat ? 'p-4 md:p-6 is-full-chat w-full' : 'px-4 py-5 sm:px-6 md:py-6 lg:px-8 pb-12 md:pb-14 max-w-[1400px] w-full mx-auto'}`}
        >
          <Outlet />
        </main>
        </div>
      </div>
      <FloatingDocks fullPage={isFullPageChat} />
    </div>
    </MeetingDraftSession>
    </NotificationLiveProvider>
    </TourProvider>
    </InstantTooltipProvider>
  )
}

function MeetingDraftSession({ children }: { children: ReactNode }) {
  const [edits] = useState(() => new Map<string, MeetingEdits>())
  return <MeetingDraftContext.Provider value={edits}>{children}</MeetingDraftContext.Provider>
}

function FloatingDocks({ fullPage }: { fullPage: boolean }) {
  const { session } = useAuthSession()
  const { chatDenied } = useChat()
  const chat = env.chatEnabled && !chatDenied
  const assistant = env.academicAiAssistantEnabled && getWorkspaceRole(session?.user) !== 'unknown'
  const enabled = !fullPage && !!session && !env.isMockMode && (chat || assistant)
  const [reveal, setReveal] = useState<'hover' | 'press' | null>(null)
  const showLaunchers = enabled && reveal !== null
  const hint = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!enabled) return
    const hide = () => setReveal(null)
    const leave = (event: PointerEvent) => { if (event.pointerType !== 'touch') hide() }
    const buttons = '.chat-launcher, .assistant-launcher'
    if (reveal === 'press') document.querySelector<HTMLButtonElement>(buttons)?.focus({ preventScroll: true })
    const dismissOutside = (event: Event) => {
      if (reveal === 'press' && event.target instanceof Element && !event.target.closest(buttons)) hide()
    }
    const onEscape = (event: KeyboardEvent) => {
      if (!reveal || event.key !== 'Escape') return
      hide()
      if (reveal === 'press') requestAnimationFrame(() => hint.current?.focus({ preventScroll: true }))
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons) return
      // Once revealed, include both buttons and the gap between them.
      const right = window.innerWidth - event.clientX
      const bottom = window.innerHeight - event.clientY
      if (!reveal && right <= 28 && bottom <= 62) setReveal('hover')
      if (reveal && (right > 144 || bottom > 84)) hide()
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerdown', dismissOutside)
    window.addEventListener('focusin', dismissOutside)
    window.addEventListener('keydown', onEscape)
    document.documentElement.addEventListener('pointerleave', leave)
    window.addEventListener('blur', hide)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', dismissOutside)
      window.removeEventListener('focusin', dismissOutside)
      window.removeEventListener('keydown', onEscape)
      document.documentElement.removeEventListener('pointerleave', leave)
      window.removeEventListener('blur', hide)
    }
  }, [enabled, reveal])

  return <>
    {enabled && !showLaunchers && (
      <button
        ref={hint}
        type="button"
        className="corner-chat-hint"
        aria-label={chat && assistant ? 'Hiện Tin nhắn và Trợ lý AI' : chat ? 'Hiện Tin nhắn' : 'Hiện Trợ lý AI'}
        onPointerEnter={event => {
          if (event.pointerType !== 'touch' && !event.buttons) setReveal('hover')
        }}
        onClick={() => setReveal('press')}
      >
        <ChevronLeft size={18} strokeWidth={2.4} aria-hidden="true" />
      </button>
    )}
    <ChatDock showLauncher={showLaunchers} />
    <AssistantDock showLauncher={showLaunchers} />
  </>
}
