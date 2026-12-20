import { useCallback, useEffect, useMemo, useState } from 'react'
import { env } from '../../../app/config/env'
import { services } from '../../../services/service-gateway'
import { HttpError } from '../../../services/http/http-client'
import type {
  ProjectDto,
  ProjectStatusHistoryDto,
  ProjectWorkflowActionsDto,
  TeamDto,
  TeamWorkflowActionsDto,
  UserAccountDto,
} from '../../../types/backend'
import { getActionReasons, isActionAllowed } from '../../../types/backend'

export interface ProjectRegistrationForm {
  title: string
  description: string
  problemStatement: string
  objectives: string
  expectedOutput: string
  integrationDeliverableSummary: string
  mktAttributionLimits: string
  domain: string
  technologies: string
  keywords: string
}

export type ProjectRegistrationErrorKind =
  | 'authentication'
  | 'forbidden'
  | 'not-found'
  | 'conflict'
  | 'validation'
  | 'system'

export type ProjectRegistrationField =
  | 'title'
  | 'domain'
  | 'technologies'
  | 'keywords'
  | 'integrationDeliverableSummary'
  | 'mktAttributionLimits'

export function normalizeMajorText(value?: string | null): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
}

export function isMarketingMajor(major?: { majorCode?: string | null; majorName?: string | null } | null): boolean {
  if (!major) return false
  const code = normalizeMajorText(major.majorCode)
  const name = normalizeMajorText(major.majorName)
  return /\b(MKT|DM\d*|MARCOM|BRAND)\b/.test(code)
    || /(MKT|MARCOM|BRAND|TRUYEN\s*THONG|MARKETING|COMMUNICATION)/.test(`${code} ${name}`)
}

export interface ProjectRegistrationError {
  kind: ProjectRegistrationErrorKind
  message: string
  fields?: Partial<Record<ProjectRegistrationField, string>>
}

const emptyForm: ProjectRegistrationForm = {
  title: '', description: '', problemStatement: '', objectives: '', expectedOutput: '',
  integrationDeliverableSummary: '', mktAttributionLimits: '',
  domain: '', technologies: '', keywords: '',
}

export function normalizeProjectStatus(status?: string | null) {
  return status?.replaceAll('_', '').toUpperCase() ?? ''
}

export function splitProjectTags(value: string) {
  return value.split(',').map((item) => item.trim()).filter(Boolean)
}

function normalizedTag(value: string) {
  return value.trim().toLocaleUpperCase().replaceAll(' ', '_')
}

export function toProjectForm(project: ProjectDto | null): ProjectRegistrationForm {
  if (!project) return emptyForm
  const tags = (type: string) => project.tags.filter((tag) => tag.tagType.toUpperCase() === type).map((tag) => tag.name).join(', ')
  return {
    title: project.title,
    description: project.description ?? '',
    problemStatement: project.problemStatement ?? '',
    objectives: project.objectives ?? '',
    expectedOutput: project.expectedOutput ?? '',
    integrationDeliverableSummary: project.integrationDeliverableSummary ?? '',
    mktAttributionLimits: project.mktAttributionLimits ?? '',
    domain: tags('DOMAIN'),
    technologies: tags('TECHNOLOGY'),
    keywords: tags('KEYWORD'),
  }
}

export function classifyProjectError(reason: unknown): ProjectRegistrationError {
  if (reason instanceof HttpError) {
    if (reason.status === 409 && reason.message.includes('active eligibility check snapshot')) return {
      kind: 'validation', message: 'Nhóm chưa có kết quả kiểm tra điều kiện còn hiệu lực. Vào Hồ sơ & Thành viên → Thành viên nhóm → bấm "Kiểm tra điều kiện" (hoặc tab Điều kiện & Chứng chỉ → Lịch sử kiểm tra điều kiện nhóm), rồi quay lại nộp đề cương.',
    }
    if (reason.status === 401) return { kind: 'authentication', message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }
    if (reason.status === 403) return { kind: 'forbidden', message: 'Bạn không có quyền hoặc phạm vi truy cập cho thao tác này.' }
    if (reason.status === 404) return { kind: 'not-found', message: 'Không tìm thấy hồ sơ đề tài trong phạm vi truy cập của bạn.' }
    if (reason.status === 409) return { kind: 'conflict', message: 'Thông tin hồ sơ hoặc điều kiện đăng ký đã thay đổi. Dữ liệu mới nhất đã được tải lại; hãy kiểm tra trước khi thực hiện lại thao tác.' }
    if (reason.status === 400 || reason.status === 422) {
      const code = (reason.problem?.code ?? reason.problem?.errorCode ?? '').toUpperCase()
      const detail = (reason.problem?.detail ?? reason.message ?? '').trim()
      if (code === 'INTEGRATION_DELIVERABLE_REQUIRED' || detail.includes('INT-*') || detail.includes('POL-05')) {
        return {
          kind: 'validation',
          message: 'Đồ án liên ngành IT × MKT bắt buộc khai báo ít nhất 1 hạng mục tích hợp có mã INT- (ví dụ INT-01) trong ô Sản phẩm kỳ vọng hoặc Từ khóa, rồi bấm Lưu thay đổi trước khi nộp.',
        }
      }
      if (code === 'ATTRIBUTION_LIMITS_REQUIRED') {
        return {
          kind: 'validation',
          message: 'Đồ án có chuyên ngành Marketing bắt buộc khai báo trong ô "Giới hạn ghi nhận dữ liệu Marketing" rồi bấm Lưu thay đổi trước khi nộp.',
        }
      }
      if (code === 'SUPERVISOR_NOT_CONFIRMED') {
        return {
          kind: 'validation',
          message: 'Cần có Giảng viên hướng dẫn Chính chấp nhận lời mời hướng dẫn trước khi nộp đề cương.',
        }
      }
      if (code.startsWith('MENTOR_NOT_CONFIRMED')) {
        return {
          kind: 'validation',
          message: 'Cần có thêm Cố vấn chuyên ngành chấp nhận lời mời cho các ngành chưa được GVHD chính kiêm nhiệm trước khi nộp đề cương.',
        }
      }
      if (code === 'DUPLICATE_TOPIC_TITLE') {
        return {
          kind: 'validation',
          message: 'Tên đề tài bị trùng với đề tài hoặc đồ án đã có trong 3 kỳ gần nhất. Vui lòng điều chỉnh tên đề tài rồi lưu lại.',
        }
      }
      if (code.startsWith('PROPOSAL_CONTENT_INCOMPLETE')) {
        return {
          kind: 'validation',
          message: 'Nội dung đề cương chưa đầy đủ (cần điền đủ Bối cảnh, Mục tiêu, Sản phẩm kỳ vọng, Lĩnh vực, Công nghệ và Từ khóa).',
        }
      }
      return {
        kind: 'validation',
        message: reason.problem?.detail?.trim() || 'Một số thông tin chưa hợp lệ. Hãy kiểm tra và chỉnh sửa trước khi lưu.',
      }
    }
  }
  return { kind: 'system', message: 'Chưa thể lưu thông tin lúc này. Hãy thử lại.' }
}

interface UseProjectRegistrationOptions {
  project: ProjectDto | null
  team: TeamDto | null
  profile: UserAccountDto | null
  teamActions: TeamWorkflowActionsDto | null
  projectActions: ProjectWorkflowActionsDto | null
  refreshAll: () => Promise<void>
}

/**
 * Feature-local Project draft/submit state. It never persists a client lifecycle:
 * every successful mutation refetches the backend Project and global journey context.
 */
export function useProjectRegistration({
  project, team, profile, teamActions, projectActions, refreshAll,
}: UseProjectRegistrationOptions) {
  const [form, setForm] = useState<ProjectRegistrationForm>(() => toProjectForm(project))
  const [history, setHistory] = useState<ProjectStatusHistoryDto[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [resubmitting, setResubmitting] = useState(false)
  const [error, setError] = useState<ProjectRegistrationError | null>(null)

  useEffect(() => { setForm(toProjectForm(project)) }, [project])

  const status = normalizeProjectStatus(project?.status)
  const isLeader = Boolean(team?.members.some((member) => member.userId === profile?.id && member.isLeader))
  const canRegister = teamActions?.canRegister ?? team?.eligibility?.canRegister ?? false
  const canCreate = env.isMockMode
    ? isLeader && canRegister
    : canRegister && isActionAllowed(teamActions?.actions ?? [], 'create_project_draft')
  const canEdit = project
    ? (env.isMockMode ? isLeader && (status === 'DRAFT' || status === 'REVISIONREQUIRED') : isActionAllowed(projectActions?.actions ?? [], 'edit_project_draft'))
    : canCreate
  const canSubmit = Boolean(project) && (env.isMockMode
    ? isLeader && status === 'DRAFT'
    : isActionAllowed(projectActions?.actions ?? [], 'submit_project'))
  const canResubmit = Boolean(project) && (env.isMockMode
    ? isLeader && status === 'REVISIONREQUIRED'
    : isActionAllowed(projectActions?.actions ?? [], 'resubmit_project'))
  const submitReasons = getActionReasons(projectActions?.actions ?? [], status === 'REVISIONREQUIRED' ? 'resubmit_project' : 'submit_project')
  const canContinueToSupervisor = Boolean(project) && !env.isMockMode
    && isActionAllowed(projectActions?.actions ?? [], 'send_supervisor_request')
  const academicScope = project?.academicScope ?? team?.academicScope ?? null
  const normalizedTrackCode = (academicScope?.trackCode ?? '').trim().toUpperCase()
  const isInterdisciplinaryScope =
    normalizedTrackCode === 'IT_MKT'
    || (academicScope?.projectMode ?? '').trim().toUpperCase() === 'INTERDISCIPLINARY'
  const isMarketingScope = Boolean(
    isInterdisciplinaryScope
    || normalizedTrackCode === 'MKT_ONLY'
    || normalizedTrackCode === 'IT_MKT'
    || project?.majors?.some((major) => isMarketingMajor(major)),
  )
  const requiredMajorIds = useMemo(() => academicScope?.requirements.map((item) => item.majorId)
    ?? project?.majors.map((item) => item.majorId)
    ?? [], [academicScope, project?.majors])
  const latestRevision = useMemo(() => history.filter((item) => normalizeProjectStatus(item.newStatus) === 'REVISIONREQUIRED').at(-1) ?? null, [history])

  const setField = useCallback(<K extends keyof ProjectRegistrationForm>(field: K, value: ProjectRegistrationForm[K]) => {
    setForm((current) => ({ ...current, [field]: value }))
  }, [])

  const loadHistory = useCallback(async () => {
    if (!project) { setHistory([]); return }
    setHistoryLoading(true)
    try { setHistory(await services.project.getHistory(project.id)) }
    catch (reason) { setError(classifyProjectError(reason)) }
    finally { setHistoryLoading(false) }
  }, [project])

  useEffect(() => { void loadHistory() }, [loadHistory])

  const validate = useCallback((): Partial<Record<ProjectRegistrationField, string>> => {
    const fields: Partial<Record<ProjectRegistrationField, string>> = {}
    if (!form.title.trim()) fields.title = 'Nhập tên đề tài.'
    else if (form.title.trim().length > 500) fields.title = 'Tên đề tài không được quá 500 ký tự.'
    if (!form.domain.trim()) fields.domain = 'Nhập lĩnh vực của đề tài.'
    else if (form.domain.trim().length > 100) fields.domain = 'Lĩnh vực không được quá 100 ký tự.'

    const validateTags = (value: string, field: 'technologies' | 'keywords', label: string) => {
      const tags = splitProjectTags(value)
      if (tags.some((tag) => tag.length > 100)) fields[field] = `${label} không được quá 100 ký tự.`
      else if (new Set(tags.map(normalizedTag)).size !== tags.length) fields[field] = `${label} không được trùng nhau.`
    }
    validateTags(form.technologies, 'technologies', 'Tên công nghệ')
    validateTags(form.keywords, 'keywords', 'Từ khóa')
    return fields
  }, [form.domain, form.keywords, form.technologies, form.title])

  const validateSubmitCompliance = useCallback((overrideProject?: ProjectDto | null): Partial<Record<ProjectRegistrationField, string>> => {
    const fields: Partial<Record<ProjectRegistrationField, string>> = {}
    const targetScope = overrideProject?.academicScope ?? academicScope
    const targetTrack = (targetScope?.trackCode ?? '').trim().toUpperCase()
    const targetInterdisciplinary =
      targetTrack === 'IT_MKT'
      || (targetScope?.projectMode ?? '').trim().toUpperCase() === 'INTERDISCIPLINARY'
    const targetMarketing = Boolean(
      targetInterdisciplinary
      || targetTrack === 'MKT_ONLY'
      || targetTrack === 'IT_MKT'
      || (overrideProject?.majors ?? project?.majors)?.some((major) => isMarketingMajor(major)),
    )

    if (targetMarketing) {
      const hasAttribution = Boolean(
        form.mktAttributionLimits.trim()
        || (overrideProject ? overrideProject.mktAttributionLimits?.trim() : '')
        || targetScope?.mktAttributionLimitsNote?.trim(),
      )
      if (!hasAttribution) {
        fields.mktAttributionLimits = 'Đồ án có chuyên ngành Marketing bắt buộc khai báo giới hạn ghi nhận dữ liệu và phạm vi đo lường trước khi nộp.'
      }
    }

    if (targetInterdisciplinary) {
      const hasSummary = Boolean(
        form.integrationDeliverableSummary.trim()
        || (overrideProject ? overrideProject.integrationDeliverableSummary?.trim() : ''),
      )
      const hasIntMarker = /INT-[A-Za-z0-9_-]+/i.test(
        `${form.expectedOutput} ${form.keywords} ${overrideProject?.expectedOutput ?? ''}`,
      )
      const hasScopeFlag = Boolean(targetScope?.hasIntegrationDeliverable)
      if (!hasSummary && !hasIntMarker && !hasScopeFlag) {
        fields.integrationDeliverableSummary = 'Đồ án liên ngành CNTT × Marketing bắt buộc khai báo ít nhất 1 hạng mục tích hợp dùng chung (INT-*) trước khi nộp.'
      }
    }

    return fields
  }, [academicScope, form.expectedOutput, form.integrationDeliverableSummary, form.keywords, form.mktAttributionLimits, project?.majors])

  const validateBeforeSubmit = useCallback((overrideProject?: ProjectDto | null): boolean => {
    const fields = { ...validate(), ...validateSubmitCompliance(overrideProject) }
    if (Object.keys(fields).length > 0) {
      setError({ kind: 'validation', message: 'Hãy hoàn thiện các yêu cầu bắt buộc trước khi nộp đề cương.', fields })
      return false
    }
    return true
  }, [validate, validateSubmitCompliance])

  const payload = useCallback(() => {
    const rawIntegration = form.integrationDeliverableSummary.trim()
    const normalizedIntegration = rawIntegration
      ? (/INT-[A-Za-z0-9_-]+/i.test(rawIntegration) ? rawIntegration : `INT-01: ${rawIntegration}`)
      : null
    const normalizedAttribution = form.mktAttributionLimits.trim() || null
    return {
      title: form.title.trim(),
      description: form.description.trim() || null,
      objectives: form.objectives.trim() || null,
      problemStatement: form.problemStatement.trim() || null,
      expectedOutput: form.expectedOutput.trim() || null,
      integrationDeliverableSummary: normalizedIntegration ?? '',
      mktAttributionLimits: normalizedAttribution ?? '',
      requiredMajorIds,
      domain: form.domain.trim(),
      technologies: splitProjectTags(form.technologies),
      keywords: splitProjectTags(form.keywords),
    }
  }, [form, requiredMajorIds])

  const refetchAuthoritative = useCallback(async (id: number) => {
    await services.project.getProject(id)
    await refreshAll()
    await loadHistory()
  }, [loadHistory, refreshAll])

  const handleFailure = useCallback(async (reason: unknown) => {
    const classified = classifyProjectError(reason)
    setError(classified)
    if (classified.kind === 'conflict') {
      try { await refreshAll() } catch { /* keep classified conflict error visible */ }
    }
  }, [refreshAll])

  const saveDraft = useCallback(async (): Promise<ProjectDto | null> => {
    const fields = validate()
    if (Object.keys(fields).length) {
      setError({ kind: 'validation', message: 'Hãy kiểm tra các trường được đánh dấu.', fields })
      return null
    }
    if (!canEdit) { setError({ kind: 'forbidden', message: 'Bạn chưa có quyền tạo hoặc chỉnh sửa bản nháp này.' }); return null }
    setError(null)
    const create = !project
    if (create) setCreating(true)
    else setSaving(true)
    try {
      const result = project
        ? await services.project.updateDraft(project.id, { ...payload(), concurrencyToken: project.concurrencyToken })
        : await services.project.createProjectDraft(payload())
      await refetchAuthoritative(result.id)
      return result
    } catch (reason) { await handleFailure(reason); return null }
    finally {
      if (create) setCreating(false)
      else setSaving(false)
    }
  }, [canEdit, handleFailure, payload, project, refetchAuthoritative, validate])

  const transition = useCallback(async (
    kind: 'submit' | 'resubmit',
    overrideProject?: ProjectDto | null,
    allowFreshlySaved = false,
  ): Promise<ProjectDto | null> => {
    const targetProject = overrideProject ?? project
    if (!targetProject) { setError({ kind: 'validation', message: 'Hãy lưu bản nháp thành công trước khi nộp.' }); return null }
    const permitted = allowFreshlySaved || (kind === 'submit' ? canSubmit : canResubmit)
    if (!permitted) { setError({ kind: 'forbidden', message: 'Bạn chưa thể chuyển hồ sơ sang bước tiếp theo.' }); return null }
    const complianceFields = validateSubmitCompliance(overrideProject)
    if (Object.keys(complianceFields).length > 0) {
      setError({
        kind: 'validation',
        message: 'Hãy hoàn thiện đầy đủ khai báo tích hợp liên ngành và giới hạn ghi nhận dữ liệu Marketing trước khi nộp đề cương.',
        fields: complianceFields,
      })
      return null
    }
    setError(null)
    if (kind === 'submit') setSubmitting(true)
    else setResubmitting(true)
    try {
      const result = kind === 'submit'
        ? await services.project.submitProject(targetProject.id, targetProject.concurrencyToken)
        : await services.project.resubmitProject(targetProject.id, targetProject.concurrencyToken)
      await refetchAuthoritative(result.id)
      return result
    } catch (reason) { await handleFailure(reason); return null }
    finally {
      if (kind === 'submit') setSubmitting(false)
      else setResubmitting(false)
    }
  }, [canResubmit, canSubmit, handleFailure, project, refetchAuthoritative, validateSubmitCompliance])

  return {
    form, setField, status, academicScope, isInterdisciplinaryScope, isMarketingScope, requiredMajorIds, latestRevision, history, historyLoading,
    canRegister, canCreate, canEdit, canSubmit, canResubmit, canContinueToSupervisor, isLeader, submitReasons,
    creating, saving, submitting, resubmitting, error, clearError: () => setError(null),
    validateBeforeSubmit,
    saveDraft,
    submit: (overrideProject?: ProjectDto | null, allowFreshlySaved = false) => transition('submit', overrideProject, allowFreshlySaved),
    resubmit: (overrideProject?: ProjectDto | null, allowFreshlySaved = false) => transition('resubmit', overrideProject, allowFreshlySaved),
    loadHistory,
  }
}
