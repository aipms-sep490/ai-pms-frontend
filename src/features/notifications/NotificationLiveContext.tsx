import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr'
import { env } from '../../app/config/env'
import { refreshAccessToken } from '../../services/http/http-client'
import { AuthSessionContext } from '../auth/context/auth-session-context'
import {
  getNotifications,
  getUnreadCount,
  markNotificationRead,
  type NotificationItem,
  type NotificationTarget,
} from './notifications-api'
import { notificationCopy } from './notification-copy'
import { resolveNotificationLink } from './notification-link-resolver'
import './notifications.css'

const CHANNEL_NAME = 'aipms-notifications'
const ACTIVE_POLL_MS = 10_000
const LIVE_VIEW_POLL_MS = 5_000
const CONNECTED_CATCHUP_POLL_MS = 60_000
const SIGNALR_RETRY_MS = 15_000
const SIGNALR_HEARTBEAT_MS = 25_000
const TOAST_DURATION_MS = 6_500

export function notificationHubUrl(base: string): string {
  return new URL(base.replace(/\/api(?:\/v1)?\/?$/, '') + '/hubs/notifications', window.location.origin).toString()
}

function isSignalRRuntimeSupported(): boolean {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return false
  if (import.meta.env.MODE === 'test' || import.meta.env.VITEST) return false
  return true
}

interface RealtimeNotificationPayload {
  schemaVersion?: number
  notificationId?: number
  id?: number
  notificationType?: string
  title?: string
  content?: string
  relatedEntityType?: string | null
  relatedEntityId?: number | null
  createdAt?: string
  titleKey?: string | null
  params?: Record<string, unknown> | null
  target?: NotificationTarget | null
}

function mapRealtimePayload(payload: RealtimeNotificationPayload | null | undefined): NotificationItem | null {
  if (!payload || typeof payload !== 'object') return null
  const id = payload.notificationId ?? payload.id
  if (!Number.isSafeInteger(id) || (id ?? 0) <= 0 || typeof payload.notificationType !== 'string') return null
  return {
    id: id!,
    notificationType: payload.notificationType,
    title: typeof payload.title === 'string' ? payload.title : '',
    content: typeof payload.content === 'string' ? payload.content : '',
    relatedEntityType: typeof payload.relatedEntityType === 'string' ? payload.relatedEntityType : null,
    relatedEntityId: typeof payload.relatedEntityId === 'number' ? payload.relatedEntityId : null,
    createdAt: typeof payload.createdAt === 'string' ? payload.createdAt : new Date().toISOString(),
    isRead: false,
    readAt: null,
    titleKey: payload.titleKey ?? null,
    params: payload.params ?? null,
    target: payload.target ?? null,
  }
}

export function emitNotificationsChanged() {
  window.dispatchEvent(new Event('ai-pms:notifications-changed'))
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(CHANNEL_NAME)
      channel.postMessage({ type: 'changed', at: Date.now() })
      channel.close()
    }
  } catch {
    /* ignore environments where BroadcastChannel is unavailable */
  }
}

export type NotificationRealtimeState = 'connected' | 'connecting' | 'reconnecting' | 'polling'

export interface NotificationLiveValue {
  unreadCount: number | null
  unreadStale: boolean
  realtimeState: NotificationRealtimeState
  syncVersion: number
  lastSyncedAt: number | null
  optimisticReadIds: ReadonlySet<number>
  refreshUnread: () => Promise<number | null>
  markReadOptimistic: (id: number, wasUnread?: boolean) => Promise<void>
  registerLiveView: () => () => void
}

const NotificationLiveContext = createContext<NotificationLiveValue | null>(null)

export function useNotificationLive(): NotificationLiveValue | null {
  return useContext(NotificationLiveContext)
}

export function NotificationLiveProvider({
  children,
  enableSignalR = isSignalRRuntimeSupported(),
}: {
  children: ReactNode
  enableSignalR?: boolean
}) {
  const auth = useContext(AuthSessionContext)
  const session = auth?.session ?? null
  const sessionRef = useRef(session)
  sessionRef.current = session
  const location = useLocation()
  const navigate = useNavigate()
  const userId = session?.user.id ?? null
  const hasAccessToken = Boolean(session?.accessToken)
  const roles = useMemo(() => session?.user.roles ?? [], [session?.user.roles])

  const [confirmedUnreadCount, setConfirmedUnreadCount] = useState<number | null>(null)
  const [pendingUnreadDelta, setPendingUnreadDelta] = useState(0)
  const [unreadStale, setUnreadStale] = useState(false)
  const [realtimeState, setRealtimeState] = useState<NotificationRealtimeState>('polling')
  const [syncVersion, setSyncVersion] = useState(0)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [liveViewCount, setLiveViewCount] = useState(0)
  const [toastItem, setToastItem] = useState<NotificationItem | null>(null)
  const [optimisticReadIds, setOptimisticReadIds] = useState<ReadonlySet<number>>(() => new Set())

  const unreadCount = confirmedUnreadCount === null ? null : Math.max(0, confirmedUnreadCount - pendingUnreadDelta)

  const prevCountRef = useRef<number | null>(null)
  const lastToastedIdRef = useRef<number | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const inFlightRef = useRef<{ epoch: number; promise: Promise<number | null> } | null>(null)
  const mutationEpochRef = useRef(0)
  const pendingReadIdsRef = useRef<Set<number>>(new Set())
  const mountedPathRef = useRef(location.pathname)
  const mountedUserRef = useRef<number | null>(userId)

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
    setToastItem(null)
  }, [])

  const showLiveToast = useCallback((item: NotificationItem) => {
    if (lastToastedIdRef.current === item.id) return
    lastToastedIdRef.current = item.id
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    setToastItem(item)
    toastTimerRef.current = window.setTimeout(() => {
      setToastItem(null)
      toastTimerRef.current = null
    }, TOAST_DURATION_MS)
  }, [])

  const refreshUnread = useCallback(async (opts?: { silentToast?: boolean; force?: boolean }): Promise<number | null> => {
    if (!userId) return null
    const currentEpoch = mutationEpochRef.current
    if (!opts?.force && inFlightRef.current && inFlightRef.current.epoch === currentEpoch) {
      return inFlightRef.current.promise
    }
    const activeUser = userId
    const entry: { epoch: number; promise: Promise<number | null> } = {
      epoch: currentEpoch,
      promise: Promise.resolve(null),
    }
    const promise = getUnreadCount()
      .then((count) => {
        if (mountedUserRef.current !== activeUser) return null
        // Discard a pre-mutation GET that settled after an optimistic read mutated server state.
        if (entry.epoch < mutationEpochRef.current) return null
        const prev = prevCountRef.current
        prevCountRef.current = count
        setConfirmedUnreadCount(count)
        setUnreadStale(false)
        setLastSyncedAt(Date.now())
        if (prev !== null && prev !== count) {
          setSyncVersion((v) => v + 1)
        }
        // Only trigger a live toast when genuinely new unread notifications arrive after initial baseline
        if (
          !opts?.silentToast &&
          pendingReadIdsRef.current.size === 0 &&
          prev !== null &&
          count > prev &&
          document.visibilityState === 'visible'
        ) {
          void getNotifications(1, false, 1)
            .then((page) => {
              const newest = page.items[0]
              if (newest && !newest.isRead && mountedUserRef.current === activeUser) {
                showLiveToast(newest)
              }
            })
            .catch(() => {})
        }
        return count
      })
      .catch(() => {
        if (mountedUserRef.current === activeUser && entry.epoch === mutationEpochRef.current) {
          setUnreadStale(true)
        }
        return null
      })
      .finally(() => {
        if (inFlightRef.current === entry) {
          inFlightRef.current = null
        }
      })
    entry.promise = promise
    inFlightRef.current = entry
    return promise
  }, [showLiveToast, userId])

  // Reset baseline cleanly on user switch / sign-out
  useEffect(() => {
    mountedUserRef.current = userId
    prevCountRef.current = null
    lastToastedIdRef.current = null
    inFlightRef.current = null
    mutationEpochRef.current += 1
    pendingReadIdsRef.current.clear()
    setOptimisticReadIds(new Set())
    setPendingUnreadDelta(0)
    dismissToast()
    if (!userId) {
      setConfirmedUnreadCount(null)
      setUnreadStale(false)
      setRealtimeState('polling')
      setLastSyncedAt(null)
      return
    }
    void refreshUnread({ silentToast: true, force: true })
  }, [dismissToast, refreshUnread, userId])

  // SignalR realtime connection to /hubs/notifications with graceful polling fallback
  useEffect(() => {
    if (!enableSignalR || env.isMockMode || !userId || !hasAccessToken) {
      setRealtimeState('polling')
      return
    }
    let disposed = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    const activeUser = userId

    const hub = new HubConnectionBuilder()
      .withUrl(notificationHubUrl(env.apiBaseUrl), {
        accessTokenFactory: async () => {
          const current = sessionRef.current
          if (!current?.accessToken) throw new Error('Session expired')
          const expiresAt = Date.parse(current.expiresAtUtc)
          if (!current.expiresAtUtc || Number.isNaN(expiresAt) || expiresAt > Date.now() + 30_000) {
            return current.accessToken
          }
          const refreshed = await refreshAccessToken()
          if (!refreshed) throw new Error('Session expired')
          return refreshed
        },
      })
      .configureLogging(LogLevel.None)
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .build()

    hub.on('NotificationReceived', (payload: RealtimeNotificationPayload) => {
      if (disposed || mountedUserRef.current !== activeUser) return
      const item = mapRealtimePayload(payload)
      setLastSyncedAt(Date.now())
      setSyncVersion((v) => v + 1)
      if (item) {
        // Keep unread count unknown (null) until a server GET establishes the baseline.
        setConfirmedUnreadCount((current) => {
          if (current === null) return null
          const next = current + 1
          prevCountRef.current = next
          return next
        })
        if (document.visibilityState === 'visible') {
          showLiveToast(item)
        }
      }
      void refreshUnread({ silentToast: true })
    })

    hub.onreconnecting(() => {
      if (!disposed) setRealtimeState('reconnecting')
    })

    hub.onreconnected(() => {
      if (!disposed) {
        setRealtimeState('connected')
        void refreshUnread({ silentToast: true, force: true })
      }
    })

    const start = async () => {
      if (disposed) return
      setRealtimeState('connecting')
      try {
        await hub.start()
        if (!disposed) {
          setRealtimeState('connected')
        } else {
          await hub.stop().catch(() => {})
        }
      } catch {
        if (!disposed) {
          setRealtimeState('polling')
          retryTimer = setTimeout(() => void start(), SIGNALR_RETRY_MS)
        }
      }
    }

    hub.onclose(() => {
      if (!disposed) {
        setRealtimeState('polling')
        retryTimer = setTimeout(() => void start(), SIGNALR_RETRY_MS)
      }
    })

    void start()

    const heartbeat = setInterval(() => {
      if (hub.state === HubConnectionState.Connected) {
        void hub.invoke('Ping').catch(() => {})
      }
    }, SIGNALR_HEARTBEAT_MS)

    return () => {
      disposed = true
      clearInterval(heartbeat)
      if (retryTimer) clearTimeout(retryTimer)
      void hub.stop().catch(() => {})
      setRealtimeState('polling')
    }
  }, [enableSignalR, hasAccessToken, refreshUnread, showLiveToast, userId])

  // Adaptive realtime polling (slow safety catch-up when SignalR connected; 5s/10s fallback when polling)
  useEffect(() => {
    if (!userId) return
    const intervalMs = realtimeState === 'connected'
      ? CONNECTED_CATCHUP_POLL_MS
      : liveViewCount > 0 ? LIVE_VIEW_POLL_MS : ACTIVE_POLL_MS
    const pollIfVisible = () => {
      if (document.visibilityState === 'visible') void refreshUnread()
    }
    const timer = window.setInterval(pollIfVisible, intervalMs)
    return () => window.clearInterval(timer)
  }, [liveViewCount, realtimeState, refreshUnread, userId])

  // Instant sync on window focus, visibility return, network online, custom event, and cross-tab BroadcastChannel
  useEffect(() => {
    if (!userId) return
    const onLocalChange = () => {
      void refreshUnread({ silentToast: true })
    }
    const onVisibleOrFocus = () => {
      if (document.visibilityState === 'visible') void refreshUnread()
    }
    const onOnline = () => {
      void refreshUnread()
    }

    window.addEventListener('ai-pms:notifications-changed', onLocalChange)
    window.addEventListener('focus', onVisibleOrFocus)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisibleOrFocus)

    let channel: BroadcastChannel | null = null
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(CHANNEL_NAME)
        channel.onmessage = () => {
          void refreshUnread({ silentToast: true })
          setSyncVersion((v) => v + 1)
        }
      }
    } catch {
      channel = null
    }

    return () => {
      window.removeEventListener('ai-pms:notifications-changed', onLocalChange)
      window.removeEventListener('focus', onVisibleOrFocus)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisibleOrFocus)
      if (channel) {
        try { channel.close() } catch { /* ignore */ }
      }
    }
  }, [refreshUnread, userId])

  // Sync automatically on route transitions (after initial mount)
  useEffect(() => {
    if (mountedPathRef.current === location.pathname) return
    mountedPathRef.current = location.pathname
    if (userId) void refreshUnread()
  }, [location.pathname, refreshUnread, userId])

  const registerLiveView = useCallback(() => {
    setLiveViewCount((c) => c + 1)
    return () => {
      setLiveViewCount((c) => Math.max(0, c - 1))
    }
  }, [])

  const markReadOptimistic = useCallback(async (id: number, wasUnread = true): Promise<void> => {
    if (!userId || pendingReadIdsRef.current.has(id)) return
    const activeUser = userId
    pendingReadIdsRef.current.add(id)
    setOptimisticReadIds((prev) => {
      if (prev.has(id)) return prev
      const next = new Set(prev)
      next.add(id)
      return next
    })
    if (wasUnread) {
      setPendingUnreadDelta((delta) => delta + 1)
    }
    try {
      await markNotificationRead(id)
      if (mountedUserRef.current !== activeUser) return
      mutationEpochRef.current += 1
      if (wasUnread) {
        setConfirmedUnreadCount((current) => {
          if (current === null) return null
          const next = Math.max(0, current - 1)
          prevCountRef.current = next
          return next
        })
        setPendingUnreadDelta((delta) => Math.max(0, delta - 1))
      }
      pendingReadIdsRef.current.delete(id)
      // Always perform a fresh post-write readback (bypassing any pre-mutation in-flight GET).
      void refreshUnread({ silentToast: true, force: true })
      emitNotificationsChanged()
    } catch (reason) {
      pendingReadIdsRef.current.delete(id)
      if (mountedUserRef.current === activeUser) {
        setOptimisticReadIds((prev) => {
          if (!prev.has(id)) return prev
          const next = new Set(prev)
          next.delete(id)
          return next
        })
        if (wasUnread) {
          setPendingUnreadDelta((delta) => Math.max(0, delta - 1))
        }
        void refreshUnread({ silentToast: true, force: true })
      }
      throw reason
    }
  }, [refreshUnread, userId])

  const value = useMemo<NotificationLiveValue>(
    () => ({
      unreadCount,
      unreadStale,
      realtimeState,
      syncVersion,
      lastSyncedAt,
      optimisticReadIds,
      refreshUnread: () => refreshUnread({ silentToast: true }),
      markReadOptimistic,
      registerLiveView,
    }),
    [lastSyncedAt, markReadOptimistic, optimisticReadIds, realtimeState, refreshUnread, registerLiveView, syncVersion, unreadCount, unreadStale],
  )

  const toastCopy = toastItem ? notificationCopy(toastItem) : null
  const toastLink = toastItem ? resolveNotificationLink(toastItem, roles) : null

  const openToastItem = () => {
    if (!toastItem) return
    const target = toastItem
    dismissToast()
    if (!target.isRead) {
      void markReadOptimistic(target.id, true).catch(() => {})
    }
    if (toastLink) navigate(toastLink.url)
    else navigate('/notifications')
  }

  return (
    <NotificationLiveContext.Provider value={value}>
      {children}
      {toastItem && toastCopy && (
        <aside
          aria-live="polite"
          aria-label="Thông báo mới đến"
          className="notification-live-toast"
        >
          <span className="notification-live-toast__icon material-symbols-outlined" aria-hidden="true">
            {toastCopy.icon}
          </span>
          <div className="notification-live-toast__body">
            <div className="notification-live-toast__meta">
              <span className="notification-live-toast__tag">{toastCopy.label}</span>
              <span className="notification-live-toast__live-dot" aria-hidden="true" />
              <span className="notification-live-toast__time">Vừa đến</span>
            </div>
            <p className="notification-live-toast__title">{toastCopy.title}</p>
            <div className="notification-live-toast__actions">
              {toastLink ? (
                <Link
                  to={toastLink.url}
                  onClick={(e) => { e.preventDefault(); void openToastItem() }}
                  className="notification-live-toast__cta"
                >
                  {toastLink.label} →
                </Link>
              ) : (
                <button type="button" onClick={() => void openToastItem()} className="notification-live-toast__cta">
                  Mở thông báo →
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            className="notification-live-toast__close"
            aria-label="Đóng thông báo nổi"
            onClick={dismissToast}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
          </button>
        </aside>
      )}
    </NotificationLiveContext.Provider>
  )
}
