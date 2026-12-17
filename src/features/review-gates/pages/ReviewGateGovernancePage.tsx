import { Table, TableHead } from '../../../components/ui/Table'
import { StatTileRow } from '../../../components/ui/StatTileRow'
import '../../../components/ui/workspace-tabs.css'
import { FilterToolbar, type ActiveFilterChip } from '../../../components/ui/FilterToolbar'
import { Pagination } from '../../../components/ui/Pagination'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { WorkspaceEmptyState } from '../../../components/ui/WorkspaceState'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import {
  deleteReviewGateTemplate,
  getDefenseReadiness,
  getProjectReviewMatrix,
  getReviewGateTemplates,
  publishReviewGateTemplate,
  saveReviewGateTemplate,
  updateGateDecision,
  updateHybridScopeDecision,
} from '../api/review-gates-api'
import type {
  DefenseReadinessSummary,
  ProjectReviewMatrixRow,
  ReviewGateTemplate,
} from '../types/review-gates.types'
import { ReviewGateBuilder } from '../components/ReviewGateBuilder'
import { GateWorkbookPanel } from '../components/GateWorkbookPanel'
import { ProjectProgressMatrix } from '../components/ProjectProgressMatrix'
import { OnlineGateSchedulerPanel } from '../components/OnlineGateSchedulerPanel'
import { DepartmentDeadlineRequestsPanel } from '../components/DepartmentDeadlineRequestsPanel'
import { ChecklistTemplateManagementPanel } from '../components/ChecklistTemplateManagementPanel'
import { ProjectChecklistPanel } from '../components/ProjectChecklistPanel'
import { InterdisciplinaryGatePanel } from '../components/InterdisciplinaryGatePanel'
import { DefenseReadinessChecker } from '../components/DefenseReadinessChecker'
import {
  listAcademicBlueprints,
  listDepartmentGateDeadlineChangeRequests,
  type AcademicBlueprintDto,
  type AcademicTrackCode,
  type GateDeadlineChangeRequestDto,
} from '../../academic/api/academic-blueprints-api'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { gateWeightTotal, validateGateWeights } from '../api/review-gates-contract'
import { AcademicWorkflowContext } from '../../../app/context/academic-workflow-context'
import { getMajors } from '../../../services/api/academic.api'
import { getDepartmentUrgentActions } from '../../calendar/action-aggregators-api'
import { DepartmentAiDraftBar } from '../../ai-suite/DepartmentAiDraftBar'
import { AssistantReviewGateSetupCard } from '../../ai/components/AssistantReviewGateSetupCard'
import { useActionConfirmation } from '../../../components/ui/useActionConfirmation'

function templateError(error: unknown, template: ReviewGateTemplate): string {
  if (error instanceof HttpError && error.status === 409) return 'Mẫu đã công bố không thể sửa hoặc phiên bản đã thay đổi. Giữ lại nội dung đang nhập; tải lại để đối chiếu hoặc nhân bản thành phiên bản nháp mới.'
  if (error instanceof HttpError && error.status === 422) {
    const errors = error.problem?.errors
    if (errors && Object.keys(errors).some(key => key.toLowerCase() === 'weights')) {
      return `Trọng số chưa hợp lệ. Nhập đủ các cổng trong khoảng 0–100%, tổng đúng 100%, hoặc để trống tất cả. Tổng hiện tại: ${gateWeightTotal(template.gates)}%.`
    }
  }
  return humanizeHttpError(error, 'Không thể lưu mẫu tiến trình. Nội dung đang nhập được giữ lại.')
}

function cloneDraftTemplate(templateToClone: ReviewGateTemplate, stamp: number): ReviewGateTemplate {
  const numericVer = Number.parseFloat(templateToClone.version)
  const nextVer = (Number.isFinite(numericVer) ? numericVer + 1.0 : 2.0).toFixed(1)
  const cleanCode = templateToClone.code.replace(/(?:-v\d+(?:\.\d+)?)+$/i, '')
  const cleanName = templateToClone.name.replace(/(?:\s*\(Bản nháp v[\d.]+\))+$/gi, '').trim()
  return {
    ...templateToClone,
    id: `tmpl-draft-${stamp}`,
    code: `${cleanCode}-v${nextVer}`,
    name: `${cleanName} (Bản nháp v${nextVer})`,
    status: 'DRAFT',
    version: `${nextVer}-draft`,
    concurrencyToken: '',
    gates: templateToClone.gates.map((g, gi) => ({
      ...g,
      id: `gate-clone-${stamp}-${gi}`,
      requirements: g.requirements.map((r, ri) => ({
        ...r,
        id: `req-clone-${stamp}-${ri}`,
      })),
    })),
  }
}

type TemplateUsageTier = 'ACTIVE_CURRENT' | 'ACTIVE_OTHER' | 'DRAFT' | 'UNUSED'

interface TemplateUsageInfo {
  tier: TemplateUsageTier
  currentPublishedBlueprints: AcademicBlueprintDto[]
  otherPublishedBlueprints: AcademicBlueprintDto[]
  pendingBlueprints: AcademicBlueprintDto[]
  retiredBlueprints: AcademicBlueprintDto[]
  activeTracks: AcademicTrackCode[]
}

const TRACK_SHORT_LABELS: Record<AcademicTrackCode, string> = {
  IT_ONLY: 'Đơn ngành CNTT',
  MKT_ONLY: 'Đơn ngành Marketing',
  IT_MKT: 'Liên ngành IT × MKT',
}

const USAGE_TIER_ORDER: Record<TemplateUsageTier, number> = {
  ACTIVE_CURRENT: 0,
  DRAFT: 1,
  ACTIVE_OTHER: 2,
  UNUSED: 3,
}

const gateDecisionLabels: Record<'PASSED' | 'REVISION_REQUIRED' | 'IN_REVIEW', string> = {
  PASSED: 'Đạt',
  REVISION_REQUIRED: 'Cần chỉnh sửa',
  IN_REVIEW: 'Đang thẩm định',
}

export type ReviewGateGovernanceTab = 'overview' | 'builder' | 'matrix' | 'online-schedule' | 'deadlines' | 'hybrid' | 'defense' | 'checklists'
type GovernanceTab = ReviewGateGovernanceTab

function parseGovernanceTab(value: string | null | undefined): GovernanceTab | null {
  const normalized = value?.toLowerCase()
  if (
    normalized === 'overview'
    || normalized === 'builder'
    || normalized === 'matrix'
    || normalized === 'online-schedule'
    || normalized === 'deadlines'
    || normalized === 'hybrid'
    || normalized === 'defense'
    || normalized === 'checklists'
  ) {
    return normalized
  }
  return null
}

function defaultTabForLocation(pathname: string, search: string, embeddedTab?: GovernanceTab): GovernanceTab {
  const params = new URLSearchParams(search)
  const fromChildParam = parseGovernanceTab(params.get('childTab'))
  if (fromChildParam) return fromChildParam
  const fromTabParam = parseGovernanceTab(params.get('tab'))
  if (fromTabParam) return fromTabParam
  if (embeddedTab) return embeddedTab
  return pathname.replace(/\/+$/, '').endsWith('/progress-matrix') ? 'matrix' : 'overview'
}

export function ReviewGateGovernancePage({ embeddedTab }: { embeddedTab?: GovernanceTab } = {}) {
  const academicContext = useContext(AcademicWorkflowContext)
  const location = useLocation()
  const departmentKey = (academicContext?.academic?.departments ?? []).map(item => item.id).filter(id => Number.isSafeInteger(id) && id > 0).join(',')
  const { periodId } = useParams<{ periodId?: string }>()
  const [activeTab, setActiveTab] = useState<GovernanceTab>(() => defaultTabForLocation(location.pathname, location.search, embeddedTab))
  const [templateSearch, setTemplateSearch] = useState('')
  const [templateStatusFilter, setTemplateStatusFilter] = useState<'ALL' | 'IN_USE' | 'DRAFT' | 'UNUSED'>('ALL')
  const [templateModeFilter, setTemplateModeFilter] = useState<'ALL' | 'SINGLE_MAJOR' | 'INTERDISCIPLINARY'>('ALL')
  const [templates, setTemplates] = useState<ReviewGateTemplate[]>([])
  const [blueprints, setBlueprints] = useState<AcademicBlueprintDto[]>([])
  const [blueprintsLoaded, setBlueprintsLoaded] = useState(false)
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('')
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
  const [dirtyTemplateIds, setDirtyTemplateIds] = useState<Set<string>>(() => new Set())
  const [selectedProjectId, setSelectedProjectId] = useState<string>('')
  const [selectedSchedulePeriodId, setSelectedSchedulePeriodId] = useState<number | null>(null)
  const [checklistGateCode, setChecklistGateCode] = useState<'G1' | 'G2' | 'G3'>('G3')
  const [matrixProjects, setMatrixProjects] = useState<ProjectReviewMatrixRow[]>([])
  const [deadlineRequests, setDeadlineRequests] = useState<GateDeadlineChangeRequestDto[]>([])
  const [deadlinesLoading, setDeadlinesLoading] = useState(false)
  const [deadlinesError, setDeadlinesError] = useState<string | null>(null)
  const [defenseSummary, setDefenseSummary] = useState<DefenseReadinessSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [defenseError, setDefenseError] = useState<string | null>(null)
  const [readinessRefresh, setReadinessRefresh] = useState(0)
  const [reviewerGapRefresh, setReviewerGapRefresh] = useState(0)
  const [aiDraftOpen, setAiDraftOpen] = useState(false)
  const [reviewerGaps, setReviewerGaps] = useState<{ key: string; state: 'ready' | 'unavailable'; count: number } | null>(null)
  const [orgMajors, setOrgMajors] = useState<Array<{ id: number; code?: string | null; name: string }>>([])
  const organizationId = academicContext?.academic?.organization?.id ?? null
  const cloneSequence = useRef(0)
  const scopedReviewerGaps = reviewerGaps?.key === departmentKey ? reviewerGaps : null

  useEffect(() => {
    if (!organizationId) {
      setOrgMajors([])
      return
    }
    let active = true
    void getMajors(organizationId)
      .then(list => {
        if (!active) return
        setOrgMajors(list.map(m => ({ id: m.id, code: m.code, name: m.name })))
      })
      .catch(() => { /* fallback to academicContext majors */ })
    return () => { active = false }
  }, [organizationId])

  const departmentMajors = useMemo(
    () => (academicContext?.academic?.majors ?? []).map(m => ({ id: m.id, code: m.code, name: m.name })),
    [academicContext?.academic?.majors],
  )

  const availableMajors = useMemo(() => {
    const byId = new Map<number, { id: number; code?: string | null; name: string }>()
    for (const m of departmentMajors) {
      byId.set(m.id, m)
    }
    for (const m of orgMajors) {
      if (!byId.has(m.id)) byId.set(m.id, m)
    }
    return Array.from(byId.values())
  }, [departmentMajors, orgMajors])

  useEffect(() => {
    setActiveTab(defaultTabForLocation(location.pathname, location.search, embeddedTab))
  }, [location.pathname, location.search, embeddedTab])

  const loadDeadlineRequests = useCallback(async () => {
    setDeadlinesLoading(true)
    setDeadlinesError(null)
    try {
      const list = await listDepartmentGateDeadlineChangeRequests()
      setDeadlineRequests(Array.isArray(list) ? list : [])
    } catch (err) {
      setDeadlinesError(humanizeHttpError(err, 'Không thể tải danh sách đề nghị dời hạn cổng.'))
    } finally {
      setDeadlinesLoading(false)
    }
  }, [])

  const selectedSemesterId = academicContext?.academic?.selectedSemester?.id ?? null

  const loadAllData = useCallback(async (options?: { silent?: boolean; skipDeadlines?: boolean }) => {
    const silent = Boolean(options?.silent)
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const [allTemplates, matrixList, allBlueprints] = await Promise.all([
        getReviewGateTemplates(),
        getProjectReviewMatrix(),
        listAcademicBlueprints().catch(() => null as AcademicBlueprintDto[] | null),
      ])
      const tmplList = periodId ? allTemplates.filter(t => String(t.projectPeriodId) === periodId) : allTemplates
      setTemplates(tmplList)
      setMatrixProjects(matrixList)
      if (allBlueprints !== null) {
        setBlueprints(Array.isArray(allBlueprints) ? allBlueprints : [])
        setBlueprintsLoaded(true)
      }
      const preferredActiveId = (allBlueprints ?? []).find(bp =>
        bp.status === 'PUBLISHED'
        && bp.gateTemplateId != null
        && (selectedSemesterId == null || bp.academicSemesterId === selectedSemesterId)
        && tmplList.some(t => String(t.id) === String(bp.gateTemplateId)),
      )?.gateTemplateId
      setSelectedTemplateId(prev =>
        tmplList.some(t => t.id === prev)
          ? prev
          : (preferredActiveId != null ? String(preferredActiveId) : tmplList[0]?.id || ''),
      )
      setSelectedProjectId(prev => matrixList.some(p => p.projectId === prev) ? prev : matrixList[0]?.projectId || '')
      if (silent) {
        setReviewerGapRefresh(value => value + 1)
        setReadinessRefresh(value => value + 1)
      }
    } catch (err) {
      if (!silent) {
        setError(humanizeHttpError(err, 'Chưa tải được dữ liệu tiến trình học vụ.'))
      }
    } finally {
      if (!silent) {
        setLoading(false)
      }
    }
    if (!options?.skipDeadlines) {
      void loadDeadlineRequests()
    }
  }, [periodId, selectedSemesterId, loadDeadlineRequests])

  const refreshDataSilently = useCallback(() => loadAllData({ silent: true }), [loadAllData])

  useEffect(() => {
    void loadAllData()
  }, [loadAllData])

  useEffect(() => {
    if (activeTab !== 'matrix' || !departmentKey) return
    let active = true
    const ids = departmentKey.split(',').map(Number)
    void Promise.all(ids.map(id => getDepartmentUrgentActions(id))).then(results => {
      if (!active) return
      const projectIds = new Set(results.flatMap(result => result.items).filter(item => item.kind === 'REVIEWER_ASSIGNMENT' && item.projectId !== null).map(item => item.projectId))
      setReviewerGaps({ key: departmentKey, state: 'ready', count: projectIds.size })
    }).catch(() => { if (active) setReviewerGaps({ key: departmentKey, state: 'unavailable', count: 0 }) })
    return () => { active = false }
  }, [activeTab, departmentKey, reviewerGapRefresh])

  useEffect(() => {
    let active = true
    setDefenseSummary(null)
    setDefenseError(null)
    if (selectedProjectId) void getDefenseReadiness(selectedProjectId)
      .then(res => { if (active) setDefenseSummary(res) })
      .catch(err => { if (active) setDefenseError(humanizeHttpError(err, 'Không thể kiểm tra điều kiện bảo vệ.')) })
    return () => { active = false }
  }, [selectedProjectId, readinessRefresh])

  const currentTemplate =
    templates.find(t => t.id === selectedTemplateId) || templates[0] || null

  function handleTemplateChange(updated: ReviewGateTemplate) {
    setError(null)
    setDirtyTemplateIds(previous => new Set(previous).add(updated.id))
    setTemplates(prev => prev.map(t => (t.id === updated.id ? updated : t)))
  }

  async function handleSaveDraft() {
    if (!currentTemplate) return
    const validation = validateGateWeights(currentTemplate.gates)
    if (validation) { setError(validation); return }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const saved = await saveReviewGateTemplate(currentTemplate)
      setTemplates(prev => prev.map(t => (t.id === currentTemplate.id ? saved : t)))
      setDirtyTemplateIds(previous => { const next = new Set(previous); next.delete(currentTemplate.id); return next })
      setSelectedTemplateId(saved.id)
      setNotice('Đã lưu bản nháp tiến trình thành công.')
    } catch (err) {
      setError(templateError(err, currentTemplate))
    } finally {
      setBusy(false)
    }
  }

  async function handlePublish() {
    if (!currentTemplate) return
    const validation = validateGateWeights(currentTemplate.gates)
    if (validation) { setError(validation); return }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const saved = await saveReviewGateTemplate(currentTemplate)
      setTemplates(prev => prev.map(t => (t.id === currentTemplate.id ? saved : t)))
      setDirtyTemplateIds(previous => { const next = new Set(previous); next.delete(currentTemplate.id); return next })
      setSelectedTemplateId(saved.id)
      const published = await publishReviewGateTemplate(saved.id, saved.concurrencyToken)
      setTemplates(prev => prev.map(t => (t.id === saved.id ? published : t)))
      setNotice(`Đã công bố chính thức mẫu tiến trình ${published.name} (phiên bản v${published.version}).`)
    } catch (err) {
      setError(templateError(err, currentTemplate))
    } finally {
      setBusy(false)
    }
  }

  function handleCloneTemplate(templateToClone: ReviewGateTemplate) {
    const cloned = cloneDraftTemplate(templateToClone, ++cloneSequence.current)
    setTemplates(prev => [cloned, ...prev])
    setSelectedTemplateId(cloned.id)
    setActiveTab('builder')
    setNotice(`Đã nhân bản ${templateToClone.name} thành bản nháp mới v${cloned.version}.`)
  }

  async function handleDeleteDraftTemplate(templateToDelete: ReviewGateTemplate) {
    if (templateToDelete.status !== 'DRAFT' || busy) return
    const decision = await requestConfirmation({
      title: `Xóa bản nháp "${templateToDelete.name}"?`,
      description: `Bản nháp ${templateToDelete.code} (v${templateToDelete.version}) và toàn bộ cổng/yêu cầu bên trong sẽ bị xóa vĩnh viễn. Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xóa bản nháp',
      danger: true,
    })
    if (decision === null) return

    const isUnsavedLocalDraft = templateToDelete.id.startsWith('tmpl-draft') || templateToDelete.id.startsWith('tmpl-temp')
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (!isUnsavedLocalDraft) {
        await deleteReviewGateTemplate(templateToDelete.id)
      }
      const remaining = templates.filter(t => t.id !== templateToDelete.id)
      setTemplates(remaining)
      setDirtyTemplateIds(previous => {
        const next = new Set(previous)
        next.delete(templateToDelete.id)
        return next
      })
      if (selectedTemplateId === templateToDelete.id) {
        setSelectedTemplateId(remaining[0]?.id ?? '')
        if (activeTab === 'builder') setActiveTab('overview')
      }
      setNotice(`Đã xóa bản nháp tiến trình "${templateToDelete.name}" (${templateToDelete.code}).`)
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể xóa bản nháp mẫu tiến trình.'))
    } finally {
      setBusy(false)
    }
  }

  async function handleUpdateDecision(
    projectId: string,
    gateCode: string,
    newStatus: 'PASSED' | 'REVISION_REQUIRED' | 'IN_REVIEW',
  ) {
    try {
      const updated = await updateGateDecision(projectId, gateCode, newStatus)
      setMatrixProjects(prev => prev.map(p => (p.projectId === updated.projectId ? updated : p)))
      const projectLabel = updated.projectCode || updated.projectName
      setNotice(`Đã ghi nhận kết luận thẩm định cho đồ án ${projectLabel}: ${gateCode} → ${gateDecisionLabels[newStatus]}.`)
    } catch (err) {
      const msg = humanizeHttpError(err, 'Không thể cập nhật kết luận thẩm định.')
      setError(msg)
      throw err
    }
  }

  async function handleUpdateHybridScopeDecision(
    projectId: string,
    scope: string,
    newStatus: 'PASSED' | 'REVISION_REQUIRED' | 'IN_REVIEW',
  ) {
    try {
      const targetProject = matrixProjects.find(p => p.projectId === projectId)
      const token = targetProject?.hybridScopeTokens?.[scope]
      const updated = await updateHybridScopeDecision(projectId, scope, newStatus, token)
      setMatrixProjects(prev => prev.map(p => (p.projectId === updated.projectId ? updated : p)))
      const projectLabel = updated.projectCode || updated.projectName
      const scopeLabel = updated.hybridScopeLabels?.[scope] ?? targetProject?.hybridScopeLabels?.[scope] ?? scope
      setNotice(`Đã cập nhật quyết định ngành ${scopeLabel} của đồ án ${projectLabel}: ${gateDecisionLabels[newStatus]}.`)
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        try { setMatrixProjects(await getProjectReviewMatrix()) } catch { /* keep current matrix and selected choice */ }
      }
      throw err
    }
  }

  const currentSemesters = academicContext?.academic?.currentSemesters
  const selectedSemester = academicContext?.academic?.selectedSemester
  const semesterCodeById = useMemo(() => {
    const map = new Map<number, string>()
    for (const sem of currentSemesters ?? []) {
      map.set(sem.id, sem.code)
    }
    if (selectedSemester) {
      map.set(selectedSemester.id, selectedSemester.code)
    }
    return map
  }, [currentSemesters, selectedSemester])

  const templateUsageMap = useMemo(() => {
    const byTemplateId = new Map<string, AcademicBlueprintDto[]>()
    for (const bp of blueprints) {
      if (bp.gateTemplateId == null) continue
      const key = String(bp.gateTemplateId)
      const list = byTemplateId.get(key)
      if (list) list.push(bp)
      else byTemplateId.set(key, [bp])
    }

    const result = new Map<string, TemplateUsageInfo>()
    for (const tmpl of templates) {
      const linked = byTemplateId.get(String(tmpl.id)) ?? []
      const published = linked.filter(b => b.status === 'PUBLISHED')
      const currentPublishedBlueprints = selectedSemesterId != null
        ? published.filter(b => b.academicSemesterId === selectedSemesterId)
        : published
      const otherPublishedBlueprints = selectedSemesterId != null
        ? published.filter(b => b.academicSemesterId !== selectedSemesterId)
        : []
      const pendingBlueprints = linked.filter(b => b.status === 'DRAFT' || b.status === 'IN_REVIEW')
      const retiredBlueprints = linked.filter(b => b.status === 'RETIRED')
      const activeTracks = Array.from(new Set(currentPublishedBlueprints.map(b => b.trackCode)))

      let tier: TemplateUsageTier
      if (tmpl.status !== 'PUBLISHED') {
        tier = 'DRAFT'
      } else if (currentPublishedBlueprints.length > 0) {
        tier = 'ACTIVE_CURRENT'
      } else if (otherPublishedBlueprints.length > 0) {
        tier = 'ACTIVE_OTHER'
      } else {
        tier = 'UNUSED'
      }

      result.set(tmpl.id, {
        tier,
        currentPublishedBlueprints,
        otherPublishedBlueprints,
        pendingBlueprints,
        retiredBlueprints,
        activeTracks,
      })
    }
    return result
  }, [blueprints, templates, selectedSemesterId])

  const sortedTemplates = useMemo(() => {
    return [...templates].sort((a, b) => {
      const tierA = templateUsageMap.get(a.id)?.tier ?? (a.status === 'PUBLISHED' ? 'UNUSED' : 'DRAFT')
      const tierB = templateUsageMap.get(b.id)?.tier ?? (b.status === 'PUBLISHED' ? 'UNUSED' : 'DRAFT')
      const diff = USAGE_TIER_ORDER[tierA] - USAGE_TIER_ORDER[tierB]
      if (diff !== 0) return diff
      const verDiff = (Number.parseFloat(b.version) || 0) - (Number.parseFloat(a.version) || 0)
      if (verDiff !== 0) return verDiff
      return b.id.localeCompare(a.id, undefined, { numeric: true })
    })
  }, [templates, templateUsageMap])

  const activeCurrentTemplates = useMemo(
    () => sortedTemplates.filter(t => templateUsageMap.get(t.id)?.tier === 'ACTIVE_CURRENT'),
    [sortedTemplates, templateUsageMap],
  )
  const activeCurrentTrackLabels = useMemo(() => {
    const tracks = new Set<AcademicTrackCode>()
    for (const tmpl of activeCurrentTemplates) {
      for (const track of templateUsageMap.get(tmpl.id)?.activeTracks ?? []) {
        tracks.add(track)
      }
    }
    return Array.from(tracks).map(code => TRACK_SHORT_LABELS[code] ?? code)
  }, [activeCurrentTemplates, templateUsageMap])

  const publishedCount = templates.filter(t => t.status === 'PUBLISHED').length
  const draftCount = templates.filter(t => t.status !== 'PUBLISHED').length
  const inUseCurrentCount = activeCurrentTemplates.length
  const unusedOrOtherCount = templates.filter(t => {
    const tier = templateUsageMap.get(t.id)?.tier
    return tier === 'UNUSED' || tier === 'ACTIVE_OTHER'
  }).length
  const activeOtherCount = templates.filter(t => templateUsageMap.get(t.id)?.tier === 'ACTIVE_OTHER').length
  const pendingDeadlineCount = useMemo(
    () => deadlineRequests.filter(r => r.status === 'PENDING').length,
    [deadlineRequests],
  )
  const selectedMatrixProject = matrixProjects.find(p => p.projectId === selectedProjectId)

  const resolvedPeriodLabel = useMemo(() => {
    if (periodId) {
      const matched = academicContext?.academic?.periods.find(item => String(item.id) === periodId || item.code === periodId)
      if (matched) return `${matched.code} · ${matched.name}`
      if (!/^\d+$/.test(periodId)) return decodeURIComponent(periodId)
      return 'Kỳ đồ án đang chọn'
    }
    return academicContext?.academic?.selectedSemester
      ? academicContext.academic.selectedSemester.code
      : 'Tất cả kỳ học'
  }, [periodId, academicContext])

  const availableSchedulePeriods = useMemo(
    () => academicContext?.academic?.periods ?? [],
    [academicContext?.academic?.periods],
  )

  const resolvedSchedulePeriodId = useMemo(() => {
    if (periodId && /^\d+$/.test(periodId)) return Number(periodId)
    if (selectedSchedulePeriodId && availableSchedulePeriods.some(p => p.id === selectedSchedulePeriodId)) {
      return selectedSchedulePeriodId
    }
    const activePeriod = availableSchedulePeriods.find(p => p.status === 'ACTIVE') ?? availableSchedulePeriods[0]
    return activePeriod?.id ?? null
  }, [periodId, selectedSchedulePeriodId, availableSchedulePeriods])

  const resolvedSchedulePeriod = useMemo(
    () => availableSchedulePeriods.find(p => p.id === resolvedSchedulePeriodId) ?? null,
    [availableSchedulePeriods, resolvedSchedulePeriodId],
  )

  const resolvedPeriodCaption = useMemo(() => {
    return academicContext?.academic?.selectedSemester?.name || 'Phạm vi cấu hình Chặng đánh giá.'
  }, [academicContext])

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase()
    return sortedTemplates.filter(tmpl => {
      const usage = templateUsageMap.get(tmpl.id)
      if (templateStatusFilter === 'IN_USE' && usage?.tier !== 'ACTIVE_CURRENT') return false
      if (templateStatusFilter === 'DRAFT' && tmpl.status === 'PUBLISHED') return false
      if (templateStatusFilter === 'UNUSED' && usage?.tier !== 'UNUSED' && usage?.tier !== 'ACTIVE_OTHER') return false
      if (templateModeFilter !== 'ALL' && tmpl.mode !== templateModeFilter) return false
      if (q) {
        const trackHaystack = (usage?.activeTracks ?? []).map(t => TRACK_SHORT_LABELS[t] ?? t).join(' ')
        if (!`${tmpl.name} ${tmpl.code} ${tmpl.major ?? ''} ${trackHaystack}`.toLowerCase().includes(q)) return false
      }
      return true
    })
  }, [sortedTemplates, templateUsageMap, templateSearch, templateStatusFilter, templateModeFilter])

  const templatePager = useClientPagination(filteredTemplates, 10)

  const templateChips: ActiveFilterChip[] = []
  if (templateStatusFilter !== 'ALL') {
    const statusLabel = templateStatusFilter === 'IN_USE'
      ? 'Đang áp dụng'
      : templateStatusFilter === 'DRAFT'
        ? 'Bản nháp'
        : 'Chưa dùng / Cũ'
    templateChips.push({ id: 'status', label: 'Phạm vi', value: statusLabel })
  }
  if (templateModeFilter !== 'ALL') {
    templateChips.push({ id: 'mode', label: 'Chế độ', value: templateModeFilter === 'SINGLE_MAJOR' ? 'Đơn ngành' : 'Liên ngành' })
  }
  const hasTemplateFilters = Boolean(templateSearch.trim() || templateStatusFilter !== 'ALL' || templateModeFilter !== 'ALL')

  return (
    <WorkspacePage
      size="wide"
      title="Cấu hình & Giám sát Tiến trình Đồ án"
      eyebrow="Quản lý học vụ · Chính sách Chặng đánh giá"
      description="Thiết kế các Chặng đánh giá (Chặng 1–3), kiểm tra điều kiện minh chứng và ma trận theo dõi tiến độ các nhóm."
      action={env.academicAiAssistantEnabled ? (
        <button
          type="button"
          onClick={() => setAiDraftOpen(true)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-subtle px-3.5 text-sm font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">auto_awesome</span>
          Soạn nháp bằng AI
        </button>
      ) : undefined}
    >
      {confirmationDialog}
      {/* Alert Notices */}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-4 text-xs font-semibold text-ink shadow-xs"
        >
          <span className="inline-flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">check_circle</span>
            <span>{notice}</span>
          </span>
          <button type="button" aria-label="Đóng thông báo" onClick={() => setNotice(null)} className="text-ink-muted hover:text-ink">
            ✕
          </button>
        </div>
      )}

      {error && (activeTab !== 'builder' || !currentTemplate) && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-status-error-border bg-status-error-bg p-4 text-xs font-semibold text-status-error-text"
        >
          <span>✕ {error}</span>
          <button type="button" aria-label="Đóng lỗi" onClick={() => setError(null)} className="text-status-error-text hover:text-ink">
            ✕
          </button>
        </div>
      )}

      {/* Main Navigation Tabs */}
      <div className="ui-workspace-tabs" role="group" aria-label="Khu vực quản trị Chặng đánh giá">
        <button type="button" aria-pressed={activeTab === 'overview'} onClick={() => setActiveTab('overview')} className={`ui-workspace-tab ${activeTab === 'overview' ? 'is-active' : ''}`}>
          <span className="material-symbols-outlined ui-workspace-tab-icon" aria-hidden="true">library_books</span>
          <span>Thư viện mẫu tiến trình</span>
          <span className="ui-workspace-tab-count" aria-hidden="true">{templates.length}</span>
        </button>
        <button type="button" aria-pressed={activeTab === 'builder'} onClick={() => setActiveTab('builder')} className={`ui-workspace-tab ${activeTab === 'builder' ? 'is-active' : ''}`}>
          <span className="material-symbols-outlined ui-workspace-tab-icon" aria-hidden="true">tune</span>
          <span>Thiết kế Chặng đánh giá</span>
        </button>
        <button type="button" aria-pressed={activeTab === 'checklists'} onClick={() => setActiveTab('checklists')} className={`ui-workspace-tab ${activeTab === 'checklists' ? 'is-active' : ''}`}>
          <span className="material-symbols-outlined ui-workspace-tab-icon" aria-hidden="true">checklist</span>
          <span>Bảng kiểm Master</span>
        </button>
        <button type="button" aria-pressed={activeTab === 'matrix'} onClick={() => { setReviewerGaps(null); setActiveTab('matrix') }} className={`ui-workspace-tab ${activeTab === 'matrix' ? 'is-active' : ''}`}>
          <span className="material-symbols-outlined ui-workspace-tab-icon" aria-hidden="true">grid_view</span>
          <span>Ma trận tiến độ</span>
          <span className="ui-workspace-tab-count" aria-hidden="true">{matrixProjects.length}</span>
        </button>
        <button type="button" aria-pressed={activeTab === 'online-schedule'} onClick={() => setActiveTab('online-schedule')} className={`ui-workspace-tab ${activeTab === 'online-schedule' ? 'is-active' : ''}`}>
          <span className="material-symbols-outlined ui-workspace-tab-icon" aria-hidden="true">videocam</span>
          <span>Lịch họp Online (G1–G3)</span>
        </button>
        <button type="button" aria-pressed={activeTab === 'deadlines'} onClick={() => setActiveTab('deadlines')} className={`ui-workspace-tab ${activeTab === 'deadlines' ? 'is-active' : ''}`}>
          <span className="material-symbols-outlined ui-workspace-tab-icon" aria-hidden="true">schedule</span>
          <span>Đề nghị dời hạn Gate</span>
          <span
            className={`ui-workspace-tab-count ${pendingDeadlineCount > 0 ? '!bg-status-warning-bg !text-status-warning-text !border !border-status-warning-border' : ''}`}
            aria-hidden="true"
          >
            {pendingDeadlineCount}
          </span>
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'hybrid'}
          onClick={() => {
            const currentHasHybrid = matrixProjects.find(p => p.projectId === selectedProjectId)?.hybridScopes
            if (!currentHasHybrid) {
              const firstHybrid = matrixProjects.find(p => p.mode === 'INTERDISCIPLINARY' || p.hybridScopes)
              if (firstHybrid) setSelectedProjectId(firstHybrid.projectId)
            }
            setActiveTab('hybrid')
          }}
          className={`ui-workspace-tab ${activeTab === 'hybrid' ? 'is-active' : ''}`}
        >
          <span className="material-symbols-outlined ui-workspace-tab-icon" aria-hidden="true">hub</span>
          <span>Cổng liên ngành</span>
        </button>
        <button type="button" aria-pressed={activeTab === 'defense'} onClick={() => setActiveTab('defense')} className={`ui-workspace-tab ${activeTab === 'defense' ? 'is-active' : ''}`}>
          <span className="material-symbols-outlined ui-workspace-tab-icon" aria-hidden="true">verified_user</span>
          <span>Xét điều kiện bảo vệ</span>
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-hairline bg-card p-12 text-center text-sm text-ink-muted">
          Đang tải dữ liệu tiến trình học vụ…
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW / TEMPLATES LIBRARY */}
          {activeTab === 'overview' && (
            <div className="space-y-5 pb-24">
              <StatTileRow
                tiles={[
                  { icon: 'calendar_month', label: 'Kỳ học đang chọn', value: resolvedPeriodLabel, hero: true, caption: resolvedPeriodCaption },
                  {
                    icon: 'check_circle',
                    label: 'Đang áp dụng kỳ này',
                    value: templates.length === 0 ? 'Chưa cấu hình' : (blueprintsLoaded ? `${inUseCurrentCount} mẫu` : `${publishedCount} đã công bố`),
                    tone: templates.length === 0 ? 'neutral' : (blueprintsLoaded ? (inUseCurrentCount > 0 ? 'success' : 'warning') : 'success'),
                    caption: templates.length === 0
                      ? 'Cấu trúc kiểm duyệt tiến độ đồ án.'
                      : blueprintsLoaded
                        ? (activeCurrentTrackLabels.length > 0 ? `Phủ: ${activeCurrentTrackLabels.join(' · ')}` : 'Chưa gắn vào Khung kế hoạch kỳ này.')
                        : `${draftCount} bản nháp đang chỉnh sửa.`,
                  },
                  {
                    icon: 'edit_note',
                    label: 'Bản nháp đang soạn',
                    value: draftCount,
                    tone: draftCount > 0 ? 'warning' : 'neutral',
                    caption: draftCount > 0 ? 'Có thể sửa trực tiếp hoặc xóa nháp.' : 'Không có bản nháp tồn đọng.',
                  },
                  {
                    icon: 'inventory_2',
                    label: 'Chưa dùng / Bản cũ',
                    value: blueprintsLoaded ? unusedOrOtherCount : templates.length,
                    tone: 'neutral',
                    caption: blueprintsLoaded
                      ? (activeOtherCount > 0 ? `${activeOtherCount} mẫu dùng ở kỳ khác · ${unusedOrOtherCount - activeOtherCount} chưa gắn.` : 'Các mẫu đã công bố nhưng không áp dụng kỳ này.')
                      : `${publishedCount} mẫu đã công bố trong kho.`,
                  },
                ]}
              />

              {/* Active-in-semester Spotlight */}
              {blueprintsLoaded && activeCurrentTemplates.length > 0 && (
                <section
                  aria-label="Mẫu cổng đang áp dụng cho học kỳ hiện tại"
                  className="rounded-xl border border-status-success-border bg-status-success-bg/35 p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-2.5 w-2.5 rounded-full bg-status-success-text" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-ink">
                        Đang áp dụng cho học kỳ {resolvedPeriodLabel}
                      </h3>
                      <span className="rounded-full border border-status-success-border bg-card px-2 py-0.5 text-xs font-semibold text-status-success-text">
                        {activeCurrentTemplates.length} mẫu
                      </span>
                    </div>
                    <Link
                      to="/department/blueprints"
                      className="inline-flex items-center gap-1 rounded-md border border-status-success-border bg-card px-3 py-1.5 text-xs font-semibold text-status-success-text transition-colors hover:bg-status-success-bg"
                    >
                      <span>Đổi mẫu tại Khung kế hoạch (Blueprint)</span>
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                    </Link>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    {activeCurrentTemplates.map(tmpl => {
                      const usage = templateUsageMap.get(tmpl.id)
                      const nextVerNum = Math.floor(Number.parseFloat(tmpl.version) || 1) + 1
                      return (
                        <div
                          key={`active-${tmpl.id}`}
                          className="flex flex-col justify-between gap-3 rounded-lg border border-status-success-border bg-card p-3.5 shadow-2xs"
                        >
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <strong className="text-sm font-bold text-ink">{tmpl.name}</strong>
                                  <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-xs font-semibold text-ink-soft">
                                    v{tmpl.version}
                                  </span>
                                  <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 text-xs font-medium text-ink-soft">
                                    {tmpl.gatesCount} cổng
                                  </span>
                                </div>
                                <div className="mt-0.5 font-mono text-xs text-ink-muted">{tmpl.code}</div>
                              </div>
                            </div>

                            {usage && usage.activeTracks.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-medium text-ink-muted">Đường chạy đang dùng:</span>
                                {usage.activeTracks.map(track => (
                                  <span
                                    key={track}
                                    className="inline-flex items-center rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text"
                                  >
                                    {TRACK_SHORT_LABELS[track] ?? track}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-2.5">
                            <button
                              type="button"
                              onClick={() => handleCloneTemplate(tmpl)}
                              className="min-h-9 rounded-md border border-hairline bg-card px-3 py-1 text-xs font-semibold text-ink-soft hover:bg-canvas"
                            >
                              Nhân bản v{nextVerNum}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTemplateId(tmpl.id)
                                setActiveTab('builder')
                              }}
                              className="inline-flex min-h-9 items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primary-hover"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">visibility</span>
                              <span>Xem cấu trúc cổng</span>
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )}

              {blueprintsLoaded && selectedSemesterId != null && activeCurrentTemplates.length === 0 && templates.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg/60 p-4 text-xs text-status-warning-text">
                  <div className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined mt-0.5 text-[18px]" aria-hidden="true">info</span>
                    <div>
                      <strong className="block text-sm text-ink">Học kỳ {resolvedPeriodLabel} chưa gắn Mẫu cổng nào đang hiệu lực</strong>
                      <span>Hãy công bố một mẫu bên dưới rồi chọn gắn vào Khung kế hoạch học vụ (Blueprint) để áp dụng cho các nhóm.</span>
                    </div>
                  </div>
                  <Link
                    to="/department/blueprints"
                    className="inline-flex min-h-9 items-center gap-1 rounded-md border border-status-warning-border bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas"
                  >
                    Mở Khung kế hoạch (Blueprint) →
                  </Link>
                </div>
              )}

              {/* Template Library Table */}
              <div className="rounded-xl border border-hairline bg-card shadow-xs overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline p-4">
                  <div>
                    <h3 className="text-sm font-bold text-ink">Danh mục Mẫu Tiến trình Thẩm định</h3>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Mẫu đang áp dụng cho kỳ hiện tại được ghim lên đầu; mẫu cũ hoặc chưa gắn Blueprint nằm phía dưới để dễ phân biệt.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newDraft: ReviewGateTemplate = {
                        id: `tmpl-draft-${Date.now()}`,
                        code: `TMPL-${Date.now().toString().slice(-4)}`,
                        name: 'Mẫu tiến trình mới (Bản nháp)',
                        projectPeriodId: periodId && /^\d+$/.test(periodId) ? Number(periodId) : null,
                        mode: 'SINGLE_MAJOR',
                        major: '',
                        gatesCount: 1,
                        status: 'DRAFT',
                        version: '1.0-draft',
                        concurrencyToken: '',
                        gates: [
                          {
                            id: `gate-${Date.now()}-1`,
                            code: 'R1',
                            title: 'Đợt 1: Đề cương & Đặc tả (Bản nháp)',
                            objective: 'Thẩm định đề cương chi tiết và yêu cầu chức năng.',
                            required: true,
                            blockNextGate: true,
                            start: null,
                            end: null,
                            reviewerPolicy: 'Người thẩm định được phân công',
                            reviewScope: 'COMMON',
                            requirements: [],
                          },
                        ],
                      }
                      setTemplates(prev => [newDraft, ...prev])
                      setSelectedTemplateId(newDraft.id)
                      setActiveTab('builder')
                      setNotice('Đã tạo bản nháp tiến trình mới. Vui lòng thiết lập cấu trúc Chặng đánh giá và lưu bản nháp.')
                    }}
                    className="min-h-10 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-primary-hover cursor-pointer"
                  >
                    ＋ Tạo Mẫu Tiến trình Mới
                  </button>
                </div>

                <div className="border-b border-hairline px-4 py-3">
                  <FilterToolbar
                    embedded
                    search={templateSearch}
                    onSearchChange={setTemplateSearch}
                    searchLabel="Tìm mẫu tiến trình"
                    searchPlaceholder="Tìm theo tên mẫu, mã mẫu hoặc đường chạy..."
                    debounceMs={0}
                    tabs={[
                      { value: 'ALL', label: 'Tất cả', count: templates.length },
                      ...(blueprintsLoaded ? [{ value: 'IN_USE', label: 'Đang áp dụng', count: inUseCurrentCount }] : []),
                      { value: 'DRAFT', label: 'Bản nháp', count: draftCount },
                      ...(blueprintsLoaded ? [{ value: 'UNUSED', label: 'Chưa dùng / Cũ', count: unusedOrOtherCount }] : []),
                    ]}
                    activeTab={templateStatusFilter}
                    onTabChange={v => setTemplateStatusFilter(v as 'ALL' | 'IN_USE' | 'DRAFT' | 'UNUSED')}
                    tabsLabel="Lọc mẫu tiến trình theo tình trạng áp dụng"
                    controls={
                      <label className="ft-select-wrap">
                        <span className="sr-only">Chế độ mẫu</span>
                        <select
                          className="ft-select"
                          aria-label="Lọc mẫu theo chế độ"
                          value={templateModeFilter}
                          onChange={e => setTemplateModeFilter(e.target.value as 'ALL' | 'SINGLE_MAJOR' | 'INTERDISCIPLINARY')}
                        >
                          <option value="ALL">Tất cả chế độ</option>
                          <option value="SINGLE_MAJOR">Đơn ngành</option>
                          <option value="INTERDISCIPLINARY">Liên ngành</option>
                        </select>
                      </label>
                    }
                    activeChips={templateChips}
                    onRemoveChip={id => {
                      if (id === 'status') setTemplateStatusFilter('ALL')
                      if (id === 'mode') setTemplateModeFilter('ALL')
                    }}
                    onClearAll={() => {
                      setTemplateSearch('')
                      setTemplateStatusFilter('ALL')
                      setTemplateModeFilter('ALL')
                    }}
                    hasActiveFilters={hasTemplateFilters}
                    resultSummary={`Hiển thị ${filteredTemplates.length}/${templates.length} mẫu`}
                    pagination={templatePager.showPagination ? { page: templatePager.page, pages: templatePager.pages, total: templatePager.total, pageSize: templatePager.pageSize, onPage: templatePager.setPage } : undefined}
                  />
                </div>

                {filteredTemplates.length === 0 ? (
                  <div className="p-6">
                    <WorkspaceEmptyState
                      title={hasTemplateFilters ? 'Không tìm thấy mẫu tiến trình phù hợp' : 'Chưa có mẫu tiến trình nào'}
                      message={hasTemplateFilters ? 'Thử thay đổi từ khóa hoặc xóa bộ lọc hiện tại.' : 'Nhấn "Tạo Mẫu Tiến trình Mới" để thiết lập các Chặng đánh giá cho kỳ học.'}
                    />
                  </div>
                ) : (
                <div className="overflow-x-auto">
                  <Table className="w-full min-w-[720px] text-left text-xs">
                    <TableHead className="font-semibold uppercase tracking-wider text-ink-muted">
                      <tr>
                        <th className="py-3 px-4">Mẫu tiến trình</th>
                        <th className="py-3 px-4">Tình trạng áp dụng</th>
                        <th className="py-3 px-3 text-center">Phát hành</th>
                        <th className="py-3 px-4 text-right">Thao tác</th>
                      </tr>
                    </TableHead>
                    <tbody className="divide-y divide-hairline text-ink-soft">
                      {templatePager.paginatedItems.map(tmpl => {
                        const usage = templateUsageMap.get(tmpl.id)
                        const tier = usage?.tier ?? (tmpl.status === 'PUBLISHED' ? 'UNUSED' : 'DRAFT')
                        const isActiveCurrent = tier === 'ACTIVE_CURRENT'
                        const isDraft = tmpl.status !== 'PUBLISHED'
                        const rowAccent = isActiveCurrent
                          ? 'bg-status-success-bg/25 hover:bg-status-success-bg/40 border-l-4 border-l-status-success-text'
                          : isDraft
                            ? 'hover:bg-canvas border-l-4 border-l-status-warning-text'
                            : 'hover:bg-canvas border-l-4 border-l-transparent'

                        return (
                          <tr key={tmpl.id} className={`transition-colors ${rowAccent}`}>
                            <td className="py-3.5 px-4 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <strong className={`text-sm font-bold ${tier === 'UNUSED' || tier === 'ACTIVE_OTHER' ? 'text-ink-soft' : 'text-ink'}`}>
                                  {tmpl.name}
                                </strong>
                                <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-xs font-semibold text-ink-soft">
                                  v{tmpl.version}
                                </span>
                                <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                                  {tmpl.gatesCount} cổng
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                                <span className="font-mono">{tmpl.code}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-ink-soft">
                                  {tmpl.mode === 'SINGLE_MAJOR' ? 'Đơn ngành' : 'Liên ngành'}
                                  {tmpl.major && tmpl.major !== 'INTERDISCIPLINARY' && tmpl.major !== 'SINGLE_MAJOR' ? ` · ${tmpl.major}` : ''}
                                </span>
                              </div>
                            </td>

                            <td className="py-3.5 px-4 align-top">
                              {tier === 'ACTIVE_CURRENT' && usage ? (
                                <div className="space-y-1.5">
                                  <span className="inline-flex items-center gap-1.5 rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-bold text-status-success-text">
                                    <span className="h-1.5 w-1.5 rounded-full bg-status-success-text" aria-hidden="true" />
                                    Đang áp dụng
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {usage.activeTracks.map(track => (
                                      <span
                                        key={track}
                                        className="rounded border border-status-success-border/70 bg-card px-2 py-0.5 text-xs font-medium text-ink-soft"
                                      >
                                        {TRACK_SHORT_LABELS[track] ?? track}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ) : tier === 'ACTIVE_OTHER' && usage ? (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary-subtle px-2.5 py-0.5 text-xs font-semibold text-primary">
                                    Dùng ở kỳ khác
                                  </span>
                                  <div className="text-xs text-ink-muted">
                                    {Array.from(new Set(usage.otherPublishedBlueprints.map(b => semesterCodeById.get(b.academicSemesterId) ?? `Kỳ #${b.academicSemesterId}`))).join(', ')}
                                  </div>
                                </div>
                              ) : isDraft ? (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1 rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning-text">
                                    Chưa công bố
                                  </span>
                                  <div className="text-xs text-ink-muted">Đang soạn nháp, chưa thể áp dụng</div>
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
                                    Không áp dụng
                                  </span>
                                  <div className="text-xs text-ink-muted">
                                    {!blueprintsLoaded
                                      ? 'Chưa kiểm tra liên kết Blueprint'
                                      : usage && usage.pendingBlueprints.length > 0
                                        ? 'Chỉ mới gắn ở Blueprint đang chờ duyệt'
                                        : usage && usage.retiredBlueprints.length > 0
                                          ? 'Bản cũ (Blueprint đã bị thay thế)'
                                          : 'Chưa gắn vào Khung kế hoạch kỳ này'}
                                  </div>
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-3 text-center align-top whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                                  tmpl.status === 'PUBLISHED'
                                    ? 'bg-status-success-bg text-status-success-text border-status-success-border'
                                    : 'bg-status-warning-bg text-status-warning-text border-status-warning-border'
                                }`}
                              >
                                {tmpl.status === 'PUBLISHED' && (
                                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">lock</span>
                                )}
                                {tmpl.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 text-right align-top whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-2">
                                {tmpl.status === 'PUBLISHED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleCloneTemplate(tmpl)}
                                    className="min-h-9 whitespace-nowrap rounded-md border border-hairline bg-card px-2.5 py-1 font-semibold text-ink-soft hover:bg-canvas"
                                    title="Nhân bản tạo phiên bản nháp mới"
                                  >
                                    Nhân bản
                                  </button>
                                )}
                                {tmpl.status === 'DRAFT' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteDraftTemplate(tmpl)}
                                    className="min-h-9 whitespace-nowrap rounded-md border border-status-error-border bg-card px-2.5 py-1 font-semibold text-status-error-text hover:bg-status-error-bg disabled:opacity-50"
                                    title="Xóa bản nháp tiến trình này"
                                  >
                                    Xóa nháp
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTemplateId(tmpl.id)
                                    setActiveTab('builder')
                                  }}
                                  className={`inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-md px-3 py-1 font-semibold ${
                                    isActiveCurrent
                                      ? 'bg-primary text-white hover:bg-primary-hover'
                                      : 'border border-hairline bg-card text-primary hover:bg-canvas'
                                  }`}
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                    {isDraft ? 'tune' : 'visibility'}
                                  </span>
                                  <span>{isDraft ? 'Thiết kế cổng' : 'Xem cổng'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </Table>
                </div>
                )}
                {templatePager.showPagination && (
                  <div className="border-t border-hairline px-4 py-3">
                    <Pagination
                      page={templatePager.page}
                      pages={templatePager.pages}
                      total={templatePager.total}
                      pageSize={templatePager.pageSize}
                      onPage={templatePager.setPage}
                      onPageSizeChange={templatePager.setPageSize}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: BUILDER */}
          {activeTab === 'builder' && currentTemplate && (
            <div className="space-y-4 pb-24">
              {/* Quick Template Switcher + Usage Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-card px-4 py-3 shadow-2xs">
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('overview')}
                    className="inline-flex min-h-9 items-center gap-1 rounded-md border border-hairline bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-soft hover:bg-card hover:text-ink"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
                    <span>Danh sách mẫu</span>
                  </button>
                  <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-soft">
                    <span>Đang mở:</span>
                    <select
                      aria-label="Chuyển nhanh mẫu tiến trình"
                      value={currentTemplate.id}
                      onChange={e => setSelectedTemplateId(e.target.value)}
                      className="min-h-9 max-w-[380px] rounded-md border border-line-strong bg-canvas px-2.5 py-1 text-xs font-medium text-ink"
                    >
                      {sortedTemplates.map(t => {
                        const tTier = templateUsageMap.get(t.id)?.tier
                        const prefix = tTier === 'ACTIVE_CURRENT'
                          ? '[Đang dùng] '
                          : t.status !== 'PUBLISHED'
                            ? '[Bản nháp] '
                            : tTier === 'ACTIVE_OTHER'
                              ? '[Kỳ khác] '
                              : '[Chưa dùng] '
                        return (
                          <option key={t.id} value={t.id}>
                            {prefix}{t.code} · v{t.version} ({t.gatesCount} cổng)
                          </option>
                        )
                      })}
                    </select>
                  </label>
                </div>

                {(() => {
                  const curUsage = templateUsageMap.get(currentTemplate.id)
                  if (curUsage?.tier === 'ACTIVE_CURRENT') {
                    return (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-1 text-xs font-bold text-status-success-text">
                          <span className="h-1.5 w-1.5 rounded-full bg-status-success-text" aria-hidden="true" />
                          Đang áp dụng ({curUsage.activeTracks.map(tr => TRACK_SHORT_LABELS[tr] ?? tr).join(' · ')})
                        </span>
                      </div>
                    )
                  }
                  if (currentTemplate.status === 'PUBLISHED' && blueprintsLoaded) {
                    return (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-hairline bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-muted">
                          {curUsage?.tier === 'ACTIVE_OTHER' ? 'Đang dùng ở kỳ khác' : 'Chưa áp dụng cho kỳ này'}
                        </span>
                        <Link
                          to="/department/blueprints"
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Gắn vào Blueprint →
                        </Link>
                      </div>
                    )
                  }
                  return null
                })()}
              </div>

              {/^\d+$/.test(currentTemplate.id) &&
                <GateWorkbookPanel template={currentTemplate} dirty={dirtyTemplateIds.has(currentTemplate.id)}
                  onSaved={updated => {
                    setTemplates(previous => previous.map(item => item.id === updated.id ? updated : item))
                    setNotice('Đã lưu mẫu Gate từ workbook. Tải lại workbook sẽ có dữ liệu mới nhất.')
                  }} />}
              <ReviewGateBuilder
                key={currentTemplate.id}
                template={currentTemplate}
                majors={currentTemplate.mode === 'INTERDISCIPLINARY' ? availableMajors : departmentMajors}
                onChange={handleTemplateChange}
                onSaveDraft={handleSaveDraft}
                onPublish={handlePublish}
                onClone={handleCloneTemplate}
                onDeleteDraft={tmpl => void handleDeleteDraftTemplate(tmpl)}
                busy={busy}
                formError={error}
              />
            </div>
          )}

          {activeTab === 'builder' && !currentTemplate && <p role="status" className="rounded-lg border border-hairline bg-card p-5 text-sm text-ink-soft">Chưa có mẫu tiến trình để thiết kế. Hãy tạo mẫu từ thư viện Mẫu Tiến trình.</p>}

          {/* TAB 3: MATRIX */}
          {activeTab === 'matrix' && (
            <>
            {scopedReviewerGaps?.state === 'ready' && scopedReviewerGaps.count > 0 ? <p role="alert" className="mb-4 rounded-lg border border-l-4 border-status-warning-border border-l-accent-amber bg-status-warning-bg p-4 text-sm text-status-warning-text">Có ít nhất {scopedReviewerGaps.count} đồ án thiếu reviewer trong phạm vi bộ môn. Mở hồ sơ để kiểm tra và phân công.</p> : null}
            {scopedReviewerGaps?.state === 'unavailable' ? <p role="status" className="mb-4 rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-sm text-status-warning-text">Chưa kiểm tra được tình trạng phân công reviewer. Ma trận trạng thái vẫn có thể xem.</p> : null}
            <ProjectProgressMatrix
              projects={matrixProjects}
              onUpdateDecision={handleUpdateDecision}
              onRefreshMatrix={refreshDataSilently}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onSelectHybridProject={(id) => {
                setSelectedProjectId(id)
                setActiveTab('hybrid')
              }}
            />
            </>
          )}

          {/* TAB 3.5: DEADLINE CHANGE REQUESTS QUEUE */}
          {activeTab === 'deadlines' && (
            <DepartmentDeadlineRequestsPanel
              requests={deadlineRequests}
              loading={deadlinesLoading}
              loadError={deadlinesError}
              onReload={loadDeadlineRequests}
              onReviewed={msg => {
                setNotice(msg)
                void loadAllData({ silent: true, skipDeadlines: true })
              }}
            />
          )}

          {/* TAB 4: HYBRID */}
          {activeTab === 'hybrid' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-card p-4 shadow-2xs">
                <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                  <label htmlFor="hybrid-project-select" className="shrink-0 text-xs font-bold text-ink-soft">
                    Đồ án liên ngành:
                  </label>
                  <select
                    id="hybrid-project-select"
                    value={selectedProjectId}
                    onChange={e => setSelectedProjectId(e.target.value)}
                    className="min-h-11 min-w-0 max-w-full flex-1 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs font-medium text-ink focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {matrixProjects
                      .filter(p => p.mode === 'INTERDISCIPLINARY' || p.hybridScopes)
                      .map(p => (
                        <option key={p.projectId} value={p.projectId}>
                          {p.projectCode ?? p.projectId} — {p.projectName}
                        </option>
                      ))}
                  </select>
                </div>
                <span className="text-xs text-ink-muted">
                  {matrixProjects.filter(p => p.mode === 'INTERDISCIPLINARY' || p.hybridScopes).length} đồ án liên ngành
                </span>
              </div>

              <InterdisciplinaryGatePanel
                projectId={selectedProjectId}
                projectCode={selectedMatrixProject?.projectCode}
                hybridScopes={matrixProjects.find(p => p.projectId === selectedProjectId)?.hybridScopes}
                hybridScopeLabels={matrixProjects.find(p => p.projectId === selectedProjectId)?.hybridScopeLabels}
                hybridScopeDecisionDetails={matrixProjects.find(p => p.projectId === selectedProjectId)?.hybridScopeDecisionDetails}
                hybridScopeCapabilities={matrixProjects.find(p => p.projectId === selectedProjectId)?.hybridScopeCapabilities}
                onUpdateScopeDecision={handleUpdateHybridScopeDecision}
              />
            </div>
          )}

          {/* TAB 5: DEFENSE READINESS */}
          {activeTab === 'defense' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-card p-4 shadow-2xs">
                <div className="flex min-w-0 max-w-full flex-1 flex-wrap items-center gap-2">
                  <label htmlFor="defense-project-select" className="shrink-0 text-xs font-bold text-ink-soft">
                    Chọn đồ án thẩm định điều kiện bảo vệ:
                  </label>
                  <select
                    id="defense-project-select"
                    value={selectedProjectId}
                    onChange={e => setSelectedProjectId(e.target.value)}
                    className="min-h-11 min-w-0 max-w-full flex-1 truncate rounded-lg border border-hairline bg-card py-1.5 pl-3 pr-9 text-xs font-semibold text-ink"
                  >
                    {matrixProjects.map(p => (
                      <option key={p.projectId} value={p.projectId}>
                        {p.projectCode ?? p.projectId} — {p.projectName} ({p.mode === 'INTERDISCIPLINARY' ? 'Liên ngành' : 'Đơn ngành'})
                      </option>
                    ))}
                  </select>
                </div>
                <span className="shrink-0 whitespace-nowrap text-xs text-ink-muted">
                  Mã đồ án: <strong className="text-ink">{selectedMatrixProject?.projectCode ?? defenseSummary?.projectCode ?? selectedProjectId}</strong>
                </span>
              </div>

              {defenseError && <p role="alert" className="text-xs text-status-error-text">{defenseError}</p>}
              {defenseSummary ? (
                <DefenseReadinessChecker
                  summary={defenseSummary}
                  onRecheck={() => setReadinessRefresh(value => value + 1)}
                />
              ) : (
                <div className="rounded-xl border border-hairline bg-card p-8 text-center text-sm text-ink-muted">
                  Chưa có dữ liệu điều kiện bảo vệ cho đồ án {selectedMatrixProject?.projectCode ?? selectedMatrixProject?.projectName ?? selectedProjectId}.
                </div>
              )}
            </div>
          )}
        </>
      )}

      {activeTab === 'checklists' && (
        <div className="space-y-6">
          <ChecklistTemplateManagementPanel
            semesterId={academicContext?.academic?.selectedSemester?.id ?? academicContext?.academic?.currentSemesters?.[0]?.id ?? null}
            leadDepartmentId={academicContext?.academic?.departments?.[0]?.id ?? null}
            availableMajors={availableMajors}
            projects={matrixProjects.map(p => ({
              projectId: p.projectId,
              projectCode: p.projectCode ?? undefined,
              projectName: p.projectName,
            }))}
          />

          <section className="rounded-xl border border-hairline bg-card p-5 space-y-4" aria-label="Tùy chỉnh Bảng kiểm theo Đồ án (Lớp 2)">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-base font-bold text-ink">Tùy chỉnh &amp; Phát hành Bảng kiểm theo Đồ án (Lớp 2)</h2>
                <p className="text-xs text-ink-muted">
                  Chọn đồ án và Chặng đánh giá (Chặng 1, Chặng 2, Chặng 3) để cá nhân hóa tiêu chí, đối chiếu thay đổi và phát hành cho GVHD, Phản biện và Sinh viên.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-hairline bg-canvas p-0.5 text-xs" role="group" aria-label="Chọn cổng Bảng kiểm đồ án">
                {(['G1', 'G2', 'G3'] as const).map(code => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={checklistGateCode === code}
                    onClick={() => setChecklistGateCode(code)}
                    className={`min-h-9 rounded-md px-3 font-semibold ${checklistGateCode === code ? 'bg-primary text-white' : 'text-ink-soft hover:text-ink'}`}
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>

            {matrixProjects.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="checklist-tailor-project-select" className="text-xs font-semibold text-ink-soft">
                    Đồ án:
                  </label>
                  <select
                    id="checklist-tailor-project-select"
                    value={selectedProjectId || matrixProjects[0]?.projectId || ''}
                    onChange={e => setSelectedProjectId(e.target.value)}
                    className="min-h-10 min-w-0 max-w-full flex-1 rounded-lg border border-hairline bg-canvas px-3 text-xs font-medium text-ink"
                  >
                    {matrixProjects.map(p => (
                      <option key={p.projectId} value={p.projectId}>
                        {p.projectCode ?? p.projectId} — {p.projectName}
                      </option>
                    ))}
                  </select>
                </div>
                {(() => {
                  const numericProjectId = Number(selectedProjectId || matrixProjects[0]?.projectId)
                  if (!Number.isInteger(numericProjectId) || numericProjectId <= 0) {
                    return (
                      <p className="rounded-lg border border-hairline bg-canvas p-3 text-xs text-ink-muted">
                        Chọn một đồ án có mã định danh hợp lệ để tùy chỉnh Bảng kiểm cổng {checklistGateCode}.
                      </p>
                    )
                  }
                  return (
                    <ProjectChecklistPanel
                      projectId={numericProjectId}
                      gateCode={checklistGateCode}
                      canTailor
                    />
                  )
                })()}
              </>
            ) : (
              <p className="rounded-lg border border-hairline bg-canvas p-4 text-xs text-ink-muted">
                Chưa có đồ án nào trong danh sách giám sát để tùy chỉnh Bảng kiểm.
              </p>
            )}
          </section>
        </div>
      )}

      {activeTab === 'online-schedule' && (
        <div className="space-y-4">
          {availableSchedulePeriods.length > 1 && !periodId && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-hairline bg-card p-3.5 text-xs">
              <label htmlFor="online-gate-period-select" className="font-semibold text-ink">
                Kỳ đồ án áp dụng:
              </label>
              <select
                id="online-gate-period-select"
                value={resolvedSchedulePeriodId ?? ''}
                onChange={e => setSelectedSchedulePeriodId(Number(e.target.value) || null)}
                className="min-h-9 rounded-lg border border-hairline bg-canvas px-3 text-xs font-medium text-ink"
              >
                {availableSchedulePeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {resolvedSchedulePeriodId ? (
            <OnlineGateSchedulerPanel
              key={resolvedSchedulePeriodId}
              periodId={resolvedSchedulePeriodId}
              periodLabel={resolvedSchedulePeriod ? `${resolvedSchedulePeriod.code} · ${resolvedSchedulePeriod.name}` : resolvedPeriodLabel}
              onPublished={refreshDataSilently}
            />
          ) : (
            <div className="rounded-xl border border-hairline bg-card p-6 text-center text-xs text-ink-muted">
              Chưa xác định được Kỳ đồ án đang hoạt động để xếp lịch họp Online. Vui lòng chọn học kỳ ở thanh điều hướng hoặc mở từ trang Quản trị kỳ đồ án.
            </div>
          )}
        </div>
      )}

      <DepartmentAiDraftBar
        open={aiDraftOpen}
        onClose={() => setAiDraftOpen(false)}
        title="Soạn nháp Khung Chặng đánh giá bằng AI"
        description="Tải tệp Đề cương / Lịch học kỳ (PDF, DOCX, XLSX) hoặc mô tả yêu cầu để AI đề xuất các cổng G1..Gn với trọng số 100% và minh chứng theo ngành."
        toolMode="REVIEW_GATE_SETUP"
        pageContext="/department/review-gates"
        projectPeriodId={periodId && /^\d+$/.test(periodId) ? Number(periodId) : undefined}
        placeholder="VD: Thiết kế 3 Chặng đánh giá (Chặng 1 khởi tạo & SRS, Chặng 2 thử nghiệm giữa kỳ, Chặng 3 điều kiện bảo vệ) cho đồ án tốt nghiệp chuyên ngành Kỹ thuật phần mềm..."
        starters={[
          {
            label: 'Khung 3 cổng đơn ngành chuẩn (G1–G3)',
            prompt: 'Đề xuất khung 3 Chặng đánh giá: Chặng 1 (khởi tạo & SRS), Chặng 2 (thiết kế & sản phẩm giữa kỳ), Chặng 3 (nghiệm thu & điều kiện bảo vệ) với đầy đủ yêu cầu minh chứng.',
          },
          {
            label: 'Khung liên ngành (COMMON + MAJOR_SPECIFIC)',
            prompt: 'Đề xuất khung 3 Chặng đánh giá cho đồ án liên ngành, có cả yêu cầu minh chứng chung và theo chuyên ngành.',
          },
          {
            label: 'Trích xuất từ tệp đề cương đính kèm',
            prompt: 'Đọc tệp đề cương / kế hoạch học kỳ đính kèm và trích xuất cấu trúc 3 Chặng đánh giá kèm mốc ngày và yêu cầu minh chứng.',
          },
        ]}
        renderResult={response =>
          response.draft?.reviewGateSetup ? (
            <AssistantReviewGateSetupCard
              runId={response.runId}
              plan={response.draft.reviewGateSetup}
              defaultPeriodId={periodId && /^\d+$/.test(periodId) ? Number(periodId) : undefined}
              onApplied={result => {
                setAiDraftOpen(false)
                setNotice(`Đã tạo bản nháp khung cổng "${result.name}" (${result.code}) ở trạng thái DRAFT.`)
                void refreshDataSilently().then(() => {
                  setSelectedTemplateId(String(result.templateId))
                  setActiveTab('builder')
                })
              }}
            />
          ) : (
            <div className="rounded-xl border border-hairline bg-canvas p-4 text-sm text-ink-soft whitespace-pre-wrap">
              {response.answer}
            </div>
          )
        }
      />
    </WorkspacePage>
  )
}

export default ReviewGateGovernancePage
