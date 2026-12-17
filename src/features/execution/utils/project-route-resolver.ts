import type { SupervisorAssignmentDto } from '../../../types/backend'

/**
 * Resolves the execution route base (`/project`, `/supervisor/projects/:pid`,
 * or `/mentor/projects/:pid/majors/:mid`) from active execution context, URL path,
 * or verified lecturer assignments.
 */
export function resolveProjectRouteBase(options: {
  projectId?: number | null
  pathname?: string
  executionRouteBase?: string | null
  roles?: readonly string[]
  isStudent?: boolean
  assignments?: readonly SupervisorAssignmentDto[]
}): string {
  const { projectId, pathname = '', executionRouteBase, roles = [], isStudent, assignments } = options

  if (executionRouteBase) {
    const baseMatch = executionRouteBase.match(/^\/(?:supervisor|mentor)\/projects\/(\d+)/)
    if (!baseMatch || !projectId || Number(baseMatch[1]) === projectId) {
      return executionRouteBase
    }
  }

  const mentorMatch = pathname.match(/^\/mentor\/projects\/(\d+)\/majors\/(\d+)/)
  if (mentorMatch && (!projectId || Number(mentorMatch[1]) === projectId)) {
    return mentorMatch[0]
  }

  const supervisorMatch = pathname.match(/^\/supervisor\/projects\/(\d+)/)
  if (supervisorMatch && (!projectId || Number(supervisorMatch[1]) === projectId)) {
    return supervisorMatch[0]
  }

  const upperRoles = roles.map(r => r.toUpperCase())
  const hasStudent = isStudent === true || upperRoles.includes('STUDENT')
  const hasLecturer = upperRoles.includes('LECTURER')

  if (projectId && Number.isSafeInteger(projectId) && projectId > 0 && hasLecturer && !hasStudent) {
    if (assignments?.length) {
      const activeForProject = assignments.filter(item => item.projectId === projectId && !item.endedAt)
      const primary = activeForProject.find(item => item.isPrimary)
      if (primary) return `/supervisor/projects/${projectId}`
      const mentor = activeForProject.find(
        item => item.assignmentType === 'DISCIPLINE_MENTOR' && Number.isSafeInteger(item.majorId) && (item.majorId ?? 0) > 0,
      )
      if (mentor?.majorId) return `/mentor/projects/${projectId}/majors/${mentor.majorId}`
    }
    return `/supervisor/projects/${projectId}`
  }

  return '/project'
}

export function resolveProjectTaskDetailUrl(options: {
  taskId: number | string
  projectId?: number | null
  pathname?: string
  executionRouteBase?: string | null
  roles?: readonly string[]
  isStudent?: boolean
  assignments?: readonly SupervisorAssignmentDto[]
}): string {
  const base = resolveProjectRouteBase(options)
  return `${base}/tasks?taskDetail=${options.taskId}`
}
