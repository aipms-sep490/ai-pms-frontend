import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  getCurrentUser,
  login as requestLogin,
  logout as requestLogout,
  refresh as requestRefresh,
  updateMyProfile as requestProfileUpdate,
  type EditableProfile,
} from '../api/auth-api'
import { AuthSessionContext } from './auth-session-context'
import type {
  AuthSessionStatus,
  AuthUser,
  LoginCredentials,
  LoginSession,
} from '../types/auth.types'
import { HttpError, configureHttpAuthentication } from '../../../services/http/http-client'
import { clearUploadPolicyCache } from '../../../services/api/upload-policies.api'

const SESSION_STORAGE_KEY = 'ai-pms.auth-session'

function readStoredSession(): LoginSession | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LoginSession>
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.expiresAtUtc || !parsed.refreshTokenExpiresAtUtc) return null
    return parsed as LoginSession
  } catch {
    return null
  }
}

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<LoginSession | null>(null)
  const [status, setStatus] = useState<AuthSessionStatus>('restoring')
  const [error, setError] = useState<Error | null>(null)
  const sessionRef = useRef<LoginSession | null>(null)

  const persistSession = useCallback((nextSession: LoginSession) => {
    sessionRef.current = nextSession
    setSession(nextSession)
    if (typeof window !== 'undefined') {
      localStorage.setItem('token', nextSession.accessToken)
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession))
    }
  }, [])

  const clearSession = useCallback((nextStatus: AuthSessionStatus = 'unauthenticated') => {
    clearUploadPolicyCache()
    sessionRef.current = null
    setSession(null)
    if (typeof window !== 'undefined') {
      localStorage.removeItem('token')
      localStorage.removeItem(SESSION_STORAGE_KEY)
    }
    setStatus(nextStatus)
  }, [])

  const refreshSession = useCallback(async (): Promise<string> => {
    const current = sessionRef.current ?? readStoredSession()
    if (!current?.refreshToken) throw new HttpError('No refresh session is available.', 401)

    setStatus('refreshing')
    setError(null)
    const refreshed = await requestRefresh(current.refreshToken)
    const user = await getCurrentUser(refreshed.accessToken, undefined, true)
    const nextSession = { ...refreshed, user }
    persistSession(nextSession)
    setStatus('authenticated')
    return nextSession.accessToken
  }, [persistSession])

  const restoreSession = useCallback(async () => {
    setStatus('restoring')
    setError(null)
    const stored = readStoredSession()
    if (!stored) {
      clearSession('unauthenticated')
      return
    }

    sessionRef.current = stored
    try {
      const user = await getCurrentUser(stored.accessToken, undefined, true)
      persistSession({ ...stored, user })
      setStatus('authenticated')
    } catch (reason: unknown) {
      if (!(reason instanceof HttpError) || reason.status !== 401) {
        setSession(null)
        setStatus('auth_error')
        setError(reason instanceof Error ? reason : new Error('Session restoration failed.'))
        return
      }

      try {
        await refreshSession()
      } catch (refreshReason: unknown) {
        clearSession('session_expired')
        setError(refreshReason instanceof Error ? refreshReason : new Error('Session refresh failed.'))
      }
    }
  }, [clearSession, persistSession, refreshSession])

  useEffect(() => configureHttpAuthentication({
    refresh: refreshSession,
    onSessionExpired: () => clearSession('session_expired'),
  }), [clearSession, refreshSession])

  useEffect(() => {
    void restoreSession()
  }, [restoreSession])

  const login = useCallback(async (credentials: LoginCredentials) => {
    setStatus('authenticating')
    setError(null)
    try {
      const authenticatedSession = await requestLogin(credentials)
      const user = await getCurrentUser(authenticatedSession.accessToken, undefined, true)
      persistSession({ ...authenticatedSession, user })
      setStatus('authenticated')
      return { ...authenticatedSession, user }
    } catch (reason: unknown) {
      const authError = reason instanceof Error ? reason : new Error('Authentication request failed.')
      clearSession('unauthenticated')
      setError(authError)
      throw authError
    }
  }, [clearSession, persistSession])

  const acceptExternalLogin = useCallback(async (authenticatedSession: LoginSession) => {
    const user = await getCurrentUser(authenticatedSession.accessToken, undefined, true)
    const nextSession = { ...authenticatedSession, user }
    persistSession(nextSession)
    setStatus('authenticated')
    return nextSession
  }, [persistSession])

  const logout = useCallback(async () => {
    const refreshToken = sessionRef.current?.refreshToken ?? readStoredSession()?.refreshToken
    try {
      if (refreshToken) await requestLogout(refreshToken)
    } finally {
      clearSession('unauthenticated')
    }
  }, [clearSession])

  const refreshProfile = useCallback(async () => {
    const current = sessionRef.current
    if (!current) return
    setStatus('refreshing')
    setError(null)
    try {
      const user: AuthUser = await getCurrentUser(current.accessToken)
      const latest = sessionRef.current ?? current
      persistSession({ ...latest, user })
      setStatus('authenticated')
    } catch (reason: unknown) {
      setStatus(sessionRef.current ? 'authenticated' : 'session_expired')
      setError(reason instanceof Error ? reason : new Error('Profile refresh failed.'))
    }
  }, [persistSession])

  const updateProfile = useCallback(async (profile: EditableProfile) => {
    const current = sessionRef.current
    if (!current) throw new HttpError('Authentication is required.', 401)
    const updated = await requestProfileUpdate(profile)
    const latest = sessionRef.current ?? current
    persistSession({
      ...latest,
      user: {
        ...latest.user,
        fullName: updated.fullName,
        phone: updated.phone ?? null,
        title: updated.title ?? null,
      },
    })
    return updated
  }, [persistSession])

  const value = useMemo(
    () => ({ session, status, error, login, acceptExternalLogin, refreshProfile, updateProfile, logout, restoreSession }),
    [session, status, error, login, acceptExternalLogin, refreshProfile, updateProfile, logout, restoreSession],
  )

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>
}
