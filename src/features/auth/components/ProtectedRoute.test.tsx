import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ProtectedRoute } from './ProtectedRoute'
import { clearExplicitLogout, markExplicitLogout, recordLastAuthenticatedUser } from '../utils/intended-destination'

const auth = vi.hoisted(() => ({ useAuthSession: vi.fn() }))
vi.mock('../context/useAuthSession', () => auth)

afterEach(() => { cleanup(); clearExplicitLogout(); recordLastAuthenticatedUser(null); vi.resetAllMocks() })

function LoginSpy() {
  const location = useLocation()
  return <p data-testid="login-state">{JSON.stringify(location.state ?? null)}</p>
}

function page(status: string, path = '/project/status/123') {
  auth.useAuthSession.mockReturnValue({ status, restoreSession: vi.fn() })
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<><p>login</p><LoginSpy /></>} />
        <Route path="*" element={<ProtectedRoute><p>protected workspace</p></ProtectedRoute>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute', () => {
  it('does not flash protected UI while restoring', () => {
    page('restoring')
    expect(screen.getByRole('status', { name: 'Đang tải…' })).toBeDefined()
    expect(screen.queryByText('protected workspace')).toBeNull()
  })

  it('blocks anonymous navigation at login', () => {
    page('unauthenticated')
    expect(screen.getByText('login')).toBeDefined()
  })

  it('omits stale state.from when redirecting after an explicit logout (T07)', () => {
    markExplicitLogout()
    page('unauthenticated', '/profile')
    const state = JSON.parse(screen.getByTestId('login-state').textContent ?? 'null')
    expect(state).toEqual({ loggedOut: true })
    expect(state.from).toBeUndefined()
  })

  it('allows authenticated navigation', () => {
    page('authenticated')
    expect(screen.getByText('protected workspace')).toBeDefined()
  })
})
