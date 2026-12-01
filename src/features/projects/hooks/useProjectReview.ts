import { useCallback, useEffect, useRef, useState } from 'react'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { isActionAllowed, type ProjectDto, type ProjectWorkflowActionsDto } from '../../../types/backend'
import { useAuthSession } from '../../auth/context/useAuthSession'
import {
  decideDepartment,
  decideProjectReview,
  getProjectForReview,
  getProjectMajorRequirements,
  getReviewActions,
  getReviewDetail,
  getReviewHistory,
  getReviewQueue,
  getReviewSnapshots,
  leadOverrideApproveProject,
  replaceProjectMajorRequirements,
  startReview,
  type ProjectMajorRequirementInput,
  type ProjectRequirements,
  type QueueQuery,
  type ReviewDetail,
  type ReviewHistory,
  type ProjectReviewHistoryPage,
  type ReviewProjectSummary,
  type ReviewQueuePage,
} from '../api/project-review-api'

export type ReviewOperation = 'start' | 'revision' | 'approve' | 'reject' | 'lead-override' | 'department-approve' | 'department-revision' | 'department-reject' | 'requirements'
export type ReviewErrorKind = 'unauthorized' | 'forbidden' | 'not-found' | 'conflict' | 'validation' | 'system'

export interface ReviewError {
  kind: ReviewErrorKind
  message: string
  cause: unknown
}

const initialQuery: QueueQuery = { page: 1, pageSize: 10 }

function classifyError(error: unknown): ReviewError {
  if (error instanceof HttpError || (typeof error === 'object' && error !== null && 'status' in error)) {
    const response = error as { status: number; message?: string }
    const status = response.status
    if (status === 401) return { kind: 'unauthorized', message: 'Phiên đăng nhập đã hết hạn.', cause: error }
    if (status === 403) return { kind: 'forbidden', message: 'Bạn không có quyền hoặc phạm vi bộ môn để thẩm định đề cương này.', cause: error }
    if (status === 404) return { kind: 'not-found', message: 'Không tìm thấy hồ sơ đề cương cần thẩm định.', cause: error }
    if (status === 409) return { kind: 'conflict', message: humanizeHttpError(error, 'Dữ liệu thẩm định vừa thay đổi. Hãy kiểm tra bản mới nhất trước khi quyết định lại.'), cause: error }
    if (status === 422) return { kind: 'validation', message: humanizeHttpError(error, 'Hệ thống không chấp nhận dữ liệu hoặc điều kiện thẩm định hiện tại.'), cause: error }
    if (status >= 500) return { kind: 'system', message: 'Hệ thống gặp sự cố khi xử lý thẩm định. Vui lòng thử lại sau.', cause: error }
  }
  return { kind: 'system', message: humanizeHttpError(error, 'Không thể kết nối hoặc tải dữ liệu thẩm định.'), cause: error }
}

export function useProjectReview(id?: number) {
  const { session } = useAuthSession()
  const [query, setQuery] = useState<QueueQuery>(initialQuery)
  const [queue, setQueue] = useState<ReviewQueuePage<ReviewProjectSummary> | null>(null)
  const [project, setProject] = useState<ProjectDto | null>(null)
  const [detail, setDetail] = useState<ReviewDetail | null>(null)
  const [history, setHistory] = useState<ReviewHistory[]>([])
  const [requirements, setRequirements] = useState<ProjectRequirements | null>(null)
  const [reviewSnapshots, setReviewSnapshots] = useState<ProjectReviewHistoryPage | null>(null)
  const [reviewSnapshotPage, setReviewSnapshotPage] = useState(1)
  const [workflow, setWorkflow] = useState<ProjectWorkflowActionsDto | null>(null)
  const [error, setError] = useState<ReviewError | null>(null)
  const [loading, setLoading] = useState(Boolean(session))
  const [pending, setPending] = useState<ReviewOperation | null>(null)

  const refresh = useCallback(async () => {
    if (!session) {
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const queuePromise = getReviewQueue(query, session.accessToken)
      if (!id) {
        setQueue(await queuePromise)
        return
      }

      const [nextQueue, nextProject, nextDetail, nextHistory, nextWorkflow, nextRequirements, nextReviewSnapshots] = await Promise.all([
        queuePromise,
        getProjectForReview(id, session.accessToken),
        getReviewDetail(id, session.accessToken),
        getReviewHistory(id, session.accessToken),
        getReviewActions(id, session.accessToken),
        getProjectMajorRequirements(id, session.accessToken),
        getReviewSnapshots(id, session.accessToken, reviewSnapshotPage),
      ])
      setQueue(nextQueue)
      setProject(nextProject)
      setDetail(nextDetail)
      setHistory(nextHistory)
      setWorkflow(nextWorkflow)
      setRequirements(nextRequirements)
      setReviewSnapshots(nextReviewSnapshots)
    } catch (nextError) {
      setError(classifyError(nextError))
    } finally {
      setLoading(false)
    }
  }, [id, query, reviewSnapshotPage, session])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const mutationLock = useRef(false)
  const execute = useCallback(async (operation: ReviewOperation, request: () => Promise<unknown>) => {
    if (mutationLock.current) return false
    mutationLock.current = true
    setPending(operation)
    setError(null)
    try {
      await request()
      await refresh()
      return true
    } catch (nextError) {
      const classified = classifyError(nextError)
      // A 409 is never retried: fetch the authoritative record, then wait for a new user decision.
      if (classified.kind === 'conflict') await refresh()
      setError(classified)
      return false
    } finally {
      mutationLock.current = false
      setPending(null)
    }
  }, [refresh])

  const requireReviewResource = () => {
    if (!session || !id || !detail) throw new Error('Review resource unavailable')
    return { accessToken: session.accessToken, id, detail }
  }

  const beginReview = useCallback(async () => {
    const resource = requireReviewResource()
    return execute('start', () => startReview(resource.id, resource.detail.concurrencyToken, resource.accessToken))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, execute, id, session])

  const decide = useCallback(async (kind: 'revision' | 'approve' | 'reject', reason?: string) => {
    const resource = requireReviewResource()
    return execute(kind, () => decideProjectReview(resource.id, kind, resource.detail.concurrencyToken, reason, resource.accessToken))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, execute, id, session])

  const decideParticipatingDepartment = useCallback(async (decision: 'APPROVED' | 'REVISION_REQUIRED' | 'REJECTED', reason?: string) => {
    const resource = requireReviewResource()
    const snapshotId = resource.detail.latestSubmission?.id
    if (!snapshotId) throw new Error('Submission snapshot unavailable')
    const operation: ReviewOperation = decision === 'APPROVED'
      ? 'department-approve'
      : decision === 'REVISION_REQUIRED'
        ? 'department-revision'
        : 'department-reject'
    return execute(operation, () => decideDepartment(resource.id, {
      snapshotId,
      concurrencyToken: resource.detail.concurrencyToken,
      decision,
      reason,
    }, resource.accessToken))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, execute, id, session])

  const leadOverrideApprove = useCallback(async (reason: string) => {
    const resource = requireReviewResource()
    return execute('lead-override', () => leadOverrideApproveProject(resource.id, {
      concurrencyToken: resource.detail.concurrencyToken,
      reason,
    }, resource.accessToken))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, execute, id, session])

  const replaceRequirements = useCallback(async (nextRequirements: readonly ProjectMajorRequirementInput[]) => {
    if (!session || !id || !requirements) throw new Error('Project requirements resource unavailable')
    return execute('requirements', () => replaceProjectMajorRequirements(id, {
      concurrencyToken: requirements.concurrencyToken,
      requirements: nextRequirements,
    }, session.accessToken))
  }, [execute, id, requirements, session])

  const allowed = (code: string) => isActionAllowed(workflow?.actions ?? [], code)

  return {
    query,
    queue,
    project,
    detail,
    history,
    requirements,
    reviewSnapshots,
    reviewSnapshotPage,
    workflow,
    error,
    loading,
    pending,
    refresh,
    setSearch: (search: string) => setQuery((current) => ({ ...current, page: 1, search })),
    goToPage: (page: number) => setQuery((current) => ({ ...current, page: Math.max(1, page) })),
    setPageSize: (pageSize: number) => setQuery((current) => ({ ...current, page: 1, pageSize })),
    goToReviewSnapshotPage: (page: number) => setReviewSnapshotPage(Math.max(1, page)),
    beginReview,
    decide,
    decideParticipatingDepartment,
    leadOverrideApprove,
    replaceRequirements,
    canStart: allowed('start_review'),
    canRequestRevision: allowed('request_revision'),
    canApprove: allowed('approve_project'),
    canLeadOverride: allowed('lead_override_approve'),
    canReject: allowed('reject_project'),
    canApproveDepartment: allowed('approve_department'),
    canRejectDepartment: allowed('reject_department'),
    isUnauthorized: !session || error?.kind === 'unauthorized',
    isForbidden: error?.kind === 'forbidden',
  }
}
