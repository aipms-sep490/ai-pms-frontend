import type { AuthUser } from '../types/auth.types'
import type { WorkspaceRole } from './role-access'

export interface IntendedDestinationState {
  from?: unknown
  fromUserId?: unknown
  fromRole?: unknown
  loggedOut?: unknown
}

let explicitLogoutPending = false
let lastAuthenticatedUser: Pick<AuthUser, 'id' | 'roles'> | null = null

export function markExplicitLogout(): void {
  explicitLogoutPending = true
  lastAuthenticatedUser = null
}

export function isExplicitLogout(): boolean {
  return explicitLogoutPending
}

export function clearExplicitLogout(): void {
  explicitLogoutPending = false
}

export function recordLastAuthenticatedUser(user: Pick<AuthUser, 'id' | 'roles'> | null): void {
  lastAuthenticatedUser = user ? { id: user.id, roles: [...user.roles] } : null
}

export function getLastAuthenticatedUser(): Pick<AuthUser, 'id' | 'roles'> | null {
  return lastAuthenticatedUser
}

function inferWorkspaceRole(user?: Pick<AuthUser, 'roles'> | null): WorkspaceRole {
  const roles = (user?.roles ?? []).map((role) => role.toUpperCase())
  if (roles.includes('ADMIN')) return 'admin'
  if (roles.includes('DEPARTMENT_STAFF')) return 'department'
  if (roles.includes('LECTURER')) return 'lecturer'
  if (roles.includes('STUDENT')) return 'student'
  return 'unknown'
}

function isPathAllowedForRole(path: string, role: WorkspaceRole): boolean {
  if (role === 'unknown') return true
  const pathname = path.split(/[?#]/, 1)[0] || '/'
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return role === 'admin'
  if (pathname === '/department' || pathname.startsWith('/department/')) {
    return role === 'department' || role === 'admin'
  }
  if (
    pathname === '/lecturer' || pathname.startsWith('/lecturer/')
    || pathname === '/supervisor' || pathname.startsWith('/supervisor/')
    || pathname === '/mentor' || pathname.startsWith('/mentor/')
    || pathname === '/review' || pathname.startsWith('/review/')
    || pathname === '/evaluator' || pathname.startsWith('/evaluator/')
  ) {
    return role === 'lecturer'
  }
  if (
    pathname === '/project' || pathname.startsWith('/project/')
    || pathname === '/team' || pathname.startsWith('/team/')
    || pathname === '/topics' || pathname.startsWith('/topics/')
    || pathname === '/student' || pathname.startsWith('/student/')
    || pathname === '/onboarding' || pathname.startsWith('/onboarding/')
    || pathname === '/registration' || pathname.startsWith('/registration/')
  ) {
    return role === 'student'
  }
  return true
}

/** Only preserve same-origin application paths compatible with the signed-in user; never trust external or stale logout/cross-user redirect input. */
export function resolveIntendedDestination(
  state: unknown,
  fallback = '/project/workspace',
  user?: Partial<Pick<AuthUser, 'id' | 'roles'>> | null,
): string {
  const record = state as IntendedDestinationState | null
  if (record?.loggedOut === true) return fallback
  const from = record?.from
  if (typeof from !== 'string') return fallback
  if (!from.startsWith('/') || from.startsWith('//') || from.includes('://') || from.startsWith('/login')) return fallback

  const pathname = from.split(/[?#]/, 1)[0] || '/'
  if (user) {
    const hasSameUser = typeof record?.fromUserId === 'number'
      && typeof user.id === 'number'
      && record.fromUserId === user.id
    if (typeof record?.fromUserId === 'number' && typeof user.id === 'number' && !hasSameUser) {
      return fallback
    }
    const currentRole = inferWorkspaceRole(user as Pick<AuthUser, 'roles'>)
    if (typeof record?.fromRole === 'string' && currentRole !== 'unknown' && record.fromRole !== currentRole) {
      return fallback
    }
    if (!isPathAllowedForRole(from, currentRole)) {
      return fallback
    }
    // Never land a newly authenticated user on a stale /profile redirect unless the exact same user re-authenticated.
    if (pathname === '/profile' && !hasSameUser) {
      return fallback
    }
  } else if (pathname === '/profile') {
    return fallback
  }

  return from
}
