import { useState } from 'react'
import { useStudentJourney } from '../../app/context'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { useEmbeddedWorkspace } from '../../components/ui/EmbeddedWorkspaceContext'
import { StudentProfileTeamDirectTabs } from '../projects/components/StudentProfileTeamDirectTabs'
import { WorkingAgreementWorkspace } from './WorkingAgreementWorkspace'

export function ProjectWorkingAgreementPage() {
  const isEmbedded = useEmbeddedWorkspace()
  const journey = useStudentJourney()
  const [refreshSignal, setRefreshSignal] = useState(0)
  return (
    <div className={`${isEmbedded ? 'space-y-5' : 'workspace-page workspace-flat workspace-page--wide space-y-5'}`}>
      {!isEmbedded ? (
        <>
          <header className="ui-canvas-header">
            <div className="ui-canvas-header__left">
              <div className="ui-canvas-header__meta">
                <span>Thỏa thuận nhóm</span>
                {journey.project?.code && <span className="ui-code-pill">{journey.project.code}</span>}
              </div>
              <h1 className="ui-canvas-header__title">Cam kết làm việc nhóm</h1>
              <p className="text-sm text-ink-muted">Một thỏa thuận rõ ràng để cả nhóm cùng tiến về phía trước.</p>
            </div>
            {journey.project && (
              <div className="ui-canvas-header__actions">
                <IconActionButton
                  icon="refresh"
                  label="Làm mới"
                  bordered
                  onClick={() => setRefreshSignal(value => value + 1)}
                />
              </div>
            )}
          </header>
          <StudentProfileTeamDirectTabs />
        </>
      ) : journey.project ? (
        <div className="flex justify-end">
          <IconActionButton
            icon="refresh"
            label="Làm mới"
            bordered
            onClick={() => setRefreshSignal(value => value + 1)}
          />
        </div>
      ) : null}

      {journey.project ? (
        <WorkingAgreementWorkspace
          key={journey.project.id}
          projectId={journey.project.id}
          refreshSignal={refreshSignal}
          onChanged={() => journey.refreshAll()}
        />
      ) : (
        <div className="ui-tactile-card ui-empty-calm">
          <span className="material-symbols-outlined" aria-hidden="true">handshake</span>
          <p className="text-sm text-ink-muted">Không tìm thấy đồ án để xem cam kết nhóm.</p>
        </div>
      )}
    </div>
  )
}
