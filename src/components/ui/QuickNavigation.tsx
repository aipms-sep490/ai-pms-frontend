import { TOUR_ANCHOR } from '../../features/onboarding/tour-anchors'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { env } from '../../app/config/env'
import { getWorkspaceNavigation, utilityRouteRegistry } from '../../app/router/workspace-route-registry'
import type { WorkspaceAccess } from '../../app/context/workspace-access'
import { Modal } from './Modal'
import { contextualNavigation, normalizeNavigationQuery } from './workspace-experience'
import './quick-navigation.css'

export interface QuickNavigationItem {
  id: string
  path: string
  title: string
  icon: string
  category?: string
  meta?: string
  keywords?: string
}

export function getQuickNavigationItems(access: WorkspaceAccess, pathname: string): QuickNavigationItem[] {
  const baseRoutes: QuickNavigationItem[] = getWorkspaceNavigation(access).map(route => ({
    id: route.id,
    path: route.path,
    title: route.title,
    icon: route.icon,
    category: route.group,
  }))
  const utilityItems: QuickNavigationItem[] = access.contextStatus === 'ready'
    ? utilityRouteRegistry
        .filter(route => route.featureEnabled !== false && route.identityRoles.some(r => access.identityRoles.includes(r)))
        .map(route => ({
          id: route.id,
          path: route.path,
          title: route.title,
          icon: route.icon,
          category: 'Tiện ích chung',
        }))
    : []

  const roleQuickActions: QuickNavigationItem[] = access.identityRole === 'student'
    ? [
        { id: 'quick-student-stages', path: '/project/stages', title: 'Tiến trình các Chặng 1–3', icon: 'flag', category: 'Lối tắt nhanh' },
        ...(env.workingAgreementEnabled
          ? [{ id: 'quick-student-agreement', path: '/project/agreement', title: 'Cam kết làm việc nhóm', icon: 'handshake', category: 'Lối tắt nhanh' }]
          : []),
        ...(env.peerEvaluationEnabled
          ? [{ id: 'quick-student-peer', path: '/project/peer-contribution', title: 'Đánh giá chéo nội bộ', icon: 'groups', category: 'Lối tắt nhanh' }]
          : []),
      ]
    : access.identityRole === 'department'
      ? [
          { id: 'quick-dept-stages', path: '/department/stage-reviews', title: 'Tổ chức Phiên Chặng 1–3', icon: 'fact_check', category: 'Lối tắt nhanh' },
          { id: 'quick-dept-councils', path: '/department/council-proposals', title: 'Đề xuất Hội đồng bảo vệ', icon: 'gavel', category: 'Lối tắt nhanh' },
        ]
      : access.identityRole === 'admin'
        ? [
            { id: 'quick-admin-org', path: '/admin/organization', title: 'Tổ chức & Bộ môn', icon: 'apartment', category: 'Quản trị' },
            { id: 'quick-admin-rbac', path: '/admin/audit-security', title: 'Kiểm toán & Ma trận quyền', icon: 'admin_panel_settings', category: 'Quản trị' },
          ]
        : []

  const contextualItems: QuickNavigationItem[] = contextualNavigation(pathname, access.identityRole).map(item => ({
    ...item,
    category: 'Đồ án hiện tại',
  }))

  const byPath = new Map<string, QuickNavigationItem>()
  const combined: QuickNavigationItem[] = [
    ...contextualItems,
    ...baseRoutes,
    ...roleQuickActions,
    ...utilityItems,
    ...(access.contextStatus === 'ready' && access.identityRole !== 'unknown'
      ? [
          { id: 'quick-notifications', path: '/notifications', title: 'Thông báo', icon: 'notifications', category: 'Tài khoản' },
          { id: 'quick-security', path: '/profile/security', title: 'Đổi mật khẩu & Bảo mật', icon: 'lock', category: 'Tài khoản' },
        ]
      : []),
  ]
  for (const item of combined) {
    const existing = byPath.get(item.path)
    if (!existing) {
      byPath.set(item.path, { ...item })
    } else if (item.title !== existing.title) {
      existing.keywords = [existing.keywords, item.title].filter(Boolean).join(' ')
    }
  }
  return Array.from(byPath.values())
}

export function QuickNavigation({
  access,
  extraItems = [],
}: {
  access: WorkspaceAccess
  extraItems?: readonly QuickNavigationItem[]
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const resultsRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const enabled = access.identityRole !== 'unknown'

  const baseItems = getQuickNavigationItems(access, location.pathname)
  const seen = new Set(baseItems.map(item => item.path))
  const routes = [
    ...baseItems,
    ...extraItems.filter(item => {
      if (seen.has(item.path)) return false
      seen.add(item.path)
      return true
    }),
  ]

  const normalized = normalizeNavigationQuery(query)
  const results = routes.filter(item => {
    if (!normalized) return true
    return (
      normalizeNavigationQuery(item.title).includes(normalized)
      || (item.category ? normalizeNavigationQuery(item.category).includes(normalized) : false)
      || (item.meta ? normalizeNavigationQuery(item.meta).includes(normalized) : false)
      || (item.keywords ? normalizeNavigationQuery(item.keywords).includes(normalized) : false)
    )
  })

  useEffect(() => {
    setOpen(false)
    setQuery('')
  }, [location.pathname])

  useEffect(() => {
    if (!enabled) return
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.altKey) {
        if (document.querySelector('dialog[open]') && !open) return
        event.preventDefault()
        setOpen(value => !value)
        setQuery('')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled, open])

  if (!enabled) return null

  const choose = (path: string) => {
    setOpen(false)
    setQuery('')
    navigate(path)
  }

  return (
    <>
      <button
        className="quick-navigation-trigger"
        data-tour={TOUR_ANCHOR.quickNav}
        type="button"
        onClick={() => { setQuery(''); setOpen(true) }}
        aria-label="Tìm chức năng"
        aria-keyshortcuts="Control+k Meta+k"
      >
        <span className="material-symbols-outlined" aria-hidden="true">search</span>
        <span className="quick-navigation-label">Tìm chức năng</span>
        <kbd>Ctrl K</kbd>
      </button>
      {open && (
        <Modal
          open
          initialFocusRef={searchRef}
          title="Đi đến chức năng"
          description="Tìm nhanh trong các chức năng dành cho tài khoản của bạn."
          onClose={() => setOpen(false)}
        >
          <label className="quick-navigation-search">
            <span className="material-symbols-outlined" aria-hidden="true">search</span>
            <input
              ref={searchRef}
              aria-label="Tên chức năng"
              value={query}
              placeholder="Ví dụ: công việc, lịch họp, đánh giá chặng…"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && results[0]) {
                  event.preventDefault()
                  choose(results[0].path)
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  resultsRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
                }
              }}
            />
          </label>
          <div
            className="quick-navigation-results"
            ref={resultsRef}
            onKeyDown={event => {
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
              const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
              const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
              const next = index + (event.key === 'ArrowDown' ? 1 : -1)
              if (buttons[next]) {
                event.preventDefault()
                buttons[next].focus()
              }
            }}
          >
            {results.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => choose(item.path)}
                aria-current={location.pathname === item.path ? 'page' : undefined}
              >
                <span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span>
                <span className="quick-navigation-title">{item.title}</span>
                {(item.category || item.meta) && (
                  <span className="quick-navigation-meta">
                    {[item.category, item.meta].filter(Boolean).join(' · ')}
                  </span>
                )}
                <span className="material-symbols-outlined quick-navigation-arrow" aria-hidden="true">arrow_forward</span>
              </button>
            ))}
          </div>
          {!results.length && (
            <p className="quick-navigation-empty">Không tìm thấy chức năng. Thử tên ngắn hơn hoặc bỏ dấu tiếng Việt.</p>
          )}
          <p className="quick-navigation-help">↑ ↓ để chọn · Enter để mở · Esc để đóng</p>
        </Modal>
      )}
    </>
  )
}
