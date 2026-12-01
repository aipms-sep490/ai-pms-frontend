import { env } from '../../app/config/env'

const DETAIL_TARGETS = new Set(['tasks', 'milestones', 'meetings', 'reports'])

export function resolveAssistantTargetPath(
  routeBase: string | undefined,
  target: string,
  resourceId?: number | null,
): string | null {
  if (!routeBase) return null
  const validId = typeof resourceId === 'number' && Number.isSafeInteger(resourceId) && resourceId > 0 ? resourceId : null

  if (routeBase === '/project') {
    const allowed = new Set([
      'tasks', 'milestones', 'meetings', 'reports', 'deliverables', 'timeline',
      'review-gates', 'final-submission', 'files', 'evidence',
      ...(env.coldReportEnabled ? ['cold-reports'] : []),
      ...(env.workingAgreementEnabled ? ['agreement'] : []),
      ...(env.defenseScheduleEnabled ? ['defense'] : []),
    ])
    if (!allowed.has(target)) return null
    return `${routeBase}/${target}${DETAIL_TARGETS.has(target) && validId ? `/${validId}` : ''}`
  }

  if (routeBase.startsWith('/supervisor/projects/')) {
    const mapped = target === 'timeline' ? 'review-gates' : target
    const allowed = new Set([
      'tasks', 'milestones', 'meetings', 'reports', 'deliverables', 'review-gates',
      'final-submission', 'files', 'evidence', 'contributions', 'progress', 'result',
      ...(env.defenseScheduleEnabled ? ['defense'] : []),
    ])
    if (!allowed.has(mapped)) return null
    return `${routeBase}/${mapped}${DETAIL_TARGETS.has(mapped) && validId ? `/${validId}` : ''}`
  }

  if (routeBase.startsWith('/mentor/projects/')) {
    const allowed = new Set(['tasks', 'meetings', 'reports', 'evidence', 'final-submission', 'workspace'])
    if (!allowed.has(target)) return null
    return `${routeBase}/${target}${DETAIL_TARGETS.has(target) && validId ? `/${validId}` : ''}`
  }

  if (routeBase.startsWith('/department/projects/')) {
    const allowed = new Set(['files', 'final-submission', 'evidence', 'result', 'contributions', 'governance', 'committee', ...(env.defenseScheduleEnabled ? ['defense'] : [])])
    if (!allowed.has(target)) return null
    return `${routeBase}/${target}`
  }

  return null
}

export function resolveAssistantDraftPath(routeBase: string | undefined, draftKind: string): string | null {
  if (!routeBase) return null
  if (routeBase === '/project') {
    const target = draftKind === 'TASK' ? 'tasks' : draftKind === 'WEEKLY_REPORT' ? 'reports/new' : draftKind === 'MEETING_MINUTES' ? 'meetings' : 'meetings/new'
    return `${routeBase}/${target}`
  }
  if (routeBase.startsWith('/supervisor/projects/')) {
    const target = draftKind === 'TASK' ? 'tasks' : draftKind === 'WEEKLY_REPORT' ? 'reports' : draftKind === 'MEETING_MINUTES' ? 'meetings' : 'meetings/new'
    return `${routeBase}/${target}`
  }
  if (routeBase.startsWith('/mentor/projects/')) {
    const target = draftKind === 'TASK' ? 'tasks' : draftKind === 'WEEKLY_REPORT' ? 'reports' : 'meetings'
    return `${routeBase}/${target}`
  }
  return null
}
