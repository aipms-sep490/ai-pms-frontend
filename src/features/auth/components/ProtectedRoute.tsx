import { Navigate, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuthSession } from '../context/useAuthSession'
import { PageLoading } from '../../../components/ui/PageLoading'

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const location = useLocation()
  const { status, session, restoreSession } = useAuthSession()

  if (status === 'restoring' || (status === 'refreshing' && !session)) {
    return <PageLoading fullPage />
  }

  if (status === 'auth_error') {
    return (
      <main className="min-h-screen grid place-items-center bg-canvas p-6 text-center">
        <div>
          <p className="text-ink-soft">Không thể xác minh phiên đăng nhập hiện tại.</p>
          <button type="button" className="mt-3 min-h-11 px-4 text-primary underline" onClick={() => void restoreSession()}>
            Thử lại
          </button>
        </div>
      </main>
    )
  }

  if (status !== 'authenticated' && !(status === 'refreshing' && session)) {
    const from = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to="/login" replace state={{ from }} />
  }

  return <>{children}</>
}
