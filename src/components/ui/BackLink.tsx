import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import './workspace-system.css'

/** Use app history when available; explicit named back links (`exact`) navigate directly to `fallback`. */
export function BackLink({ fallback, exact = false, className, children }: { fallback: string; exact?: boolean; className?: string; children: ReactNode }) {
  const navigate = useNavigate()
  return <Link to={fallback} replace={!exact} className={className} onClick={event => {
    if (exact) return
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const index: unknown = window.history.state?.idx
    if (typeof index === 'number' && index > 0) {
      event.preventDefault()
      void navigate(-1)
    }
  }}>{children}</Link>
}
