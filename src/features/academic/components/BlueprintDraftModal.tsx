import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { listRubrics, type Rubric } from '../../evaluations/rubrics-api'
import { getMilestoneTemplates, type MilestoneTemplate } from '../../milestones/milestone-templates-api'
import { getReviewGateTemplates } from '../../review-gates/api/review-gates-api'
import type { ReviewGateTemplate } from '../../review-gates/types/review-gates.types'
import { httpGet } from '../../../services/http/http-client'
import type { PagedResult, ProjectPeriodDto } from '../../../types/backend'
import { getPeriodPolicyHistory, type PeriodPolicy } from '../api/period-policy-api'
import * as api from '../api/academic-blueprints-api'

interface DepartmentOption {
  id: number
  code: string
  name: string
}

interface BlueprintDraftModalProps {
  semesterId: number
  leadDepartmentId: number
  departments?: ReadonlyArray<DepartmentOption>
  editing?: api.AcademicBlueprintDto | null
  onClose: () => void
  onSaved: (saved: api.AcademicBlueprintDto) => void
}

const DEFAULT_GATES: api.BlueprintGateRule[] = [
  { code: 'G1', sequence: 1, title: 'Review Gate 1', objective: 'Khởi động & Kiến trúc / Kế hoạch', submissionOffsetWorkingDays: 10, reviewDurationWorkingDays: 3, revisionDurationWorkingDays: 5, weight: 20, blocksDefense: false, requiredDeliverables: ['Hồ sơ đặc tả & kế hoạch G1'] },
  { code: 'G2', sequence: 2, title: 'Review Gate 2', objective: 'MVP & Thử nghiệm giữa kỳ', submissionOffsetWorkingDays: 30, reviewDurationWorkingDays: 3, revisionDurationWorkingDays: 5, weight: 35, blocksDefense: false, requiredDeliverables: ['Báo cáo tiến độ & sản phẩm MVP G2'] },
  { code: 'G3', sequence: 3, title: 'Review Gate 3', objective: 'Tiền bảo vệ & Kiểm định chất lượng', submissionOffsetWorkingDays: 50, reviewDurationWorkingDays: 3, revisionDurationWorkingDays: 5, weight: 45, blocksDefense: true, requiredDeliverables: ['Hồ sơ hoàn thiện tiền bảo vệ G3'] },
]

const DEFAULT_SPRINTS: api.BlueprintSprintRule[] = [
  { originId: 'SP-1', name: 'Sprint 1 — Khởi tạo & Thiết kế', startOffsetWorkingDays: 0, durationWorkingDays: 10 },
  { originId: 'SP-2', name: 'Sprint 2 — Triển khai cốt lõi', startOffsetWorkingDays: 10, durationWorkingDays: 10 },
]

const STATUS_VI: Record<string, string> = {
  PUBLISHED: 'Đã công bố',
  DRAFT: 'Bản nháp',
  PROPOSED: 'Đề xuất',
  IN_REVIEW: 'Chờ duyệt',
  RETIRED: 'Ngừng hiệu lực',
}

function buildDefaultMilestone(firstGate?: api.BlueprintGateRule): api.BlueprintMilestoneRule {
  const gateCode = firstGate?.code || 'G1'
  const dueDays = firstGate?.submissionOffsetWorkingDays ?? 10
  return {
    originId: 'MS-G1',
    title: 'Hoàn thiện hồ sơ G1',
    description: 'Mốc chuẩn hóa từ Khung kế hoạch học vụ',
    startOffsetWorkingDays: 0,
    dueOffsetWorkingDays: dueDays,
    sortOrder: 1,
    coreTasks: [
      {
        originId: 'TASK-G1-CORE',
        title: 'Nộp gói minh chứng bắt buộc G1',
        description: 'Công việc lõi bắt buộc gắn với cổng kiểm duyệt, sinh viên không thể xóa.',
        priority: 'HIGH',
        isCoreGateTask: true,
        gateCode,
        dueOffsetWorkingDays: dueDays,
      },
    ],
  }
}

export function BlueprintDraftModal({
  semesterId,
  leadDepartmentId,
  departments = [],
  editing,
  onClose,
  onSaved,
}: BlueprintDraftModalProps) {
  const isEdit = Boolean(editing)
  const [trackCode, setTrackCode] = useState<api.AcademicTrackCode>(editing?.trackCode ?? 'IT_ONLY')
  const [code, setCode] = useState(editing?.code ?? `BP-IT-${semesterId}`)
  const [name, setName] = useState(editing?.name ?? '')
  const [participatingDepartmentId, setParticipatingDepartmentId] = useState<string>(
    editing?.participatingDepartmentId ? String(editing.participatingDepartmentId) : '',
  )
  const [periodPolicyVersionId, setPeriodPolicyVersionId] = useState<string>(editing?.periodPolicyVersionId ? String(editing.periodPolicyVersionId) : '')
  const [gateTemplateId, setGateTemplateId] = useState<string>(editing?.gateTemplateId ? String(editing.gateTemplateId) : '')
  const [milestoneTemplateId, setMilestoneTemplateId] = useState<string>(editing?.milestoneTemplateId ? String(editing.milestoneTemplateId) : '')
  const [rubricId, setRubricId] = useState<string>(editing?.rubricId ? String(editing.rubricId) : '')
  const [gates, setGates] = useState<api.BlueprintGateRule[]>(
    editing?.config.gateRules?.length ? editing.config.gateRules : DEFAULT_GATES,
  )
  const [gateDeliverablesRaw, setGateDeliverablesRaw] = useState<string[]>(() =>
    (editing?.config.gateRules?.length ? editing.config.gateRules : DEFAULT_GATES)
      .map(g => (g.requiredDeliverables ?? []).join(', ')),
  )
  const [sprints, setSprints] = useState<api.BlueprintSprintRule[]>(
    editing?.config.sprintRules?.length ? editing.config.sprintRules : DEFAULT_SPRINTS,
  )
  const initialMilestone = editing?.config.milestoneRules?.[0] ?? buildDefaultMilestone(editing?.config.gateRules?.[0] ?? DEFAULT_GATES[0])
  const initialCoreTask = initialMilestone.coreTasks?.[0] ?? buildDefaultMilestone(editing?.config.gateRules?.[0] ?? DEFAULT_GATES[0]).coreTasks![0]
  const [milestoneTitle, setMilestoneTitle] = useState(initialMilestone.title)
  const [coreTaskTitle, setCoreTaskTitle] = useState(initialCoreTask.title)
  const [coreTaskGateCode, setCoreTaskGateCode] = useState(initialCoreTask.gateCode || 'G1')

  const initialIntegrationDeliverables: api.BlueprintIntegrationDeliverableRule[] = editing?.config.integrationDeliverables?.length
    ? editing.config.integrationDeliverables
    : [{ code: 'INT-01', title: 'Sản phẩm tích hợp liên ngành IT × MKT', stages: ['G1', 'G2', 'G3', 'FINAL'] }]
  const [integrationDeliverables, setIntegrationDeliverables] = useState<api.BlueprintIntegrationDeliverableRule[]>(initialIntegrationDeliverables)
  const [intStagesRaw, setIntStagesRaw] = useState<string[]>(() =>
    initialIntegrationDeliverables.map(item => (item.stages ?? []).join(', ')),
  )

  const [gateTemplates, setGateTemplates] = useState<ReviewGateTemplate[]>([])
  const [rubrics, setRubrics] = useState<Rubric[]>([])
  const [milestoneTemplates, setMilestoneTemplates] = useState<MilestoneTemplate[]>([])
  const [policyVersions, setPolicyVersions] = useState<Array<PeriodPolicy & { periodName?: string }>>([])
  const [loadingLookups, setLoadingLookups] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const partnerDepartments = departments.filter(d => d.id !== leadDepartmentId)

  useEffect(() => {
    let active = true
    void Promise.all([
      getReviewGateTemplates().catch(() => [] as ReviewGateTemplate[]),
      listRubrics(1, undefined, 100).then(res => res.items ?? []).catch(() => [] as Rubric[]),
      getMilestoneTemplates().catch(() => [] as MilestoneTemplate[]),
      httpGet<PagedResult<ProjectPeriodDto>>(`/academic/project-periods?academicSemesterId=${semesterId}&page=1&pageSize=20`)
        .then(async res => {
          const all: Array<PeriodPolicy & { periodName?: string }> = []
          for (const p of res.items ?? []) {
            const hist = await getPeriodPolicyHistory(p.id).catch(() => [] as PeriodPolicy[])
            for (const pv of hist) all.push({ ...pv, periodName: p.name })
          }
          return all
        })
        .catch(() => [] as Array<PeriodPolicy & { periodName?: string }>),
    ]).then(([tplList, rubricList, msList, pvList]) => {
      if (!active) return
      setGateTemplates(tplList)
      setRubrics(rubricList)
      setMilestoneTemplates(msList)
      setPolicyVersions(pvList)
    }).finally(() => {
      if (active) setLoadingLookups(false)
    })
    return () => { active = false }
  }, [semesterId])

  const updateGate = (index: number, patch: Partial<api.BlueprintGateRule>) => {
    setGates(prev => prev.map((g, i) => (i === index ? { ...g, ...patch } : g)))
  }

  const updateSprint = (index: number, patch: Partial<api.BlueprintSprintRule>) => {
    setSprints(prev => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)))
  }

  const addSprint = () => {
    const last = sprints[sprints.length - 1]
    const nextStart = last ? last.startOffsetWorkingDays + last.durationWorkingDays : 0
    const nextNum = sprints.length + 1
    setSprints(prev => [
      ...prev,
      {
        originId: `SP-${nextNum}`,
        name: `Sprint ${nextNum}`,
        startOffsetWorkingDays: nextStart,
        durationWorkingDays: 10,
      },
    ])
  }

  const removeSprint = (index: number) => {
    setSprints(prev => prev.filter((_, i) => i !== index))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!name.trim()) {
      setError('Vui lòng nhập tên hiển thị cho Khung kế hoạch học vụ.')
      return
    }
    const partId = trackCode === 'IT_MKT' ? Number(participatingDepartmentId) : null
    if (trackCode === 'IT_MKT' && (!partId || !Number.isInteger(partId) || partId <= 0 || partId === leadDepartmentId)) {
      setError('Khung kế hoạch liên ngành IT × MKT bắt buộc chọn Khoa phối hợp khác Khoa chủ trì.')
      return
    }
    if (trackCode === 'IT_MKT') {
      const hasValidInt = integrationDeliverables.some(item => item.code.trim().toUpperCase().startsWith('INT-'))
      if (!hasValidInt) {
        setError('Khung kế hoạch liên ngành IT × MKT bắt buộc có ít nhất 1 đầu ra tích hợp với mã bắt đầu bằng "INT-" (ví dụ: INT-01).')
        return
      }
    }

    const normalizedGates = gates.map((g, idx) => {
      const rawText = gateDeliverablesRaw[idx]
      const parsedDeliverables = rawText !== undefined
        ? rawText.split(',').map(x => x.trim()).filter(Boolean)
        : (g.requiredDeliverables ?? []).map(x => x.trim()).filter(Boolean)
      return {
        ...g,
        code: g.code.trim().toUpperCase() || `G${idx + 1}`,
        sequence: idx + 1,
        title: g.title.trim() || `Review Gate ${idx + 1}`,
        objective: g.objective.trim() || `Mục tiêu cổng G${idx + 1}`,
        requiredDeliverables: parsedDeliverables,
      }
    })

    const targetGateForCore = normalizedGates.find(g => g.code === coreTaskGateCode) ?? normalizedGates[0]
    const gateChanged = (targetGateForCore?.code || 'G1') !== (initialCoreTask.gateCode || 'G1')
    const preservedExtraMilestones = (editing?.config.milestoneRules ?? []).slice(1)
    const primaryMilestone: api.BlueprintMilestoneRule = {
      originId: initialMilestone.originId || 'MS-G1',
      title: milestoneTitle.trim() || 'Hoàn thiện hồ sơ G1',
      description: initialMilestone.description || 'Mốc chuẩn hóa từ Khung kế hoạch học vụ',
      startOffsetWorkingDays: initialMilestone.startOffsetWorkingDays ?? 0,
      dueOffsetWorkingDays: isEdit && !gateChanged && initialMilestone.dueOffsetWorkingDays != null
        ? initialMilestone.dueOffsetWorkingDays
        : (targetGateForCore?.submissionOffsetWorkingDays ?? 10),
      sortOrder: initialMilestone.sortOrder ?? 1,
      coreTasks: [
        {
          originId: initialCoreTask.originId || 'TASK-G1-CORE',
          title: coreTaskTitle.trim() || 'Nộp gói minh chứng bắt buộc G1',
          description: initialCoreTask.description || 'Công việc lõi bắt buộc gắn với cổng kiểm duyệt, sinh viên không thể xóa.',
          priority: initialCoreTask.priority || 'HIGH',
          isCoreGateTask: true,
          gateCode: targetGateForCore?.code || 'G1',
          dueOffsetWorkingDays: isEdit && !gateChanged && initialCoreTask.dueOffsetWorkingDays != null
            ? initialCoreTask.dueOffsetWorkingDays
            : (targetGateForCore?.submissionOffsetWorkingDays ?? 10),
        },
        ...(initialMilestone.coreTasks?.slice(1) ?? []),
      ],
    }

    const normalizedSprints = sprints
      .filter(s => s.name.trim())
      .map((s, idx) => ({
        originId: s.originId?.trim() || `SP-${idx + 1}`,
        name: s.name.trim(),
        startOffsetWorkingDays: Math.max(0, Number(s.startOffsetWorkingDays) || 0),
        durationWorkingDays: Math.max(1, Number(s.durationWorkingDays) || 10),
      }))

    const config: api.AcademicBlueprintConfig = {
      gateRules: normalizedGates,
      sprintRules: normalizedSprints,
      milestoneRules: [primaryMilestone, ...preservedExtraMilestones],
      integrationDeliverables: trackCode === 'IT_MKT'
        ? integrationDeliverables
            .map((item, idx) => {
              const rawStages = intStagesRaw[idx]
              const parsedStages = rawStages !== undefined
                ? rawStages.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
                : (item.stages ?? []).map(s => s.trim().toUpperCase()).filter(Boolean)
              return {
                code: item.code.trim().toUpperCase() || `INT-0${idx + 1}`,
                title: item.title.trim() || 'Sản phẩm tích hợp liên ngành IT × MKT',
                stages: parsedStages,
              }
            })
            .filter(item => item.code && item.title)
        : (editing?.config.integrationDeliverables ?? []),
      evaluationSchemePreset: editing?.config.evaluationSchemePreset ?? null,
      evaluationSchemeTemplate: editing?.config.evaluationSchemeTemplate ?? null,
    }

    setBusy(true)
    try {
      const saved = editing
        ? await api.updateAcademicBlueprint(editing.id, {
            name: name.trim(),
            participatingDepartmentId: partId,
            config,
            concurrencyToken: editing.concurrencyToken,
            periodPolicyVersionId: periodPolicyVersionId ? Number(periodPolicyVersionId) : null,
            gateTemplateId: gateTemplateId ? Number(gateTemplateId) : null,
            milestoneTemplateId: milestoneTemplateId ? Number(milestoneTemplateId) : null,
            rubricId: rubricId ? Number(rubricId) : null,
          })
        : await api.createAcademicBlueprint({
            academicSemesterId: semesterId,
            trackCode,
            code: code.trim().toUpperCase(),
            name: name.trim(),
            leadDepartmentId,
            participatingDepartmentId: partId,
            config,
            periodPolicyVersionId: periodPolicyVersionId ? Number(periodPolicyVersionId) : null,
            gateTemplateId: gateTemplateId ? Number(gateTemplateId) : null,
            milestoneTemplateId: milestoneTemplateId ? Number(milestoneTemplateId) : null,
            rubricId: rubricId ? Number(rubricId) : null,
          })
      onSaved(saved)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể lưu bản nháp Khung kế hoạch học vụ.'))
    } finally {
      setBusy(false)
    }
  }

  const selectedMilestoneTemplate = milestoneTemplates.find(ms => String(ms.id) === milestoneTemplateId) ?? null
  const selectedPublishedMsVersion = selectedMilestoneTemplate
    ? [...selectedMilestoneTemplate.versions]
        .filter(v => v.status === 'PUBLISHED')
        .sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null
    : null

  return (
    <Modal
      open
      className="max-w-3xl"
      title={isEdit ? `Chỉnh sửa Khung kế hoạch ${editing?.code} v${editing?.version}` : 'Tạo bản nháp Khung kế hoạch học vụ'}
      description="Thiết lập khung lộ trình 4 tháng chuẩn hóa cho từng loại đồ án. Sau khi công bố, hệ thống sẽ gửi thông báo cho sinh viên và tự động sinh lịch kiểm tra, đợt Sprint và công việc lõi ngay khi đồ án bắt đầu chạy."
      busy={busy}
      onClose={onClose}
    >
      <form onSubmit={e => void handleSubmit(e)} className="space-y-4 text-sm">
        {error && (
          <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-text">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-medium text-ink">Đường chạy học vụ</span>
            <select
              value={trackCode}
              disabled={isEdit || busy}
              onChange={e => {
                const next = e.target.value as api.AcademicTrackCode
                setTrackCode(next)
                if (!isEdit) setCode(`BP-${next.replace('_', '')}-${semesterId}`)
              }}
              className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
            >
              <option value="IT_ONLY">Đơn ngành CNTT</option>
              <option value="MKT_ONLY">Đơn ngành Marketing</option>
              <option value="IT_MKT">Liên ngành CNTT × Marketing</option>
            </select>
            <span className="block text-xs text-ink-muted">
              Chọn <strong>Liên ngành IT × MKT</strong> sẽ yêu cầu Khoa phối hợp cùng ký duyệt và khai báo sản phẩm tích hợp <code>INT-*</code>.
            </span>
          </label>
          <label className="space-y-1">
            <span className="font-medium text-ink">Mã Blueprint</span>
            <input
              value={code}
              disabled={isEdit || busy}
              required
              maxLength={60}
              onChange={e => setCode(e.target.value)}
              className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 font-mono text-sm"
            />
            <span className="block text-xs text-ink-muted">
              Mã nhận diện khung trong học kỳ. Khi nhân bản sang v2 sẽ giữ nguyên mã này.
            </span>
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="font-medium text-ink">Tên hiển thị</span>
            <input
              value={name}
              disabled={busy}
              required
              maxLength={255}
              placeholder="VD: Khung kế hoạch đồ án liên ngành IT × MKT HK1"
              onChange={e => setName(e.target.value)}
              className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
            />
          </label>

          {trackCode === 'IT_MKT' && (
            <label className="space-y-1 sm:col-span-2">
              <span className="font-medium text-ink">Khoa phối hợp</span>
              {partnerDepartments.length > 0 ? (
                <select
                  value={participatingDepartmentId}
                  disabled={busy}
                  required
                  onChange={e => setParticipatingDepartmentId(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                >
                  <option value="">-- Chọn Khoa phối hợp --</option>
                  {partnerDepartments.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={1}
                  required
                  value={participatingDepartmentId}
                  disabled={busy}
                  placeholder="Nhập ID Khoa phối hợp"
                  onChange={e => setParticipatingDepartmentId(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                />
              )}
              <span className="block text-xs text-ink-muted">
                Khoa phối hợp sẽ nhận thông báo khi bạn bấm Trình duyệt và bắt buộc bấm <strong>Duyệt Khoa</strong> thì mới công bố được.
              </span>
            </label>
          )}

          <label className="space-y-1">
            <span className="font-medium text-ink">Mẫu cổng kiểm duyệt (Gate Template — tùy chọn)</span>
            {gateTemplates.length > 0 ? (
              <select
                aria-label="Chọn Mẫu cổng kiểm duyệt (Gate Template)"
                value={gateTemplateId}
                disabled={busy || loadingLookups}
                onChange={e => setGateTemplateId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              >
                <option value="">— Không liên kết (dùng danh mục gõ tay bên dưới) —</option>
                {gateTemplates.map(tpl => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.code} · {STATUS_VI[tpl.status] ?? tpl.status})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                value={gateTemplateId}
                disabled={busy}
                placeholder="Để trống hoặc nhập ID mẫu"
                onChange={e => setGateTemplateId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              />
            )}
            <span className="block text-xs text-ink-muted">
              Liên kết mẫu đã soạn sẵn để tự động tách ô nộp bài riêng cho từng sinh viên (<code>EACH_STUDENT</code>) và phân loại tài liệu chi tiết.
            </span>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-ink">Thang điểm chấm (Rubric — tùy chọn)</span>
            {rubrics.length > 0 ? (
              <select
                aria-label="Chọn Thang điểm chấm (Rubric)"
                value={rubricId}
                disabled={busy || loadingLookups}
                onChange={e => setRubricId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              >
                <option value="">— Chưa gắn thang điểm chuẩn —</option>
                {rubrics.map(rub => (
                  <option key={rub.id} value={rub.id}>
                    {rub.name} ({rub.code} v{rub.version} · {STATUS_VI[rub.status] ?? rub.status})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                value={rubricId}
                disabled={busy}
                placeholder="Để trống hoặc nhập ID Rubric"
                onChange={e => setRubricId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              />
            )}
            <span className="block text-xs text-ink-muted">
              Ghim bộ tiêu chí đánh giá chuẩn đi kèm học kỳ này để hội đồng và giảng viên dễ tra cứu đồng bộ.
            </span>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-ink">Phiên bản chính sách kỳ (tùy chọn)</span>
            {policyVersions.length > 0 ? (
              <select
                aria-label="Chọn phiên bản chính sách kỳ"
                value={periodPolicyVersionId}
                disabled={busy || loadingLookups}
                onChange={e => setPeriodPolicyVersionId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              >
                <option value="">— Không ghim phiên bản chính sách —</option>
                {policyVersions.map(pv => (
                  <option key={pv.id} value={pv.id}>
                    {pv.periodName ? `${pv.periodName} · ` : ''}Phiên bản v{pv.version} ({STATUS_VI[pv.status] ?? pv.status})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                value={periodPolicyVersionId}
                disabled={busy}
                placeholder="Để trống nếu không ghim phiên bản"
                onChange={e => setPeriodPolicyVersionId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              />
            )}
          </label>
          <label className="space-y-1">
            <span className="font-medium text-ink">Mẫu mốc tiến độ áp dụng (tùy chọn)</span>
            {milestoneTemplates.length > 0 ? (
              <select
                aria-label="Chọn mẫu mốc tiến độ"
                value={milestoneTemplateId}
                disabled={busy || loadingLookups}
                onChange={e => setMilestoneTemplateId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              >
                <option value="">— Theo mẫu của kỳ Thực hiện (nếu có) hoặc mốc mặc định bên dưới —</option>
                {milestoneTemplates.map(ms => (
                  <option key={ms.id} value={ms.id}>
                    {ms.name} ({ms.versions.length} phiên bản)
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                value={milestoneTemplateId}
                disabled={busy}
                placeholder="Để trống nếu dùng mẫu của kỳ Thực hiện hoặc mốc mặc định bên dưới"
                onChange={e => setMilestoneTemplateId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
              />
            )}
            {selectedMilestoneTemplate && (
              selectedPublishedMsVersion && selectedPublishedMsVersion.items.length > 0 ? (
                <div className="mt-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-xs text-emerald-900">
                  <div className="font-medium">
                    Sẽ sinh tự động {selectedPublishedMsVersion.items.length} mốc từ phiên bản v{selectedPublishedMsVersion.versionNumber} đã công bố:
                  </div>
                  <div className="mt-0.5 text-emerald-800">
                    {[...selectedPublishedMsVersion.items]
                      .sort((a, b) => a.sortOrder - b.sortOrder)
                      .map((it, idx) => `${idx + 1}. ${it.title}`)
                      .join(' · ')}
                  </div>
                </div>
              ) : (
                <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-xs text-amber-900">
                  Mẫu này chưa có phiên bản <strong>Đã công bố</strong> — hãy công bố ở mục Mẫu mốc tiến độ để tự động sinh mốc khi kích hoạt đồ án.
                </div>
              )
            )}
          </label>
        </div>

        <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
          <div>
            <div className="text-xs font-semibold text-ink">1. Quy tắc 3 mốc ngày làm việc cho các cổng kiểm duyệt (G1–G3)</div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Điền số <strong>ngày làm việc</strong> (tự động bỏ Thứ 7, Chủ nhật và ngày lễ theo Lịch làm việc của kỳ Thực thi). Ví dụ: <code>Nộp = 10</code>, <code>Chấm = 3</code>, <code>Sửa = 5</code> nghĩa là nộp bài sau 10 ngày làm việc kể từ đầu kỳ, phản biện chấm trong 3 ngày làm việc, và nhóm có thêm 5 ngày làm việc để sửa nếu cần.
            </p>
          </div>
          {gates.map((g, idx) => (
            <div key={g.code || idx} className="grid gap-2 rounded border border-hairline bg-card p-2.5 sm:grid-cols-6 text-xs">
              <label className="sm:col-span-2">
                <span className="text-ink-muted">Cổng ({g.code})</span>
                <input
                  value={g.title}
                  disabled={busy}
                  onChange={e => updateGate(idx, { title: e.target.value })}
                  className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
                />
              </label>
              <label>
                <span className="text-ink-muted">Nộp (ngày LV)</span>
                <input
                  type="number"
                  min={0}
                  value={g.submissionOffsetWorkingDays}
                  disabled={busy}
                  onChange={e => updateGate(idx, { submissionOffsetWorkingDays: Number(e.target.value) })}
                  className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
                />
              </label>
              <label>
                <span className="text-ink-muted">Chấm (ngày LV)</span>
                <input
                  type="number"
                  min={0}
                  value={g.reviewDurationWorkingDays}
                  disabled={busy}
                  onChange={e => updateGate(idx, { reviewDurationWorkingDays: Number(e.target.value) })}
                  className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
                />
              </label>
              <label>
                <span className="text-ink-muted">Sửa (ngày LV)</span>
                <input
                  type="number"
                  min={0}
                  value={g.revisionDurationWorkingDays}
                  disabled={busy}
                  onChange={e => updateGate(idx, { revisionDurationWorkingDays: Number(e.target.value) })}
                  className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
                />
              </label>
              <label className="sm:col-span-6">
                <span className="text-ink-muted">Danh mục tài liệu bắt buộc (phân tách bằng dấu phẩy — dùng khi không liên kết Mẫu Gate)</span>
                <input
                  value={gateDeliverablesRaw[idx] ?? (g.requiredDeliverables ?? []).join(', ')}
                  disabled={busy}
                  onChange={e => {
                    const nextVal = e.target.value
                    setGateDeliverablesRaw(prev => {
                      const next = [...prev]
                      next[idx] = nextVal
                      return next
                    })
                  }}
                  onBlur={() => {
                    const raw = gateDeliverablesRaw[idx] ?? ''
                    const parsed = raw.split(',').map(s => s.trim()).filter(Boolean)
                    updateGate(idx, { requiredDeliverables: parsed })
                    setGateDeliverablesRaw(prev => {
                      const next = [...prev]
                      next[idx] = parsed.join(', ')
                      return next
                    })
                  }}
                  className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
                />
              </label>
            </div>
          ))}
        </div>

        <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-ink">2. Đợt làm việc mẫu (Sprint) & Công việc lõi tự sinh khi đồ án bắt đầu</div>
              <p className="mt-0.5 text-xs text-ink-muted">
                Ngay khi đồ án kích hoạt, hệ thống sẽ tạo sẵn các đợt Sprint và công việc lõi dưới đây. <strong>Công việc lõi gắn cổng sẽ bị khóa không cho sinh viên xóa</strong>; còn các công việc nhóm tự tạo thêm vẫn tùy chỉnh bình thường.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={addSprint}
              className="rounded-md border border-hairline bg-card px-2.5 py-1 text-xs font-medium text-ink hover:bg-canvas"
            >
              + Thêm Sprint mẫu
            </button>
          </div>

          <div className="space-y-1.5">
            {sprints.map((sp, idx) => (
              <div key={`${sp.originId}-${idx}`} className="grid items-end gap-2 rounded border border-hairline bg-card p-2 sm:grid-cols-12 text-xs">
                <label className="sm:col-span-6">
                  <span className="text-ink-muted">Tên Sprint mẫu #{idx + 1}</span>
                  <input
                    value={sp.name}
                    disabled={busy}
                    onChange={e => updateSprint(idx, { name: e.target.value })}
                    className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
                  />
                </label>
                <label className="sm:col-span-2">
                  <span className="text-ink-muted">Bắt đầu (ngày LV)</span>
                  <input
                    type="number"
                    min={0}
                    value={sp.startOffsetWorkingDays}
                    disabled={busy}
                    onChange={e => updateSprint(idx, { startOffsetWorkingDays: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
                  />
                </label>
                <label className="sm:col-span-3">
                  <span className="text-ink-muted">Thời lượng (ngày LV)</span>
                  <input
                    type="number"
                    min={1}
                    value={sp.durationWorkingDays}
                    disabled={busy}
                    onChange={e => updateSprint(idx, { durationWorkingDays: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
                  />
                </label>
                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={busy || sprints.length <= 1}
                    onClick={() => removeSprint(idx)}
                    aria-label={`Xóa Sprint mẫu ${idx + 1}`}
                    className="min-h-10 rounded border border-status-error-border px-2.5 py-1 text-xs text-status-error-text hover:bg-status-error-bg disabled:opacity-40"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-2 rounded border border-hairline bg-card p-2.5 sm:grid-cols-12 text-xs">
            <label className="sm:col-span-4">
              <span className="text-ink-muted">Mốc tiến độ mẫu đầu kỳ</span>
              <input
                value={milestoneTitle}
                disabled={busy}
                onChange={e => setMilestoneTitle(e.target.value)}
                className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
              />
            </label>
            <label className="sm:col-span-5">
              <span className="text-ink-muted">Công việc lõi bắt buộc (khóa xóa)</span>
              <input
                value={coreTaskTitle}
                disabled={busy}
                onChange={e => setCoreTaskTitle(e.target.value)}
                className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
              />
            </label>
            <label className="sm:col-span-3">
              <span className="text-ink-muted">Gắn với cổng</span>
              <select
                value={coreTaskGateCode}
                disabled={busy}
                onChange={e => setCoreTaskGateCode(e.target.value)}
                className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1"
              >
                {gates.map(g => (
                  <option key={g.code} value={g.code}>{g.code}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {trackCode === 'IT_MKT' && (
          <div className="space-y-2.5 rounded-lg border border-primary/25 bg-primary-subtle/30 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="font-semibold text-ink">3. Đầu ra tích hợp liên ngành bắt buộc</span>
                <p className="text-xs text-ink-muted">
                  Bắt buộc có tối thiểu 1 sản phẩm chứng minh 2 ngành IT và Marketing thật sự phối hợp với nhau, phủ từ cổng G1–G3 đến cuối kỳ (FINAL).
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setIntegrationDeliverables(prev => [
                    ...prev,
                    { code: `INT-0${prev.length + 1}`, title: '', stages: ['G1', 'G2', 'G3', 'FINAL'] },
                  ])
                  setIntStagesRaw(prev => [...prev, 'G1, G2, G3, FINAL'])
                }}
                className="rounded border border-hairline bg-card px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-subtle"
              >
                + Thêm đầu ra INT
              </button>
            </div>
            {integrationDeliverables.map((item, idx) => (
              <div key={idx} className="grid gap-2 rounded border border-hairline bg-card p-2.5 sm:grid-cols-6">
                <label>
                  <span className="text-ink-muted">Mã INT-*</span>
                  <input
                    value={item.code}
                    disabled={busy}
                    required
                    onChange={e => setIntegrationDeliverables(prev => prev.map((row, i) => i === idx ? { ...row, code: e.target.value } : row))}
                    className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1.5 font-mono"
                  />
                </label>
                <label className="sm:col-span-3">
                  <span className="text-ink-muted">Tên đầu ra tích hợp</span>
                  <input
                    value={item.title}
                    disabled={busy}
                    required
                    placeholder="VD: Website bán hàng gắn tracking đo lường chiến dịch MKT"
                    onChange={e => setIntegrationDeliverables(prev => prev.map((row, i) => i === idx ? { ...row, title: e.target.value } : row))}
                    className="mt-0.5 w-full rounded border border-hairline bg-canvas px-2 py-1.5"
                  />
                </label>
                <label className="sm:col-span-2">
                  <span className="text-ink-muted">Giai đoạn (phân tách dấu phẩy)</span>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <input
                      value={intStagesRaw[idx] ?? (item.stages ?? []).join(', ')}
                      disabled={busy}
                      onChange={e => {
                        const nextVal = e.target.value
                        setIntStagesRaw(prev => {
                          const next = [...prev]
                          next[idx] = nextVal
                          return next
                        })
                      }}
                      onBlur={() => {
                        const raw = intStagesRaw[idx] ?? ''
                        const parsed = raw.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
                        setIntegrationDeliverables(prev => prev.map((row, i) => i === idx ? { ...row, stages: parsed } : row))
                        setIntStagesRaw(prev => {
                          const next = [...prev]
                          next[idx] = parsed.join(', ')
                          return next
                        })
                      }}
                      className="w-full rounded border border-hairline bg-canvas px-2 py-1.5 font-mono"
                    />
                    {integrationDeliverables.length > 1 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setIntegrationDeliverables(prev => prev.filter((_, i) => i !== idx))
                          setIntStagesRaw(prev => prev.filter((_, i) => i !== idx))
                        }}
                        className="rounded border border-status-error-border px-2 py-1.5 text-xs text-status-error-text hover:bg-status-error-bg"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </label>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-hairline pt-3">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Hủy</Button>
          <Button type="submit" disabled={busy}>{isEdit ? 'Lưu thay đổi' : 'Tạo bản nháp'}</Button>
        </div>
      </form>
    </Modal>
  )
}
