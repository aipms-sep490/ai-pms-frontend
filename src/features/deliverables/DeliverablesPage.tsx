import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { env } from '../../app/config/env'
import { BackLink } from '../../components/ui/BackLink'
import { displayLabel } from '../../components/ui/display-label'
import { DocumentPreviewModal, getFileCategory } from '../../components/ui/DocumentPreviewModal'
import { useEmbeddedWorkspace } from '../../components/ui/EmbeddedWorkspaceContext'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { Modal } from '../../components/ui/Modal'
import { ScanStatusBadge } from '../../components/ui/ScanStatusBadge'
import * as api from '../../services/api/deliverables.api'
import { getProjectMilestones } from '../../services/api/milestones.api'
import { getFileSafePreview } from '../../services/api/office-preview.api'
import { getUploadPolicy, uploadPolicyLabel, validateUploadFile, type UploadPolicy } from '../../services/api/upload-policies.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import {
  classifyMajorDiscipline,
  classifyTextDiscipline,
  DISCIPLINE_PILLS,
  isInterdisciplinaryMajors,
  resolveDefaultMentorDiscipline,
  type DisciplinePillKey,
} from '../../shared/discipline-filter'
import type { MilestoneDto, PagedResult, ProjectMajorDto, TeamMemberDto } from '../../types/backend'
import { useExecutionAccess } from '../execution/context/ExecutionAccessContext'
import type { WorkflowErrorFeedback } from '../execution/execution-error-codes'
import { ExIcon, ExPagination, ExState } from '../execution/execution-ui'
import { fetchFileViaPreviewToken } from '../files/project-files-api'
import { getFinalRequirements } from '../final-submission/final-submission-api'
import { compareSpecVersions, createSpecVersion, type SpecVersionCompareDto } from '../projects/api/project-hub-api'
import { utcTimestamp } from '../projects/utils/collaboration-workspace'
import { DeliverableAiReviewModal } from './DeliverableAiReviewModal'
import { deliverableError, needsAuthoritativeRefresh } from './deliverable-errors'
import type { Deliverable, DeliverableEvidenceScope, DeliverableFeedback, DeliverableStatus, DeliverableVersion, SaveDeliverable } from './deliverable-types'
import { humanizeDisciplineTag } from '../../utils/projectDisplayTitle'
import './deliverables.css'

const statusLabel: Record<DeliverableStatus, string> = {
  DRAFT: 'Bản nháp',
  OPEN: 'Đang mở',
  SUBMITTED: 'Chờ duyệt',
  ACCEPTED: 'Đã chấp nhận',
  REJECTED: 'Cần chỉnh sửa',
  CLOSED: 'Đã khóa',
}
const statuses = Object.keys(statusLabel) as DeliverableStatus[]
const defaultTypeOptions = ['SRS', 'DOCUMENT', 'DESIGN', 'REPORT', 'SOURCE_CODE', 'PRESENTATION', 'PROTOTYPE', 'DATASET', 'OTHER']
const typeLabelMap: Record<string, string> = {
  SRS: 'Đặc tả yêu cầu (SRS)',
  SRS_DOCUMENT: 'Đặc tả yêu cầu (SRS)',
  DOCUMENT: 'Tài liệu kỹ thuật',
  DESIGN: 'Thiết kế kiến trúc / SDD',
  SDD_DOCUMENT: 'Thiết kế kiến trúc / SDD',
  REPORT: 'Báo cáo tiến độ / tổng kết',
  TEST_REPORT: 'Báo cáo kiểm thử',
  SOURCE_CODE: 'Mã nguồn',
  PRESENTATION: 'Slide thuyết trình',
  PROTOTYPE: 'Bản thử nghiệm (Prototype)',
  DATASET: 'Bộ dữ liệu (Dataset)',
  OTHER: 'Hạng mục khác',
}
const scopeLabelMap: Record<DeliverableEvidenceScope, string> = {
  COMMON: 'Cả đồ án (Chung)',
  MAJOR_SPECIFIC: 'Theo chuyên ngành',
  INDIVIDUAL: 'Cá nhân thành viên',
}

function formatDeliverableTypeLabel(raw?: string | null): string {
  if (!raw) return 'Chưa phân loại'
  if (Object.hasOwn(typeLabelMap, raw)) return typeLabelMap[raw]
  const humanized = humanizeDisciplineTag(raw)
  if (humanized && humanized !== raw.trim()) return humanized
  return displayLabel(raw)
}

type DeliverableSort = 'default' | 'due_asc' | 'title_asc' | 'version_desc'
type VersionState = PagedResult<DeliverableVersion> & { deliverableId: number }
type FeedbackState = PagedResult<DeliverableFeedback> & { versionId: number }
type ErrorTarget = { kind: 'upload' | 'definition' | 'review'; id: number | null }
type PageError = WorkflowErrorFeedback & { target?: ErrorTarget }

export function DeliverablesPage() {
  const access = useExecutionAccess()
  return <DeliverablesView key={`${access.project.id}:${access.actor}:${access.currentUserId ?? 0}`} />
}

function DeliverablesView() {
  const { project, team, actor, supervisor, canManageStructure, readOnly, routeBase } = useExecutionAccess()
  const isEmbedded = useEmbeddedWorkspace()
  const canCreateDeliverable = !readOnly && (actor === 'supervisor' || actor === 'mentor' || canManageStructure)
  const canReviewDeliverable = !readOnly && (actor === 'supervisor' || actor === 'mentor')
  const canManageItem = (item: Deliverable) => canCreateDeliverable && !(actor === 'student' && item.isSupervisorCreated)
  const projectMajors = useMemo(() => project.majors ?? [], [project.majors])
  const teamMembers = useMemo(() => team?.members ?? [], [team?.members])
  const majorById = useMemo(() => new Map(projectMajors.map(m => [m.majorId, m])), [projectMajors])
  const memberById = useMemo(() => new Map(teamMembers.map(m => [m.userId, m])), [teamMembers])
  const showDisciplineFilter = isInterdisciplinaryMajors(projectMajors) || actor === 'mentor'
  const defaultDiscipline = useMemo<DisciplinePillKey>(
    () => (actor === 'mentor' ? resolveDefaultMentorDiscipline(projectMajors, supervisor?.majorId ?? null) : 'ALL'),
    [actor, projectMajors, supervisor?.majorId],
  )
  const [disciplineFilter, setDisciplineFilter] = useState<DisciplinePillKey>(defaultDiscipline)
  const [params, setParams] = useSearchParams()
  const page = positivePage(params.get('page'))
  const status = statuses.includes(params.get('status') as DeliverableStatus) ? params.get('status') as DeliverableStatus : undefined
  const deliverableType = params.get('deliverableType')?.trim() || undefined
  const search = params.get('search')?.trim() || undefined
  const [searchDraft, setSearchDraft] = useState(search ?? '')
  const [sortBy, setSortBy] = useState<DeliverableSort>('default')
  const [requirementFilter, setRequirementFilter] = useState<'ALL' | 'REQUIRED' | 'INTERNAL'>('ALL')
  const [requiredDeliverableIds, setRequiredDeliverableIds] = useState<Set<number>>(() => new Set())
  const [knownTypes, setKnownTypes] = useState<string[]>([])
  const [milestones, setMilestones] = useState<MilestoneDto[]>([])
  const [data, setData] = useState<PagedResult<Deliverable> | null>(null)
  const [selected, setSelected] = useState<Deliverable | null>(null)
  const [versions, setVersions] = useState<VersionState | null>(null)
  const [selectedVersion, setSelectedVersion] = useState<DeliverableVersion | null>(null)
  const [feedback, setFeedback] = useState<FeedbackState | null>(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [downloadingFileId, setDownloadingFileId] = useState<number | null>(null)
  const [error, setError] = useState<PageError | null>(null)
  const [detailError, setDetailError] = useState<PageError | null>(null)
  const [success, setSuccess] = useState('')
  const [revision, setRevision] = useState(0)
  const [showCreate, setShowCreate] = useState(false)
  const [editing, setEditing] = useState<Deliverable | null>(null)
  const [uploadTarget, setUploadTarget] = useState<Deliverable | null>(null)
  const [uploadPolicy, setUploadPolicy] = useState<UploadPolicy | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Deliverable | null>(null)
  const [previewTarget, setPreviewTarget] = useState<DeliverableVersion['files'][number] | null>(null)
  const [reviewVersionTarget, setReviewVersionTarget] = useState<DeliverableVersion | null>(null)
  const [specChangelog, setSpecChangelog] = useState('')
  const [specNote, setSpecNote] = useState('')
  const [specBusy, setSpecBusy] = useState(false)
  const [specError, setSpecError] = useState<string | null>(null)
  const [specNotice, setSpecNotice] = useState<string | null>(null)
  const [compareFrom, setCompareFrom] = useState('')
  const [compareTo, setCompareTo] = useState('')
  const [compareResult, setCompareResult] = useState<SpecVersionCompareDto | null>(null)
  const [compareBusy, setCompareBusy] = useState(false)
  const mutationLock = useRef(false)
  const detailRequest = useRef(0)

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const result = await api.getDeliverables(project.id, { search, status, deliverableType, page, pageSize: 10 }, signal)
      if (!signal?.aborted) {
        setData(result)
        setKnownTypes(prev => {
          const found = result.items.map(i => i.deliverableType).filter((v): v is string => Boolean(v))
          const merged = new Set([...prev, ...found])
          return merged.size === prev.length ? prev : [...merged]
        })
        setSelected((current) => current ? result.items.find((item) => item.id === current.id) ?? null : null)
      }
      return result
    } catch (reason) {
      if (!signal?.aborted) setError(deliverableError(reason))
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
    return null
  }, [deliverableType, page, project.id, search, status])

  const selectedIdRef = useRef<number | null>(null)
  useEffect(() => {
    selectedIdRef.current = selected?.id ?? null
  }, [selected])

  const loadVersions = useCallback(async (item: Deliverable, versionPage = 1, signal?: AbortSignal) => {
    const request = ++detailRequest.current
    const switchingDeliverable = selectedIdRef.current !== item.id
    selectedIdRef.current = item.id
    setSelected(item); setVersions(null); setSelectedVersion(null); setFeedback(null); setDetailLoading(true); setDetailError(null)
    if (switchingDeliverable) {
      setSpecChangelog(''); setSpecNote(''); setSpecError(null); setSpecNotice(null)
      setCompareFrom(''); setCompareTo(''); setCompareResult(null)
    }
    try {
      const result = await api.getDeliverableVersions(item.id, versionPage, 10, signal)
      if (!signal?.aborted && request === detailRequest.current) setVersions({ ...result, deliverableId: item.id })
    } catch (reason) {
      if (!signal?.aborted && request === detailRequest.current) setDetailError(deliverableError(reason))
    } finally {
      if (!signal?.aborted && request === detailRequest.current) setDetailLoading(false)
    }
  }, [])

  const loadFeedback = useCallback(async (version: DeliverableVersion, feedbackPage = 1, signal?: AbortSignal) => {
    const request = ++detailRequest.current
    setSelectedVersion(version); setFeedback(null); setDetailLoading(true); setDetailError(null)
    try {
      const result = await api.getDeliverableFeedback(version.id, feedbackPage, 10, signal)
      if (!signal?.aborted && request === detailRequest.current) setFeedback({ ...result, versionId: version.id })
    } catch (reason) {
      if (!signal?.aborted && request === detailRequest.current) setDetailError(deliverableError(reason))
    } finally {
      if (!signal?.aborted && request === detailRequest.current) setDetailLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load, revision])

  useEffect(() => {
    const controller = new AbortController()
    void getProjectMilestones(project.id, controller.signal)
      .then(list => { if (!controller.signal.aborted) setMilestones(list ?? []) })
      .catch(() => { if (!controller.signal.aborted) setMilestones([]) })
    void getFinalRequirements(project.id)
      .then(req => {
        if (!controller.signal.aborted) {
          setRequiredDeliverableIds(new Set((req?.items ?? []).map(i => i.deliverableId)))
        }
      })
      .catch(() => { if (!controller.signal.aborted) setRequiredDeliverableIds(new Set()) })
    return () => controller.abort()
  }, [project.id])

  useEffect(() => {
    if (!uploadTarget || uploadPolicy) return
    let active = true
    void getUploadPolicy('DELIVERABLE_VERSION')
      .then(policy => { if (active && policy) setUploadPolicy(policy) })
      .catch(() => { /* Keep default policy hint if server policy fetch fails. */ })
    return () => { active = false }
  }, [uploadTarget, uploadPolicy])

  async function mutate(action: () => Promise<unknown>, message: string, refreshDetail = false, target?: ErrorTarget) {
    if (mutationLock.current) return
    mutationLock.current = true; setBusy(true); setError(null); if (target?.kind === 'review') setDetailError(null); setSuccess('')
    try {
      await action(); setSuccess(message); setShowCreate(false); setEditing(null); setUploadTarget(null); setDeleteTarget(null)
      const refreshed = await load()
      if (refreshDetail && selected) {
        const current = refreshed?.items.find((item) => item.id === selected.id)
        if (current) await loadVersions(current)
      }
    } catch (reason) {
      if (needsAuthoritativeRefresh(reason)) {
        const refreshed = await load()
        if (selected) {
          const current = refreshed?.items.find((item) => item.id === selected.id)
          if (current) await loadVersions(current)
        }
        if (uploadTarget) {
          const current = refreshed?.items.find((item) => item.id === uploadTarget.id)
          if (!current || ['ACCEPTED', 'CLOSED'].includes(current.status)) {
            setUploadTarget(null)
          } else {
            setUploadTarget(current)
          }
        }
      }
      const nextErr = { ...deliverableError(reason), target }
      if (target?.kind === 'review') setDetailError(nextErr)
      else setError(nextErr)
    } finally {
      mutationLock.current = false
      setBusy(false)
    }
  }

  const updateParam = useCallback((key: string, value: string) => {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (value.trim()) next.set(key, value.trim())
    else next.delete(key)
    setParams(next)
  }, [params, setParams])

  useEffect(() => {
    const trimmed = searchDraft.trim() || undefined
    if (trimmed === search) return
    const timer = window.setTimeout(() => {
      updateParam('search', searchDraft)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchDraft, search, updateParam])

  function clearAll() {
    setSearchDraft('')
    setSortBy('default')
    setRequirementFilter('ALL')
    setDisciplineFilter('ALL')
    setParams({})
  }

  function saveDefinition(event: FormEvent<HTMLFormElement>, item?: Deliverable) {
    event.preventDefault()
    const parsed = definitionFromForm(event.currentTarget, item)
    if (!parsed.body) {
      if (parsed.fieldErrors) {
        setError({
          message: 'Kiểm tra các trường thông tin hạng mục trước khi lưu.',
          retryable: false,
          fieldErrors: parsed.fieldErrors,
          target: { kind: 'definition', id: item?.id ?? null },
        })
      }
      return
    }
    const body = parsed.body
    const existingDueIso = item?.dueAt ? new Date(utcTimestamp(item.dueAt)).toISOString() : null
    const dueChanged = !item || body.dueAt !== existingDueIso
    if (body.dueAt && dueChanged && new Date(body.dueAt).getTime() <= Date.now()) {
      setError({
        message: 'Hạn nộp phải nằm sau thời điểm hiện tại.',
        retryable: false,
        fieldErrors: { dueAt: 'Hạn nộp phải nằm sau thời điểm hiện tại.' },
        target: { kind: 'definition', id: item?.id ?? null },
      })
      return
    }
    void mutate(
      () => item ? api.updateDeliverable(item.id, body) : api.createDeliverable(project.id, body),
      item ? 'Đã cập nhật định nghĩa hạng mục.' : 'Đã tạo hạng mục cần nộp.',
      Boolean(item && selected?.id === item.id),
      { kind: 'definition', id: item?.id ?? null },
    )
  }

  async function submitVersion(event: FormEvent<HTMLFormElement>, item: Deliverable) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input = event.currentTarget.elements.namedItem('file')
    const files = input instanceof HTMLInputElement ? input.files : null
    const file = files ? (typeof files.item === 'function' ? files.item(0) : files[0] ?? null) : null
    if (!isUploadFile(file)) {
      const msg = 'Hãy chọn một tệp hợp lệ (khác 0 byte) trước khi nộp phiên bản.'
      setError({ message: msg, retryable: false, fieldErrors: { file: msg }, target: { kind: 'upload', id: item.id } })
      return
    }
    const policy = uploadPolicy ?? await getUploadPolicy('DELIVERABLE_VERSION').catch(() => null)
    if (policy && !uploadPolicy) setUploadPolicy(policy)
    const problem = validateUploadFile(file, policy)
    if (problem) {
      setError({ message: problem, retryable: false, fieldErrors: { file: problem }, target: { kind: 'upload', id: item.id } })
      return
    }
    void mutate(
      () => api.submitDeliverableVersion(item.id, item.latestVersion, file, String(form.get('note') ?? '')),
      'Đã nộp phiên bản mới. Phiên bản cũ vẫn được giữ nguyên.',
      selected?.id === item.id,
      { kind: 'upload', id: item.id },
    )
  }

  function reviewVersion(event: FormEvent<HTMLFormElement>, version: DeliverableVersion) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const feedbackText = String(form.get('feedback') ?? '').trim()
    if (readOnly || !feedbackText) return
    void mutate(
      () => api.reviewDeliverableVersion(version.id, String(form.get('decision')) as 'ACCEPTED' | 'REJECTED', feedbackText),
      'Đã lưu quyết định và nhận xét cho phiên bản.', true, { kind: 'review', id: version.id },
    )
  }

  async function download(file: DeliverableVersion['files'][number]) {
    if (mutationLock.current) return
    mutationLock.current = true; setBusy(true); setDownloadingFileId(file.id); setError(null)
    try {
      const blob = await api.downloadDeliverableFile(file.id)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = file.fileName; anchor.click()
      URL.revokeObjectURL(url)
    } catch (reason) { setError(deliverableError(reason)) }
    finally { mutationLock.current = false; setBusy(false); setDownloadingFileId(null) }
  }

  const closeHistory = () => {
    ++detailRequest.current
    selectedIdRef.current = null
    setSelected(null)
    setVersions(null)
    setSelectedVersion(null)
    setFeedback(null)
    setDetailLoading(false)
    setDetailError(null)
    setSpecChangelog('')
    setSpecNote('')
    setSpecError(null)
    setSpecNotice(null)
    setCompareFrom('')
    setCompareTo('')
    setCompareResult(null)
  }

  async function handleCreateSpecVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    const nextVersionNumber = (selected.latestVersion ?? 0) + 1
    const trimmedChangelog = specChangelog.trim()
    if (nextVersionNumber >= 2 && trimmedChangelog.length < 10) {
      setSpecError('Phiên bản từ V2 trở đi bắt buộc nhập nhật ký thay đổi (changelog) tối thiểu 10 ký tự.')
      return
    }
    setSpecBusy(true)
    setSpecError(null)
    setSpecNotice(null)
    try {
      const created = await createSpecVersion(project.id, selected.id, {
        submissionNote: specNote.trim() || null,
        changelog: trimmedChangelog || null,
      })
      setSpecChangelog('')
      setSpecNote('')
      setSpecNotice(`Đã ghi nhận phiên bản Spec Vault V${created.versionNumber}.`)
      const refreshed = await load()
      const current = refreshed?.items.find((item) => item.id === selected.id) ?? selected
      await loadVersions(current)
    } catch (reason) {
      setSpecError(humanizeHttpError(reason, 'Không thể tạo phiên bản Spec Vault.'))
    } finally {
      setSpecBusy(false)
    }
  }

  async function handleCompareSpecVersions() {
    if (!selected) return
    const fromV = Number(compareFrom)
    const toV = Number(compareTo)
    if (!Number.isInteger(fromV) || !Number.isInteger(toV) || fromV < 1 || toV < 1 || fromV === toV) {
      setSpecError('Hãy chọn 2 số phiên bản khác nhau để so sánh thay đổi tệp (SHA-256).')
      return
    }
    setCompareBusy(true)
    setSpecError(null)
    try {
      const diff = await compareSpecVersions(project.id, selected.id, fromV, toV)
      setCompareResult(diff)
    } catch (reason) {
      setCompareResult(null)
      setSpecError(humanizeHttpError(reason, 'Không thể so sánh 2 phiên bản đã chọn.'))
    } finally {
      setCompareBusy(false)
    }
  }

  const typeOptions = useMemo(() => {
    const set = new Set([...knownTypes, ...defaultTypeOptions])
    if (deliverableType) set.add(deliverableType)
    return [...set]
  }, [knownTypes, deliverableType])

  const sortedItems = useMemo(() => {
    const rawItems = data?.items ?? []
    const byRequirement = requirementFilter === 'REQUIRED'
      ? rawItems.filter(item => requiredDeliverableIds.has(item.id))
      : requirementFilter === 'INTERNAL'
        ? rawItems.filter(item => !requiredDeliverableIds.has(item.id))
        : rawItems
    const items = showDisciplineFilter && disciplineFilter !== 'ALL'
      ? byRequirement.filter((item) => {
          if (item.evidenceScope === 'MAJOR_SPECIFIC' && item.targetMajorId) {
            const majorClass = classifyMajorDiscipline(majorById.get(item.targetMajorId))
            if (majorClass) return majorClass === disciplineFilter
          }
          if (item.evidenceScope === 'COMMON') return disciplineFilter === 'INTEGRATION'
          return classifyTextDiscipline(`${item.title} ${item.description ?? ''} ${item.deliverableType ?? ''}`) === disciplineFilter
        })
      : byRequirement
    if (sortBy === 'default') {
      if (requiredDeliverableIds.size === 0) return items
      return [...items].sort((a, b) => Number(requiredDeliverableIds.has(b.id)) - Number(requiredDeliverableIds.has(a.id)))
    }
    return [...items].sort((a, b) => {
      if (sortBy === 'due_asc') return utcTimestamp(a.dueAt) - utcTimestamp(b.dueAt)
      if (sortBy === 'title_asc') return a.title.localeCompare(b.title, 'vi-VN')
      if (sortBy === 'version_desc') return b.latestVersion - a.latestVersion
      return 0
    })
  }, [data, sortBy, requirementFilter, requiredDeliverableIds, showDisciplineFilter, disciplineFilter, majorById])

  const hasActiveFilters = Boolean(
    search || status || deliverableType || sortBy !== 'default' || requirementFilter !== 'ALL' || (showDisciplineFilter && disciplineFilter !== 'ALL'),
  )
  const pageDeliverables = data?.items ?? []
  const requiredOnPageCount = pageDeliverables.filter(item => requiredDeliverableIds.has(item.id)).length
  const internalOnPageCount = pageDeliverables.length - requiredOnPageCount

  return (
    <div className="workspace-page workspace-flat workspace-page--wide execution-page deliv-page">
      {!isEmbedded ? (
        <header className="ui-canvas-header">
          <div className="ui-canvas-header__left">
            {actor !== 'student' && (
              <BackLink className="deliv-back-link" fallback={`${routeBase}/workspace`} exact>
                <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
                <span>Tổng quan đồ án</span>
              </BackLink>
            )}
            <div className="deliv-header-title-row">
              <h1 className="ui-canvas-header__title">Sản phẩm bàn giao</h1>
              {data && (
                <span className="ws-page-header__pill">{data.totalCount} hạng mục</span>
              )}
            </div>
            <p className="m-0 text-sm text-ink-muted">
              Quản lý danh mục sản phẩm cần nộp, lịch sử phiên bản và nhận xét kiểm duyệt của giảng viên.
            </p>
          </div>
          <div className="ui-canvas-header__actions">
            <IconActionButton
              icon="refresh"
              label="Tải lại"
              bordered
              disabled={loading}
              onClick={() => setRevision(v => v + 1)}
            />
            {canCreateDeliverable && (
              <button
                className="ex-button ex-button-primary deliv-primary-cta"
                type="button"
                onClick={() => { setError(null); setShowCreate(true); setEditing(null) }}
              >
                <ExIcon name="add" />
                <span>{actor === 'student' ? 'Tạo hạng mục nội bộ' : 'Tạo hạng mục'}</span>
              </button>
            )}
          </div>
        </header>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <IconActionButton
            icon="refresh"
            label="Tải lại"
            bordered
            disabled={loading}
            onClick={() => setRevision(v => v + 1)}
          />
          {canCreateDeliverable && (
            <button
              className="ex-button ex-button-primary deliv-primary-cta"
              type="button"
              onClick={() => { setError(null); setShowCreate(true); setEditing(null) }}
            >
              <ExIcon name="add" />
              <span>{actor === 'student' ? 'Tạo hạng mục nội bộ' : 'Tạo hạng mục'}</span>
            </button>
          )}
        </div>
      )}

      {success && <p className="ex-notice" role="status">{success}</p>}
      {error && !showCreate && !editing && !uploadTarget && (
        <div className="ex-notice ex-notice-error" role="alert">
          <p>{error.message}</p>
          {error.retryable && (
            <button className="ex-text-button" type="button" disabled={loading || busy} onClick={() => setRevision((value) => value + 1)}>
              {error.nextAction === 'reload' ? 'Tải lại dữ liệu' : 'Thử lại'}
            </button>
          )}
        </div>
      )}

      <section className="ui-sheet" aria-label="Danh sách hạng mục bàn giao">
        <div className="deliv-toolbar">
          {requiredDeliverableIds.size > 0 && (
            <div className="deliv-toolbar__scope">
              <div className="ws-toolbar__segments" role="group" aria-label="Lọc theo yêu cầu bàn giao">
                {([
                  ['ALL', `Tất cả (${pageDeliverables.length})`],
                  ['REQUIRED', `Bắt buộc bàn giao cuối kỳ (${requiredOnPageCount})`],
                  ['INTERNAL', `Hạng mục nhóm / AI tạo (${internalOnPageCount})`],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="ws-toolbar__segment"
                    aria-pressed={requirementFilter === key}
                    onClick={() => setRequirementFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="deliv-toolbar__scope-meta">
                {data && (
                  <span className="ws-meta">
                    {sortedItems.length} / {data.totalCount} hạng mục
                    {data.totalPages > 1 ? ` · Toàn đồ án: ${requiredDeliverableIds.size} bắt buộc` : ''}
                  </span>
                )}
                {actor === 'student' && (
                  <Link to="/project/final-submission" className="deliv-final-link">
                    <span>Bàn giao cuối kỳ</span>
                    <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
                  </Link>
                )}
              </div>
            </div>
          )}

          <div className="deliv-toolbar__row">
            <div className="deliv-search">
              <span className="material-symbols-outlined deliv-search__icon" aria-hidden="true">search</span>
              <input
                type="search"
                aria-label="Tìm theo tên"
                placeholder="Tìm hạng mục bàn giao…"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') updateParam('search', searchDraft)
                }}
              />
              {searchDraft && (
                <button
                  type="button"
                  className="deliv-search__clear"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setSearchDraft('')
                    updateParam('search', '')
                  }}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">close</span>
                </button>
              )}
            </div>

            {showDisciplineFilter && (
              <div className="ws-toolbar__segments deliv-discipline-segments" role="group" aria-label="Lọc theo chuyên ngành">
                {DISCIPLINE_PILLS.map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    className="ws-toolbar__segment"
                    aria-pressed={disciplineFilter === pill.key}
                    onClick={() => setDisciplineFilter(pill.key)}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            )}

            <div className="deliv-toolbar__selects">
              <select
                className="deliv-select"
                aria-label="Trạng thái"
                value={status ?? ''}
                onChange={(e) => updateParam('status', e.target.value)}
              >
                <option value="">Tất cả trạng thái</option>
                {statuses.map((value) => (
                  <option key={value} value={value}>{statusLabel[value]}</option>
                ))}
              </select>

              <select
                className="deliv-select"
                aria-label="Loại hạng mục"
                value={deliverableType ?? ''}
                onChange={(e) => updateParam('deliverableType', e.target.value)}
              >
                <option value="">Tất cả loại</option>
                {typeOptions.map((value) => (
                  <option key={value} value={value}>{formatDeliverableTypeLabel(value)}</option>
                ))}
              </select>

              <select
                className="deliv-select"
                aria-label="Sắp xếp"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DeliverableSort)}
              >
                <option value="default">Mặc định</option>
                <option value="due_asc">Hạn gần nhất</option>
                <option value="title_asc">Tên A–Z</option>
                <option value="version_desc">Nhiều phiên bản nhất</option>
              </select>

              {hasActiveFilters && (
                <button type="button" className="deliv-clear-btn" onClick={clearAll}>
                  Xóa bộ lọc
                </button>
              )}

              {requiredDeliverableIds.size === 0 && data && (
                <span className="ws-meta">{sortedItems.length} / {data.totalCount} hạng mục</span>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <ExState loading />
        ) : data && sortedItems.length === 0 ? (
          <div className="ui-empty-calm">
            <span className="material-symbols-outlined" aria-hidden="true">inventory_2</span>
            <p>{hasActiveFilters ? 'Chưa có hạng mục phù hợp với bộ lọc hiện tại.' : 'Chưa có hạng mục bàn giao nào.'}</p>
            <div className="mt-2 flex justify-center gap-2">
              {hasActiveFilters ? (
                <button type="button" className="ex-button" onClick={clearAll}>Xóa bộ lọc</button>
              ) : canCreateDeliverable ? (
                <button type="button" className="ex-button ex-button-primary deliv-primary-cta" onClick={() => setShowCreate(true)}>
                  <ExIcon name="add" />
                  <span>{actor === 'student' ? 'Tạo hạng mục nội bộ đầu tiên' : 'Tạo hạng mục đầu tiên'}</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : data ? (
          <>
            <div className="deliv-head" aria-hidden="true">
              <span>Hạng mục</span>
              <span>Trạng thái</span>
              <span>Phiên bản</span>
              <span>Hạn nộp</span>
              <span>Thao tác</span>
            </div>

            <div>
              {sortedItems.map((item) => {
                const targetMajor = item.targetMajorId ? majorById.get(item.targetMajorId) : undefined
                const targetMember = item.targetStudentId ? memberById.get(item.targetStudentId) : undefined
                const humanizedMajor = targetMajor
                  ? (humanizeDisciplineTag(targetMajor.majorCode ?? targetMajor.majorName) || targetMajor.majorName)
                  : `#${item.targetMajorId ?? ''}`
                const scopeBadge = item.evidenceScope === 'MAJOR_SPECIFIC'
                  ? `Ngành ${humanizedMajor}`
                  : item.evidenceScope === 'INDIVIDUAL'
                    ? `Cá nhân${targetMember ? `: ${targetMember.fullName}` : ''}`
                    : item.evidenceScope === 'COMMON'
                      ? 'Cả đồ án'
                      : null
                const typeText = formatDeliverableTypeLabel(item.deliverableType)
                const isExpanded = selected?.id === item.id
                const toggleExpand = () => {
                  if (isExpanded) closeHistory()
                  else void loadVersions(item)
                }

                return (
                  <article className={`deliv-item ${isExpanded ? 'is-expanded' : ''}`} key={item.id}>
                    <div className="deliv-row">
                      <div className="deliv-main">
                        <div className="deliv-title-line">
                          <button
                            type="button"
                            className="deliv-title-btn"
                            aria-expanded={isExpanded}
                            onClick={toggleExpand}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              {isExpanded ? 'expand_more' : 'chevron_right'}
                            </span>
                            <span>{item.title}</span>
                          </button>
                          {requiredDeliverableIds.has(item.id) && (
                            <span className="deliv-tag deliv-tag--req">
                              <span className="material-symbols-outlined" aria-hidden="true">star</span>
                              Bắt buộc bàn giao cuối kỳ
                            </span>
                          )}
                          {item.isSupervisorCreated && (
                            <span className="deliv-tag deliv-tag--sup">Khoa / GVHD yêu cầu</span>
                          )}
                          {scopeBadge && (
                            <span className="deliv-tag deliv-tag--scope">{scopeBadge}</span>
                          )}
                        </div>
                        <p className="deliv-sub-line" title={item.description || undefined}>
                          {typeText}{item.description ? ` · ${item.description}` : ''}
                        </p>
                      </div>

                      <span className={`ex-badge ex-badge-${item.status}`}>
                        {statusLabel[item.status] ?? 'Trạng thái chưa xác định'}
                      </span>

                      <span className="deliv-ver-pill">v{item.latestVersion}</span>

                      <span className="deliv-due">
                        {item.dueAt ? formatDate(item.dueAt) : 'Không đặt hạn'}
                      </span>

                      <div className="ui-icon-group">
                        <IconActionButton
                          icon={isExpanded ? 'expand_less' : 'visibility'}
                          label="Xem phiên bản"
                          tone="primary"
                          aria-expanded={isExpanded}
                          onClick={toggleExpand}
                        />
                        {!readOnly && actor === 'student' && !['ACCEPTED', 'CLOSED'].includes(item.status) && (
                          <IconActionButton
                            icon="upload_file"
                            label="Nộp phiên bản"
                            tone="primary"
                            disabled={busy}
                            onClick={() => { setError(null); setUploadTarget(item) }}
                          />
                        )}
                        {canManageItem(item) && !['ACCEPTED', 'CLOSED'].includes(item.status) && (
                          <IconActionButton
                            icon="edit"
                            label="Sửa"
                            onClick={() => { setError(null); setEditing(item); setShowCreate(false) }}
                          />
                        )}
                        {canManageItem(item) && ['DRAFT', 'OPEN'].includes(item.status) && item.latestVersion === 0 && (
                          <IconActionButton
                            icon="delete_outline"
                            label="Xóa"
                            tone="danger"
                            onClick={() => setDeleteTarget(item)}
                          />
                        )}
                      </div>
                    </div>

                    {isExpanded && selected && (
                      <div className="deliv-drawer" role="region" aria-label="Lịch sử phiên bản">
                        <div className="deliv-drawer__head">
                          <h2 className="deliv-drawer__title">Lịch sử phiên bản · {selected.title}</h2>
                          <IconActionButton
                            icon="close"
                            label="Đóng lịch sử phiên bản"
                            size="sm"
                            onClick={closeHistory}
                          />
                        </div>

                        {selected.description && (
                          <p className="deliv-drawer__desc">{selected.description}</p>
                        )}

                        {detailError && (
                          <div role="alert" className="ex-notice ex-notice-error">
                            <p>{detailError.message}</p>
                            {detailError.retryable && (
                              <button
                                className="ex-text-button"
                                type="button"
                                disabled={detailLoading || busy}
                                onClick={() => selectedVersion ? void loadFeedback(selectedVersion) : void loadVersions(selected)}
                              >
                                {detailError.nextAction === 'reload' ? 'Tải lại dữ liệu' : 'Thử lại'}
                              </button>
                            )}
                          </div>
                        )}

                        {detailLoading && !versions ? (
                          <ExState loading />
                        ) : versions && versions.items.length === 0 ? (
                          <ExState
                            title="Chưa có phiên bản"
                            message="Thành viên nhóm có thể nộp phiên bản đầu tiên khi đồ án đang ở giai đoạn thực hiện."
                          />
                        ) : versions ? (
                          <>
                            <ul className="deliv-vlist">
                              {versions.items.map((version) => (
                                <li key={version.id} className="deliv-vrow">
                                  <div className="deliv-vrow__top">
                                    <div className="deliv-vrow__meta">
                                      <h3>Phiên bản {version.versionNumber}</h3>
                                      <span className={`ex-badge ex-badge-${version.status}`}>
                                        {statusLabel[version.status] ?? displayLabel(version.status)}
                                      </span>
                                      <small>Nộp {formatDate(version.submittedAt)}</small>
                                    </div>
                                    <div className="ui-icon-group">
                                      <IconActionButton
                                        icon="chat_bubble_outline"
                                        label="Xem phản hồi"
                                        tone={selectedVersion?.id === version.id ? 'primary' : 'neutral'}
                                        onClick={() => void loadFeedback(version)}
                                      />
                                      {!readOnly && env.aiDeliverableReviewEnabled && (actor === 'student' || actor === 'supervisor') && (
                                        <IconActionButton
                                          icon="auto_awesome"
                                          label="Kiểm tra bằng AI"
                                          tone="primary"
                                          disabled={busy}
                                          onClick={() => setReviewVersionTarget(version)}
                                        />
                                      )}
                                    </div>
                                  </div>

                                  {version.note && <p className="deliv-vrow__note">{version.note}</p>}

                                  {version.files.length > 0 && (
                                    <div className="deliv-files">
                                      {version.files.map((file) => {
                                        const showAbnormalScan = Boolean(
                                          file.scanStatus && !['READY', 'CLEAN'].includes(file.scanStatus.trim().toUpperCase()),
                                        )
                                        const visual = deliverableFileVisual(file.contentType, file.fileName)
                                        return (
                                          <div key={file.id} className="deliv-file-item">
                                            <button
                                              type="button"
                                              className="deliv-file-trigger"
                                              disabled={busy}
                                              onClick={() => setPreviewTarget(file)}
                                            >
                                              <span className="ui-file-tile deliv-file-tile-sm" data-kind={visual.kind}>
                                                <span className="material-symbols-outlined" aria-hidden="true">{visual.icon}</span>
                                              </span>
                                              <span className="deliv-file-trigger__name">{file.fileName}</span>
                                              <span className="deliv-file-trigger__size">{formatBytes(file.sizeBytes)}</span>
                                              {showAbnormalScan && (
                                                <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                                              )}
                                            </button>
                                            <div className="ui-icon-group">
                                              <IconActionButton
                                                icon="visibility"
                                                label="Xem trước"
                                                tone="primary"
                                                size="sm"
                                                disabled={busy}
                                                onClick={() => setPreviewTarget(file)}
                                              />
                                              <IconActionButton
                                                icon="download"
                                                label="Tải xuống"
                                                size="sm"
                                                loading={downloadingFileId === file.id}
                                                disabled={busy && downloadingFileId !== file.id}
                                                onClick={() => void download(file)}
                                              />
                                            </div>
                                          </div>
                                        )
                                      })}
                                    </div>
                                  )}

                                  {actor === 'student' && version.status === 'SUBMITTED' && version.versionNumber === selected.latestVersion && (
                                    <small className="ws-meta">Đang chờ giảng viên hướng dẫn xem xét và phê duyệt phiên bản này.</small>
                                  )}

                                  {canReviewDeliverable && version.status === 'SUBMITTED' && version.versionNumber === selected.latestVersion && (
                                    <form className="deliverable-review" onSubmit={(event) => reviewVersion(event, version)}>
                                      <label>
                                        Quyết định
                                        <select name="decision">
                                          <option value="ACCEPTED">Chấp nhận</option>
                                          <option value="REJECTED">Yêu cầu chỉnh sửa</option>
                                        </select>
                                      </label>
                                      <label>
                                        Nhận xét bắt buộc
                                        <input aria-label={`Nhận xét V${version.versionNumber}`} name="feedback" required maxLength={10000} />
                                      </label>
                                      <button className="ex-button ex-button-primary" disabled={busy}>Gửi đánh giá</button>
                                    </form>
                                  )}
                                </li>
                              ))}
                            </ul>

                            {versions.totalPages > 1 && (
                              <ExPagination
                                page={versions.page}
                                pages={versions.totalPages}
                                total={versions.totalCount}
                                busy={detailLoading}
                                onPage={(next) => void loadVersions(selected, next)}
                              />
                            )}
                          </>
                        ) : null}

                        {selectedVersion && (
                          <section className="deliv-feedback-block" aria-labelledby="version-feedback-title">
                            <div className="deliv-feedback-head">
                              <h2 id="version-feedback-title">Phản hồi phiên bản {selectedVersion.versionNumber}</h2>
                              <IconActionButton
                                icon="close"
                                label="Đóng phản hồi"
                                size="sm"
                                onClick={() => { ++detailRequest.current; setSelectedVersion(null); setFeedback(null); setDetailLoading(false) }}
                              />
                            </div>
                            {detailLoading && !feedback ? (
                              <ExState loading />
                            ) : feedback && feedback.items.length === 0 ? (
                              <ExState title="Chưa có phản hồi" message="Phản hồi sẽ xuất hiện sau khi giảng viên đánh giá phiên bản." />
                            ) : feedback ? (
                              <>
                                <ol className="deliverable-feedback">
                                  {feedback.items.map((fb) => (
                                    <li key={fb.id}>
                                      <p>{fb.feedback}</p>
                                      <time dateTime={fb.createdAt}>{formatDate(fb.createdAt)}</time>
                                    </li>
                                  ))}
                                </ol>
                                {feedback.totalPages > 1 && (
                                  <ExPagination
                                    page={feedback.page}
                                    pages={feedback.totalPages}
                                    total={feedback.totalCount}
                                    busy={detailLoading}
                                    onPage={(next) => void loadFeedback(selectedVersion, next)}
                                  />
                                )}
                              </>
                            ) : null}
                          </section>
                        )}

                        <details className="deliv-spec-vault">
                          <summary>
                            <span className="material-symbols-outlined" aria-hidden="true">verified_user</span>
                            <span>Spec Vault · Ghi nhận &amp; So sánh SHA-256</span>
                          </summary>
                          <div className="deliv-spec-vault__body">
                            {specError && (
                              <p role="alert" className="rounded-md border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-text">
                                {specError}
                              </p>
                            )}
                            {specNotice && (
                              <p role="status" className="rounded-md border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">
                                {specNotice}
                              </p>
                            )}

                            {!readOnly && actor === 'student' && !['ACCEPTED', 'CLOSED'].includes(selected.status) && (
                              <form onSubmit={(e) => void handleCreateSpecVersion(e)} className="space-y-2 rounded-lg border border-hairline bg-card p-3">
                                <div className="flex items-center justify-between text-xs">
                                  <strong className="text-ink">Tạo mốc Spec V{(selected.latestVersion ?? 0) + 1}</strong>
                                  {(selected.latestVersion ?? 0) >= 1 && (
                                    <span className={specChangelog.trim().length >= 10 ? 'font-medium text-status-success-text' : 'font-medium text-status-warning-text'}>
                                      Changelog: {specChangelog.trim().length} / 10 ký tự
                                    </span>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  aria-label="Ghi chú ngắn phiên bản Spec"
                                  value={specNote}
                                  onChange={(e) => setSpecNote(e.target.value)}
                                  placeholder="Ghi chú nộp (tùy chọn)…"
                                  className="min-h-9 w-full rounded-md border border-hairline bg-canvas px-2.5 text-sm text-ink"
                                />
                                <textarea
                                  rows={2}
                                  aria-label="Nhật ký thay đổi (Changelog)"
                                  value={specChangelog}
                                  onChange={(e) => setSpecChangelog(e.target.value)}
                                  placeholder={(selected.latestVersion ?? 0) >= 1 ? 'Bắt buộc mô tả thay đổi so với phiên bản trước (tối thiểu 10 ký tự)…' : 'Mô tả nội dung bản đặc tả đầu tiên…'}
                                  className="w-full rounded-md border border-hairline bg-canvas px-2.5 py-1.5 text-sm text-ink"
                                />
                                <div className="flex justify-end">
                                  <button type="submit" className="ex-button ex-button-primary" disabled={specBusy}>
                                    {specBusy ? 'Đang ghi nhận…' : `Ghi nhận Spec V${(selected.latestVersion ?? 0) + 1}`}
                                  </button>
                                </div>
                              </form>
                            )}

                            {versions && versions.items.length >= 2 && (
                              <div className="space-y-2 rounded-lg border border-hairline bg-card p-3">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <strong className="text-ink">So sánh SHA-256:</strong>
                                  <select
                                    aria-label="Phiên bản gốc"
                                    value={compareFrom}
                                    onChange={(e) => setCompareFrom(e.target.value)}
                                    className="deliv-select"
                                  >
                                    <option value="">Từ phiên bản</option>
                                    {versions.items.map(v => <option key={`from-${v.id}`} value={v.versionNumber}>V{v.versionNumber}</option>)}
                                  </select>
                                  <span className="text-ink-muted">→</span>
                                  <select
                                    aria-label="Phiên bản đích"
                                    value={compareTo}
                                    onChange={(e) => setCompareTo(e.target.value)}
                                    className="deliv-select"
                                  >
                                    <option value="">Tới phiên bản</option>
                                    {versions.items.map(v => <option key={`to-${v.id}`} value={v.versionNumber}>V{v.versionNumber}</option>)}
                                  </select>
                                  <button
                                    type="button"
                                    className="ex-button"
                                    disabled={compareBusy || !compareFrom || !compareTo}
                                    onClick={() => void handleCompareSpecVersions()}
                                  >
                                    {compareBusy ? 'Đang so sánh…' : 'So sánh tệp'}
                                  </button>
                                </div>
                                {compareResult && (
                                  <div className="space-y-1.5 rounded-md border border-hairline bg-canvas p-2.5 text-xs">
                                    <p className="font-semibold text-ink">
                                      Đối chiếu V{compareResult.fromVersion.versionNumber} → V{compareResult.toVersion.versionNumber}
                                    </p>
                                    <p className="text-status-success-text">
                                      + Thêm mới ({compareResult.addedFiles.length}): {compareResult.addedFiles.length ? compareResult.addedFiles.join(', ') : 'Không có'}
                                    </p>
                                    <p className="text-status-error-text">
                                      − Đã gỡ ({compareResult.removedFiles.length}): {compareResult.removedFiles.length ? compareResult.removedFiles.join(', ') : 'Không có'}
                                    </p>
                                    <p className="text-ink-muted">
                                      = Không đổi ({compareResult.unchangedFiles.length}): {compareResult.unchangedFiles.length ? compareResult.unchangedFiles.join(', ') : 'Không có'}
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </details>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </>
        ) : null}

        {!loading && data && data.totalPages > 1 && (
          <div className="deliv-sheet-footer">
            <ExPagination
              page={page}
              pages={data.totalPages}
              total={data.totalCount}
              busy={loading}
              onPage={(next) => { const query = new URLSearchParams(params); query.set('page', String(next)); setParams(query) }}
            />
          </div>
        )}
      </section>

      {showCreate && canCreateDeliverable && (
        <Modal
          open
          title={actor === 'student' ? 'Tạo hạng mục nội bộ nhóm' : 'Tạo hạng mục cần nộp'}
          description={actor === 'student'
            ? 'Dùng để nộp bản nháp nội bộ xin nhận xét GVHD; các yêu cầu bắt buộc do GVHD / Chặng đánh giá quy định.'
            : 'Phân loại hạng mục, phạm vi ngành và hạn nộp (phải ở tương lai) sẽ được kiểm tra khi lưu.'}
          busy={busy}
          onClose={() => setShowCreate(false)}
        >
          {error?.target?.kind === 'definition' && error.target.id === null && <p className="ex-notice ex-notice-error" role="alert">{error.message}</p>}
          <DefinitionForm
            item={null}
            majors={projectMajors}
            members={teamMembers}
            milestones={milestones}
            busy={busy}
            fieldErrors={error?.target?.kind === 'definition' && error.target.id === null ? error.fieldErrors : undefined}
            onSubmit={saveDefinition}
            onCancel={() => setShowCreate(false)}
          />
        </Modal>
      )}

      {editing && canManageItem(editing) && (
        <Modal open title={`Sửa ${editing.title}`} description="Cập nhật yêu cầu đầu ra, phạm vi và hạn nộp." busy={busy} onClose={() => setEditing(null)}>
          {error?.target?.kind === 'definition' && error.target.id === editing.id && <p className="ex-notice ex-notice-error" role="alert">{error.message}</p>}
          <DefinitionForm
            item={editing}
            majors={projectMajors}
            members={teamMembers}
            milestones={milestones}
            busy={busy}
            fieldErrors={error?.target?.kind === 'definition' && error.target.id === editing.id ? error.fieldErrors : undefined}
            onSubmit={saveDefinition}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}

      {uploadTarget && (
        <Modal open title={`Nộp phiên bản mới · ${uploadTarget.title}`} description={`Phiên bản hiện tại: V${uploadTarget.latestVersion}. Phiên bản cũ vẫn được giữ nguyên.`} busy={busy} onClose={() => setUploadTarget(null)}>
          {error?.target?.kind === 'upload' && error.target.id === uploadTarget.id && (
            <div className="ex-notice ex-notice-error" role="alert">
              <p>{error.message}</p>
              {error.retryable && (
                <button className="ex-text-button" type="button" disabled={loading || busy} onClick={() => setRevision((value) => value + 1)}>
                  {error.nextAction === 'reload' ? 'Tải lại dữ liệu' : 'Thử lại'}
                </button>
              )}
            </div>
          )}
          <form className="ex-form !p-0" onSubmit={(event) => void submitVersion(event, uploadTarget)}>
            <div className="ex-fields">
              <div className="ex-full">
                <DeliverableFileInput
                  title={uploadTarget.title}
                  id={uploadTarget.id}
                  disabled={busy}
                  policy={uploadPolicy}
                  error={error?.target?.kind === 'upload' && error.target.id === uploadTarget.id ? error.fieldErrors?.file : undefined}
                  onFilePicked={(picked) => {
                    if (!picked) return
                    const issue = validateUploadFile(picked, uploadPolicy)
                    if (issue) {
                      setError({ message: issue, retryable: false, fieldErrors: { file: issue }, target: { kind: 'upload', id: uploadTarget.id } })
                    } else if (error?.target?.kind === 'upload' && error.target.id === uploadTarget.id) {
                      setError(null)
                    }
                  }}
                />
              </div>
              <label className="ex-full">
                Ghi chú phiên bản
                <textarea
                  aria-label={`Ghi chú ${uploadTarget.title}`}
                  name="note"
                  rows={3}
                  maxLength={2000}
                  disabled={busy}
                  placeholder="Mô tả ngắn gọn thay đổi hoặc nội dung của phiên bản này…"
                  aria-invalid={error?.target?.kind === 'upload' && error.target.id === uploadTarget.id && error.fieldErrors?.note ? true : undefined}
                  aria-describedby={error?.target?.kind === 'upload' && error.target.id === uploadTarget.id && error.fieldErrors?.note ? `deliverable-note-error-${uploadTarget.id}` : undefined}
                />
                {error?.target?.kind === 'upload' && error.target.id === uploadTarget.id && error.fieldErrors?.note && (
                  <small id={`deliverable-note-error-${uploadTarget.id}`} role="alert">{error.fieldErrors.note}</small>
                )}
              </label>
            </div>
            <div className="ex-form-footer">
              <button type="button" className="ex-button" disabled={busy} onClick={() => setUploadTarget(null)}>Hủy</button>
              <button type="submit" className="ex-button ex-button-primary" disabled={busy}>{busy ? 'Đang nộp…' : 'Nộp phiên bản'}</button>
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal open title="Xóa hạng mục chưa có phiên bản?" description={`Hạng mục “${deleteTarget.title}” chỉ có thể xóa khi vẫn đang mở và chưa từng nhận phiên bản nào.`} busy={busy} onClose={() => setDeleteTarget(null)}>
          <div className="app-modal__actions">
            <button className="ex-button" type="button" disabled={busy} onClick={() => setDeleteTarget(null)}>Giữ lại</button>
            <button className="ex-button ex-button-danger" type="button" disabled={busy} onClick={() => void mutate(() => api.deleteDeliverable(deleteTarget.id), 'Đã xóa hạng mục.')}>Xác nhận xóa</button>
          </div>
        </Modal>
      )}

      {reviewVersionTarget && (
        <DeliverableAiReviewModal
          projectId={project.id}
          versionId={reviewVersionTarget.id}
          versionNumber={reviewVersionTarget.versionNumber}
          onClose={() => setReviewVersionTarget(null)}
        />
      )}

      {previewTarget && (
        <DocumentPreviewModal
          open
          fileId={previewTarget.id}
          fileName={previewTarget.fileName}
          fileSize={previewTarget.sizeBytes}
          contentType={previewTarget.contentType}
          loadBlob={signal => {
            const isPdfOrVideo =
              getFileCategory(previewTarget.fileName, previewTarget.contentType) === 'pdf'
              || (previewTarget.contentType?.toLowerCase().startsWith('video/') ?? false)
              || /\.(mp4|webm|mov|mkv)$/i.test(previewTarget.fileName)
            return isPdfOrVideo
              ? fetchFileViaPreviewToken(previewTarget.id, signal)
              : api.downloadDeliverableFile(previewTarget.id, signal)
          }}
          loadSafePreview={signal => getFileSafePreview(previewTarget.id, signal)}
          annotationContext={{
            projectId: project.id,
            targetType: 'PROJECT_FILE',
            targetId: previewTarget.id,
            fileVersion: 1,
          }}
          onDownload={() => download(previewTarget)}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </div>
  )
}

function DefinitionForm({ item, majors, members, milestones, busy, fieldErrors, onSubmit, onCancel }: {
  item: Deliverable | null
  majors: ProjectMajorDto[]
  members: TeamMemberDto[]
  milestones: MilestoneDto[]
  busy: boolean
  fieldErrors?: Record<string, string>
  onSubmit: (event: FormEvent<HTMLFormElement>, item?: Deliverable) => void
  onCancel: () => void
}) {
  const scopeLocked = Boolean(item && item.latestVersion > 0)
  const hasMajors = majors.length > 0
  const initialScope: DeliverableEvidenceScope | '' = item?.evidenceScope ?? (hasMajors ? 'COMMON' : '')
  const [scope, setScope] = useState<DeliverableEvidenceScope | ''>(initialScope)
  const [selectedMajorId, setSelectedMajorId] = useState<string>(item?.targetMajorId ? String(item.targetMajorId) : (majors[0] ? String(majors[0].majorId) : ''))
  const [selectedStudentId, setSelectedStudentId] = useState<string>(item?.targetStudentId ? String(item.targetStudentId) : '')

  const existingType = item?.deliverableType
  const availableTypes = useMemo(() => {
    const list = [...defaultTypeOptions]
    if (existingType && !list.includes(existingType)) list.unshift(existingType)
    return list
  }, [existingType])

  const filteredMembers = useMemo(() => {
    const majorNum = Number(selectedMajorId)
    if (!Number.isFinite(majorNum) || majorNum <= 0) return members
    const matched = members.filter(m => m.majorId === majorNum)
    return matched.length > 0 ? matched : members
  }, [members, selectedMajorId])

  const field = (name: 'title' | 'deliverableType' | 'description' | 'dueAt' | 'evidenceScope' | 'targetMajorId' | 'targetStudentId') =>
    fieldErrors?.[name] && <small role="alert">{fieldErrors[name]}</small>

  return (
    <form className="ex-form !p-0" onSubmit={(event) => onSubmit(event, item ?? undefined)}>
      <fieldset disabled={busy}>
        <div className="ex-fields">
          <label>Tên hạng mục *<input autoFocus name="title" required maxLength={255} defaultValue={item?.title ?? ''} aria-invalid={fieldErrors?.title ? true : undefined} />{field('title')}</label>
          <label>
            Loại hạng mục
            <select name="deliverableType" defaultValue={item?.deliverableType ?? 'DOCUMENT'} aria-invalid={fieldErrors?.deliverableType ? true : undefined}>
              <option value="">Chưa phân loại</option>
              {availableTypes.map(t => (
                <option key={t} value={t}>{formatDeliverableTypeLabel(t)}</option>
              ))}
            </select>
            {field('deliverableType')}
          </label>
          {(milestones.length > 0 || item?.milestoneId) && (
            <label>
              Mốc tiến độ liên kết
              <select name="milestoneId" defaultValue={item?.milestoneId ? String(item.milestoneId) : ''}>
                <option value="">Không gắn mốc cụ thể</option>
                {milestones.map(m => (
                  <option key={m.id} value={String(m.id)}>{m.title}</option>
                ))}
                {item?.milestoneId && !milestones.some(m => m.id === item.milestoneId) && (
                  <option value={String(item.milestoneId)}>Mốc #{item.milestoneId}</option>
                )}
              </select>
            </label>
          )}
          {hasMajors && (
            <>
              <label>
                Phạm vi áp dụng
                <select
                  name="evidenceScope"
                  value={scope}
                  disabled={scopeLocked}
                  aria-invalid={fieldErrors?.evidenceScope ? true : undefined}
                  onChange={e => {
                    const next = e.target.value as DeliverableEvidenceScope | ''
                    setScope(next)
                    if (next === 'COMMON' || next === '') {
                      setSelectedStudentId('')
                    } else if (!selectedMajorId && majors[0]) {
                      setSelectedMajorId(String(majors[0].majorId))
                    }
                  }}
                >
                  <option value="COMMON">{scopeLabelMap.COMMON}</option>
                  <option value="MAJOR_SPECIFIC">{scopeLabelMap.MAJOR_SPECIFIC}</option>
                  {members.length > 0 && <option value="INDIVIDUAL">{scopeLabelMap.INDIVIDUAL}</option>}
                </select>
                {scopeLocked && <small className="text-xs text-ink-muted">Không thể đổi phạm vi sau khi đã có phiên bản nộp.</small>}
                {field('evidenceScope')}
              </label>
              {(scope === 'MAJOR_SPECIFIC' || scope === 'INDIVIDUAL') && (
                <label>
                  Ngành áp dụng *
                  <select
                    name="targetMajorId"
                    required
                    disabled={scopeLocked}
                    value={selectedMajorId}
                    aria-invalid={fieldErrors?.targetMajorId ? true : undefined}
                    onChange={e => { setSelectedMajorId(e.target.value); setSelectedStudentId('') }}
                  >
                    <option value="">Chọn chuyên ngành…</option>
                    {majors.map(m => (
                      <option key={m.majorId} value={String(m.majorId)}>{m.majorName} ({m.majorCode})</option>
                    ))}
                  </select>
                  {field('targetMajorId')}
                </label>
              )}
              {scope === 'INDIVIDUAL' && (
                <label className="ex-full">
                  Thành viên áp dụng *
                  <select
                    name="targetStudentId"
                    required
                    disabled={scopeLocked}
                    value={selectedStudentId}
                    aria-invalid={fieldErrors?.targetStudentId ? true : undefined}
                    onChange={e => setSelectedStudentId(e.target.value)}
                  >
                    <option value="">Chọn thành viên nhóm…</option>
                    {filteredMembers.map(m => (
                      <option key={m.userId} value={String(m.userId)}>{m.fullName}</option>
                    ))}
                  </select>
                  {field('targetStudentId')}
                </label>
              )}
            </>
          )}
          <label className="ex-full">Mô tả<textarea name="description" maxLength={10000} rows={4} defaultValue={item?.description ?? ''} aria-invalid={fieldErrors?.description ? true : undefined} />{field('description')}</label>
          <label className="ex-full">
            Hạn nộp theo giờ Việt Nam
            <input
              name="dueAt"
              type="datetime-local"
              min={!item ? minDateTimeInput() : undefined}
              defaultValue={toDateTimeInput(item?.dueAt ?? null)}
              aria-invalid={fieldErrors?.dueAt ? true : undefined}
            />
            {field('dueAt')}
          </label>
        </div>
        <div className="ex-form-footer">
          <button className="ex-button" type="button" onClick={onCancel}>Hủy</button>
          <button className="ex-button ex-button-primary">{busy ? 'Đang lưu…' : 'Lưu hạng mục'}</button>
        </div>
      </fieldset>
    </form>
  )
}

const DEFAULT_DELIVERABLE_ACCEPT = '.pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.zip'
const DEFAULT_DELIVERABLE_POLICY_HINT = 'PDF, DOCX, XLSX, PPTX, PNG, JPG, JPEG, ZIP · tối đa 20 MiB'

function DeliverableFileInput({ title, id, disabled, policy, error, onFilePicked }: {
  title: string
  id: number
  disabled: boolean
  policy: UploadPolicy | null
  error?: string
  onFilePicked?: (file: File | null) => void
}) {
  const [fileName, setFileName] = useState('Chưa chọn tệp')
  const hintId = `deliverable-file-hint-${id}`
  const errorId = `deliverable-file-error-${id}`
  const accept = policy?.allowedExtensions?.length ? policy.allowedExtensions.join(',') : DEFAULT_DELIVERABLE_ACCEPT
  const hintText = policy ? uploadPolicyLabel(policy) : DEFAULT_DELIVERABLE_POLICY_HINT
  const describedBy = error ? `${hintId} ${errorId}` : hintId

  return (
    <label>Chọn tệp
      <span className="deliverable-file-picker">
        <span>Chọn tệp</span>
        <small>{fileName}</small>
        <input
          aria-label={`Tệp ${title}`}
          name="file"
          type="file"
          accept={accept}
          required
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            const picked = event.target.files?.[0] ?? null
            setFileName(picked?.name || 'Chưa chọn tệp')
            onFilePicked?.(picked)
          }}
        />
      </span>
      <small id={hintId} className="text-xs text-ink-muted">
        Định dạng hỗ trợ: {hintText}
      </small>
      {error && <small id={errorId} role="alert" className="text-xs font-medium text-status-error-text">{error}</small>}
    </label>
  )
}

function definitionFromForm(form: HTMLFormElement, existing?: Deliverable): { body: SaveDeliverable | null; fieldErrors?: Record<string, string> } {
  const data = new FormData(form)
  const title = String(data.get('title') ?? '').trim()
  if (!title) return { body: null, fieldErrors: { title: 'Vui lòng nhập tên hạng mục.' } }
  const scopeLocked = Boolean(existing && existing.latestVersion > 0)
  const rawScope = scopeLocked ? (existing?.evidenceScope ?? '') : String(data.get('evidenceScope') ?? '').trim()
  const evidenceScope = rawScope === 'COMMON' || rawScope === 'MAJOR_SPECIFIC' || rawScope === 'INDIVIDUAL'
    ? rawScope
    : undefined
  let targetMajorId: number | null | undefined = undefined
  let targetStudentId: number | null | undefined = undefined
  if (evidenceScope === 'COMMON') {
    targetMajorId = null
    targetStudentId = null
  } else if (evidenceScope === 'MAJOR_SPECIFIC') {
    const parsedMajor = scopeLocked ? (existing?.targetMajorId ?? 0) : Number(data.get('targetMajorId') ?? 0)
    if (!Number.isSafeInteger(parsedMajor) || parsedMajor <= 0) {
      return { body: null, fieldErrors: { targetMajorId: 'Hãy chọn chuyên ngành áp dụng.' } }
    }
    targetMajorId = parsedMajor
    targetStudentId = null
  } else if (evidenceScope === 'INDIVIDUAL') {
    const parsedMajor = scopeLocked ? (existing?.targetMajorId ?? 0) : Number(data.get('targetMajorId') ?? 0)
    const parsedStudent = scopeLocked ? (existing?.targetStudentId ?? 0) : Number(data.get('targetStudentId') ?? 0)
    if (!Number.isSafeInteger(parsedMajor) || parsedMajor <= 0) {
      return { body: null, fieldErrors: { targetMajorId: 'Hãy chọn chuyên ngành áp dụng.' } }
    }
    if (!Number.isSafeInteger(parsedStudent) || parsedStudent <= 0) {
      return { body: null, fieldErrors: { targetStudentId: 'Hãy chọn thành viên áp dụng.' } }
    }
    targetMajorId = parsedMajor
    targetStudentId = parsedStudent
  }
  const hasMilestoneField = data.has('milestoneId')
  const rawMilestoneId = hasMilestoneField ? String(data.get('milestoneId') ?? '').trim() : null
  const parsedMilestoneId = rawMilestoneId ? Number(rawMilestoneId) : null
  const milestoneId = hasMilestoneField
    ? (parsedMilestoneId && Number.isSafeInteger(parsedMilestoneId) && parsedMilestoneId > 0 ? parsedMilestoneId : null)
    : (existing?.milestoneId ?? null)
  return {
    body: {
      title,
      milestoneId,
      description: String(data.get('description') ?? '').trim() || null,
      deliverableType: String(data.get('deliverableType') ?? '').trim() || null,
      dueAt: toUtc(String(data.get('dueAt') ?? '')),
      ...(evidenceScope ? { evidenceScope, targetMajorId, targetStudentId } : {}),
    },
  }
}

function deliverableFileVisual(contentType?: string | null, fileName?: string | null): { icon: string; kind: 'pdf' | 'sheet' | 'archive' | 'doc' } {
  const normalized = contentType?.toLowerCase() ?? ''
  const lower = fileName?.toLowerCase() ?? ''
  if (normalized.includes('pdf') || lower.endsWith('.pdf')) return { icon: 'picture_as_pdf', kind: 'pdf' }
  if (normalized.includes('spreadsheetml') || /\.(xlsx?|csv)$/.test(lower)) return { icon: 'table_chart', kind: 'sheet' }
  if (normalized.includes('zip') || /\.(zip|rar|7z)$/.test(lower)) return { icon: 'folder_zip', kind: 'archive' }
  return { icon: 'description', kind: 'doc' }
}

function minDateTimeInput() { return toDateTimeInput(new Date(Date.now() + 60_000).toISOString()) }
function positivePage(value: string | null) { const parsed = Number(value ?? 1); return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1 }
function toUtc(value: string): string | null { return value ? new Date(`${value}:00+07:00`).toISOString() : null }
function toDateTimeInput(value: string | null) { if (!value) return ''; const date = new Date(utcTimestamp(value)); if (Number.isNaN(date.getTime())) return ''; return new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(date).replace(' ', 'T') }
function formatDate(value: string) { const date = new Date(utcTimestamp(value)); return Number.isNaN(date.getTime()) ? 'Thời gian không hợp lệ' : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(date) }
function formatBytes(value: number) { if (value < 1024) return `${value} B`; if (value < 1024 * 1024) return `${Math.ceil(value / 1024)} KB`; return `${(value / 1024 / 1024).toFixed(1)} MB` }
function isUploadFile(value: File | null): value is File { return Boolean(value && value.size > 0 && value.name) }
