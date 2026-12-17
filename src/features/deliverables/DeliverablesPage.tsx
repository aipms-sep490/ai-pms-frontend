import { getUploadPolicy, uploadPolicyLabel, validateUploadFile, type UploadPolicy } from '../../services/api/upload-policies.api'
import { FilterToolbar } from '../../components/ui/FilterToolbar'
import type { FilterChipItem } from '../../components/ui/FilterChips'
import { Modal } from '../../components/ui/Modal'
import { ScanStatusBadge } from '../../components/ui/ScanStatusBadge'
import { StatTileRow } from '../../components/ui/StatTileRow'
import { utcTimestamp } from '../projects/utils/collaboration-workspace'
import { DocumentPreviewModal, getFileCategory } from '../../components/ui/DocumentPreviewModal'
import { getFileSafePreview } from '../../services/api/office-preview.api'
import { fetchFileViaPreviewToken } from '../files/project-files-api'
import { displayLabel } from '../../components/ui/display-label'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import * as api from '../../services/api/deliverables.api'
import { getProjectMilestones } from '../../services/api/milestones.api'
import { getFinalRequirements } from '../final-submission/final-submission-api'
import type { MilestoneDto, PagedResult, ProjectMajorDto, TeamMemberDto } from '../../types/backend'
import { ExIcon, ExPagination, ExState, ExecutionPage } from '../execution/execution-ui'
import { useExecutionAccess } from '../execution/context/ExecutionAccessContext'
import { deliverableError, needsAuthoritativeRefresh } from './deliverable-errors'
import type { WorkflowErrorFeedback } from '../execution/execution-error-codes'
import type { Deliverable, DeliverableEvidenceScope, DeliverableFeedback, DeliverableStatus, DeliverableVersion, SaveDeliverable } from './deliverable-types'
import './deliverables.css'
import { DeliverableAiReviewModal } from './DeliverableAiReviewModal'
import { env } from '../../app/config/env'
import { compareSpecVersions, createSpecVersion, type SpecVersionCompareDto } from '../projects/api/project-hub-api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import {
  classifyMajorDiscipline,
  classifyTextDiscipline,
  DISCIPLINE_PILLS,
  isInterdisciplinaryMajors,
  resolveDefaultMentorDiscipline,
  type DisciplinePillKey,
} from '../../shared/discipline-filter'

const statusLabel: Record<DeliverableStatus, string> = {
  DRAFT: 'Bản nháp', OPEN: 'Đang mở', SUBMITTED: 'Chờ duyệt', ACCEPTED: 'Đã chấp nhận', REJECTED: 'Cần chỉnh sửa', CLOSED: 'Đã khóa',
}
const statuses = Object.keys(statusLabel) as DeliverableStatus[]
const defaultTypeOptions = ['SRS', 'DOCUMENT', 'DESIGN', 'REPORT', 'SOURCE_CODE', 'PRESENTATION', 'PROTOTYPE', 'DATASET', 'OTHER']
const typeLabelMap: Record<string, string> = {
  SRS: 'Đặc tả yêu cầu (SRS)',
  DOCUMENT: 'Tài liệu kỹ thuật',
  DESIGN: 'Thiết kế kiến trúc / SDD',
  REPORT: 'Báo cáo tiến độ / tổng kết',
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
  const [error, setError] = useState<PageError | null>(null)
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

  const loadVersions = useCallback(async (item: Deliverable, versionPage = 1, signal?: AbortSignal) => {
    const request = ++detailRequest.current
    setSelected(item); setVersions(null); setSelectedVersion(null); setFeedback(null); setDetailLoading(true); setError(null)
    try {
      const result = await api.getDeliverableVersions(item.id, versionPage, 10, signal)
      if (!signal?.aborted && request === detailRequest.current) setVersions({ ...result, deliverableId: item.id })
    } catch (reason) {
      if (!signal?.aborted && request === detailRequest.current) setError(deliverableError(reason))
    } finally {
      if (!signal?.aborted && request === detailRequest.current) setDetailLoading(false)
    }
  }, [])

  const loadFeedback = useCallback(async (version: DeliverableVersion, feedbackPage = 1, signal?: AbortSignal) => {
    const request = ++detailRequest.current
    setSelectedVersion(version); setFeedback(null); setDetailLoading(true); setError(null)
    try {
      const result = await api.getDeliverableFeedback(version.id, feedbackPage, 10, signal)
      if (!signal?.aborted && request === detailRequest.current) setFeedback({ ...result, versionId: version.id })
    } catch (reason) {
      if (!signal?.aborted && request === detailRequest.current) setError(deliverableError(reason))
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
    mutationLock.current = true; setBusy(true); setError(null); setSuccess('')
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
      setError({ ...deliverableError(reason), target })
    } finally {
      mutationLock.current = false
      setBusy(false)
    }
  }

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (value.trim()) next.set(key, value.trim())
    else next.delete(key)
    setParams(next)
  }

  function clearAll() {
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
    mutationLock.current = true; setBusy(true); setError(null)
    try {
      const blob = await api.downloadDeliverableFile(file.id)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = file.fileName; anchor.click()
      URL.revokeObjectURL(url)
    } catch (reason) { setError(deliverableError(reason)) }
    finally { mutationLock.current = false; setBusy(false) }
  }

  const closeHistory = () => {
    ++detailRequest.current
    setSelected(null)
    setVersions(null)
    setSelectedVersion(null)
    setFeedback(null)
    setDetailLoading(false)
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

  const activeChips = useMemo<FilterChipItem[]>(() => {
    const chips: FilterChipItem[] = []
    if (search) chips.push({ id: 'search', label: 'Từ khóa', value: search })
    if (status) chips.push({ id: 'status', label: 'Trạng thái', value: statusLabel[status] })
    if (deliverableType) chips.push({ id: 'deliverableType', label: 'Loại', value: displayLabel(deliverableType) })
    if (showDisciplineFilter && disciplineFilter !== 'ALL') {
      const label = DISCIPLINE_PILLS.find(p => p.key === disciplineFilter)?.label ?? disciplineFilter
      chips.push({ id: 'discipline', label: 'Chuyên ngành', value: label })
    }
    if (requirementFilter !== 'ALL') {
      chips.push({
        id: 'requirementFilter',
        label: 'Phân loại',
        value: requirementFilter === 'REQUIRED' ? 'Bắt buộc bàn giao cuối kỳ' : 'Hạng mục nhóm / AI tạo',
      })
    }
    return chips
  }, [search, status, deliverableType, showDisciplineFilter, disciplineFilter, requirementFilter])

  const hasActiveFilters = activeChips.length > 0 || sortBy !== 'default'
  const pageDeliverables = data?.items ?? []
  const requiredOnPageCount = pageDeliverables.filter(item => requiredDeliverableIds.has(item.id)).length
  const internalOnPageCount = pageDeliverables.length - requiredOnPageCount
  const submittedCount = pageDeliverables.filter((item) => item.status === 'SUBMITTED').length
  const acceptedCount = pageDeliverables.filter((item) => item.status === 'ACCEPTED' || item.status === 'CLOSED').length
  const rejectedCount = pageDeliverables.filter((item) => item.status === 'REJECTED').length

  return (
    <ExecutionPage
      title="Hạng mục cần nộp"
      eyebrow={`Thực hiện đồ án • ${project.title}`}
      backTo={actor === 'student' ? undefined : `${routeBase}/workspace`}
      description="Theo dõi yêu cầu đầu ra, các phiên bản đã nộp và phản hồi của giảng viên."
      action={
        <>
          <button className="ex-button ex-button-icon" type="button" aria-label="Làm mới" title="Làm mới" disabled={loading} onClick={() => setRevision(v => v + 1)}>
            <ExIcon name="refresh" />
          </button>
          {canCreateDeliverable && (
            <button className="ex-button ex-button-primary" type="button" onClick={() => { setError(null); setShowCreate(true); setEditing(null) }}>
              <ExIcon name="add" />{actor === 'student' ? 'Tạo hạng mục nội bộ' : 'Tạo hạng mục'}
            </button>
          )}
        </>
      }
    >
      {success && <p className="ex-notice" role="status">{success}</p>}
      {error && !selected && !showCreate && !editing && !uploadTarget && (
        <div className="ex-notice ex-notice-error" role="alert">
          <p>{error.message}</p>
          {error.retryable && (
            <button className="ex-text-button" type="button" disabled={loading || busy} onClick={() => setRevision((value) => value + 1)}>
              {error.nextAction === 'reload' ? 'Tải lại dữ liệu' : 'Thử lại'}
            </button>
          )}
        </div>
      )}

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

      <div className="mb-5">
        <StatTileRow
          tiles={[
            { icon: 'inventory_2', label: 'Tổng hạng mục', value: data ? data.totalCount : null, caption: 'Đầu ra cần nộp theo bộ lọc hiện tại', hero: true },
            { icon: 'hourglass_top', label: 'Chờ duyệt', value: data ? submittedCount : null, caption: 'Đã nộp phiên bản, chờ GVHD nhận xét', tone: submittedCount > 0 ? 'warning' : 'neutral' },
            { icon: 'verified', label: 'Đã chấp nhận', value: data ? acceptedCount : null, caption: 'Đạt yêu cầu hoặc đã khóa trên trang này', tone: 'success' },
            { icon: 'edit_note', label: 'Cần chỉnh sửa', value: data ? rejectedCount : null, caption: 'Cần bổ sung và nộp lại phiên bản mới', tone: rejectedCount > 0 ? 'danger' : 'neutral' },
          ]}
        />
      </div>

      {requiredDeliverableIds.size > 0 && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg/70 px-4 py-3 text-xs text-status-warning-text"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="material-symbols-outlined shrink-0 text-[18px]" aria-hidden="true">fact_check</span>
            <span>
              Bộ môn đang yêu cầu <strong>{requiredDeliverableIds.size} hạng mục bắt buộc</strong> cho bàn giao cuối kỳ (đã gắn nhãn và đưa lên đầu). Các mục còn lại là tài liệu thực hiện nội bộ của nhóm / AI tạo, không bắt buộc nộp khi bàn giao cuối.
            </span>
          </div>
          {actor === 'student' && (
            <Link
              to="/project/final-submission"
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              <span>Đi tới Bàn giao cuối kỳ</span>
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
            </Link>
          )}
        </div>
      )}

      <section className="ex-panel" aria-label="Danh sách hạng mục cần nộp">
        {requiredDeliverableIds.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-hairline px-4 py-2.5 text-xs" role="group" aria-label="Lọc theo yêu cầu bàn giao">
            <span className="font-semibold text-ink-muted">Phân loại:</span>
            {([
              ['ALL', `Tất cả (${pageDeliverables.length})`],
              ['REQUIRED', `Bắt buộc bàn giao cuối kỳ (${requiredOnPageCount})`],
              ['INTERNAL', `Hạng mục nhóm / AI tạo (${internalOnPageCount})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={requirementFilter === key}
                onClick={() => setRequirementFilter(key)}
                className={`inline-flex min-h-8 items-center rounded-full border px-3 py-1 font-semibold transition-colors ${
                  requirementFilter === key
                    ? 'border-primary bg-primary-subtle text-primary'
                    : 'border-hairline bg-canvas text-ink-soft hover:border-primary/40 hover:text-primary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <FilterToolbar
          embedded
          tabs={[
            { value: '', label: 'Tất cả' },
            ...statuses.map(value => ({ value, label: statusLabel[value] })),
          ]}
          activeTab={status ?? ''}
          onTabChange={(val) => updateParam('status', val)}
          search={search ?? ''}
          onSearchChange={(val) => updateParam('search', val)}
          searchLabel="Tìm theo tên"
          searchPlaceholder="Tìm theo tên hạng mục cần nộp…"
          controls={
            <>
              {showDisciplineFilter && (
                <div className="ws-toolbar__segments" role="group" aria-label="Lọc theo chuyên ngành">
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
              <select aria-label="Loại hạng mục" value={deliverableType ?? ''} onChange={(e) => updateParam('deliverableType', e.target.value)}>
                <option value="">Tất cả loại hạng mục</option>
                {typeOptions.map((value) => <option key={value} value={value}>{displayLabel(value)}</option>)}
              </select>
            </>
          }
          sort={{
            value: sortBy,
            onChange: (val) => setSortBy(val as DeliverableSort),
            options: [
              { value: 'default', label: 'Mặc định' },
              { value: 'due_asc', label: 'Hạn gần nhất' },
              { value: 'title_asc', label: 'Tên A–Z' },
              { value: 'version_desc', label: 'Nhiều phiên bản nhất' },
            ],
          }}
          activeChips={activeChips}
          onRemoveChip={(id) => {
            if (id === 'requirementFilter') setRequirementFilter('ALL')
            else if (id === 'discipline') setDisciplineFilter('ALL')
            else updateParam(id, '')
          }}
          hasActiveFilters={hasActiveFilters}
          onClearAll={clearAll}
          resultSummary={data ? `${sortedItems.length} / ${data.totalCount} hạng mục` : undefined}
          pagination={data ? { page, pages: Math.max(1, data.totalPages), total: data.totalCount, pageSize: data.pageSize, busy: loading, onPage: (next) => { const query = new URLSearchParams(params); query.set('page', String(next)); setParams(query) } } : undefined}
        />

        {loading ? (
          <ExState loading />
        ) : data && sortedItems.length === 0 ? (
          <ExState
            title="Chưa có hạng mục phù hợp"
            message={hasActiveFilters ? 'Thử xóa bộ lọc để xem toàn bộ hạng mục cần nộp.' : 'Tạo hạng mục đầu tiên để theo dõi các phiên bản bàn giao của nhóm.'}
            action={hasActiveFilters ? (
              <button type="button" className="ex-button" onClick={clearAll}>Xóa bộ lọc</button>
            ) : canCreateDeliverable ? (
              <button type="button" className="ex-button ex-button-primary" onClick={() => setShowCreate(true)}><ExIcon name="add" />{actor === 'student' ? 'Tạo hạng mục nội bộ đầu tiên' : 'Tạo hạng mục đầu tiên'}</button>
            ) : undefined}
          />
        ) : data && (
          <>
            <div className="deliverable-list-heading"><span>Hạng mục</span><span>Trạng thái</span><span>Phiên bản</span><span>Thao tác</span></div>
            <div>
              {sortedItems.map((item) => {
                const targetMajor = item.targetMajorId ? majorById.get(item.targetMajorId) : undefined
                const targetMember = item.targetStudentId ? memberById.get(item.targetStudentId) : undefined
                const scopeBadge = item.evidenceScope === 'MAJOR_SPECIFIC'
                  ? `Ngành ${targetMajor?.majorCode ?? targetMajor?.majorName ?? `#${item.targetMajorId ?? ''}`}`
                  : item.evidenceScope === 'INDIVIDUAL'
                    ? `Cá nhân${targetMember ? `: ${targetMember.fullName}` : ''}`
                    : item.evidenceScope === 'COMMON'
                      ? 'Cả đồ án'
                      : null
                return (
                <article className="deliverable-row" key={item.id}>
                  <div className="deliverable-main">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2>{item.title}</h2>
                      {requiredDeliverableIds.has(item.id) && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-bold text-status-warning-text">
                          <span className="material-symbols-outlined text-[13px]" aria-hidden="true">star</span>
                          Bắt buộc bàn giao cuối kỳ
                        </span>
                      )}
                      {item.isSupervisorCreated && (
                        <span className="inline-flex items-center rounded-full border border-primary/25 bg-primary-subtle px-2 py-0.5 text-xs font-semibold text-primary">
                          Khoa / GVHD yêu cầu
                        </span>
                      )}
                      {scopeBadge && (
                        <span className="inline-flex items-center rounded-full border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-soft">
                          {scopeBadge}
                        </span>
                      )}
                    </div>
                    <p>{item.description || 'Chưa có mô tả.'}</p>
                    <small>{item.deliverableType ? (typeLabelMap[item.deliverableType] ?? displayLabel(item.deliverableType)) : 'Chưa phân loại'}{item.dueAt ? ` • Hạn ${formatDate(item.dueAt)}` : ' • Không đặt hạn riêng'}</small>
                  </div>
                  <span className={`ex-badge ex-badge-${item.status}`}>{statusLabel[item.status] ?? 'Trạng thái chưa xác định'}</span>
                  <span className="deliverable-version">V{item.latestVersion}</span>
                  <div className="deliverable-actions">
                    <button className="ex-button !min-h-9 !py-1.5 !px-3 !text-xs" type="button" onClick={() => void loadVersions(item)}>
                      <ExIcon name="history" />Xem phiên bản
                    </button>
                    {!readOnly && actor === 'student' && !['ACCEPTED', 'CLOSED'].includes(item.status) && (
                      <button className="ex-button ex-button-primary !min-h-9 !py-1.5 !px-3 !text-xs" type="button" disabled={busy} onClick={() => { setError(null); setUploadTarget(item) }}>
                        <ExIcon name="upload_file" />Nộp phiên bản
                      </button>
                    )}
                    {canManageItem(item) && !['ACCEPTED', 'CLOSED'].includes(item.status) && (
                      <button className="ex-button !min-h-9 !py-1.5 !px-3 !text-xs" type="button" onClick={() => { setError(null); setEditing(item); setShowCreate(false) }}>
                        Sửa
                      </button>
                    )}
                    {canManageItem(item) && ['DRAFT', 'OPEN'].includes(item.status) && item.latestVersion === 0 && (
                      <button className="ex-button !min-h-9 !py-1.5 !px-3 !text-xs !text-status-error-text" type="button" onClick={() => setDeleteTarget(item)}>
                        Xóa
                      </button>
                    )}
                  </div>
                </article>
                )
              })}
            </div>
            {data.totalPages > 1 && (
              <ExPagination page={page} pages={data.totalPages} total={data.totalCount} busy={loading} onPage={(next) => { const query = new URLSearchParams(params); query.set('page', String(next)); setParams(query) }} />
            )}
          </>
        )}
      </section>

      {selected && (
        <Modal open={!previewTarget && !reviewVersionTarget} drawer busy={busy} title="Lịch sử phiên bản" description={selected.title} onClose={closeHistory}>
          <div className="deliverable-history-detail">
            {error && (
              <div role="alert" className="ex-notice ex-notice-error">
                <p>{error.message}</p>
                {error.retryable && (
                  <button className="ex-text-button" type="button" disabled={detailLoading || busy} onClick={() => selectedVersion ? void loadFeedback(selectedVersion) : void loadVersions(selected)}>
                    {error.nextAction === 'reload' ? 'Tải lại dữ liệu' : 'Thử lại'}
                  </button>
                )}
              </div>
            )}
            {detailLoading && !versions ? (
              <ExState loading />
            ) : versions && versions.items.length === 0 ? (
              <ExState title="Chưa có phiên bản" message="Thành viên nhóm có thể nộp phiên bản đầu tiên khi đồ án đang ở giai đoạn thực hiện." />
            ) : versions && (
              <>
                <div className="deliverable-history">
                  {versions.items.map((version) => (
                    <article key={version.id} className="deliverable-history-row">
                      <div>
                        <h3>Phiên bản {version.versionNumber}</h3>
                        <p>{version.note || 'Không có ghi chú.'}</p>
                        <small>Nộp {formatDate(version.submittedAt)}</small>
                      </div>
                      <span className={`ex-badge ex-badge-${version.status}`}>{statusLabel[version.status] ?? displayLabel(version.status)}</span>
                      <div className="deliverable-file-list">
                        {version.files.map((file) => (
                          <div key={file.id} className="flex flex-wrap items-center gap-1.5">
                            <button className="ex-text-button flex items-center gap-1" type="button" disabled={busy} onClick={() => setPreviewTarget(file)}>
                              <span className="material-symbols-outlined text-[16px]">visibility</span>
                              <span>{file.fileName}</span> <small>({formatBytes(file.sizeBytes)})</small>
                            </button>
                            <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                            <button className="ex-text-button" type="button" disabled={busy} title="Tải xuống tệp" onClick={() => void download(file)}><ExIcon name="download" /></button>
                          </div>
                        ))}
                      </div>
                      <button className="ex-text-button" type="button" onClick={() => void loadFeedback(version)}>Xem phản hồi</button>
                      {!readOnly && env.aiDeliverableReviewEnabled && (actor === 'student' || actor === 'supervisor') && (
                        <button className="ex-text-button" type="button" disabled={busy} onClick={() => setReviewVersionTarget(version)}>Kiểm tra bằng AI</button>
                      )}
                      {actor === 'student' && version.status === 'SUBMITTED' && version.versionNumber === selected.latestVersion && (
                        <small className="col-span-full text-xs text-ink-muted">Đang chờ giảng viên hướng dẫn xem xét và phê duyệt phiên bản này.</small>
                      )}
                      {canReviewDeliverable && version.status === 'SUBMITTED' && version.versionNumber === selected.latestVersion && (
                        <form className="deliverable-review" onSubmit={(event) => reviewVersion(event, version)}>
                          <label>Quyết định<select name="decision"><option value="ACCEPTED">Chấp nhận</option><option value="REJECTED">Yêu cầu chỉnh sửa</option></select></label>
                          <label>Nhận xét bắt buộc<input aria-label={`Nhận xét V${version.versionNumber}`} name="feedback" required maxLength={10000} /></label>
                          <button className="ex-button ex-button-primary" disabled={busy}>Gửi đánh giá</button>
                        </form>
                      )}
                    </article>
                  ))}
                </div>
                <ExPagination page={versions.page} pages={versions.totalPages} total={versions.totalCount} busy={detailLoading} onPage={(next) => void loadVersions(selected, next)} />
              </>
            )}
            <section className="rounded-lg border border-hairline bg-canvas/60 p-4 space-y-3" aria-label="Spec Vault phiên bản và so sánh">
              <div>
                <h3 className="text-sm font-bold text-ink">Spec Vault · Ghi nhận &amp; So sánh phiên bản (SHA-256)</h3>
                <p className="text-xs text-ink-muted">Lưu mốc thay đổi có changelog bắt buộc (từ V2 tối thiểu 10 ký tự) và đối chiếu tệp thêm/xóa giữa các phiên bản.</p>
              </div>
              {specError && <p role="alert" className="rounded-md border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-text">{specError}</p>}
              {specNotice && <p role="status" className="rounded-md border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">{specNotice}</p>}

              {!readOnly && actor === 'student' && !['ACCEPTED', 'CLOSED'].includes(selected.status) && (
                <form onSubmit={(e) => void handleCreateSpecVersion(e)} className="space-y-2 rounded-lg border border-hairline bg-card p-3">
                  <div className="flex items-center justify-between text-xs">
                    <strong className="text-ink">Tạo mốc Spec V{(selected.latestVersion ?? 0) + 1}</strong>
                    {(selected.latestVersion ?? 0) >= 1 && (
                      <span className={specChangelog.trim().length >= 10 ? 'text-status-success-text font-medium' : 'text-status-warning-text font-medium'}>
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
                    className="w-full min-h-9 rounded-md border border-hairline bg-canvas px-2.5 text-xs text-ink"
                  />
                  <textarea
                    rows={2}
                    aria-label="Nhật ký thay đổi (Changelog)"
                    value={specChangelog}
                    onChange={(e) => setSpecChangelog(e.target.value)}
                    placeholder={(selected.latestVersion ?? 0) >= 1 ? 'Bắt buộc mô tả thay đổi so với phiên bản trước (tối thiểu 10 ký tự)…' : 'Mô tả nội dung bản đặc tả đầu tiên…'}
                    className="w-full rounded-md border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink"
                  />
                  <div className="flex justify-end">
                    <button type="submit" className="ex-button ex-button-primary !min-h-9 !py-1.5 !px-3 !text-xs" disabled={specBusy}>
                      {specBusy ? 'Đang ghi nhận…' : `Ghi nhận Spec V${(selected.latestVersion ?? 0) + 1}`}
                    </button>
                  </div>
                </form>
              )}

              {versions && versions.items.length >= 2 && (
                <div className="space-y-2 rounded-lg border border-hairline bg-card p-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <strong className="text-ink">So sánh SHA-256 giữa 2 phiên bản:</strong>
                    <select
                      aria-label="Phiên bản gốc"
                      value={compareFrom}
                      onChange={(e) => setCompareFrom(e.target.value)}
                      className="min-h-8 rounded-md border border-hairline bg-canvas px-2 text-xs text-ink"
                    >
                      <option value="">Chọn từ phiên bản</option>
                      {versions.items.map(v => <option key={`from-${v.id}`} value={v.versionNumber}>V{v.versionNumber}</option>)}
                    </select>
                    <span className="text-ink-muted">→</span>
                    <select
                      aria-label="Phiên bản đích"
                      value={compareTo}
                      onChange={(e) => setCompareTo(e.target.value)}
                      className="min-h-8 rounded-md border border-hairline bg-canvas px-2 text-xs text-ink"
                    >
                      <option value="">Chọn tới phiên bản</option>
                      {versions.items.map(v => <option key={`to-${v.id}`} value={v.versionNumber}>V{v.versionNumber}</option>)}
                    </select>
                    <button type="button" className="ex-button !min-h-8 !py-1 !px-3 !text-xs" disabled={compareBusy || !compareFrom || !compareTo} onClick={() => void handleCompareSpecVersions()}>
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
            </section>
            {selectedVersion && (
              <section className="ex-panel" aria-labelledby="version-feedback-title">
                <div className="ex-panel-heading">
                  <div>
                    <h2 id="version-feedback-title">Phản hồi phiên bản {selectedVersion.versionNumber}</h2>
                    <p>Nhận xét đã lưu của giảng viên hướng dẫn.</p>
                  </div>
                  <button className="ex-text-button" onClick={() => { ++detailRequest.current; setSelectedVersion(null); setFeedback(null); setDetailLoading(false) }}>Đóng</button>
                </div>
                {detailLoading && !feedback ? (
                  <ExState loading />
                ) : feedback && feedback.items.length === 0 ? (
                  <ExState title="Chưa có phản hồi" message="Phản hồi sẽ xuất hiện sau khi giảng viên đánh giá phiên bản." />
                ) : feedback && (
                  <>
                    <ol className="deliverable-feedback">
                      {feedback.items.map((item) => <li key={item.id}><p>{item.feedback}</p><time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time></li>)}
                    </ol>
                    <ExPagination page={feedback.page} pages={feedback.totalPages} total={feedback.totalCount} busy={detailLoading} onPage={(next) => void loadFeedback(selectedVersion, next)} />
                  </>
                )}
              </section>
            )}
          </div>
        </Modal>
      )}
      {reviewVersionTarget && <DeliverableAiReviewModal projectId={project.id} versionId={reviewVersionTarget.id} versionNumber={reviewVersionTarget.versionNumber} onClose={() => setReviewVersionTarget(null)} />}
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
    </ExecutionPage>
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
                <option key={t} value={t}>{typeLabelMap[t] ?? displayLabel(t)}</option>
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
function minDateTimeInput() { return toDateTimeInput(new Date(Date.now() + 60_000).toISOString()) }
function positivePage(value: string | null) { const parsed = Number(value ?? 1); return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1 }
function toUtc(value: string): string | null { return value ? new Date(`${value}:00+07:00`).toISOString() : null }
function toDateTimeInput(value: string | null) { if (!value) return ''; const date = new Date(utcTimestamp(value)); if (Number.isNaN(date.getTime())) return ''; return new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(date).replace(' ', 'T') }
function formatDate(value: string) { const date = new Date(utcTimestamp(value)); return Number.isNaN(date.getTime()) ? 'Thời gian không hợp lệ' : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(date) }
function formatBytes(value: number) { if (value < 1024) return `${value} B`; if (value < 1024 * 1024) return `${Math.ceil(value / 1024)} KB`; return `${(value / 1024 / 1024).toFixed(1)} MB` }
function isUploadFile(value: File | null): value is File { return Boolean(value && value.size > 0 && value.name) }
