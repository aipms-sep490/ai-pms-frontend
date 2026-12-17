import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { useStudentJourney } from '../../../app/context'
import { EmbeddedWorkspaceProvider } from '../../../components/ui/EmbeddedWorkspaceContext'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { SubnavButtonTabs, type SubnavTabButtonItem } from '../../../components/ui/SubnavTabs'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { ProjectPeriodCatalogPage } from '../../academic/pages/ProjectPeriodCatalogPage'
import { TeamManagementPage } from '../../teams/pages/TeamManagementPage'
import { ProjectWorkingAgreementPage } from '../../working-agreement/ProjectWorkingAgreementPage'
import { ProjectLifecyclePage } from './ProjectLifecyclePage'
import { TopicCataloguePage } from './TopicCataloguePage'

export type StudentProfileTeamTab = 'lifecycle' | 'team' | 'agreement' | 'topics-periods'

const ACTIVE_STATES = new Set(['ACTIVE', 'FINALSUBMISSION', 'EVALUATION', 'COMPLETED', 'ARCHIVED'])

/**
 * Unified 4-tab hub for Student "Nhóm, Hồ sơ & Cam kết" (/project/profile-team):
 * Tab 1: Hồ sơ đồ án · Tab 2: Thành viên nhóm · Tab 3: Cam kết nhóm · Tab 4: Đề tài & Kỳ đăng ký (read-only notice when ACTIVE).
 */
export function StudentProfileTeamPage() {
  const journey = useStudentJourney()
  const [searchParams, setSearchParams] = useSearchParams()
  const [catalogMode, setCatalogMode] = useState<'topics' | 'periods'>('topics')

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

  const tabs: SubnavTabButtonItem<StudentProfileTeamTab>[] = [
    { id: 'lifecycle', label: 'Hồ sơ đồ án', icon: 'badge' },
    { id: 'team', label: 'Thành viên nhóm', icon: 'groups' },
    ...(env.workingAgreementEnabled ? [{ id: 'agreement' as const, label: 'Cam kết nhóm', icon: 'handshake' }] : []),
    { id: 'topics-periods', label: 'Đề tài & Kỳ đăng ký', icon: 'lightbulb' },
  ]

  const teamCode = journey.team?.code || journey.team?.name
  const eyebrow = [journey.project?.code, teamCode].filter(Boolean).join(' · ') || 'Hồ sơ nhóm đồ án'

  return (
    <WorkspacePage
      size="wide"
      title="Nhóm, Hồ sơ & Cam kết"
      eyebrow={`Sinh viên · ${eyebrow}`}
      description="Quản lý hồ sơ đồ án, thành viên nhóm, cam kết hợp tác và tra cứu đề tài / kỳ đăng ký."
    >
      <SubnavButtonTabs
        items={tabs}
        activeId={activeTab}
        onChange={handleTabChange}
        ariaLabel="Khu vực Nhóm, Hồ sơ & Cam kết"
      />

      {activeTab === 'lifecycle' && (
        <EmbeddedWorkspaceProvider>
          <ProjectLifecyclePage />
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
        <div className="space-y-4">
          {isActiveProject && (
            <InlineAlert tone="info">
              <strong>Chế độ tra cứu (chỉ xem):</strong> Đồ án của nhóm đã được kích hoạt thực hiện. Danh mục đề tài và kỳ đăng ký hiển thị tại đây để bạn đối chiếu quy chế.
            </InlineAlert>
          )}
          <div className="ws-toolbar">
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
          </div>
          <EmbeddedWorkspaceProvider>
            {catalogMode === 'topics' ? <TopicCataloguePage /> : <ProjectPeriodCatalogPage />}
          </EmbeddedWorkspaceProvider>
        </div>
      )}
    </WorkspacePage>
  )
}
