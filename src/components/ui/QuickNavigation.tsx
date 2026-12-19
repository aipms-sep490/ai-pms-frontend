import { TOUR_ANCHOR } from '../../features/onboarding/tour-anchors'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { env } from '../../app/config/env'
import { StudentJourneyContext } from '../../app/context/StudentJourneyContext'
import { getWorkspaceNavigation, utilityRouteRegistry } from '../../app/router/workspace-route-registry'
import type { WorkspaceAccess } from '../../app/context/workspace-access'
import { AuthSessionContext } from '../../features/auth/context/auth-session-context'
import { getNotifications } from '../../features/notifications/notifications-api'
import { notificationCopy } from '../../features/notifications/notification-copy'
import { resolveNotificationLink } from '../../features/notifications/notification-link-resolver'
import { taskStatusLabel } from '../../features/projects/utils/collaboration-workspace'
import { formatReportDate, reportStatusLabels } from '../../features/reports/report-types'
import { getProgressReports } from '../../services/api/progress-reports.api'
import { getProjects } from '../../services/api/projects.api'
import { getProjectTasks } from '../../services/api/tasks.api'
import { Modal } from './Modal'
import { displayLabel } from './display-label'
import { contextualNavigation, normalizeNavigationQuery } from './workspace-experience'
import './quick-navigation.css'

export type QuickNavigationGroup = 'Điều hướng' | 'Đồ án' | 'Công việc' | 'Báo cáo' | 'Thông báo'

const GROUP_ORDER: readonly QuickNavigationGroup[] = [
  'Điều hướng',
  'Đồ án',
  'Công việc',
  'Báo cáo',
  'Thông báo',
]

export interface QuickNavigationItem {
  id: string
  path: string
  title: string
  icon: string
  group?: QuickNavigationGroup
  category?: string
  meta?: string
  keywords?: string
}

function resolveActiveProjectScope(pathname: string, access: WorkspaceAccess, studentProjectId?: number | null): {
  projectId: number | null
  taskBase: string | null
  reportBase: string | null
} {
  if (access.identityRole === 'student') {
    const id = studentProjectId ?? access.projectId ?? null
    return id
      ? { projectId: id, taskBase: '/project/tasks', reportBase: '/project/reports' }
      : { projectId: null, taskBase: null, reportBase: null }
  }
  if (access.identityRole === 'lecturer') {
    const mentor = pathname.match(/^\/mentor\/projects\/([1-9]\d*)\/majors\/([1-9]\d*)(?:\/|$)/)
    if (mentor) {
      const base = `/mentor/projects/${mentor[1]}/majors/${mentor[2]}`
      return { projectId: Number(mentor[1]), taskBase: `${base}/tasks`, reportBase: `${base}/reports` }
    }
    const supervisor = pathname.match(/^\/supervisor\/projects\/([1-9]\d*)(?:\/|$)/)
    if (supervisor) {
      const base = `/supervisor/projects/${supervisor[1]}`
      return { projectId: Number(supervisor[1]), taskBase: `${base}/tasks`, reportBase: `${base}/reports` }
    }
    if (access.projectId) {
      const base = `/supervisor/projects/${access.projectId}`
      return { projectId: access.projectId, taskBase: `${base}/tasks`, reportBase: `${base}/reports` }
    }
  }
  return { projectId: null, taskBase: null, reportBase: null }
}

function projectDestinationForRole(role: WorkspaceAccess['identityRole'], projectId: number): string | null {
  if (role === 'student') return '/project/home'
  if (role === 'lecturer') return `/supervisor/projects/${projectId}/workspace`
  if (role === 'department') return `/department/projects/${projectId}/governance`
  return null
}

export function getQuickNavigationItems(access: WorkspaceAccess, pathname: string): QuickNavigationItem[] {
  const baseRoutes: QuickNavigationItem[] = getWorkspaceNavigation(access).map(route => ({
    id: route.id,
    path: route.path,
    title: route.title,
    icon: route.icon,
    group: 'Điều hướng',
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
          group: 'Điều hướng',
          category: 'Tiện ích chung',
        }))
    : []

  const roleQuickActions: QuickNavigationItem[] = access.identityRole === 'student'
    ? [
        { id: 'quick-student-stages', path: '/project/stages', title: 'Tiến trình các Chặng 1–3', icon: 'flag', group: 'Điều hướng' as const, category: 'Lối tắt nhanh' },
        ...(env.workingAgreementEnabled
          ? [{ id: 'quick-student-agreement', path: '/project/agreement', title: 'Cam kết làm việc nhóm', icon: 'handshake', group: 'Điều hướng' as const, category: 'Lối tắt nhanh' }]
          : []),
        ...(env.peerEvaluationEnabled
          ? [{ id: 'quick-student-peer', path: '/project/peer-contribution', title: 'Đánh giá chéo nội bộ', icon: 'groups', group: 'Điều hướng' as const, category: 'Lối tắt nhanh' }]
          : []),
      ]
    : access.identityRole === 'department'
      ? [
          { id: 'quick-dept-stages', path: '/department/stage-reviews', title: 'Tổ chức Phiên Chặng 1–3', icon: 'fact_check', group: 'Điều hướng' as const, category: 'Lối tắt nhanh' },
          { id: 'quick-dept-councils', path: '/department/council-proposals', title: 'Đề xuất Hội đồng bảo vệ', icon: 'gavel', group: 'Điều hướng' as const, category: 'Lối tắt nhanh' },
        ]
      : access.identityRole === 'admin'
        ? [
            { id: 'quick-admin-org', path: '/admin/organization', title: 'Tổ chức & Bộ môn', icon: 'apartment', group: 'Điều hướng' as const, category: 'Quản trị' },
            { id: 'quick-admin-rbac', path: '/admin/audit-security', title: 'Kiểm toán & Ma trận quyền', icon: 'admin_panel_settings', group: 'Điều hướng' as const, category: 'Quản trị' },
          ]
        : []

  const contextualItems: QuickNavigationItem[] = contextualNavigation(pathname, access.identityRole).map(item => ({
    ...item,
    group: 'Điều hướng' as const,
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
          { id: 'quick-notifications', path: '/notifications', title: 'Thông báo', icon: 'notifications', group: 'Điều hướng' as const, category: 'Tài khoản' },
          { id: 'quick-security', path: '/profile/security', title: 'Đổi mật khẩu & Bảo mật', icon: 'lock', group: 'Điều hướng' as const, category: 'Tài khoản' },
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
  const auth = useContext(AuthSessionContext)
  const journey = useContext(StudentJourneyContext)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [liveEntities, setLiveEntities] = useState<QuickNavigationItem[]>([])
  const resultsRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const cacheRef = useRef<{ key: string; fetchedAt: number; items: QuickNavigationItem[] } | null>(null)
  const enabled = access.identityRole !== 'unknown'
  const isSignedIn = Boolean(auth?.session?.accessToken)
  const userId = auth?.session?.user?.id ?? 0
  const studentProject = journey?.project ?? null

  const activeScope = useMemo(
    () => resolveActiveProjectScope(location.pathname, access, studentProject?.id),
    [location.pathname, access, studentProject?.id],
  )

  useEffect(() => {
    if (!open || !enabled || !isSignedIn) return
    const cacheKey = `${userId}:${access.identityRole}:${activeScope.projectId ?? 0}:${activeScope.taskBase ?? ''}`
    if (cacheRef.current && cacheRef.current.key === cacheKey && Date.now() - cacheRef.current.fetchedAt < 30_000) {
      setLiveEntities(cacheRef.current.items)
      return
    }

    const controller = new AbortController()
    let active = true

    const loadLiveEntities = async () => {
      const entityItems: QuickNavigationItem[] = []

      // Seed current student project immediately if already loaded in context
      if (access.identityRole === 'student' && studentProject) {
        entityItems.push({
          id: `entity-project-${studentProject.id}`,
          path: '/project/home',
          title: studentProject.code ? `${studentProject.code} · ${studentProject.title}` : studentProject.title,
          icon: 'folder_special',
          group: 'Đồ án',
          meta: studentProject.teamName || studentProject.code || 'Đồ án của nhóm',
          keywords: `${studentProject.code ?? ''} ${studentProject.title} ${studentProject.teamName ?? ''} PRJ-${studentProject.id}`,
        })
      }

      const shouldFetchProjects =
        access.identityRole === 'lecturer'
        || access.identityRole === 'department'
        || (access.identityRole === 'student' && !studentProject)

      const projectsPromise = shouldFetchProjects
        ? getProjects({ page: 1, pageSize: 20 }).catch(() => null)
        : Promise.resolve(null)

      const tasksPromise = activeScope.projectId && activeScope.taskBase
        ? getProjectTasks(activeScope.projectId, { page: 1, pageSize: 15 }, controller.signal).catch(() => null)
        : Promise.resolve(null)

      const reportsPromise = activeScope.projectId && activeScope.reportBase
        ? getProgressReports(activeScope.projectId, { page: 1, pageSize: 10 }, controller.signal).catch(() => null)
        : Promise.resolve(null)

      const notificationsPromise = getNotifications(1, undefined, 10).catch(() => null)

      const [projectsRes, tasksRes, reportsRes, notificationsRes] = await Promise.all([
        projectsPromise,
        tasksPromise,
        reportsPromise,
        notificationsPromise,
      ])

      if (!active || controller.signal.aborted) return

      if (projectsRes?.items?.length) {
        for (const project of projectsRes.items) {
          const dest = projectDestinationForRole(access.identityRole, project.id)
          if (!dest) continue
          const code = project.code?.trim() || `PRJ-${project.id}`
          entityItems.push({
            id: `entity-project-${project.id}`,
            path: dest,
            title: `${code} · ${project.title}`,
            icon: 'folder_special',
            group: 'Đồ án',
            meta: project.teamName || displayLabel(project.status),
            keywords: `${code} PRJ-${project.id} ${project.title} ${project.teamName ?? ''} ${project.status}`,
          })
        }
      }

      if (tasksRes?.items?.length && activeScope.taskBase) {
        for (const task of tasksRes.items) {
          entityItems.push({
            id: `entity-task-${task.id}`,
            path: `${activeScope.taskBase}/${task.id}`,
            title: task.title,
            icon: 'task_alt',
            group: 'Công việc',
            meta: taskStatusLabel(task.status),
            keywords: `#${task.id} ${task.status} ${task.priority ?? ''}`,
          })
        }
      }

      if (reportsRes?.items?.length && activeScope.reportBase) {
        for (const report of reportsRes.items) {
          const periodLabel = `${formatReportDate(report.periodStart)} – ${formatReportDate(report.periodEnd)}`
          entityItems.push({
            id: `entity-report-${report.id}`,
            path: `${activeScope.reportBase}/${report.id}`,
            title: report.summary?.trim() || `Báo cáo kỳ ${periodLabel}`,
            icon: 'assignment',
            group: 'Báo cáo',
            meta: `${formatReportDate(report.periodStart)} · ${reportStatusLabels[report.status] ?? report.status}`,
            keywords: `${periodLabel} ${report.submittedByName ?? ''} ${report.reportType} ${report.status}`,
          })
        }
      }

      if (notificationsRes?.items?.length) {
        for (const notification of notificationsRes.items) {
          const copy = notificationCopy(notification)
          const link = resolveNotificationLink(notification, access.identityRoles)
          entityItems.push({
            id: `entity-notification-${notification.id}`,
            path: link?.url ?? '/notifications',
            title: copy.title || notification.title || 'Thông báo mới',
            icon: copy.icon || 'notifications',
            group: 'Thông báo',
            meta: notification.isRead ? 'Đã đọc' : 'Chưa đọc',
            keywords: `${notification.title} ${notification.content} ${copy.content ?? ''} ${notification.notificationType}`,
          })
        }
      }

      cacheRef.current = { key: cacheKey, fetchedAt: Date.now(), items: entityItems }
      setLiveEntities(entityItems)
    }

    void loadLiveEntities()
    return () => {
      active = false
      controller.abort()
    }
  }, [open, enabled, isSignedIn, userId, access.identityRole, access.identityRoles, activeScope.projectId, activeScope.taskBase, activeScope.reportBase, studentProject])

  const baseItems = useMemo(
    () => getQuickNavigationItems(access, location.pathname),
    [access, location.pathname],
  )
  const routes = useMemo(() => {
    const seen = new Set(baseItems.map(item => item.path))
    return [
      ...baseItems,
      ...extraItems
        .filter(item => {
          if (seen.has(item.path)) return false
          seen.add(item.path)
          return true
        })
        .map(item => ({ ...item, group: item.group ?? ('Điều hướng' as QuickNavigationGroup) })),
    ]
  }, [baseItems, extraItems])

  const normalized = normalizeNavigationQuery(query)

  const groupedResults = useMemo(() => {
    const matchesQuery = (item: QuickNavigationItem) => {
      if (!normalized) return true
      return (
        normalizeNavigationQuery(item.title).includes(normalized)
        || (item.group ? normalizeNavigationQuery(item.group).includes(normalized) : false)
        || (item.category ? normalizeNavigationQuery(item.category).includes(normalized) : false)
        || (item.meta ? normalizeNavigationQuery(item.meta).includes(normalized) : false)
        || (item.keywords ? normalizeNavigationQuery(item.keywords).includes(normalized) : false)
      )
    }

    const buckets = new Map<QuickNavigationGroup, QuickNavigationItem[]>()
    for (const group of GROUP_ORDER) buckets.set(group, [])

    for (const item of routes) {
      if (!matchesQuery(item)) continue
      const group = item.group ?? 'Điều hướng'
      buckets.get(group)?.push(item)
    }

    const entityLimit = normalized ? 6 : 4
    for (const item of liveEntities) {
      if (!matchesQuery(item)) continue
      const group = item.group ?? 'Đồ án'
      const list = buckets.get(group)
      if (list && list.length < entityLimit) {
        list.push(item)
      }
    }

    return GROUP_ORDER
      .map(group => ({ group, items: buckets.get(group) ?? [] }))
      .filter(section => section.items.length > 0)
  }, [routes, liveEntities, normalized])

  const flatResults = useMemo(
    () => groupedResults.flatMap(section => section.items),
    [groupedResults],
  )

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
        <span className="quick-navigation-label">Tìm nhanh</span>
        <kbd>Ctrl K</kbd>
      </button>
      {open && (
        <Modal
          open
          initialFocusRef={searchRef}
          title="Tìm nhanh & Điều hướng"
          description="Đi nhanh đến chức năng, đồ án (PRJ-*), công việc, báo cáo tuần hoặc thông báo."
          onClose={() => setOpen(false)}
        >
          <label className="quick-navigation-search">
            <span className="material-symbols-outlined" aria-hidden="true">search</span>
            <input
              ref={searchRef}
              aria-label="Tên chức năng"
              value={query}
              placeholder="Ví dụ: PRJ-, công việc, báo cáo tuần, hội đồng…"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && flatResults[0]) {
                  event.preventDefault()
                  choose(flatResults[0].path)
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
            {groupedResults.map(section => (
              <div key={section.group} className="quick-navigation-group" role="group" aria-label={section.group}>
                <p className="quick-navigation-group-heading">{section.group}</p>
                {section.items.map(item => (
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
            ))}
          </div>
          {!flatResults.length && (
            <p className="quick-navigation-empty">Không tìm thấy chức năng hoặc mục phù hợp. Thử tên ngắn hơn hoặc bỏ dấu tiếng Việt.</p>
          )}
          <p className="quick-navigation-help">↑ ↓ để chọn · Enter để mở · Esc để đóng</p>
        </Modal>
      )}
    </>
  )
}
