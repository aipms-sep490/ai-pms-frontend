import { Link, useLocation, useNavigate } from 'react-router-dom'
import { env } from '../../app/config/env'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useExecutionAccess } from './context/ExecutionAccessContext'
import './project-section-navigation.css'

interface SubTabItem {
  segment: string
  label: string
  icon?: string
}

interface PrimaryTabItem {
  id: string
  segment: string
  label: string
  icon: string
  matchSegments: readonly string[]
  subTabs?: readonly SubTabItem[]
}

/** Mounted only after the route has verified the persisted project assignment. */
export function ProjectSectionNavigation() {
  const access = useExecutionAccess()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  // Keep the video room focused on the call; its own return control remains available.
  if (pathname.endsWith('/video')) return null

  const isMentor = access.actor === 'mentor'

  const primaryTabs: readonly PrimaryTabItem[] = [
    {
      id: 'workspace',
      segment: 'workspace',
      label: 'Tổng quan & AI',
      icon: 'dashboard',
      matchSegments: ['workspace', 'ai'],
      ...(!isMentor && (env.aiAdvisoryEnabled || env.aiProgressRiskEnabled)
        ? {
            subTabs: [
              { segment: 'workspace', label: 'Tổng quan', icon: 'dashboard' },
              { segment: 'ai', label: 'Phân tích AI & Rủi ro', icon: 'neurology' },
            ],
          }
        : {}),
    },
    {
      id: 'review-gates',
      segment: 'review-gates',
      label: 'Chặng 1–3 & Góp ý',
      icon: 'flag_circle',
      matchSegments: ['review-gates'],
    },
    {
      id: 'tasks',
      segment: 'tasks',
      label: 'Công việc & Tiến độ',
      icon: 'checklist',
      matchSegments: ['tasks', 'milestones', 'gantt'],
      subTabs: [
        { segment: 'tasks', label: 'Công việc', icon: 'checklist' },
        { segment: 'milestones', label: 'Cột mốc', icon: 'flag' },
        { segment: 'gantt', label: 'Gantt', icon: 'view_timeline' },
      ],
    },
    {
      id: 'reports',
      segment: 'reports',
      label: 'Báo cáo & Họp',
      icon: 'assignment',
      matchSegments: ['reports', 'progress', 'meetings'],
      subTabs: [
        { segment: 'reports', label: 'Báo cáo tuần', icon: 'assignment' },
        { segment: 'meetings', label: 'Lịch họp', icon: 'calendar_month' },
      ],
    },
    {
      id: 'deliverables',
      segment: 'deliverables',
      label: 'Tài liệu & Tiêu chí',
      icon: 'folder_open',
      matchSegments: ['deliverables', 'files', 'evidence', 'rubrics'],
      subTabs: [
        { segment: 'deliverables', label: 'Hạng mục', icon: 'description' },
        { segment: 'files', label: 'Kho tệp', icon: 'folder_open' },
        { segment: 'evidence', label: 'Sổ minh chứng', icon: 'verified' },
        { segment: 'rubrics', label: 'Tiêu chí tham khảo', icon: 'rule' },
      ],
    },
    {
      id: 'final-submission',
      segment: 'final-submission',
      label: 'Đóng góp & Bàn giao',
      icon: 'inventory_2',
      matchSegments: ['final-submission', 'contributions', 'peer-contribution', 'result', 'archive-view'],
      subTabs: [
        { segment: 'final-submission', label: 'Bàn giao cuối', icon: 'inventory_2' },
        { segment: 'contributions', label: 'Đóng góp', icon: 'diversity_3' },
        { segment: 'peer-contribution', label: 'Đánh giá chéo', icon: 'how_to_vote' },
        ...(!isMentor ? [{ segment: 'result', label: 'Kết quả FAP', icon: 'workspace_premium' }] : []),
      ],
    },
  ]

  const isSegmentActive = (segment: string) =>
    pathname === `${access.routeBase}/${segment}` || pathname.startsWith(`${access.routeBase}/${segment}/`)

  const activePrimary =
    primaryTabs.find((tab) => tab.matchSegments.some(isSegmentActive)) ?? primaryTabs[0]

  const mentorMajorName = isMentor && access.supervisor?.majorId
    ? `${access.project.majors?.find(m => m.majorId === access.supervisor?.majorId)?.majorName ?? 'Cố vấn chuyên ngành'} · Phạm vi: Ngành phụ trách + Chung`
    : null

  const backHref = isMentor ? '/lecturer/projects?role=mentor' : '/lecturer/projects'

  return (
    <section className="project-section-navigation">
      <div className="project-section-context">
        <Link to={backHref}>
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
          Danh sách đồ án
        </Link>
        <span title={access.project.title}>
          {access.project.code || access.project.title}{mentorMajorName ? ` · ${mentorMajorName}` : ''}
        </span>
        {access.readOnly && <StatusBadge tone="neutral" label="Chế độ chỉ xem" />}
      </div>
      {access.readOnly && (
        <p role="status" className="ex-notice">
          Đồ án đang ở chế độ chỉ xem. Các thao tác chỉnh sửa không còn khả dụng.
        </p>
      )}
      <select
        className="project-section-mobile"
        aria-label="Khu vực đồ án"
        value={activePrimary.segment}
        onChange={event => navigate(`${access.routeBase}/${event.target.value}`)}
      >
        {primaryTabs.map((tab) => (
          <option key={tab.id} value={tab.segment}>{tab.label}</option>
        ))}
      </select>
      <nav aria-label="Chuyển khu vực trong đồ án" className="project-section-primary-tabs">
        {primaryTabs.map((tab) => {
          const active = tab.id === activePrimary.id
          return (
            <Link
              key={tab.id}
              to={`${access.routeBase}/${tab.segment}`}
              aria-current={active ? 'page' : undefined}
              className={active ? 'is-active' : undefined}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">{tab.icon}</span>
              <span>{tab.label}</span>
            </Link>
          )
        })}
      </nav>
      {activePrimary.subTabs && activePrimary.subTabs.length > 0 && (
        <nav aria-label={`Mục con trong ${activePrimary.label}`} className="project-section-subtabs">
          {activePrimary.subTabs.map((sub) => {
            const subActive =
              isSegmentActive(sub.segment)
              || (sub.segment === 'reports' && isSegmentActive('progress'))
            return (
              <Link
                key={sub.segment}
                to={`${access.routeBase}/${sub.segment}`}
                aria-current={subActive ? 'page' : undefined}
                className={subActive ? 'is-active' : undefined}
              >
                {sub.icon && <span className="material-symbols-outlined text-[15px]" aria-hidden="true">{sub.icon}</span>}
                <span>{sub.label}</span>
              </Link>
            )
          })}
        </nav>
      )}
    </section>
  )
}
