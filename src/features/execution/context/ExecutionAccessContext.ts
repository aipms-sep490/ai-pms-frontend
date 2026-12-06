import { createContext, useContext } from 'react'
import type { ProjectDto, SupervisorAssignmentDto, TeamDto } from '../../../types/backend'
import type { ProjectExecutionCapabilities } from '../hooks/useProjectExecutionCapabilities'

export interface ExecutionAccess {
  project: ProjectDto
  team?: TeamDto | null
  teamLoadError?: string | null
  retryTeam?: () => void
  supervisor?: SupervisorAssignmentDto | null
  currentUserId?: number
  actor: 'student' | 'supervisor' | 'mentor' | 'reviewer'
  /** Advisory UX only. Backend remains the authorization authority. */
  canManageStructure: boolean
  /** Explains a frozen project in the UI; backend capabilities still authorize every write. */
  readOnly?: boolean
  /** Student execution CTAs use the backend action contract and fail closed when absent. */
  executionCapabilities?: ProjectExecutionCapabilities
  routeBase: string
}

export const ExecutionAccessContext = createContext<ExecutionAccess | null>(null)

export function useExecutionAccess(): ExecutionAccess {
  const access = useContext(ExecutionAccessContext)
  if (!access) throw new Error('Execution routes must provide Backend-authorized project access.')
  return access
}
