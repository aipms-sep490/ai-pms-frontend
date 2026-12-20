import { useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { BackLink } from '../../components/ui/BackLink'
import { DocumentPreviewModal, getFileCategory } from '../../components/ui/DocumentPreviewModal'
import { EmbeddedWorkspaceProvider, useEmbeddedWorkspace } from '../../components/ui/EmbeddedWorkspaceContext'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { DatePicker } from '../../components/ui/DatePicker'
import { ListLoading } from '../../components/ui/ListLoading'
import { Modal } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { ScanStatusBadge } from '../../components/ui/ScanStatusBadge'
import { Table } from '../../components/ui/Table'
import { useStudentJourney } from '../../app/context'
import { getDeliverables, getDeliverableVersions } from '../../services/api/deliverables.api'
import {
  getDocumentAnnotationSummary,
  type DocumentAnnotationDto,
  type DocumentAnnotationTargetSummaryDto,
} from '../../services/api/document-annotations.api'
import { getMeetings } from '../../services/api/meetings.api'
import { getFileSafePreview } from '../../services/api/office-preview.api'
import { getProgressReports } from '../../services/api/progress-reports.api'
import { getUploadPolicy, uploadPolicyLabel, validateUploadFile, type UploadPolicy } from '../../services/api/upload-policies.api'
import { HttpError } from '../../services/http/http-client'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import { services } from '../../services/service-gateway'
import { useAuthSession } from '../auth/context/useAuthSession'
import { getWorkspaceRole } from '../auth/utils/role-access'
import { ExecutionAccessContext } from '../execution/context/ExecutionAccessContext'
import { dateTimeLabel, utcTimestamp } from '../execution/execution-utils'
import { ProjectEvidenceLedgerPage } from '../evidence/ProjectEvidenceLedger'
import { ProjectHubContainer } from '../projects/components/ProjectHubContainer'
import { humanizeDisciplineTag } from '../../utils/projectDisplayTitle'
import { cancelProjectFileUpload, getSavedProjectFileUploads, type ProjectFileUploadSession, type SavedProjectFileUpload } from './project-file-uploads'
import * as api from './project-files-api'
import type { FileParentType, ProjectFile, ProjectFileFilters } from './project-files-api'
import './project-files.css'

type ParentOption = { type: FileParentType; id: number; label: string }
type FileSort = 'newest' | 'oldest' | 'name_asc' | 'size_desc'
type ActiveSheetTab = 'files' | 'evidence' | 'references'
type FileTileKind = 'pdf' | 'sheet' | 'archive' | 'doc'

const parentLabels: Record<string, string> = {
  TASK: 'Công việc',
  REPORT: 'Báo cáo tiến độ',
  MEETING: 'Cuộc họp',
  VERSION: 'Phiên bản hạng mục',
  FEEDBACK: 'Phản hồi',
}

const formatLabels: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word (.docx)',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel (.xlsx)',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint (.pptx)',
  'application/zip': 'Tệp nén (.zip)',
  'image/png': 'Ảnh PNG',
  'image/jpeg': 'Ảnh JPEG',
}

export function ProjectFilesPage() {
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const routeId = Number(useParams().projectId)
  const journey = useStudentJourney()
  const { session } = useAuthSession()
  const isEmbedded = useEmbeddedWorkspace()
  const role = getWorkspaceRole(session?.user)
  const projectId = Number.isInteger(routeId) && routeId > 0 ? routeId : journey.project?.id

  const executionBase = useMemo(() => {
    const mentorMatch = location.pathname.match(/^(\/mentor\/projects\/\d+\/majors\/\d+)/)
    if (mentorMatch) return mentorMatch[1]
    if (location.pathname.startsWith('/supervisor/projects/') && projectId) return `/supervisor/projects/${projectId}`
    if (location.pathname.startsWith('/project/')) return '/project'
    if (role === 'student') return '/project'
    if (role === 'lecturer' && projectId) return `/supervisor/projects/${projectId}`
    return null
  }, [location.pathname, projectId, role])

  const parentHref = (file: ProjectFile): string | null => {
    if (!executionBase) return null
    if (file.parentType === 'TASK') return `${executionBase}/tasks/${file.parentId}`
    if (file.parentType === 'REPORT') return `${executionBase}/reports/${file.parentId}`
    if (file.parentType === 'MEETING') return `${executionBase}/meetings/${file.parentId}`
    if (file.parentType === 'VERSION') return `${executionBase}/deliverables`
    return null
  }

  const isDepartmentRoute = location.pathname.startsWith('/department/projects/')
  const isSupervisorRoute = location.pathname.startsWith('/supervisor/projects/')
  const isMentorRoute = location.pathname.startsWith('/mentor/projects/')
  const executionAccess = useContext(ExecutionAccessContext)
  const activeStudentProject = !isDepartmentRoute && !isSupervisorRoute && !isMentorRoute && role === 'student' && journey.journeyState === 'ACTIVE' && journey.project?.id === projectId
  const canUpload = activeStudentProject || (!isDepartmentRoute && !isMentorRoute && (isSupervisorRoute || role === 'lecturer') && Number.isInteger(routeId) && routeId > 0)
  const canPinResources = executionAccess
    ? (!executionAccess.readOnly && (executionAccess.project?.status ?? '').replaceAll('_', '').toUpperCase() === 'ACTIVE')
    : activeStudentProject

  const rawTab = searchParams.get('tab')
  const [activeTab, setActiveTabState] = useState<ActiveSheetTab>(() => {
    if (rawTab === 'evidence' && executionAccess) return 'evidence'
    if (rawTab === 'references') return 'references'
    return 'files'
  })
  useEffect(() => {
    if (rawTab === 'evidence' && executionAccess) setActiveTabState('evidence')
    else if (rawTab === 'references') setActiveTabState('references')
    else if (!rawTab) setActiveTabState('files')
  }, [rawTab, executionAccess])
  const setActiveTab = useCallback((next: ActiveSheetTab) => {
    setActiveTabState(next)
    setSearchParams(current => {
      const updated = new URLSearchParams(current)
      if (next === 'files') updated.delete('tab')
      else updated.set('tab', next)
      return updated
    }, { replace: true })
  }, [setSearchParams])
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [filters, setFilters] = useState<ProjectFileFilters>({ page: 1, pageSize: 12 })
  const [searchDraft, setSearchDraft] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [sortBy, setSortBy] = useState<FileSort>('newest')
  const loadSeqRef = useRef(0)
  const loadControllerRef = useRef<AbortController | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [data, setData] = useState<{ items: ProjectFile[]; page: number; pageSize: number; totalCount: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProjectFile | null>(null)
  const [previewTarget, setPreviewTarget] = useState<ProjectFile | null>(null)
  const [previewAnnotationId, setPreviewAnnotationId] = useState<number | null>(null)
  const [annotationSummaryByFileId, setAnnotationSummaryByFileId] = useState<Record<number, DocumentAnnotationTargetSummaryDto>>({})
  const [projectAnnotationItems, setProjectAnnotationItems] = useState<DocumentAnnotationDto[]>([])
  const [annotationSummaryLoaded, setAnnotationSummaryLoaded] = useState(false)
  const [annotationRefreshSeq, setAnnotationRefreshSeq] = useState(0)
  const handledDeepLinkRef = useRef<string | null>(null)
  const [parents, setParents] = useState<ParentOption[]>([])
  const [versionLabels, setVersionLabels] = useState<Record<number, string>>({})
  const versionCacheRef = useRef<Record<number, string>>({})

  useEffect(() => {
    if (!projectId || typeof getDocumentAnnotationSummary !== 'function') {
      setAnnotationSummaryByFileId({})
      setProjectAnnotationItems([])
      setAnnotationSummaryLoaded(false)
      return
    }
    const controller = new AbortController()
    void getDocumentAnnotationSummary(
      projectId,
      { targetType: 'PROJECT_FILE', includeItems: true },
      controller.signal,
    )
      .then(res => {
        if (controller.signal.aborted || !res) return
        const map: Record<number, DocumentAnnotationTargetSummaryDto> = {}
        for (const t of res.targets ?? []) map[t.targetId] = t
        setAnnotationSummaryByFileId(map)
        setProjectAnnotationItems(res.items ?? [])
        setAnnotationSummaryLoaded(true)
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnnotationSummaryLoaded(true)
      })
    return () => controller.abort()
  }, [projectId, annotationRefreshSeq])

  // Auto-open file modal when arriving via notification/home deep link (?openDoc=<fileId>&annotationId=<annId> or ?annotationId=<annId>)
  useEffect(() => {
    if (!projectId) return
    const rawOpenDoc = Number(searchParams.get('openDoc'))
    const rawAnnId = Number(searchParams.get('annotationId'))
    const hasOpenDoc = Number.isSafeInteger(rawOpenDoc) && rawOpenDoc > 0
    const hasAnnId = Number.isSafeInteger(rawAnnId) && rawAnnId > 0
    if (!hasOpenDoc && !hasAnnId) return
    const deepLinkKey = `${projectId}:${hasOpenDoc ? rawOpenDoc : ''}:${hasAnnId ? rawAnnId : ''}`
    if (handledDeepLinkRef.current === deepLinkKey) return

    let resolvedFileId: number | null = hasOpenDoc ? rawOpenDoc : null
    if (!resolvedFileId && hasAnnId) {
      if (!annotationSummaryLoaded) return
      const matchedItem = projectAnnotationItems.find(a => a.id === rawAnnId)
      if (matchedItem) {
        resolvedFileId = matchedItem.targetId
      } else {
        const matchedTarget = Object.values(annotationSummaryByFileId).find(
          t => t.firstAnnotationId === rawAnnId || t.firstOpenAnnotationId === rawAnnId,
        )
        if (matchedTarget) resolvedFileId = matchedTarget.targetId
      }
    }
    if (!resolvedFileId) return

    handledDeepLinkRef.current = deepLinkKey
    const existing = data?.items.find(f => f.id === resolvedFileId)
    if (existing) {
      setPreviewAnnotationId(hasAnnId ? rawAnnId : null)
      setPreviewTarget(existing)
      return
    }
    const controller = new AbortController()
    void api.getProjectFile(resolvedFileId, controller.signal)
      .then(file => {
        if (controller.signal.aborted || !file) return
        setPreviewAnnotationId(hasAnnId ? rawAnnId : null)
        setPreviewTarget(file)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [projectId, searchParams, data, annotationSummaryLoaded, projectAnnotationItems, annotationSummaryByFileId])

  useEffect(() => {
    versionCacheRef.current = {}
    setVersionLabels({})
  }, [projectId])

  useEffect(() => {
    if (!projectId || !data?.items.some(file => file.parentType === 'VERSION')) return
    const unresolved = new Set(
      data.items
        .filter(file => file.parentType === 'VERSION' && !versionCacheRef.current[file.parentId])
        .map(file => file.parentId),
    )
    if (!unresolved.size) {
      setVersionLabels({ ...versionCacheRef.current })
      return
    }
    let active = true
    void (async () => {
      const result = await getDeliverables(projectId, { page: 1, pageSize: 100 })
      const resolved: Record<number, string> = { ...versionCacheRef.current }
      await Promise.all(result.items.map(async (item) => {
        if (!active || !unresolved.size) return
        const versions = await getDeliverableVersions(item.id, 1, 100).catch(() => null)
        if (!versions) return
        for (const version of versions.items) {
          if (unresolved.has(version.id)) {
            resolved[version.id] = `${item.title} · V${version.versionNumber}`
            unresolved.delete(version.id)
          }
        }
      }))
      if (active) {
        versionCacheRef.current = resolved
        setVersionLabels(resolved)
      }
    })().catch(() => { /* Keep a readable generic label when source access is denied. */ })
    return () => { active = false }
  }, [projectId, data])

  const [parentLoading, setParentLoading] = useState(false)
  const [parentError, setParentError] = useState<string | null>(null)
  const [parentRevision, setParentRevision] = useState(0)
  const [uploadType, setUploadType] = useState<FileParentType>('TASK')
  const [uploadPolicy, setUploadPolicy] = useState<UploadPolicy | null>(null)
  const [policyLoaded, setPolicyLoaded] = useState(false)

  useEffect(() => {
    let active = true
    setUploadPolicy(null); setPolicyLoaded(false)
    void getUploadPolicy(uploadType).then(policy => { if (active) { setUploadPolicy(policy); setPolicyLoaded(true) } })
      .catch(() => { if (active) setPolicyLoaded(true) })
    return () => { active = false }
  }, [uploadType])

  const [uploadParentId, setUploadParentId] = useState('')
  const [uploadFileName, setUploadFileName] = useState('Chưa chọn tệp')
  const [uploadProgress, setUploadProgress] = useState<ProjectFileUploadSession | null>(null)
  const [savedUploads, setSavedUploads] = useState<SavedProjectFileUpload[]>([])
  const uploadController = useRef<AbortController | null>(null)
  const uploadForm = useRef<HTMLFormElement | null>(null)
  const ownerId = session?.user.id
  const refreshSavedUploads = useCallback(() => setSavedUploads(ownerId == null ? [] : getSavedProjectFileUploads(ownerId)), [ownerId])

  useEffect(() => {
    refreshSavedUploads(); setUploadProgress(null); setUploadFileName('Chưa chọn tệp'); setUploadParentId(''); setBusy(false)
    uploadForm.current?.reset()
    return () => { uploadController.current?.abort(); uploadController.current = null }
  }, [ownerId, projectId, refreshSavedUploads])

  const load = useCallback(async () => {
    loadControllerRef.current?.abort()
    const requestSeq = ++loadSeqRef.current
    if (!projectId) { setLoading(false); setData(null); return }
    const controller = new AbortController()
    loadControllerRef.current = controller
    setLoading(true)
    try {
      const next = await api.getProjectFiles(projectId, filters, controller.signal)
      if (requestSeq !== loadSeqRef.current || controller.signal.aborted) return
      setData(next)
      setError(null)
    } catch (reason) {
      if (requestSeq !== loadSeqRef.current || controller.signal.aborted) return
      setData(null)
      setError(fileError(reason, 'tải kho tệp'))
    } finally {
      if (requestSeq === loadSeqRef.current) setLoading(false)
    }
  }, [filters, projectId])

  useEffect(() => {
    void load()
    return () => {
      loadControllerRef.current?.abort()
    }
  }, [load])

  useEffect(() => {
    const trimmed = searchDraft.trim() || undefined
    if (trimmed === filters.search) return
    const timer = window.setTimeout(() => {
      setFilters(current => (current.search === trimmed ? current : { ...current, page: 1, search: trimmed }))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchDraft, filters.search])

  useEffect(() => {
    if (!projectId || !canUpload) { setParents([]); return }
    let active = true
    setParentLoading(true); setParentError(null)
    void Promise.all([
      services.task.getProjectTimeline(projectId),
      loadAllReports(projectId),
      loadAllMeetings(projectId),
    ]).then(([timeline, reports, meetings]) => {
      if (!active) return
      setParents([
        ...timeline.milestones.flatMap(milestone => milestone.tasks
          .filter(task => !['DONE', 'CANCELLED'].includes(String(task.status).toUpperCase()))
          .map(task => ({ type: 'TASK' as const, id: task.id, label: `${milestone.title} · ${task.title}` }))),
        ...(!isSupervisorRoute ? reports.filter(report => report.status === 'DRAFT').map(report => ({ type: 'REPORT' as const, id: report.id, label: `${report.reportType === 'WEEKLY' ? 'Báo cáo tuần' : 'Báo cáo tháng'} · ${new Date(report.periodStart).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}` })) : []),
        ...meetings.filter(meeting => meeting.status === 'SCHEDULED').map(meeting => ({ type: 'MEETING' as const, id: meeting.id, label: meeting.title })),
      ])
    }).catch(() => { if (active) setParentError('Chưa thể xác nhận hạng mục còn cho phép đính kèm tệp. Hãy tải lại trước khi tải lên.') })
      .finally(() => { if (active) setParentLoading(false) })
    return () => { active = false }
  }, [canUpload, isSupervisorRoute, parentRevision, projectId])

  const currentParents = useMemo(() => parents.filter(parent => parent.type === uploadType), [parents, uploadType])
  const totalPages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1

  const sortedItems = useMemo(() => {
    const items = data?.items ?? []
    return [...items].sort((a, b) => {
      if (sortBy === 'oldest') return utcTimestamp(a.createdAt) - utcTimestamp(b.createdAt)
      if (sortBy === 'name_asc') return a.fileName.localeCompare(b.fileName, 'vi-VN')
      if (sortBy === 'size_desc') return b.sizeBytes - a.sizeBytes
      return utcTimestamp(b.createdAt) - utcTimestamp(a.createdAt)
    })
  }, [data, sortBy])

  function updateDateRange(nextFrom: string, nextTo: string) {
    setFromDate(nextFrom)
    setToDate(nextTo)
    const fromIso = startOfVietnamDay(nextFrom)
    const toIso = endExclusiveOfVietnamDay(nextTo)
    if (fromIso && toIso && fromIso >= toIso) {
      setError('Ngày kết thúc phải sau ngày bắt đầu.')
      return
    }
    setError(null)
    setFilters(current => ({ ...current, page: 1, from: fromIso, to: toIso }))
  }

  function clearAllFilters() {
    setSearchDraft('')
    setFromDate('')
    setToDate('')
    setSortBy('newest')
    setError(null)
    setFilters({ page: 1, pageSize: filters.pageSize ?? 12 })
  }

  const activeFilterChips = useMemo(() => {
    const chips: { id: string; label: string; value: string }[] = []
    if (filters.search) chips.push({ id: 'search', label: 'Tên tệp', value: filters.search })
    if (filters.parentType) chips.push({ id: 'parentType', label: 'Nguồn', value: parentLabels[filters.parentType] ?? filters.parentType })
    if (filters.contentType) chips.push({ id: 'contentType', label: 'Định dạng', value: formatLabels[filters.contentType] ?? filters.contentType })
    if (filters.uploadedBy) {
      const member = journey.team?.members.find(m => m.userId === filters.uploadedBy)
      chips.push({ id: 'uploadedBy', label: 'Người tải', value: member?.fullName ?? 'Thành viên' })
    }
    if (fromDate) chips.push({ id: 'from', label: 'Từ ngày', value: fromDate })
    if (toDate) chips.push({ id: 'to', label: 'Đến ngày', value: toDate })
    return chips
  }, [filters, journey.team, fromDate, toDate])

  const advancedActiveCount = Number(Boolean(fromDate)) + Number(Boolean(toDate)) + Number(Boolean(filters.uploadedBy))

  async function download(file: ProjectFile) {
    setBusy(true); setDownloadingId(file.id); setError(null)
    try {
      await api.saveProjectFile(file)
    } catch (reason) {
      if (!(reason instanceof Error && reason.name === 'AbortError')) setError(fileError(reason, 'tải tệp'))
    } finally {
      setBusy(false)
      setDownloadingId(null)
    }
  }

  async function remove() {
    if (!deleteTarget || busy || !data?.items.some(file => file.id === deleteTarget.id && file.canDelete === true)) return
    setBusy(true); setError(null); setNotice(null)
    try {
      await api.deleteProjectFile(deleteTarget.id)
      setDeleteTarget(null); setNotice('Đã xóa tệp. Danh sách đang được cập nhật.')
      await load()
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) await load()
      setError(reason instanceof HttpError && reason.status === 409 ? 'Dữ liệu hoặc trạng thái đã thay đổi. Danh sách đã được tải lại; hãy kiểm tra trước khi thao tác tiếp.' : fileError(reason, 'xóa tệp'))
    } finally {
      setBusy(false)
    }
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (uploadController.current || busy) return
    const formElement = event.currentTarget
    const input = formElement.elements.namedItem('file')
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined
    const parentId = Number(uploadParentId)
    if (!(file instanceof File) || !file.size) { setError('Hãy chọn một tệp để đính kèm.'); return }
    const policyError = validateUploadFile(file, uploadPolicy)
    if (policyError) { setError(policyError); return }
    if (!currentParents.some(parent => parent.id === parentId)) { setError('Chọn hạng mục hiện còn được phép đính kèm.'); return }
    const controller = new AbortController()
    uploadController.current = controller
    setBusy(true); setError(null); setNotice(null)
    void api.uploadProjectFile(uploadType, parentId, file, {
      ownerId, signal: controller.signal, useSession: Boolean(uploadPolicy?.chunkSizeBytes),
      onProgress: progress => { if (uploadController.current === controller) setUploadProgress(progress) },
    }).then(async () => {
      if (uploadController.current !== controller) return
      setUploadProgress(null); setUploadParentId(''); setUploadFileName('Chưa chọn tệp'); formElement.reset(); setUploadOpen(false)
      setNotice('Đã tải tệp lên. Danh sách đang được cập nhật.')
      await load()
    }).catch(async reason => {
      if (uploadController.current !== controller) return
      if (controller.signal.aborted) { setNotice('Đã tạm dừng. Chọn lại đúng tệp nếu bạn quay lại trang, rồi bấm Tiếp tục tải.'); return }
      if (reason instanceof HttpError && reason.status === 409) await load()
      setError(reason instanceof HttpError && reason.status === 409 ? 'Trạng thái hạng mục hoặc phiên tải đã thay đổi. Nội dung đã chọn được giữ lại; hãy kiểm tra rồi tiếp tục.' : reason instanceof HttpError ? fileError(reason, 'tải tệp lên') : humanizeHttpError(reason, fileError(reason, 'tải tệp lên')))
    }).finally(() => {
      if (uploadController.current === controller) { uploadController.current = null; setBusy(false); refreshSavedUploads() }
    })
  }

  async function cancelUpload(sessionId: string) {
    if (ownerId == null || busy) return
    setBusy(true); setError(null)
    try {
      await cancelProjectFileUpload(sessionId, ownerId)
      setUploadProgress(null); refreshSavedUploads()
      setNotice('Đã hủy phiên tải. Tệp trên máy của bạn vẫn được giữ nguyên.')
    } catch (reason) {
      setError(fileError(reason, 'hủy phiên tải'))
    } finally {
      setBusy(false)
    }
  }

  const canDelete = (file: ProjectFile) => file.canDelete === true
  const resumableUploads = savedUploads.filter(saved => parents.some(parent => parent.type === saved.parentType && parent.id === saved.parentId))
  const inputClass = 'min-h-11 min-w-0 w-full rounded-md border border-hairline bg-card px-3 text-sm font-normal normal-case tracking-normal text-ink outline-none placeholder:text-ink-muted focus:border-primary focus:ring-2 focus:ring-primary/15'
  const hasActiveFilters = activeFilterChips.length > 0 || sortBy !== 'newest'

  const backTo = Number.isInteger(routeId) && routeId > 0
    ? (isDepartmentRoute ? '/department/portfolio' : isSupervisorRoute ? `/supervisor/projects/${routeId}/workspace` : isMentorRoute ? '/mentor/workspace' : role === 'department' || role === 'admin' ? '/department/portfolio' : `/supervisor/projects/${routeId}/workspace`)
    : undefined
  const backLabel = isDepartmentRoute || (!isSupervisorRoute && !isMentorRoute && (role === 'department' || role === 'admin')) ? 'Danh mục đồ án' : 'Tổng quan đồ án'

  return (
    <div className="workspace-page workspace-flat workspace-page--wide pf-page project-files-page">
      {!isEmbedded ? (
        <header className="ui-canvas-header">
          <div className="ui-canvas-header__left">
            {backTo && (
              <BackLink className="pf-back-link" fallback={backTo} exact>
                <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
                <span>{backLabel}</span>
              </BackLink>
            )}
            <div className="pf-header-title-row">
              <h1 className="ui-canvas-header__title">Tài liệu đồ án</h1>
              {data && (
                <span className="ws-page-header__pill">
                  {data.totalCount} tệp
                </span>
              )}
            </div>
            <p className="m-0 text-sm text-ink-muted">
              Quản lý tệp đính kèm từ công việc, báo cáo, cuộc họp và các tài liệu tham chiếu của đồ án.
            </p>
          </div>
          <div className="ui-canvas-header__actions">
            {canUpload && (
              <button
                type="button"
                className="ex-button ex-button-primary pf-primary-cta"
                onClick={() => { setError(null); setUploadOpen(true) }}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                <span>Tải tệp lên</span>
              </button>
            )}
            <IconActionButton
              icon="refresh"
              label="Tải lại"
              bordered
              disabled={loading}
              onClick={() => void load()}
            />
          </div>
        </header>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {canUpload && (
            <button
              type="button"
              className="ex-button ex-button-primary pf-primary-cta"
              onClick={() => { setError(null); setUploadOpen(true) }}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              <span>Tải tệp lên</span>
            </button>
          )}
          <IconActionButton
            icon="refresh"
            label="Tải lại"
            bordered
            disabled={loading}
            onClick={() => void load()}
          />
        </div>
      )}

      {error && !uploadOpen && (
        <div role="alert" className="ws-inline-notice border border-status-error-border bg-status-error-bg text-status-error-text">
          <span>{error}</span>
          <button type="button" className="font-semibold underline underline-offset-4" onClick={() => void load()}>Tải lại</button>
        </div>
      )}

      {notice && (
        <div role="status" className="ws-inline-notice border border-status-success-border bg-status-success-bg text-status-success-text">
          <span className="inline-flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">check_circle</span>
            <span>{notice}</span>
          </span>
        </div>
      )}

      {canUpload && !busy && resumableUploads.length > 0 && (
        <section className="ui-sheet p-4 space-y-2" aria-label="Phiên tải đang dang dở">
          {resumableUploads.map(saved => (
            <div key={saved.sessionId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-canvas p-3 text-sm">
              <p className="min-w-0 break-words">
                Phiên tải chưa xác nhận hoàn tất: <strong>{saved.fileName}</strong> · {formatBytes(saved.sizeBytes)}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="min-h-9 rounded-md bg-primary-subtle px-3 text-sm font-semibold text-primary"
                  onClick={() => {
                    setUploadType(saved.parentType); setUploadParentId(String(saved.parentId)); setUploadProgress(null); setUploadOpen(true)
                    setNotice(`Chọn lại tệp “${saved.fileName}” có cùng kích thước và thời gian sửa, rồi bấm Tiếp tục tải để tiếp tục.`)
                  }}
                >
                  Chọn để tiếp tục
                </button>
                <button
                  type="button"
                  className="min-h-9 rounded-md px-3 text-sm font-semibold text-status-error-text"
                  onClick={() => void cancelUpload(saved.sessionId)}
                >
                  Hủy phiên
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="ui-sheet" aria-labelledby="project-file-list">
        <h2 id="project-file-list" className="sr-only">Tệp trong phạm vi đồ án</h2>

        <div className="ui-sheet__bar">
          <div className="ui-sheet__bar-group">
            <div className="ws-toolbar__segments" role="tablist" aria-label="Khu vực kho tệp">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'files'}
                className={`ws-toolbar__segment ${activeTab === 'files' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('files')}
              >
                Tệp dự án
              </button>
              {executionAccess ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'evidence'}
                  className={`ws-toolbar__segment ${activeTab === 'evidence' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('evidence')}
                >
                  Minh chứng thực hiện
                </button>
              ) : null}
              {projectId ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'references'}
                  className={`ws-toolbar__segment ${activeTab === 'references' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('references')}
                >
                  Tài liệu tham chiếu
                </button>
              ) : null}
            </div>
          </div>

          {activeTab === 'files' && (
            <div className="ui-sheet__bar-group">
              <div className="pf-search">
                <span className="material-symbols-outlined pf-search__icon" aria-hidden="true">search</span>
                <input
                  type="search"
                  aria-label="Tên tệp"
                  placeholder="Tìm theo tên tệp…"
                  value={searchDraft}
                  onChange={e => setSearchDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      const trimmed = searchDraft.trim() || undefined
                      setFilters(current => ({ ...current, page: 1, search: trimmed }))
                    }
                  }}
                />
                {searchDraft && (
                  <button
                    type="button"
                    className="pf-search__clear"
                    aria-label="Xóa từ khóa tìm kiếm"
                    onClick={() => {
                      setSearchDraft('')
                      setFilters(current => ({ ...current, page: 1, search: undefined }))
                    }}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">close</span>
                  </button>
                )}
              </div>

              <select
                className="pf-select"
                aria-label="Phân loại nguồn"
                value={filters.parentType ?? ''}
                onChange={e => setFilters(current => ({ ...current, page: 1, parentType: e.target.value || undefined }))}
              >
                <option value="">Tất cả nguồn</option>
                {Object.entries(parentLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>

              <select
                className="pf-select"
                aria-label="Định dạng tệp"
                value={filters.contentType ?? ''}
                onChange={e => setFilters(current => ({ ...current, page: 1, contentType: e.target.value || undefined }))}
              >
                <option value="">Tất cả định dạng</option>
                {Object.entries(formatLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>

              <select
                className="pf-select"
                aria-label="Sắp xếp tệp"
                value={sortBy}
                onChange={e => setSortBy(e.target.value as FileSort)}
              >
                <option value="newest">Mới nhất</option>
                <option value="oldest">Cũ nhất</option>
                <option value="name_asc">Tên tệp A–Z</option>
                <option value="size_desc">Dung lượng lớn nhất</option>
              </select>

              <IconActionButton
                icon="tune"
                label="Bộ lọc ngày & thành viên"
                bordered
                tone={advancedOpen || advancedActiveCount > 0 ? 'primary' : 'neutral'}
                badgeCount={advancedActiveCount > 0 ? advancedActiveCount : undefined}
                aria-expanded={advancedOpen}
                onClick={() => setAdvancedOpen(open => !open)}
              />
            </div>
          )}
        </div>

        {activeTab === 'files' && advancedOpen && (
          <div className="pf-advanced-strip">
            {(journey.team?.members?.length ?? 0) > 0 && (
              <label className="pf-advanced-field">
                <span>Người tải</span>
                <select
                  aria-label="Người tải lên"
                  value={filters.uploadedBy ? String(filters.uploadedBy) : ''}
                  onChange={e => setFilters(current => ({ ...current, page: 1, uploadedBy: e.target.value ? Number(e.target.value) : undefined }))}
                >
                  <option value="">Tất cả thành viên</option>
                  {journey.team?.members.map(member => (
                    <option key={member.userId} value={member.userId}>{member.fullName}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="pf-advanced-field">
              <span>Từ ngày</span>
              <DatePicker
                aria-label="Từ ngày"
                value={fromDate}
                max={toDate || undefined}
                onChange={val => updateDateRange(val, toDate)}
              />
            </label>
            <label className="pf-advanced-field">
              <span>Đến hết ngày</span>
              <DatePicker
                aria-label="Đến hết ngày"
                value={toDate}
                min={fromDate || undefined}
                onChange={val => updateDateRange(fromDate, val)}
              />
            </label>
          </div>
        )}

        {activeTab === 'files' && hasActiveFilters && (
          <div className="pf-chips-strip">
            {activeFilterChips.map(chip => (
              <span key={chip.id} className="pf-chip">
                <span>{chip.label}: {chip.value}</span>
                <button
                  type="button"
                  aria-label={`Bỏ lọc ${chip.label}`}
                  onClick={() => {
                    if (chip.id === 'from') updateDateRange('', toDate)
                    else if (chip.id === 'to') updateDateRange(fromDate, '')
                    else if (chip.id === 'search') {
                      setSearchDraft('')
                      setFilters(f => ({ ...f, search: undefined, page: 1 }))
                    } else setFilters(f => ({ ...f, [chip.id]: undefined, page: 1 }))
                  }}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">close</span>
                </button>
              </span>
            ))}
            <button type="button" className="pf-clear-btn" onClick={clearAllFilters}>
              Xóa bộ lọc
            </button>
          </div>
        )}

        {activeTab === 'evidence' && executionAccess ? (
          <div className="pf-evidence-pane p-4">
            <EmbeddedWorkspaceProvider>
              <ProjectEvidenceLedgerPage />
            </EmbeddedWorkspaceProvider>
          </div>
        ) : activeTab === 'references' && projectId ? (
          <div className="pf-refs-pane">
            <ProjectHubContainer
              projectId={projectId}
              sections={['pins']}
              canPin={canPinResources}
              isStudent={role === 'student'}
              currentUserId={session?.user.id ?? null}
            />
          </div>
        ) : loading ? (
          <ListLoading label="Đang tải kho tệp…" />
        ) : !projectId ? (
          <div className="ui-empty-calm">
            <span className="material-symbols-outlined" aria-hidden="true">folder_off</span>
            <p>Không tìm thấy đồ án để xem tệp.</p>
          </div>
        ) : data && sortedItems.length === 0 ? (
          <div className="ui-empty-calm">
            <span className="material-symbols-outlined" aria-hidden="true">folder_open</span>
            <p>Chưa có tệp phù hợp. Hãy thay đổi bộ lọc hoặc tải tệp mới lên.</p>
            <div className="mt-2 flex justify-center gap-2">
              {hasActiveFilters && (
                <button type="button" className="ex-button" onClick={clearAllFilters}>Xóa bộ lọc</button>
              )}
              {canUpload && (
                <button type="button" className="ex-button ex-button-primary pf-primary-cta" onClick={() => setUploadOpen(true)}>
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                  <span>Tải tệp lên</span>
                </button>
              )}
            </div>
          </div>
        ) : data ? (
          <>
            <div className="ui-table-wrap">
              <Table className="ui-table pf-table">
                <thead>
                  <tr>
                    <th>Tệp tin</th>
                    <th>Phân loại</th>
                    <th className="ui-table__actions-col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedItems.map(file => {
                    const genericParent = Object.hasOwn(parentLabels, file.parentType)
                      ? parentLabels[file.parentType]
                      : (humanizeDisciplineTag(file.parentType) || 'Tệp đồ án')
                    const resolvedParent = (file.parentType === 'VERSION'
                      ? versionLabels[file.parentId]
                      : parents.find(parent => parent.type === file.parentType && parent.id === file.parentId)?.label) ?? null
                    const sourceHref = parentHref(file)
                    const uploaderName = file.uploadedByName || journey.team?.members.find(member => member.userId === file.uploadedBy)?.fullName || 'Thành viên dự án'
                    const visual = fileVisual(file.contentType, file.fileName)
                    const annSummary = annotationSummaryByFileId[file.id]
                    const openAnnCount = annSummary?.openCount ?? 0
                    const resolvedAnnCount = annSummary?.resolvedCount ?? 0
                    const verifiedAnnCount = annSummary?.verifiedCount ?? 0
                    const draftAnnCount = annSummary?.draftCount ?? 0
                    const showAbnormalScan = Boolean(
                      file.scanStatus && !['READY', 'CLEAN'].includes(file.scanStatus.trim().toUpperCase()),
                    )
                    const openFileWithAnnotations = () => {
                      setPreviewAnnotationId(annSummary?.firstOpenAnnotationId ?? annSummary?.firstAnnotationId ?? null)
                      setPreviewTarget(file)
                    }
                    return (
                      <tr key={file.id}>
                        <td>
                          <div className="pf-file-cell">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={openFileWithAnnotations}
                              aria-label={`Xem trước ${file.fileName}`}
                              className="ui-file-tile pf-file-tile-btn"
                              data-kind={visual.kind}
                            >
                              <span className="material-symbols-outlined" aria-hidden="true">{visual.icon}</span>
                            </button>
                            <div className="pf-file-info">
                              <div className="pf-file-title-row">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={openFileWithAnnotations}
                                  className="pf-file-name"
                                  title={file.fileName}
                                >
                                  {file.fileName}
                                </button>
                                {showAbnormalScan && (
                                  <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                                )}
                              </div>
                              <div className="pf-file-sub">
                                <span>{formatBytes(file.sizeBytes)}</span>
                                <span aria-hidden="true">·</span>
                                <span>{uploaderName}</span>
                                <span aria-hidden="true">·</span>
                                <span>{dateTimeLabel(file.createdAt)}</span>
                                {resolvedParent && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    {sourceHref ? (
                                      <Link to={sourceHref} className="pf-source-link" title={resolvedParent}>
                                        {resolvedParent}
                                      </Link>
                                    ) : (
                                      <span className="truncate" title={resolvedParent}>{resolvedParent}</span>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="pf-meta-badges">
                            {sourceHref && !resolvedParent ? (
                              <Link to={sourceHref} className="pf-cat-pill hover:border-primary hover:text-primary">
                                {genericParent}
                              </Link>
                            ) : (
                              <span className="pf-cat-pill">{genericParent}</span>
                            )}
                            {openAnnCount === 0 && resolvedAnnCount > 0 && (
                              <button
                                type="button"
                                className="pf-ann-pill pf-ann-pill--resolved"
                                onClick={openFileWithAnnotations}
                              >
                                <span className="material-symbols-outlined" aria-hidden="true">hourglass_top</span>
                                <span>{resolvedAnnCount} đã sửa</span>
                              </button>
                            )}
                            {openAnnCount === 0 && resolvedAnnCount === 0 && verifiedAnnCount > 0 && (
                              <span className="pf-ann-pill pf-ann-pill--verified">
                                <span className="material-symbols-outlined" aria-hidden="true">verified</span>
                                <span>{verifiedAnnCount} đã đạt</span>
                              </span>
                            )}
                            {draftAnnCount > 0 && (
                              <span className="pf-ann-pill pf-ann-pill--draft">
                                {draftAnnCount} nháp
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="ui-table__actions-col">
                          <div className="ui-icon-group">
                            <IconActionButton
                              icon={openAnnCount > 0 ? 'chat_bubble' : 'visibility'}
                              label={openAnnCount > 0 ? 'Xem góp ý' : 'Xem trước'}
                              tone={openAnnCount > 0 ? 'warning' : 'primary'}
                              badgeCount={openAnnCount > 0 ? openAnnCount : undefined}
                              disabled={busy}
                              onClick={openFileWithAnnotations}
                            />
                            <IconActionButton
                              icon="download"
                              label="Tải xuống"
                              loading={downloadingId === file.id}
                              disabled={busy && downloadingId !== file.id}
                              onClick={() => void download(file)}
                            />
                            {canDelete(file) && (
                              <IconActionButton
                                icon="delete_outline"
                                label="Xóa"
                                tone="danger"
                                disabled={busy}
                                onClick={() => setDeleteTarget(file)}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </Table>
            </div>
            {(totalPages > 1 || data.totalCount > data.pageSize) && (
              <div className="pf-sheet-footer">
                <Pagination
                  page={data.page}
                  pages={totalPages}
                  total={data.totalCount}
                  pageSize={data.pageSize}
                  busy={busy}
                  onPage={nextPage => setFilters(current => ({ ...current, page: nextPage }))}
                  onPageSizeChange={newSize => setFilters(current => ({ ...current, page: 1, pageSize: newSize }))}
                />
              </div>
            )}
          </>
        ) : null}
      </section>

      {canUpload && uploadOpen && (
        <Modal
          open
          title="Tải tệp lên"
          description="Chọn công việc, báo cáo hoặc cuộc họp để đính kèm tài liệu."
          busy={busy}
          onClose={() => setUploadOpen(false)}
        >
          <div className="space-y-4">
            {error && <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-3 text-sm text-status-error-text">{error}</p>}
            <p role="status" className="text-xs text-ink-muted">
              {uploadPolicy ? uploadPolicyLabel(uploadPolicy) : policyLoaded ? 'Chưa tải được chính sách tệp. Máy chủ sẽ kiểm tra khi tải lên.' : 'Đang tải chính sách tệp…'}
            </p>
            {parentLoading ? (
              <p role="status" className="text-sm text-ink-muted">Đang xác nhận hạng mục có thể đính kèm…</p>
            ) : parentError ? (
              <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-3 text-sm text-status-error-text">
                {parentError}{' '}
                <button type="button" className="font-semibold underline" onClick={() => setParentRevision(value => value + 1)}>
                  Tải lại hạng mục
                </button>
              </p>
            ) : (
              <form ref={uploadForm} className="grid gap-4" onSubmit={upload}>
                <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Gắn với
                  <select
                    value={uploadType}
                    disabled={busy}
                    onChange={event => { setUploadType(event.target.value as FileParentType); setUploadParentId('') }}
                    className={inputClass}
                  >
                    <option value="TASK">Công việc</option>
                    <option value="REPORT">Báo cáo tiến độ</option>
                    <option value="MEETING">Cuộc họp</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Hạng mục
                  <select
                    required
                    value={uploadParentId}
                    disabled={busy || !currentParents.length}
                    onChange={event => setUploadParentId(event.target.value)}
                    className={inputClass}
                  >
                    <option value="">{currentParents.length ? 'Chọn hạng mục' : 'Không có hạng mục phù hợp'}</option>
                    {currentParents.map(parent => (
                      <option key={`${parent.type}-${parent.id}`} value={parent.id}>{parent.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Tệp
                  <span className="relative grid min-h-11 min-w-0 grid-cols-[auto_minmax(0,1fr)] overflow-hidden rounded-md border border-hairline bg-card normal-case tracking-normal">
                    <span className="flex items-center border-r border-hairline bg-primary-subtle px-3 text-xs font-semibold text-primary">Chọn tệp</span>
                    <span className="truncate px-3 py-3 text-xs font-medium text-ink-muted">{uploadFileName}</span>
                    <input
                      required
                      type="file"
                      name="file"
                      accept={uploadPolicy?.allowedExtensions.join(',')}
                      disabled={busy || !currentParents.length}
                      className="absolute inset-0 cursor-pointer opacity-0"
                      onChange={event => setUploadFileName(event.target.files?.[0]?.name || 'Chưa chọn tệp')}
                    />
                  </span>
                </label>
                {uploadPolicy?.chunkSizeBytes && (
                  <p className="text-xs text-ink-muted">
                    Có thể tạm dừng và tiếp tục tải. Khi quay lại trang, chọn lại đúng tệp để tiếp tục phần còn lại.
                  </p>
                )}
                {uploadProgress && (
                  <div className="rounded-md border border-hairline bg-canvas p-4">
                    <div role="status" aria-live="polite" className="text-sm text-ink">
                      <p className="break-words font-semibold">{uploadProgress.fileName}</p>
                      <p className="mt-1">
                        {uploadProgress.state === 'PROCESSING'
                          ? 'Đã gửi đủ dữ liệu. Máy chủ đang kiểm tra và lưu tệp…'
                          : uploadProgress.state === 'FAILED'
                            ? 'Chưa lưu được tệp. Bấm Tiếp tục tải để thử lưu lại, hoặc hủy phiên nếu cần chọn tệp khác.'
                            : `${busy ? 'Đang tải' : 'Đã tạm dừng'}: ${formatBytes(uploadProgress.nextOffset)} / ${formatBytes(uploadProgress.totalBytes)} (${Math.floor(uploadProgress.nextOffset * 100 / Math.max(1, uploadProgress.totalBytes))}%)`}
                      </p>
                    </div>
                    <progress
                      aria-label="Tiến độ gửi tệp"
                      className="mt-3 h-2 w-full accent-primary"
                      max={uploadProgress.totalBytes}
                      value={uploadProgress.nextOffset}
                    />
                    <div className="mt-2 flex flex-wrap gap-2">
                      {busy && (
                        <button
                          type="button"
                          className="min-h-10 rounded-md border border-hairline bg-card px-3 text-sm font-semibold text-primary"
                          onClick={() => uploadController.current?.abort()}
                        >
                          {uploadProgress.state === 'PROCESSING' ? 'Tạm dừng theo dõi' : 'Tạm dừng tải'}
                        </button>
                      )}
                      {!busy && uploadProgress.state !== 'PROCESSING' && (
                        <button
                          type="button"
                          className="min-h-10 rounded-md px-3 text-sm font-semibold text-status-error-text"
                          onClick={() => void cancelUpload(uploadProgress.sessionId)}
                        >
                          Hủy phiên tải
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <div className="app-modal__actions">
                  <button type="button" disabled={busy} className="app-modal__button" onClick={() => setUploadOpen(false)}>Hủy</button>
                  <button
                    type="submit"
                    disabled={busy || !uploadParentId || !currentParents.length}
                    className="min-h-11 rounded-md bg-primary px-5 text-sm font-semibold text-white shadow-primary transition-all hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy
                      ? 'Đang tải…'
                      : uploadProgress || resumableUploads.some(saved => saved.parentType === uploadType && String(saved.parentId) === uploadParentId && saved.fileName === uploadFileName)
                        ? 'Tiếp tục tải'
                        : 'Tải lên'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          open
          busy={busy}
          title={`Xóa tệp “${deleteTarget.fileName}”?`}
          description="Tệp sẽ được xóa khỏi hạng mục đang lưu trữ. Thao tác này không thể hoàn tác."
          onClose={() => setDeleteTarget(null)}
        >
          <div className="app-modal__actions">
            <button type="button" disabled={busy} className="app-modal__button" onClick={() => setDeleteTarget(null)}>Giữ lại</button>
            <button type="button" disabled={busy} className="app-modal__button app-modal__button--danger" onClick={() => void remove()}>
              {busy ? 'Đang xóa…' : 'Xác nhận xóa'}
            </button>
          </div>
        </Modal>
      )}

      {previewTarget && (
        <DocumentPreviewModal
          key={previewTarget.id}
          fileId={previewTarget.id}
          open
          fileName={previewTarget.fileName}
          fileSize={previewTarget.sizeBytes}
          contentType={previewTarget.contentType}
          loadBlob={signal => {
            const isPdfOrVideo =
              getFileCategory(previewTarget.fileName, previewTarget.contentType) === 'pdf'
              || (previewTarget.contentType?.toLowerCase().startsWith('video/') ?? false)
              || /\.(mp4|webm|mov|mkv)$/i.test(previewTarget.fileName)
            return isPdfOrVideo
              ? api.fetchFileViaPreviewToken(previewTarget.id, signal)
              : api.downloadProjectFile(previewTarget.id, signal)
          }}
          loadSafePreview={signal => getFileSafePreview(previewTarget.id, signal)}
          annotationContext={projectId ? {
            projectId,
            targetType: 'PROJECT_FILE',
            targetId: previewTarget.id,
            fileVersion: 1,
            initialAnnotationId: previewAnnotationId,
          } : undefined}
          onDownload={() => download(previewTarget)}
          onClose={() => {
            setPreviewTarget(null)
            setPreviewAnnotationId(null)
            setAnnotationRefreshSeq(seq => seq + 1)
          }}
        />
      )}
    </div>
  )
}

function startOfVietnamDay(value: string) { return value ? new Date(`${value}T00:00:00+07:00`).toISOString() : undefined }
function endExclusiveOfVietnamDay(value: string) {
  if (!value) return undefined
  const next = new Date(`${value}T00:00:00+07:00`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString()
}
async function loadAllReports(projectId: number) {
  const first = await getProgressReports(projectId, { page: 1, pageSize: 100 })
  const pages = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) => getProgressReports(projectId, { page: index + 2, pageSize: 100 })))
  return [first, ...pages].flatMap(page => page.items)
}
async function loadAllMeetings(projectId: number) {
  const first = await getMeetings(projectId, { page: 1, pageSize: 100 })
  const pages = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) => getMeetings(projectId, { page: index + 2, pageSize: 100 })))
  return [first, ...pages].flatMap(page => page.items)
}
function formatBytes(value: number) { return value < 1024 ? `${value} B` : value < 1024 * 1024 ? `${Math.ceil(value / 1024)} KB` : `${(value / 1024 / 1024).toFixed(1)} MB` }
function fileError(reason: unknown, action: string) {
  if (!(reason instanceof HttpError)) return `Không thể ${action}. Hãy thử lại.`
  const code = reason.problem?.code ?? reason.problem?.errorCode
  if (code === 'ASSIGNMENT_REVOKED') return 'Phân công của bạn đã bị thu hồi hoặc hết hiệu lực (ASSIGNMENT_REVOKED).'
  if (code === 'SCOPE_ACCESS_DENIED') return 'Tệp hoặc hạng mục này nằm ngoài phạm vi chuyên ngành được phân công (SCOPE_ACCESS_DENIED).'
  if (code === 'RESTRICTED_DELETE') return 'Không thể xóa tệp vì đang được tham chiếu trong minh chứng thực hiện, gói thẩm định Chặng hoặc hồ sơ nộp cuối đã khóa (RESTRICTED_DELETE).'
  if (code === 'FILE_QUARANTINED') return 'Tệp đang bị cách ly bảo mật (QUARANTINED) và không được phép tải hoặc xem trước.'
  if (reason.status === 400) return 'Dữ liệu lọc hoặc tệp không hợp lệ.'
  if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.'
  if (reason.status === 403) return 'Bạn không có quyền thao tác với tệp hoặc hạng mục này.'
  if (reason.status === 404) return 'Không tìm thấy tệp hoặc hạng mục liên quan.'
  if (reason.status === 409) return 'Dữ liệu hoặc trạng thái hạng mục đã thay đổi. Hãy tải lại trước khi thử tiếp.'
  if (reason.status === 413) return reason.problem?.maxBytesLabel ? `Tệp vượt giới hạn ${reason.problem.maxBytesLabel} do máy chủ công bố.` : 'Tệp vượt giới hạn do máy chủ công bố.'
  return `Không thể ${action}. Hãy thử lại.`
}

function fileVisual(contentType?: string | null, fileName?: string | null): { icon: string; kind: FileTileKind } {
  const normalized = contentType?.toLowerCase() ?? ''
  const lowerName = fileName?.toLowerCase() ?? ''
  if (normalized.includes('pdf') || lowerName.endsWith('.pdf')) {
    return { icon: 'picture_as_pdf', kind: 'pdf' }
  }
  if (normalized.includes('spreadsheetml') || /\.(xlsx?|csv)$/.test(lowerName)) {
    return { icon: 'table_chart', kind: 'sheet' }
  }
  if (normalized.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(lowerName)) {
    return { icon: 'image', kind: 'sheet' }
  }
  if (normalized.includes('zip') || /\.(zip|rar|7z)$/.test(lowerName)) {
    return { icon: 'folder_zip', kind: 'archive' }
  }
  if (normalized.includes('wordprocessingml') || /\.(docx?)$/.test(lowerName)) {
    return { icon: 'description', kind: 'doc' }
  }
  if (normalized.includes('presentationml') || /\.(pptx?)$/.test(lowerName)) {
    return { icon: 'slideshow', kind: 'doc' }
  }
  return { icon: 'draft', kind: 'doc' }
}
