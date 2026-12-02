import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ProtectedRoute } from './ProtectedRoute'
import { AuthSessionContext } from '../context/auth-session-context'
import type { AuthSessionStatus, LoginSession } from '../types/auth.types'

const sampleSession: LoginSession = {
  tokenType: 'Bearer',
  accessToken: 'tok-1',
  refreshToken: 'ref-1',
  expiresAtUtc: '2026-12-03T00:00:00Z',
  refreshTokenExpiresAtUtc: '2026-12-10T00:00:00Z',
  user: {
    id: 1,
    email: 'sv@fpt.edu.vn',
    fullName: 'Nguyen Van A',
    roles: ['STUDENT'],
  },
}

function StatefulDraftForm() {
  const [text, setText] = useState('')
  return (
    <input
      aria-label="Draft note"
      value={text}
      onChange={e => setText(e.target.value)}
    />
  )
}

function makeCtx(status: AuthSessionStatus, session: LoginSession | null) {
  return {
    session,
    status,
    error: null,
    login: vi.fn(),
    acceptExternalLogin: vi.fn(),
    refreshProfile: vi.fn(),
    updateProfile: vi.fn(),
    logout: vi.fn(),
    restoreSession: vi.fn(),
  }
}

describe('ProtectedRoute (E2E-01)', () => {
  it('keeps mounted children and local form state intact during background token refresh', () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={['/work']}>
        <AuthSessionContext.Provider value={makeCtx('authenticated', sampleSession)}>
          <Routes>
            <Route path="/work" element={<ProtectedRoute><StatefulDraftForm /></ProtectedRoute>} />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    const input = screen.getByLabelText('Draft note') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Unsaved work' } })
    expect(input.value).toBe('Unsaved work')

    rerender(
      <MemoryRouter initialEntries={['/work']}>
        <AuthSessionContext.Provider value={makeCtx('refreshing', sampleSession)}>
          <Routes>
            <Route path="/work" element={<ProtectedRoute><StatefulDraftForm /></ProtectedRoute>} />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect((screen.getByLabelText('Draft note') as HTMLInputElement).value).toBe('Unsaved work')
  })

  it('redirects unauthenticated users to /login (negative guard)', () => {
    render(
      <MemoryRouter initialEntries={['/work']}>
        <AuthSessionContext.Provider value={makeCtx('unauthenticated', null)}>
          <Routes>
            <Route path="/work" element={<ProtectedRoute><StatefulDraftForm /></ProtectedRoute>} />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(screen.getByText('Login Page')).toBeTruthy()
  })
})
