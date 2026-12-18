import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { useStudentJourney } from '../../../app/context'
import { EmbeddedWorkspaceProvider } from '../../../components/ui/EmbeddedWorkspaceContext'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { SubnavButtonTabs, type SubnavTabButtonItem } from '../../../components/ui/SubnavTabs'
import { ProjectPeriodCatalogPage } from '../../academic/pages/ProjectPeriodCatalogPage'
import { TeamManagementPage } from '../../teams/pages/TeamManagementPage'
import { ProjectWorkingAgreementPage } from '../../working-agreement/ProjectWorkingAgreementPage'
import { ProjectLifecyclePage } from './ProjectLifecyclePage'
import { TopicCataloguePage } from './TopicCataloguePage'
import './student-profile-team.css'

export type StudentProfileTeamTab = 'lifecycle' | 'team' | 'agreement' | 'topics-periods'

const ACTIVE_STATES = new Set(['ACTIVE', 'FINALSUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'])

/**
 * Unified 4-tab hub for Student "Hồ sơ & Thành viên" (/project/profile-team):
 * Tab 1: Hồ sơ đồ án · Tab 2: Thành viên nhóm · Tab 3: Cam kết nhóm · Tab 4: Đề tài & Kỳ đăng ký.
 */
export function StudentProfileTeamPage() {
  const navigate = useNavigate()
  const journey = useStudentJourney()
  const [searchParams, setSearchParams] = useSearchParams()
  const [catalogMode, setCatalogMode] = useState<'topics' | 'periods'>('topics')
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  const normalizedStatus = (journey.project?.status ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const isActiveProject = ACTIVE_STATES.has(normalizedStatus)

  const requestedTab = searchParams.get('tab') as StudentProfileTeamTab | null
  const validTabs: StudentProfileTeamTab[] = [
    'lifecycle',
    'team',
    ...(env.workingAgreementEnabled ? (['agreement'] as const) : []),
    'topics-periods',
  ]
  const defaultTab: StudentProfileTeamTab = journey.project ? 'lifecycle' : 'team'
  const activeTab: StudentProfileTeamTab = requestedTab && validTabs.includes(requestedTab)
    ? requestedTab
    : defaultTab

  const handleTabChange = (nextTab: StudentProfileTeamTab) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }

  const handleRefresh = async () => {
    setRefreshNonce((seq) => seq + 1)
    if (typeof journey.refreshAll !== 'function') return
    setRefreshing(true)
    try {
      await journey.refreshAll()
    } finally {
      setRefreshing(false)
    }
  }

  const tabs: SubnavTabButtonItem<StudentProfileTeamTab>[] = [
    { id: 'lifecycle', label: 'Hồ sơ đồ án', icon: 'badge' },
    { id: 'team', label: 'Thành viên nhóm', icon: 'groups' },
    ...(env.workingAgreementEnabled ? [{ id: 'agreement' as const, label: 'Cam kết nhóm', icon: 'handshake' }] : []),
    { id: 'topics-periods', label: 'Đề tài & Kỳ đăng ký', icon: 'lightbulb' },
  ]

  const teamCode = journey.team?.code || journey.team?.name

  return (
    <div className="workspace-page workspace-flat workspace-page--wide spt-page">
      <header className="ui-canvas-header spt-header">
        <div className="ui-canvas-header__left">
          <h1 className="ui-canvas-header__title">Hồ sơ &amp; Thành viên</h1>
          <div className="ui-canvas-header__meta">
            <span>Sinh viên</span>
            {journey.project?.code && (
              <>
                <span aria-hidden="true">·</span>
                <span className="spt-header__code">{journey.project.code}</span>
              </>
            )}
            {teamCode && (
              <>
                <span aria-hidden="true">·</span>
                <span>{teamCode}</span>
              </>
            )}
          </div>
        </div>

        <div className="ui-canvas-header__actions">
          {(normalizedStatus === 'SUBMITTED' || normalizedStatus === 'UNDERREVIEW') && (
            <Link to="/project/status" className="ex-button">
              Theo dõi thẩm định
            </Link>
          )}
          {activeTab === 'lifecycle' && (
            <IconActionButton
              bordered
              icon="refresh"
              label="Làm mới"
              loading={refreshing}
              disabled={refreshing}
              onClick={() => void handleRefresh()}
            />
          )}
        </div>
      </header>

      <SubnavButtonTabs
        items={tabs}
        activeId={activeTab}
        onChange={handleTabChange}
        ariaLabel="Khu vực Hồ sơ & Thành viên"
      />

      {activeTab === 'lifecycle' && (
        <EmbeddedWorkspaceProvider>
          <ProjectLifecyclePage refreshNonce={refreshNonce} />
        </EmbeddedWorkspaceProvider>
      )}

      {activeTab === 'team' && (
        <EmbeddedWorkspaceProvider>
          <TeamManagementPage />
        </EmbeddedWorkspaceProvider>
      )}

      {activeTab === 'agreement' && env.workingAgreementEnabled && (
        <EmbeddedWorkspaceProvider>
          <ProjectWorkingAgreementPage />
        </EmbeddedWorkspaceProvider>
      )}

      {activeTab === 'topics-periods' && (
        <div className="spt-catalog-wrap">
          <div className="ws-toolbar spt-catalog-toolbar">
            <div className="spt-catalog-toolbar__left">
              <div className="ws-toolbar__segments" role="group" aria-label="Chuyển danh mục tra cứu">
                <button
                  type="button"
                  className="ws-toolbar__segment"
                  aria-pressed={catalogMode === 'topics'}
                  onClick={() => setCatalogMode('topics')}
                >
                  Danh mục đề tài
                </button>
                <button
                  type="button"
                  className="ws-toolbar__segment"
                  aria-pressed={catalogMode === 'periods'}
                  onClick={() => setCatalogMode('periods')}
                >
                  Kỳ đăng ký đồ án
                </button>
              </div>

              {isActiveProject && (
                <span
                  className="spt-readonly-badge"
                  title="Đồ án của nhóm đã được kích hoạt thực hiện. Danh mục hiển thị tại đây để bạn đối chiếu và tra cứu."
                >
                  <span className="material-symbols-outlined" aria-hidden="true">visibility</span>
                  <span>Chỉ xem · Tra cứu</span>
                </span>
              )}
            </div>

            {catalogMode === 'topics' && !isActiveProject && (
              <div className="ws-toolbar__end">
                <button
                  type="button"
                  onClick={() => navigate('/project/source')}
                  className="spt-propose-btn"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">add_circle</span>
                  <span>Đề xuất đề tài riêng</span>
                </button>
              </div>
            )}
          </div>

          <EmbeddedWorkspaceProvider>
            {catalogMode === 'topics' ? <TopicCataloguePage /> : <ProjectPeriodCatalogPage />}
          </EmbeddedWorkspaceProvider>
        </div>
      )}
    </div>
  )
}
