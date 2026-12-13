import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { FinalSubmissionViewerPage } from '../../final-submission/FinalSubmissionPage'
import { PreDefenseLockPanel } from '../../final-submission/PreDefenseLockPanel'

/** Supervisor & Mentor final-submission space: Mentor MKT check + GVHD chính confirm + locked package viewer. */
export function SupervisorFinalSubmissionPage() {
  const { project, routeBase, actor, supervisor } = useExecutionAccess()
  const isMentor = actor === 'mentor' || supervisor?.assignmentType === 'DISCIPLINE_MENTOR'
  return (
    <div className="space-y-5">
      <FinalSubmissionViewerPage
        backTo={`${routeBase}/workspace`}
        backLabel="Tổng quan đồ án"
        topPanel={reload => (
          <PreDefenseLockPanel
            projectId={project.id}
            mode={isMentor ? 'mentor' : 'supervisor'}
            projectStatus={project.status}
            onChanged={reload}
          />
        )}
      />
    </div>
  )
}
