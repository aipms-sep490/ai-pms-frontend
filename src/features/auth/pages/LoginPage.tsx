import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { Button } from '../../../components/ui/Button'
import { useAuthSession } from '../context/useAuthSession'
import { getHomePath } from '../utils/role-access'
import { clearExplicitLogout, resolveIntendedDestination } from '../utils/intended-destination'
import { GoogleLoginButton } from '../components/GoogleLoginButton'
import { LoginPrismSculpture } from '../components/LoginPrismSculpture'
import { BrandLogo } from '../../../components/ui/BrandLogo'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import './auth-pages.css'
import './login-design.css'

function getLoginErrorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 429) return 'Bạn đã gửi quá nhiều yêu cầu đăng nhập. Hãy chờ một lúc rồi thử lại.'
    if (error.status === 401) return 'Email hoặc mật khẩu không chính xác.'
    if (error.status === 403) return 'Tài khoản chưa hoạt động hoặc không được phép đăng nhập.'
    if (error.status === 400) return 'Thông tin đăng nhập chưa hợp lệ. Hãy kiểm tra lại email và mật khẩu.'
  }
  return 'Không thể kết nối dịch vụ xác thực. Hãy thử lại sau.'
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, session, status } = useAuthSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const isSubmitting = status === 'authenticating' || status === 'refreshing'

  useEffect(() => {
    document.title = 'Đăng nhập · AIPMS'
    clearExplicitLogout()
  }, [])

  if (status === 'authenticated' && session) {
    return <Navigate to={resolveIntendedDestination(location.state, getHomePath(session.user), session.user)} replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    setFieldErrors({})
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email)) {
      setFieldErrors({ email: 'Nhập địa chỉ email hợp lệ.' })
      return
    }
    if (!password) {
      setFieldErrors({ password: 'Nhập mật khẩu để tiếp tục.' })
      return
    }
    try {
      const authenticatedSession = await login({ email: email.trim(), password })
      navigate(
        resolveIntendedDestination(location.state, getHomePath(authenticatedSession.user), authenticatedSession.user),
        { replace: true },
      )
    } catch (error: unknown) {
      setFormError(getLoginErrorMessage(error))
    }
  }

  return (
    <main className="login-page">
      <div className="login-shell">
        <aside className="login-story" aria-label="Giới thiệu hệ thống AIPMS">
          <div className="login-story-header">
            <h2>Quản lý đồ án<br />học thuật</h2>
            <p className="login-story-caption">Sinh viên · Giảng viên · Bộ môn</p>
          </div>

          <div className="login-story-stage">
            <LoginPrismSculpture />
          </div>
        </aside>

        <div className="login-form-side">
          <header className="login-form-topbar">
            <BrandLogo />
          </header>

          <section className="login-form-panel" aria-labelledby="login-title">
            <h1 className="auth-login-title" id="login-title">Đăng nhập</h1>
            {(location.state as { passwordChanged?: boolean } | null)?.passwordChanged && (
              <InlineAlert tone="success" className="mt-3">Mật khẩu đã được đổi. Hãy đăng nhập lại bằng mật khẩu mới.</InlineAlert>
            )}
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="login-field">
                <label htmlFor="login-email">Email</label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  placeholder="Nhập địa chỉ email"
                  spellCheck={false}
                  autoCapitalize="none"
                  value={email}
                  onChange={(event) => { setEmail(event.target.value); setFieldErrors(current => ({ ...current, email: undefined })); setFormError(null) }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                  disabled={isSubmitting}
                />
                {fieldErrors.email && <p id="login-email-error" className="auth-field-error" role="alert">{fieldErrors.email}</p>}
              </div>

              <div className="login-field">
                <label htmlFor="login-password">Mật khẩu</label>
                <div className="login-password-field">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Nhập mật khẩu"
                    value={password}
                    onChange={(event) => { setPassword(event.target.value); setFieldErrors(current => ({ ...current, password: undefined })); setFormError(null) }}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                    disabled={isSubmitting}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    aria-pressed={showPassword}
                    disabled={isSubmitting}
                    onClick={() => setShowPassword(value => !value)}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
                {fieldErrors.password && <p id="login-password-error" className="auth-field-error" role="alert">{fieldErrors.password}</p>}
              </div>

              <div className="login-forgot-row">
                <Link to="/forgot-password">Quên mật khẩu?</Link>
              </div>

              {formError && <InlineAlert id="login-error" tone="error" className="mt-1">{formError}</InlineAlert>}

              <Button
                className="auth-submit"
                type="submit"
                disabled={isSubmitting}
                icon={isSubmitting ? undefined : 'login'}
              >
                {isSubmitting ? 'Đang xác thực…' : 'Đăng nhập'}
              </Button>
            </form>

            <div className="auth-divider" role="separator">hoặc</div>
            <GoogleLoginButton />
          </section>

          <footer className="login-form-footer">
            <span>AI-PMS</span>
            <span>Chưa có tài khoản? Liên hệ cán bộ bộ môn.</span>
          </footer>
        </div>
      </div>
    </main>
  )
}
