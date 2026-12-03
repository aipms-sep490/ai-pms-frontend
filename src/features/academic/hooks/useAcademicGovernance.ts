import { useCallback, useEffect, useMemo, useState } from 'react'
import { readAllPages } from '../../../services/api/paged-read'
import { HttpError } from '../../../services/http/http-client'
import { canPerformBackendAction } from '../../auth/policies/access-policy'
import { useAuthSession } from '../../auth/context/useAuthSession'
import { getAcademicHierarchy, getAcademicWorkflowContext } from '../api/academic-api'
import { getProjectPeriods, getSemesters, saveProjectPeriod, saveSemester, setGovernanceStatus } from '../api/governance-api'
import type { GovernanceFilters, ProjectPeriodDraft, SemesterDraft } from '../types/governance.types'
const initial:GovernanceFilters={search:''}
export function useAcademicGovernance(filters: GovernanceFilters = initial) {
  const { session } = useAuthSession()
  const { search, semesterId, status } = filters
  const [semesters, setSemesters] = useState([] as Awaited<ReturnType<typeof getSemesters>>['items'])
  const [periods, setPeriods] = useState([] as Awaited<ReturnType<typeof getProjectPeriods>>['items'])
  const [organizations, setOrganizations] = useState<{ id: number; code: string; name: string }[]>([])
  const [context, setContext] = useState<Awaited<ReturnType<typeof getAcademicWorkflowContext>> | null>(null)
  const [resolved, setResolved] = useState<{ key: string; error: Error | null } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [version, setVersion] = useState(0)
  const retry = useCallback(() => setVersion(v => v + 1), [])
  const requestKey = session ? `${session.accessToken}:${search}:${semesterId ?? ''}:${status ?? ''}:${version}` : ''

  useEffect(() => {
    if (!session) return
    const c = new AbortController()
    const key = `${session.accessToken}:${search}:${semesterId ?? ''}:${status ?? ''}:${version}`
    Promise.all([
      readAllPages(page => getSemesters(session.accessToken, { search, status }, c.signal, page)),
      readAllPages(page => getProjectPeriods(session.accessToken, { search, semesterId, status }, c.signal, page)),
      getAcademicWorkflowContext(session.accessToken, c.signal),
      getAcademicHierarchy(session.accessToken, { search: '', includeInactive: false }, c.signal).catch(() => []),
    ])
      .then(([s, p, ctx, orgs]) => {
        if (c.signal.aborted) return
        setSemesters(s)
        setPeriods(p)
        setContext(ctx)
        setOrganizations(Array.isArray(orgs) ? orgs.map(o => ({ id: o.organization.id, code: o.organization.code, name: o.organization.name })) : [])
        setResolved({ key, error: null })
      })
      .catch(e => {
        if (!c.signal.aborted) setResolved({ key, error: e instanceof Error ? e : new Error('Load failed') })
      })
    return () => c.abort()
  }, [session, search, semesterId, status, version])

  const loading = Boolean(session) && resolved?.key !== requestKey
  const error = session && resolved?.key === requestKey ? resolved.error : null
  const mutate = useCallback(async (operation: () => Promise<unknown>) => {
    setSubmitting(true)
    try { await operation(); retry() } finally { setSubmitting(false) }
  }, [retry])
  const canManage = useMemo(() => !!session?.user?.roles.includes('ADMIN') && canPerformBackendAction(context?.actions ?? [], 'manage_academic_structure'), [context, session])
  const canManageProjectPeriods = useMemo(
    () => canManage || (!!session?.user?.roles.includes('DEPARTMENT_STAFF') && canPerformBackendAction(context?.actions ?? [], 'manage_academic_structure')),
    [canManage, context, session],
  )
  const canUpdatePeriodDates = useMemo(() => canManageProjectPeriods || !!session?.user?.roles.includes('DEPARTMENT_STAFF'), [canManageProjectPeriods, session])

  return {
    semesters,
    periods,
    organizations,
    error,
    loading,
    submitting,
    isForbidden: error instanceof HttpError && error.status === 403,
    isUnauthorized: !session || (error instanceof HttpError && error.status === 401),
    canManage,
    canManageProjectPeriods,
    canUpdatePeriodDates,
    retry,
    saveSemester: (d: SemesterDraft) => mutate(() => saveSemester(d, session!.accessToken)),
    saveProjectPeriod: (d: ProjectPeriodDraft) => mutate(() => saveProjectPeriod(d, session!.accessToken)),
    setStatus: (k: 'semester' | 'period', id: number, s: string, expected: string) => mutate(() => setGovernanceStatus(k, id, s, expected, session!.accessToken)),
  }
}
