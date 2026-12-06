import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { displayLabel } from '../../components/ui/display-label'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { formatPercent } from '../../components/ui/format'
import { EvaluationSchemePolicySummary } from './EvaluationSchemePolicySummary'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { projectEvaluationPaths } from './project-evaluation-paths'
import { getProject } from '../../services/api/projects.api'
import { readAllPages } from '../../services/api/paged-read'
import { HttpError } from '../../services/http/http-client'
import type { ProjectDto } from '../../types/backend'
import * as schemesApi from '../../services/api/evaluations.api'
import { evaluationStageLabel, evaluationStageLabels, type EvaluationScheme, type EvaluationScope, type SchemePolicy } from './evaluation-types'
import { listRubrics, type Rubric } from './rubrics-api'
import { getProjectPeriods } from '../academic/api/governance-api'
import type { ProjectPeriod } from '../academic/types/governance.types'
import { useAuthSession } from '../auth/context/useAuthSession'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { ResourcePermissionNotice } from '../../components/ui/ResourcePermissionNotice'
import { useProjectCapabilities } from '../capabilities/useProjectCapabilities'
import { SchemeConflictReview, type SchemeConflict } from './SchemeConflictReview'

type DraftComponent = schemesApi.EvaluationSchemeComponentInput & { key: string }

const component = (scope: EvaluationScope = 'COMMON'): DraftComponent => ({
  key: crypto.randomUUID(), name: '', scope, majorId: null, rubricId: 0,
  projectWeightPercent: 0,
  studentWeightPercent: 0, requiredEvaluators: 1, stage: null,
})

const isPol03ProcessComponent = (item: { scope: EvaluationScope; stage?: string | null }) =>
  item.scope === 'INDIVIDUAL' && item.stage === 'ON_GOING'

const scopeLabel: Record<EvaluationScope, string> = {
  COMMON: 'Dùng chung cho toàn đồ án',
  MAJOR_SPECIFIC: 'Theo chuyên ngành',
  INDIVIDUAL: 'Theo cá nhân',
}

const BULK_OUTCOME_STATUS_LABELS: Record<string, string> = {
  APPLIED: 'Đã áp dụng',
  CREATED: 'Đã tạo',
  PUBLISHED: 'Đã công bố',
  SKIPPED: 'Đã bỏ qua',
  FAILED: 'Thất bại',
}

function errorMessage(reason: unknown, fallback: string) {
  if (reason instanceof HttpError) {
    if (reason.status === 403) return 'Hệ thống không cấp quyền quản lý phương án đánh giá trong phạm vi đồ án này.'
    if (reason.status === 404) return 'Không tìm thấy đồ án, bộ tiêu chí, kỳ đánh giá hoặc phương án đánh giá. Hãy tải lại dữ liệu.'
    if (reason.status === 409) return 'Dữ liệu đánh giá đã thay đổi. Thông tin mới đã được tải lại; hãy kiểm tra trước khi tiếp tục.'
    if (reason.status === 400) return reason.problem?.detail || 'Phương án đánh giá không thỏa điều kiện nghiệp vụ do hệ thống kiểm tra.'
  }
  return fallback
}

function asDraft(scheme: EvaluationScheme): DraftComponent[] {
  return scheme.components.map(item => ({ ...item, key: String(item.id) }))
}

function validNumber(value: number, decimals: number) {
  return Number.isFinite(value) && Math.round(value * 10 ** decimals) === value * 10 ** decimals
}

export function EvaluationSchemeManagementPage() {
  const projectId = Number(useParams().projectId)
  return <EvaluationSchemeEditor key={projectId} projectId={projectId} />
}

function EvaluationSchemeEditor({ projectId }: { projectId: number }) {
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
  const paths = projectEvaluationPaths(projectId, useLocation().pathname)
  const { session } = useAuthSession()
  const capabilities = useProjectCapabilities(projectId)
  const canManage = capabilities.can('manage_evaluation_scheme')
  const authority = useRef({ projectId, session, data: capabilities.data, allowed: false })
  useEffect(() => { authority.current = { projectId, session, data: capabilities.data, allowed: canManage } }, [projectId, session, capabilities.data, canManage])
  // A capability retry (fired after every mutation, per useProjectCapabilities' fail-closed design) briefly
  // clears the cached answer while it reconfirms. Hiding the management actions during that window — rather
  // than just disabling them — would unmount buttons mid-interaction for an authorized user. Show the last
  // confirmed answer while a reconfirmation is in flight; mutation guards below keep using the raw,
  // fail-closed `canManage`, so nothing becomes clickable before the server re-confirms access.
  const stableCanManage = useRef({ session, value: canManage })
  if (stableCanManage.current.session !== session) stableCanManage.current = { session, value: canManage }
  else if (!capabilities.loading) stableCanManage.current.value = canManage
  const displayCanManage = capabilities.loading ? stableCanManage.current.value : canManage
  const errorSummary = useRef<HTMLDivElement>(null)
  const [project, setProject] = useState<ProjectDto | null>(null)
  const [periods, setPeriods] = useState<ProjectPeriod[]>([])
  const [rubrics, setRubrics] = useState<Rubric[]>([])
  const [items, setItems] = useState<EvaluationScheme[]>([])
  const [selected, setSelected] = useState<EvaluationScheme | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [periodId, setPeriodId] = useState(0)
  const [threshold, setThreshold] = useState<number | ''>('')
  const [components, setComponents] = useState<DraftComponent[]>(() => [component()])
  const [policyMode, setPolicyMode] = useState<'DEMO' | 'OFFICIAL'>('DEMO')
  const [formula, setFormula] = useState<'COMPONENT_WEIGHTS' | 'POL_SINGLE_30_50_20' | 'POL_INTER_40_40_20'>('COMPONENT_WEIGHTS')
  const [approvalReference, setApprovalReference] = useState('')
  const [failingFloor, setFailingFloor] = useState<number>(4)
  const [policyDirty, setPolicyDirty] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkTrack, setBulkTrack] = useState<'IT_ONLY' | 'MKT_ONLY' | 'IT_MKT'>('IT_ONLY')
  const [bulkUseBlueprint, setBulkUseBlueprint] = useState(false)
  const [bulkAutoPublish, setBulkAutoPublish] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkResult, setBulkResult] = useState<schemesApi.BulkApplyEvaluationSchemeResult | null>(null)
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [conflict, setConflict] = useState<SchemeConflict | null>(null)
  const conflicted = conflict !== null
  const mounted = useRef(true)
  const mutationLock = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  useEffect(() => { if (error) errorSummary.current?.focus() }, [error])

  const load = useCallback(async () => {
    if (!session || !Number.isInteger(projectId) || projectId < 1) {
      setError('Mã đồ án không hợp lệ hoặc phiên đăng nhập chưa sẵn sàng.')
      setLoading(false)
      return
    }
    setLoading(true)
    setProject(null)
    try {
      const [nextProject, schemeItems, periodPage, rubricPage] = await Promise.all([
        getProject(projectId), schemesApi.getEvaluationSchemes(projectId),
        readAllPages(page => getProjectPeriods(session.accessToken, { search: '', periodType: 'EVALUATION' }, undefined, page)),
        readAllPages(page => listRubrics(page, 'PUBLISHED')),
      ])
      if (!mounted.current || authority.current.session !== session) return
      setProject(nextProject)
      setItems(schemeItems)
      setPeriods(periodPage.filter(item => item.periodType === 'EVALUATION'))
      setRubrics(rubricPage)
      setConflict(current => current ? { ...current, latest: schemeItems.find(item => item.id === current.schemeId) ?? null, loaded: true } : null)
      setError(null)
      return schemeItems
    } catch (reason) {
      if (!mounted.current || authority.current.session !== session) return
      setItems([])
      setPeriods([])
      setRubrics([])
      setConflict(current => current ? { ...current, loaded: false } : null)
      setError(errorMessage(reason, 'Không thể tải phương án đánh giá, bộ tiêu chí và kỳ đánh giá.'))
    } finally { if (mounted.current && authority.current.session === session) setLoading(false) }
  }, [projectId, session])

  useEffect(() => { void load() }, [load])

  const majorIds = useMemo(() => new Set(project?.majors.map(item => item.majorId) ?? []), [project])
  const selectedPeriod = periods.find(item => item.id === periodId)
  const projectWeight = useMemo(() => components.reduce((sum, item) => sum + item.projectWeightPercent, 0), [components])
  const studentWeights = useMemo(() => (project?.majors ?? []).map(major => ({
    major,
    total: components.filter(item => item.scope === 'COMMON' || item.majorId === major.majorId).reduce((sum, item) => sum + item.studentWeightPercent, 0),
  })), [components, project])
  const stageWeights = useMemo(() => (project?.majors ?? []).map(major => {
    const totals = new Map<string, number>()
    components.filter(item => item.scope === 'COMMON' || item.majorId === major.majorId).forEach(item => {
      const stage = item.stage ?? ''
      totals.set(stage, (totals.get(stage) ?? 0) + item.studentWeightPercent)
    })
    return { major, stages: [...totals].map(([stage, total]) => ({ stage, total })) }
  }), [components, project])

  const syncPolicyFromScheme = (scheme: EvaluationScheme) => {
    const p = scheme.policy
    if (p) {
      setPolicyMode(p.isDemo ? 'DEMO' : 'OFFICIAL')
      setFormula((p.formula === 'POL_SINGLE_30_50_20' || p.formula === 'POL_INTER_40_40_20') ? p.formula : 'COMPONENT_WEIGHTS')
      setApprovalReference(p.approvalReference ?? '')
      setFailingFloor(p.failingComponentThreshold ?? 4)
    } else {
      setPolicyMode('DEMO')
      setFormula('COMPONENT_WEIGHTS')
      setApprovalReference('')
      setFailingFloor(4)
    }
    setPolicyDirty(false)
  }

  const choose = (scheme: EvaluationScheme) => {
    if (busy || loading) return
    setSelected(scheme); setCreating(false); setName(scheme.name); setPeriodId(scheme.projectPeriodId)
    setThreshold(scheme.passThreshold); setComponents(asDraft(scheme)); syncPolicyFromScheme(scheme); setError(null); setNotice(null); setConflict(null)
  }
  const startDraft = () => {
    if (!canManage || busy || loading || conflicted || !project) return
    setSelected(null); setCreating(true); setName(''); setPeriodId(0); setThreshold(''); setComponents([component()])
    setPolicyMode('DEMO'); setFormula('COMPONENT_WEIGHTS'); setApprovalReference(''); setFailingFloor(4); setPolicyDirty(false)
    setError(null); setNotice(null); setConflict(null)
  }
  const buildPolicyPayload = (): SchemePolicy => {
    const isPolV4 = formula === 'POL_SINGLE_30_50_20' || formula === 'POL_INTER_40_40_20'
    return {
      isDemo: policyMode === 'DEMO',
      approvalStatus: policyMode === 'OFFICIAL' ? 'APPROVED' : 'DEMO',
      approvalReference: policyMode === 'OFFICIAL' ? approvalReference.trim() : null,
      formula,
      calculationVersion: isPolV4 ? 'POL_V4_DECIMAL' : 'DECIMAL_V2',
      roundingMode: 'AWAY_FROM_ZERO',
      decimalPlaces: 2,
      failingComponentThreshold: isPolV4 ? failingFloor : null,
      individualGateWeights: isPolV4
        ? [{ gateNumber: 1, weightPercent: 20 }, { gateNumber: 2, weightPercent: 35 }, { gateNumber: 3, weightPercent: 45 }]
        : null,
    }
  }
  const runBulkApply = async () => {
    if (!periodId) { setBulkError('Chọn đợt đánh giá trước khi áp dụng hàng loạt.'); return }
    if (!bulkUseBlueprint && (!name.trim() || components.length === 0)) {
      setBulkError('Cần nhập cấu hình phương án mẫu hoặc bật tùy chọn nạp từ Khung kế hoạch học vụ đã công bố.')
      return
    }
    if (!bulkUseBlueprint && policyMode === 'OFFICIAL' && !approvalReference.trim()) {
      setBulkError('Phương án Chính thức yêu cầu nhập Số quyết định phê duyệt.')
      return
    }
    setBulkBusy(true); setBulkError(null); setBulkResult(null)
    try {
      const res = await schemesApi.bulkApplyEvaluationSchemes({
        projectPeriodId: periodId,
        trackCode: bulkTrack,
        usePublishedBlueprint: bulkUseBlueprint,
        autoPublish: bulkAutoPublish,
        ...(bulkUseBlueprint
          ? {}
          : {
              name: name.trim(),
              passThreshold: threshold === '' ? 5 : threshold,
              policy: buildPolicyPayload(),
              components: components.map(({ key: _key, ...item }) => ({
        ...item,
        name: item.name.trim(),
        rubricId: isPol03ProcessComponent(item) && (!item.rubricId || item.rubricId <= 0) ? null : item.rubricId,
      })),
            }),
      })
      setBulkResult(res)
      await load()
    } catch (reason) {
      setBulkError(errorMessage(reason, 'Không thể áp dụng hàng loạt phương án đánh giá theo Lộ trình.'))
    } finally {
      setBulkBusy(false)
    }
  }
  const useServer = () => {
    if (busy || loading || !conflict?.loaded) return
    if (conflict.latest) choose(conflict.latest)
    else { setSelected(null); setCreating(false); setConflict(null); setError(null) }
  }
  const keepDraft = () => {
    if (!canManage || busy || loading || !project || !conflict?.loaded || conflict.latest?.status !== 'DRAFT') return
    setSelected(conflict.latest); setConflict(null); setError(null)
    setNotice('Đã giữ nội dung bạn nhập với phiên bản hiện tại. Kiểm tra lại rồi lưu bản nháp khi sẵn sàng.')
  }
  const updateComponent = (key: string, patch: Partial<DraftComponent>) => setComponents(current => current.map(item => item.key === key ? { ...item, ...patch } : item))
  const changeScope = (key: string, scope: EvaluationScope) => setComponents(current => current.map(item => item.key !== key ? item : {
    ...item,
    scope,
    majorId: scope === 'COMMON' ? null : (project?.majors[0]?.majorId ?? null),
    projectWeightPercent: scope === 'INDIVIDUAL' ? 0 : item.projectWeightPercent,
  }))

  const validate = () => {
    const issues: string[] = []
    if (!name.trim() || name.trim().length > 200) issues.push('Nhập tên phương án đánh giá từ 1 đến 200 ký tự.')
    if (!selectedPeriod || selectedPeriod.status !== 'ACTIVE') issues.push('Chọn đợt đánh giá đang diễn ra.')
    if (threshold === '' || threshold < 0 || threshold > 10 || !validNumber(threshold, 2)) issues.push('Nhập ngưỡng đạt từ cấu hình đã được duyệt, từ 0 đến 10 với tối đa 2 chữ số thập phân.')
    if (!components.length || components.length > 100) issues.push('Phương án đánh giá cần từ 1 đến 100 thành phần.')
    components.forEach((item, index) => {
      const row = index + 1
      const isPol03 = isPol03ProcessComponent(item)
      const hasRubric = Boolean(item.rubricId && item.rubricId > 0)
      if (!item.name.trim() || item.name.trim().length > 200) issues.push(`Thành phần ${row} cần tên hợp lệ.`)
      if (!isPol03 && (!hasRubric || !rubrics.some(rubric => rubric.id === item.rubricId))) issues.push(`Thành phần ${row} cần chọn bộ tiêu chí đã công bố.`)
      if (isPol03 && hasRubric && !rubrics.some(rubric => rubric.id === item.rubricId)) issues.push(`Thành phần ${row} cần chọn bộ tiêu chí đã công bố hoặc để trống cho GVHD chấm quá trình.`)
      if (!item.stage) issues.push(`Thành phần ${row} chưa có giai đoạn. Hãy chọn giai đoạn trước khi lưu; hệ thống không chấp nhận giá trị chưa xác định.`)
      else if (!['ON_GOING', 'COLD', 'DEFENSE'].includes(item.stage)) issues.push(`Thành phần ${row} có giai đoạn chưa được hệ thống hiện tại hỗ trợ. Hãy kiểm tra lại với bộ môn trước khi lưu.`)
      if (item.scope === 'COMMON' ? item.majorId !== null : item.majorId === null || !majorIds.has(item.majorId)) issues.push(`Thành phần ${row} có phạm vi hoặc chuyên ngành không phù hợp với đồ án.`)
      const minEval = isPol03 ? 0 : 1
      if (item.requiredEvaluators < minEval || item.requiredEvaluators > 20 || !Number.isInteger(item.requiredEvaluators)) issues.push(`Thành phần ${row} cần ${minEval}–20 người chấm.`)
      if (item.projectWeightPercent < 0 || item.projectWeightPercent > 100 || item.studentWeightPercent < 0 || item.studentWeightPercent > 100 || !validNumber(item.projectWeightPercent, 4) || !validNumber(item.studentWeightPercent, 4) || (item.projectWeightPercent + item.studentWeightPercent === 0 && item.stage !== 'COLD')) issues.push(`Thành phần ${row} có trọng số không hợp lệ.`)
      if (item.scope === 'INDIVIDUAL' && item.projectWeightPercent !== 0) issues.push(`Thành phần ${row}: Thành phần theo cá nhân không được đóng góp vào điểm đồ án.`)
    })
    if (projectWeight !== 100) issues.push('Tổng trọng số điểm đồ án phải đúng 100%.')
    studentWeights.filter(item => item.total !== 100).forEach(item => issues.push(`Tổng trọng số điểm sinh viên của ngành ${item.major.majorCode} phải đúng 100%.`))
    if ((creating || policyDirty) && policyMode === 'OFFICIAL' && !approvalReference.trim()) issues.push('Phương án Chính thức bắt buộc nhập Số quyết định phê duyệt.')
    return issues
  }

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage || (!creating && selected?.status !== 'DRAFT')) return
    if (busy || conflicted || loading || !project || threshold === '') { if (threshold === '') setError('Nhập ngưỡng đạt từ cấu hình đã được duyệt.'); return }
    const issues = validate()
    if (issues.length) { setError(issues.join(' ')); return }
    const includePolicy = policyDirty || (creating && (policyMode === 'OFFICIAL' || formula !== 'COMPONENT_WEIGHTS'))
    const input: schemesApi.SaveEvaluationSchemeInput = {
      projectId, projectPeriodId: periodId, name: name.trim(), passThreshold: threshold,
      components: components.map(({ key: _key, ...item }) => ({
        ...item,
        name: item.name.trim(),
        rubricId: isPol03ProcessComponent(item) && (!item.rubricId || item.rubricId <= 0) ? null : item.rubricId,
      })),
      ...(includePolicy ? { policy: buildPolicyPayload() } : {}),
      ...(selected ? { concurrencyToken: selected.concurrencyToken } : {}),
    }
    void run(() => selected ? schemesApi.updateEvaluationScheme(selected.id, input) : schemesApi.createEvaluationScheme(input), selected ? 'Đã lưu thay đổi cho phương án đánh giá bản nháp.' : 'Đã tạo phương án đánh giá bản nháp.', true)
  }

  const run = async (operation: () => Promise<EvaluationScheme | void>, success: string, selectResult = false) => {
    if (!mounted.current || !authority.current.allowed || authority.current.projectId !== projectId || authority.current.session !== session || authority.current.data !== capabilities.data || mutationLock.current || conflicted || loading || !project) return
    mutationLock.current = true
    setBusy(true); setError(null); setNotice(null)
    try {
      const result = await operation()
      if (!mounted.current || authority.current.session !== session) return
      capabilities.retry()
      const freshItems = await load()
      if (!mounted.current || authority.current.session !== session) return
      if (result && selectResult) {
        setSelected(result); setCreating(false); setName(result.name); setPeriodId(result.projectPeriodId)
        setThreshold(result.passThreshold); setComponents(asDraft(result)); syncPolicyFromScheme(result); setConflict(null)
      }
      else if (selected) {
        const fresh = freshItems?.find(item => item.id === selected.id)
        if (fresh) { setSelected(fresh); setName(fresh.name); setPeriodId(fresh.projectPeriodId); setThreshold(fresh.passThreshold); setComponents(asDraft(fresh)); syncPolicyFromScheme(fresh) }
        else if (freshItems) { setSelected(null); setCreating(false) }
      }
      setNotice(success)
    } catch (reason) {
      if (!mounted.current || authority.current.session !== session) return
      capabilities.retry()
      if (reason instanceof HttpError && reason.status === 409) {
        setConflict({ schemeId: selected?.id ?? null, latest: null, loaded: false, draft: { name, periodId, threshold, components } })
        const freshItems = await load()
        if (!mounted.current || authority.current.session !== session || !freshItems) return
      }
      setError(errorMessage(reason, 'Không thể hoàn tất thao tác với phương án đánh giá.'))
    } finally { mutationLock.current = false; if (mounted.current) setBusy(false) }
  }

  const publish = async () => {
    if (!canManage || !selected || selected.status !== 'DRAFT' || await requestConfirmation({ title: 'Công bố phương án đánh giá?', description: 'Cấu hình và danh sách thành viên sẽ được khóa để chấm. Thao tác này không phê duyệt học thuật hay công bố điểm chính thức. Muốn chỉnh sửa sau đó, hãy tạo phiên bản mới.', confirmLabel: 'Công bố phương án' }) === null) return
    void run(() => schemesApi.publishEvaluationScheme(selected.id, selected.concurrencyToken), 'Đã công bố phương án đánh giá và chốt thông tin áp dụng.', true)
  }
  const version = () => {
    if (!canManage || !selected || selected.status === 'DRAFT') return
    void run(() => schemesApi.createEvaluationSchemeVersion(selected.id, selected.concurrencyToken), 'Đã tạo phiên bản nháp mới ở chế độ minh họa; không kế thừa phê duyệt và thời điểm khóa của phiên bản cũ.', true)
  }
  const remove = async () => {
    if (!canManage || !selected || selected.status !== 'DRAFT' || await requestConfirmation({ title: 'Xóa bản nháp?', description: 'Bản nháp này sẽ bị xóa và không thể khôi phục.', confirmLabel: 'Xóa bản nháp', danger: true }) === null) return
    await run(() => schemesApi.deleteEvaluationScheme(selected.id, selected.concurrencyToken), 'Đã xóa phương án đánh giá bản nháp.')
  }

  const applyPol01Preset = (mode: 'SINGLE' | 'INTERDISCIPLINARY') => {
    if (!editable || !project) return
    const pickRubric = (scope: EvaluationScope, stage: 'COLD' | 'DEFENSE', majorId?: number | null): number => {
      const exact = rubrics.find(r => r.evaluationScope === scope && r.evaluationStage === stage && (majorId ? r.majorId === majorId : true))
      if (exact) return exact.id
      if (majorId) {
        const byMajor = rubrics.find(r => r.majorId === majorId)
        // REM-07: Never fall back to another major's/department's rubric for MAJOR_SPECIFIC (prevents 409 scope mismatch).
        return byMajor?.id ?? 0
      }
      const byStage = rubrics.find(r => r.evaluationStage === stage && r.evaluationScope === scope)
        ?? rubrics.find(r => r.evaluationStage === stage)
      return byStage?.id ?? rubrics[0]?.id ?? 0
    }
    setThreshold(5)
    setPolicyMode('OFFICIAL')
    setFailingFloor(4)
    setPolicyDirty(true)
    if (!periodId) {
      const activePeriod = periods.find(p => p.status === 'ACTIVE')
      if (activePeriod) setPeriodId(activePeriod.id)
    }
    if (mode === 'SINGLE') {
      setFormula('POL_SINGLE_30_50_20')
      if (!name.trim()) setName('Phương án đánh giá chuẩn Đơn ngành (30/50/20)')
      const majorId = project.majors[0]?.majorId ?? null
      setComponents([
        { key: crypto.randomUUID(), name: 'Chấm nguội tài liệu (30%)', scope: 'COMMON', majorId: null, rubricId: pickRubric('COMMON', 'COLD'), projectWeightPercent: 37.5, studentWeightPercent: 30, requiredEvaluators: 2, stage: 'COLD', targetScope: 'PROJECT', isIntegration: false },
        { key: crypto.randomUUID(), name: 'Bảo vệ hội đồng (50%)', scope: 'COMMON', majorId: null, rubricId: pickRubric('COMMON', 'DEFENSE'), projectWeightPercent: 62.5, studentWeightPercent: 50, requiredEvaluators: 2, stage: 'DEFENSE', targetScope: 'PROJECT', isIntegration: false },
        { key: crypto.randomUUID(), name: 'Cá nhân Quá trình GVHD (G1–G3 20%)', scope: 'INDIVIDUAL', majorId, rubricId: null, projectWeightPercent: 0, studentWeightPercent: 20, requiredEvaluators: 0, stage: 'ON_GOING', targetScope: 'STUDENT', isIntegration: false },
      ])
      setNotice('Đã áp dụng mẫu chuẩn Đơn ngành CHÍNH THỨC: 30% Chấm trước bảo vệ + 50% Bảo vệ + 20% GVHD Cổng 1–3 (điểm liệt < 4.00). Hãy nhập Số quyết định phê duyệt và kiểm tra Bộ tiêu chí trước khi Lưu.')
    } else {
      setFormula('POL_INTER_40_40_20')
      if (!name.trim()) setName('Phương án đánh giá chuẩn Liên ngành (40/40/20)')
      const majors = project.majors
      const majorShare = majors.length > 0 ? Number((50 / majors.length).toFixed(4)) : 50
      const rows: DraftComponent[] = [
        { key: crypto.randomUUID(), name: 'Chung — Chấm nguội (30% của 40% = 12%, gồm tiêu chí tích hợp)', scope: 'COMMON', majorId: null, rubricId: pickRubric('COMMON', 'COLD'), projectWeightPercent: 15, studentWeightPercent: 12, requiredEvaluators: 2, stage: 'COLD', targetScope: 'PROJECT', isIntegration: true },
        { key: crypto.randomUUID(), name: 'Chung — Bảo vệ (70% của 40% = 28%, gồm tiêu chí tích hợp)', scope: 'COMMON', majorId: null, rubricId: pickRubric('COMMON', 'DEFENSE'), projectWeightPercent: 35, studentWeightPercent: 28, requiredEvaluators: 2, stage: 'DEFENSE', targetScope: 'PROJECT', isIntegration: true },
      ]
      majors.forEach((m, i) => {
        const projWeight = i === majors.length - 1 ? Number((50 - majorShare * (majors.length - 1)).toFixed(4)) : majorShare
        rows.push(
          { key: crypto.randomUUID(), name: `Chuyên ngành ${m.majorCode} (40%)`, scope: 'MAJOR_SPECIFIC', majorId: m.majorId, rubricId: pickRubric('MAJOR_SPECIFIC', 'DEFENSE', m.majorId), projectWeightPercent: projWeight, studentWeightPercent: 40, requiredEvaluators: 1, stage: 'DEFENSE', targetScope: 'MAJOR', isIntegration: false },
          { key: crypto.randomUUID(), name: `Cá nhân Quá trình GVHD — ${m.majorCode} (20%)`, scope: 'INDIVIDUAL', majorId: m.majorId, rubricId: null, projectWeightPercent: 0, studentWeightPercent: 20, requiredEvaluators: 0, stage: 'ON_GOING', targetScope: 'STUDENT', isIntegration: false },
        )
      })
      setComponents(rows)
      setNotice('Đã áp dụng mẫu chuẩn Liên ngành CHÍNH THỨC: 40% Chung (30% Chấm trước bảo vệ + 70% Bảo vệ, gồm tiêu chí tích hợp) + 40% Chuyên ngành riêng + 20% GVHD Cổng 1–3 (điểm liệt < 4.00). Hãy nhập Số quyết định phê duyệt và kiểm tra Bộ tiêu chí trước khi Lưu.')
    }
  }

  const groupedComponents = useMemo(() => {
    const groups = new Map<string, Array<{ item: DraftComponent; index: number }>>()
    components.forEach((item, index) => {
      const stageKey = item.stage || '__UNASSIGNED__'
      const bucket = groups.get(stageKey) ?? []
      bucket.push({ item, index })
      groups.set(stageKey, bucket)
    })
    return [...groups.entries()].map(([stageKey, entries]) => ({
      stageKey,
      stageLabel: stageKey === '__UNASSIGNED__' ? 'Chưa phân giai đoạn' : evaluationStageLabel(stageKey),
      entries,
    }))
  }, [components])

  const normalizedProjectStatus = (project?.status ?? capabilities.data?.projectStatus ?? '').toUpperCase()
  const isProjectFinalized = normalizedProjectStatus === 'COMPLETED' || normalizedProjectStatus === 'ARCHIVED'
  const editable = canManage && !conflicted && project !== null && (creating || selected?.status === 'DRAFT')
  return <WorkspacePage size="wide" className="space-y-5 evaluation-scheme-page academic-capability-page" title="Phương án đánh giá" eyebrow="Đánh giá đồ án" backTo={paths.admin ? '/admin/access' : '/department/portfolio'} backLabel={paths.admin ? 'Quản trị hệ thống' : 'Danh mục đồ án'} description={displayCanManage ? 'Thiết lập các thành phần, trọng số và ngưỡng đạt trước khi phân công người chấm.' : 'Theo dõi các thành phần, trọng số và ngưỡng đạt đã ghi nhận.'} action={<><ButtonLink to={paths.evaluators}>{capabilities.can('manage_evaluators') ? 'Phân công người chấm' : 'Xem phân công người chấm'}</ButtonLink>{isProjectFinalized && <ButtonLink to={paths.result} variant="primary" icon="verified">Xem kết quả đã công bố</ButtonLink>}{displayCanManage && <><Button variant="secondary" disabled={busy || loading || !project || !canManage} onClick={() => { setBulkOpen(true); setBulkError(null); setBulkResult(null); setBulkTrack((project?.majors?.length ?? 0) >= 2 ? 'IT_MKT' : 'IT_ONLY') }} icon="dynamic_feed">Áp dụng hàng loạt theo Lộ trình</Button><Button disabled={busy || loading || conflicted || !project || !canManage} onClick={startDraft} icon="add">Tạo bản nháp</Button></>}</>}>
    
    {confirmationDialog}
    {isProjectFinalized && !capabilities.loading && !capabilities.error ? (
      <section role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-success-border bg-status-success-bg p-4 text-sm text-status-success-text">
        <div className="flex items-center gap-2.5">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">verified</span>
          <span>
            <strong>Đồ án đã hoàn thành &amp; công bố kết quả:</strong> Phương án đánh giá được khóa bất biến ở chế độ chỉ xem để đối chiếu học vụ.
          </span>
        </div>
      </section>
    ) : (
      <ResourcePermissionNotice loading={capabilities.loading} error={capabilities.error} allowed={canManage} reason={capabilities.reasonLabel('manage_evaluation_scheme')} onRetry={capabilities.retry} />
    )}
    {conflict && <SchemeConflictReview conflict={conflict} periods={periods} rubrics={rubrics} project={project} busy={busy || loading} canManage={canManage} onReload={() => void load()} onUseServer={useServer} onKeepDraft={keepDraft} />}
    {error && <div ref={errorSummary} tabIndex={-1} role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{error} <button type="button" className="min-h-11 font-semibold underline" onClick={() => void load()}>Tải lại</button></div>}
    {notice && (
      <div role="status" className="flex items-center gap-2.5 rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-4 text-sm text-ink shadow-xs">
        <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">check_circle</span>
        <span>{notice}</span>
      </div>
    )}
    <p className="workspace-note p-4 text-sm">Bản nháp cần ngưỡng đạt và trọng số từ quy định đã được duyệt. Việc công bố kỹ thuật không thay cho phê duyệt học thuật; không dùng tỷ lệ minh họa của tài liệu làm quy định chính thức.</p>
    <div className="workspace-master-detail">
      <section className="rounded-xl border border-hairline bg-card p-4"><h2 className="font-semibold text-ink">Phiên bản của đồ án</h2>{loading ? <p role="status" className="mt-3 text-sm text-ink-muted">Đang tải phương án đánh giá…</p> : items.length === 0 ? <p className="mt-3 text-sm text-ink-muted">Chưa có phương án đánh giá. Bạn có thể tạo bản nháp khi gói bàn giao và đợt đánh giá đã sẵn sàng.</p> : <ul className="mt-3 space-y-2">{items.map(item => <li key={item.id}><button type="button" disabled={busy || loading} onClick={() => choose(item)} className={`min-h-11 w-full rounded-lg border p-3 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${selected?.id === item.id ? 'border-primary bg-primary/5' : 'border-hairline hover:bg-canvas'}`}><strong>{item.name}</strong><span className="mt-1 block text-xs text-ink-muted">v{item.version} · {displayLabel(item.status)} · {item.components.length} thành phần</span></button></li>)}</ul>}</section>
      <section className="rounded-xl border border-hairline bg-card p-5">{!creating && (!selected || selected.status !== 'DRAFT') ? <span className="mb-4 inline-block rounded-full border border-hairline bg-card px-3 py-1 text-xs font-semibold text-ink-soft">Chế độ xem</span> : <span className="mb-4 inline-block rounded-full border border-attention-border bg-attention-bg px-3 py-1 text-xs font-semibold text-ink">ĐANG CHỈNH SỬA</span>}{!creating && !selected ? <div className="workspace-empty-detail"><span className="material-symbols-outlined" aria-hidden="true">schema</span><h2>Thiết lập phương án đánh giá</h2><p>Chọn phiên bản để xem, hoặc tạo bản nháp với các thành phần và trọng số của đợt đánh giá.</p>{displayCanManage && <Button variant="secondary" disabled={busy || loading || conflicted || !project || !canManage} onClick={startDraft}>Tạo bản nháp</Button>}</div> : <form onSubmit={save} className="space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-ink">{creating ? 'Bản nháp phương án đánh giá mới' : `${selected?.name} · v${selected?.version}`}</h2>{selected && <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted"><StatusBadge status={selected.status} /> <span>{selected.policyVersionId ? `Áp dụng chính sách kỳ đánh giá (phiên bản ${selected.policyVersionId})` : 'Chưa chốt chính sách áp dụng'}</span></p>}{selected && (selected.status ?? '').toUpperCase() === 'PROPOSED' && <p role="note" className="mt-2 rounded-lg border border-status-warning-border bg-status-warning-bg p-2 text-xs text-status-warning-text">Phương án này mới là đề xuất, chưa được bộ môn phê duyệt. Khóa cấu hình để chấm không thay cho phê duyệt học thuật; hệ thống kiểm tra riêng điều kiện công bố điểm chính thức.</p>}</div>{selected && displayCanManage && <div className="flex flex-wrap gap-2">{selected.status === 'DRAFT' && <><Button disabled={busy || conflicted || !project || !canManage} onClick={publish} icon="lock">Công bố phương án</Button><Button variant="danger" disabled={busy || conflicted || !project || !canManage} onClick={remove} icon="delete">Xóa bản nháp</Button></>}{selected.status !== 'DRAFT' && <Button variant="secondary" disabled={busy || conflicted || !project || !canManage} onClick={version} icon="content_copy">Tạo phiên bản</Button>}</div>}</div>
        {selected && <EvaluationSchemePolicySummary scheme={selected} />}
        {editable && project && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-hairline bg-canvas p-3 text-xs"><span className="font-semibold text-ink">Mẫu cơ cấu điểm chuẩn:</span><Button variant="secondary" size="sm" onClick={() => applyPol01Preset('SINGLE')}>Đơn ngành 30/50/20</Button>{project.majors.length >= 2 && <Button variant="secondary" size="sm" onClick={() => applyPol01Preset('INTERDISCIPLINARY')}>Liên ngành 40(30/70)/40/20</Button>}<span className="text-ink-muted">Điểm liệt thành phần &lt; 4.00 · GVHD G1–G3: 20/35/45%</span></div>}
        {editable && (
          <fieldset disabled={!editable || busy} className="rounded-xl border border-hairline bg-canvas/50 p-4 space-y-3">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-ink">Chính sách &amp; Phê duyệt Học vụ</legend>
            <div className="grid gap-3 md:grid-cols-3">
              <label className="text-sm font-medium text-ink-soft">
                Chế độ áp dụng
                <select
                  aria-label="Chế độ áp dụng phương án"
                  value={policyMode}
                  onChange={e => { setPolicyMode(e.target.value as 'DEMO' | 'OFFICIAL'); setPolicyDirty(true) }}
                  className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink"
                >
                  <option value="OFFICIAL">Chính thức (Công bố điểm)</option>
                  <option value="DEMO">Minh họa (Không công bố)</option>
                </select>
              </label>
              <label className="text-sm font-medium text-ink-soft">
                Công thức tính điểm
                <select
                  aria-label="Công thức tính điểm"
                  value={formula}
                  onChange={e => { setFormula(e.target.value as 'COMPONENT_WEIGHTS' | 'POL_SINGLE_30_50_20' | 'POL_INTER_40_40_20'); setPolicyDirty(true) }}
                  className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink"
                >
                  <option value="POL_SINGLE_30_50_20">Chuẩn Đơn ngành (30/50/20)</option>
                  <option value="POL_INTER_40_40_20">Chuẩn Liên ngành (40[30/70]/40/20)</option>
                  <option value="COMPONENT_WEIGHTS">Theo trọng số thành phần</option>
                </select>
              </label>
              <label className="text-sm font-medium text-ink-soft">
                Ngưỡng điểm liệt (&lt; X)
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.01"
                  value={failingFloor}
                  disabled={formula === 'COMPONENT_WEIGHTS'}
                  onChange={e => { setFailingFloor(Number(e.target.value)); setPolicyDirty(true) }}
                  className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas"
                />
              </label>
            </div>
            {policyMode === 'OFFICIAL' && (
              <label className="block text-sm font-medium text-ink-soft">
                Số quyết định phê duyệt (bắt buộc)
                <input
                  type="text"
                  value={approvalReference}
                  onChange={e => { setApprovalReference(e.target.value); setPolicyDirty(true) }}
                  placeholder="Ví dụ: QĐ-2026/ĐT-POL01"
                  className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink"
                />
              </label>
            )}
          </fieldset>
        )}
        <div className="grid gap-3 md:grid-cols-3"><label className="text-sm font-medium text-ink-soft">Tên phương án đánh giá<input value={name} disabled={!editable || busy} onChange={event => setName(event.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas" /></label><label className="text-sm font-medium text-ink-soft">Kỳ đánh giá<select value={periodId} disabled={!editable || busy} onChange={event => setPeriodId(Number(event.target.value))} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas"><option value={0}>Chọn đợt đánh giá</option>{periods.map(item => <option key={item.id} value={item.id}>{item.name} · {displayLabel(item.status)}</option>)}</select></label><label className="text-sm font-medium text-ink-soft">Ngưỡng đạt (0–10)<input type="number" min="0" max="10" step="0.01" value={threshold} disabled={!editable || busy} onChange={event => setThreshold(event.target.value === '' ? '' : Number(event.target.value))} required className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas" /></label></div>
        <div className="workspace-note py-4 text-sm text-ink-soft">
          <strong>Kiểm tra trước khi lưu:</strong>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge tone={projectWeight === 100 ? 'success' : 'danger'} label={`Điểm đồ án: ${formatPercent(projectWeight)} / 100%`} />
            {studentWeights.map(item => <StatusBadge key={item.major.majorId} tone={item.total === 100 ? 'success' : 'danger'} label={`Sinh viên ${item.major.majorCode}: ${formatPercent(item.total)} / 100%`} />)}
          </div>
          <p className="mt-2 text-xs text-ink-muted">Thành phần chung áp dụng cho cả đồ án. Thành phần theo ngành hoặc sinh viên chỉ áp dụng cho ngành tham gia; điểm cá nhân không đóng góp vào điểm đồ án.</p>
          <div aria-label="Tỷ trọng cấu hình theo giai đoạn" className="mt-3 border-t border-hairline pt-3">
            <p className="text-xs font-semibold text-ink">Tổng trọng số điểm sinh viên theo giai đoạn</p>
            <ul className="mt-2 space-y-2">{stageWeights.map(({ major, stages }) => <li key={major.majorId} className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-ink">{major.majorCode}</span>{stages.map(item => <StatusBadge key={item.stage || 'unknown'} label={`${evaluationStageLabel(item.stage)}: ${formatPercent(item.total)}`} />)}</li>)}</ul>
            <p className="mt-2 text-xs text-ink-muted">Chỉ để rà soát cấu hình; tỷ trọng áp dụng và kết quả do hệ thống kiểm tra.</p>
          </div>
        </div>
        <fieldset disabled={!editable || busy} className="space-y-4">
          <legend className="font-semibold text-ink">Các thành phần đánh giá ({components.length})</legend>
          {groupedComponents.map(group => (
            <details key={group.stageKey} open className="rounded-xl border border-hairline bg-canvas/40 p-3.5">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-semibold text-ink">
                <span>{group.stageLabel}</span>
                <span className="rounded-full border border-hairline bg-card px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
                  {group.entries.length} thành phần
                </span>
              </summary>
              <div className="mt-3 space-y-3">
                {group.entries.map(({ item, index }) => (
                  <div key={item.key} className="workspace-editor-row">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">Thành phần {index + 1}</h3>
                      {editable && components.length > 1 && <Button variant="danger" size="sm" onClick={() => setComponents(current => current.filter(row => row.key !== item.key))}>Xóa</Button>}
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <label className="text-sm">Tên<input value={item.name} onChange={event => updateComponent(item.key, { name: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-ink disabled:bg-canvas" /></label>
                      <label className="text-sm">Giai đoạn<select aria-label={`Giai đoạn thành phần ${index + 1}`} value={item.stage ?? ''} onChange={event => updateComponent(item.key, { stage: event.target.value || null })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas"><option value="">Chưa xác định</option>{item.stage && !(item.stage in evaluationStageLabels) && <option value={item.stage}>{item.stage}</option>}{(Object.keys(evaluationStageLabels) as Array<keyof typeof evaluationStageLabels>).map(stage => <option key={stage} value={stage}>{evaluationStageLabels[stage]}</option>)}</select></label>
                      {item.stage === 'ON_GOING' && <p className="text-xs text-status-warning-text md:col-span-2">Đánh giá quá trình không dùng cho điểm chính thức ở kỳ này (ngoại trừ thành phần 20% điểm quá trình GVHD).</p>}
                      <label className="text-sm">Phạm vi<select value={item.scope} onChange={event => changeScope(item.key, event.target.value as EvaluationScope)} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas">{(Object.keys(scopeLabel) as EvaluationScope[]).map(scope => <option key={scope} value={scope}>{scopeLabel[scope]}</option>)}</select></label>
                      <label className="text-sm">Đối tượng chấm<select value={item.targetScope ?? ''} onChange={event => updateComponent(item.key, { targetScope: (event.target.value || null) as 'PROJECT' | 'MAJOR' | 'STUDENT' | null })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas"><option value="">Mặc định theo phạm vi</option><option value="PROJECT">Toàn đồ án</option><option value="MAJOR">Theo chuyên ngành</option><option value="STUDENT">Từng sinh viên</option></select></label>
                      <label className="text-sm">Chuyên ngành<select value={item.majorId ?? ''} disabled={item.scope === 'COMMON'} onChange={event => updateComponent(item.key, { majorId: Number(event.target.value) || null })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas"><option value="">Không áp dụng</option>{project?.majors.map(major => <option key={major.majorId} value={major.majorId}>{major.majorCode} · {major.majorName}</option>)}</select></label>
                      <label className="text-sm">Bộ tiêu chí đã công bố<select value={item.rubricId ?? 0} onChange={event => { const val = Number(event.target.value); updateComponent(item.key, { rubricId: val > 0 ? val : (isPol03ProcessComponent(item) ? null : 0) }) }} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink disabled:bg-canvas"><option value={0}>{isPol03ProcessComponent(item) ? 'Không cần bộ tiêu chí (GVHD chấm G1–G3)' : 'Chọn bộ tiêu chí'}</option>{item.rubricId != null && item.rubricId > 0 && !rubrics.some(r => r.id === item.rubricId) && <option value={item.rubricId}>Bộ tiêu chí #{item.rubricId}</option>}{rubrics.map(rubric => <option key={rubric.id} value={rubric.id}>{rubric.code} · v{rubric.version}</option>)}</select></label>
                      <label className="text-sm">Trọng số điểm đồ án (%)<input type="number" min="0" max="100" step="0.0001" value={item.projectWeightPercent} disabled={item.scope === 'INDIVIDUAL'} onChange={event => updateComponent(item.key, { projectWeightPercent: Number(event.target.value) })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-ink disabled:bg-canvas" /></label>
                      <label className="text-sm">Trọng số điểm sinh viên (%)<input type="number" min="0" max="100" step="0.0001" value={item.studentWeightPercent} onChange={event => updateComponent(item.key, { studentWeightPercent: Number(event.target.value) })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-ink disabled:bg-canvas" /></label>
                      <label className="text-sm">Số người chấm<input type="number" min={isPol03ProcessComponent(item) ? 0 : 1} max="20" step="1" value={item.requiredEvaluators} onChange={event => updateComponent(item.key, { requiredEvaluators: Number(event.target.value) })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-ink disabled:bg-canvas" /></label>
                      <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={Boolean(item.isIntegration)} onChange={event => updateComponent(item.key, { isIntegration: event.target.checked })} />Bao gồm nhóm tiêu chí Sản phẩm Tích hợp liên ngành</label>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </fieldset>
        {displayCanManage && (creating || selected?.status === 'DRAFT') && <div className="flex flex-wrap gap-3"><Button variant="secondary" disabled={!editable || busy || loading} onClick={() => setComponents(current => [...current, component('COMMON')])} icon="add">Thêm thành phần</Button><Button type="submit" disabled={!editable || busy || loading}>{busy ? 'Đang lưu…' : 'Lưu bản nháp'}</Button>{creating && <Button variant="secondary" disabled={busy} onClick={() => setCreating(false)}>Hủy tạo mới</Button>}</div>}
      </form>}</section>
    </div>
    {bulkOpen && (
      <Modal open title="Áp dụng phương án đánh giá hàng loạt theo Lộ trình" busy={bulkBusy} onClose={() => setBulkOpen(false)}>
        <div className="space-y-4">
          <p className="text-xs text-ink-muted">
            Áp dụng cấu hình phương án hiện tại (hoặc nạp từ Khung kế hoạch học vụ đã công bố) cho toàn bộ đồ án cùng lộ trình đã khóa gói bàn giao cuối trong kỳ. Các đồ án đã có phương án công bố sẽ được bỏ qua an toàn.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-ink-soft">
              Kỳ đánh giá
              <select value={periodId} onChange={e => setPeriodId(Number(e.target.value))} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink">
                <option value={0}>Chọn kỳ đánh giá</option>
                {periods.map(p => <option key={p.id} value={p.id}>{p.name} · {displayLabel(p.status)}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-ink-soft">
              Lộ trình mục tiêu
              <select value={bulkTrack} onChange={e => setBulkTrack(e.target.value as 'IT_ONLY' | 'MKT_ONLY' | 'IT_MKT')} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink">
                <option value="IT_ONLY">Đơn ngành CNTT</option>
                <option value="MKT_ONLY">Đơn ngành Marketing</option>
                <option value="IT_MKT">Liên ngành CNTT × Marketing</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-soft">
            <input type="checkbox" checked={bulkUseBlueprint} onChange={e => setBulkUseBlueprint(e.target.checked)} />
            Nạp cấu hình mẫu từ Khung kế hoạch học vụ đã công bố của kỳ/lộ trình
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-soft">
            <input type="checkbox" checked={bulkAutoPublish} onChange={e => setBulkAutoPublish(e.target.checked)} />
            Tự động công bố ngay sau khi tạo
          </label>
          {bulkError && <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-3 text-xs text-status-error-text">{bulkError}</p>}
          {bulkResult && (
            <div className="rounded-lg border border-hairline bg-canvas p-3 text-xs space-y-2">
              <p className="font-semibold text-ink">
                Kết quả: Đã áp dụng {bulkResult.appliedCount} · Bỏ qua {bulkResult.skippedCount} · Lỗi {bulkResult.failedCount}
              </p>
              {bulkResult.outcomes.length > 0 && (
                <ul className="max-h-40 space-y-1 overflow-y-auto">
                  {bulkResult.outcomes.map(o => (
                    <li key={o.projectId} className="flex justify-between gap-2">
                      <span>{o.projectCode}</span>
                      <span>{BULK_OUTCOME_STATUS_LABELS[o.status] ?? displayLabel(o.status)}{o.reason ? ` (${o.reason})` : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 border-t border-hairline pt-3">
            <Button variant="secondary" disabled={bulkBusy} onClick={() => setBulkOpen(false)}>Đóng</Button>
            <Button disabled={bulkBusy || !periodId} onClick={() => void runBulkApply()}>{bulkBusy ? 'Đang áp dụng…' : 'Thực hiện áp dụng hàng loạt'}</Button>
          </div>
        </div>
      </Modal>
    )}
  </WorkspacePage>
}
