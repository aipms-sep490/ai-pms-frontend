import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { HttpError } from '../../../services/http/http-client'
import { getGoogleChallenge, linkGoogle, loginWithGoogle } from '../api/auth-api'
import { useAuthSession } from '../context/useAuthSession'
import { getHomePath } from '../utils/role-access'
import { resolveIntendedDestination } from '../utils/intended-destination'

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: { client_id: string; nonce: string; callback: (response: { credential?: string }) => void }) => void
          renderButton: (element: HTMLElement, options: Record<string, unknown>) => void
        }
      }
    }
  }
}

let script: Promise<void> | null = null

function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (!script) {
    script = new Promise((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = 'https://accounts.google.com/gsi/client'
      tag.async = true
      const timeout = window.setTimeout(() => { script = null; tag.remove(); reject(new Error('Google Identity timed out.')) }, 15000)
      tag.onload = () => { window.clearTimeout(timeout); resolve() }
      tag.onerror = () => {
        window.clearTimeout(timeout)
        script = null
        tag.remove()
        reject(new Error('Google Identity could not load.'))
      }
      document.head.append(tag)
    })
  }
  return script
}

function errorMessage(error: unknown, purpose: 'LOGIN' | 'LINK' = 'LOGIN') {
  if (error instanceof HttpError && error.status === 403) return 'Nguồn truy cập này chưa được phép đăng nhập bằng Google.'
  if (error instanceof HttpError && error.status === 401) {
    return purpose === 'LINK'
      ? 'Mật khẩu hiện tại chưa đúng hoặc phiên xác thực Google đã hết hạn. Vui lòng kiểm tra mật khẩu và thử lại.'
      : 'Chưa thể đăng nhập bằng tài khoản Google này. Nếu chưa liên kết, hãy đăng nhập bằng mật khẩu và liên kết Google trong hồ sơ tài khoản.'
  }
  if (error instanceof HttpError && error.status === 409) return 'Tài khoản Google này đã được liên kết với tài khoản khác.'
  if (error instanceof HttpError && error.status === 429) return 'Bạn đã thử nhiều lần. Chờ một chút rồi thử lại.'
  return 'Chưa kết nối được với dịch vụ đăng nhập Google. Bạn có thể đăng nhập bằng mật khẩu hoặc thử lại.'
}

export function GoogleLoginButton({ purpose = 'LOGIN', currentPassword = '', onLinked }: { purpose?: 'LOGIN' | 'LINK'; currentPassword?: string; onLinked?: () => void } = {}) {
  const host = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const { acceptExternalLogin } = useAuthSession()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    let pending = false
    let expired = false
    let expiryTimer: ReturnType<typeof setTimeout> | undefined
    setLoading(true)
    setError(null)
    setBusy(false)
    host.current?.replaceChildren()
    void (async () => {
      try {
        const challenge = await getGoogleChallenge(purpose)
        if (!active) return
        expiryTimer = setTimeout(() => {
          expired = true
          if (active && !pending) { host.current?.replaceChildren(); setError('Phiên đăng nhập Google đã hết hạn. Chọn Thử lại để tiếp tục.') }
        }, Math.max(0, new Date(challenge.expiresAtUtc).getTime() - Date.now()))
        await loadGoogleScript()
        if (!active || !host.current) return
        if (!window.google) throw new Error('Google Identity did not initialize.')
        host.current.replaceChildren()
        window.google.accounts.id.initialize({
          client_id: challenge.clientId,
          nonce: challenge.nonce,
          callback: async (response) => {
            if (!active || pending || expired) return
            if (!response.credential || (purpose === 'LOGIN' && !acceptExternalLogin)) {
              setError('Không thể hoàn tất đăng nhập Google.')
              return
            }
            try {
              pending = true
              setBusy(true)
              if (purpose === 'LINK') {
                await linkGoogle(challenge.challengeId, response.credential, currentPassword)
                if (active) onLinked?.()
                return
              }
              if (!acceptExternalLogin) return
              const session = await loginWithGoogle(challenge.challengeId, response.credential)
              const completed = await acceptExternalLogin(session)
              if (active) navigate(resolveIntendedDestination(location.state, getHomePath(completed.user), completed.user), { replace: true })
            } catch (reason) {
              if (active) { expired = true; host.current?.replaceChildren(); setError(errorMessage(reason, purpose)) }
            } finally {
              pending = false
              if (active) setBusy(false)
            }
          },
        })
        window.google.accounts.id.renderButton(host.current, { theme: 'outline', size: 'large', shape: 'pill', width: Math.min(400, host.current.clientWidth || 320), text: purpose === 'LINK' ? 'continue_with' : 'signin_with', locale: 'vi' })
      } catch (reason) {
        if (active) setError(errorMessage(reason, purpose))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false; clearTimeout(expiryTimer) }
  }, [acceptExternalLogin, navigate, attempt, purpose, currentPassword, onLinked, location.state])

  return <div className="auth-google">
    <div className="auth-google-surface" hidden={busy || Boolean(error)}>
      <div ref={host} className="auth-google-host" aria-label={purpose === 'LINK' ? 'Liên kết tài khoản Google' : 'Đăng nhập với Google'} />
      {!loading && !busy && !error && (
        <p className="auth-google-hint">
          {purpose === 'LINK'
            ? 'Nếu nút Google chưa hiển thị, hãy tạm tắt trình chặn nội dung cho trang này hoặc bấm Thử lại.'
            : 'Nếu nút Google bị trình duyệt chặn hiển thị, bạn có thể đăng nhập bằng email & mật khẩu phía trên.'}
        </p>
      )}
    </div>
    {busy && <p className="auth-google-status" role="status">{purpose === 'LINK' ? 'Đang liên kết tài khoản Google…' : 'Đang xác thực tài khoản Google…'}</p>}
    {loading && <p className="auth-google-status" role="status">Đang tải đăng nhập Google…</p>}
    {error && (
      <InlineAlert
        tone="error"
        role="status"
        className="w-full text-left"
        action={
          <button
            type="button"
            className="inline-flex min-h-8 items-center rounded-md px-2.5 py-1 text-xs font-bold text-primary transition-colors hover:bg-card/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Thử lại
          </button>
        }
      >
        {error}
      </InlineAlert>
    )}
  </div>
}
