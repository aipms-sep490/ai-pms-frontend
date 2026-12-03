import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { displayLabel } from '../../../components/ui/display-label'
import { Modal } from '../../../components/ui/Modal'
import { ImpactDiffSheet } from '../../../components/ui/WorkspacePrimitives'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { AuthSessionContext } from '../../auth/context/auth-session-context'
import { getAcademicHierarchy } from '../../academic/api/academic-api'
import {
  createChecklistTemplate,
  createProjectChecklistFromTemplate,
  deleteChecklistTemplate,
  listChecklistTemplates,
  publishChecklistTemplate,
  updateChecklistTemplate,
  type MasterChecklistItemDefinition,
  type MasterChecklistTemplateDto,
} from '../api/project-checklists-api'

const TRACK_SCOPE_LABELS: Record<string, string> = {
  COMMON: 'Chung cả đồ án',
  IT: 'Chuyên ngành CNTT',
  MKT: 'Chuyên ngành Marketing',
  INTEGRATION: 'Tích hợp liên ngành',
}

export interface ChecklistMajorOption {
  id: number
  code?: string | null
  name: string
}

interface ChecklistTemplateManagementPanelProps {
  semesterId?: number | null
  leadDepartmentId?: number | null
  projects?: Array<{ projectId: string; projectCode?: string; projectName?: string }>
  availableMajors?: ChecklistMajorOption[]
}

interface EditableChecklistItem extends MasterChecklistItemDefinition {
  rowId: string
}

const DEFAULT_ITEMS: EditableChecklistItem[] = [
  {
    rowId: 'default-com-01',
    itemCode: 'COM-01',
    section: 'Tài liệu & Phạm vi',
    trackScope: 'COMMON',
    majorId: null,
    conditionTag: 'NONE',
    coreQuestion: 'Hồ sơ và tài liệu đặc tả đúng mẫu Khoa, nhất quán giữa báo cáo và sản phẩm.',
    priority: 'Mandatory',
    weight: 1,
  },
  {
    rowId: 'default-it-01',
    itemCode: 'IT-01',
    section: 'Kiến trúc & Chất lượng kỹ thuật',
    trackScope: 'IT',
    majorId: null,
    conditionTag: 'NONE',
    coreQuestion: 'Mã nguồn, kiểm thử tự động và triển khai thực tế đáp ứng yêu cầu cổng kiểm duyệt.',
    priority: 'Mandatory',
    weight: 1,
  },
  {
    rowId: 'default-opt-ai',
    itemCode: 'OPT-AI',
    section: 'Mở rộng AI / Phân tích nâng cao',
    trackScope: 'COMMON',
    majorId: null,
    conditionTag: 'HAS_AI',
    coreQuestion: 'Có đánh giá định lượng benchmark và cơ chế fallback an toàn (nếu đề tài dùng AI/ML).',
    priority: 'Conditional',
    weight: 1,
  },
]

export function ChecklistTemplateManagementPanel({
  semesterId,
  leadDepartmentId,
  projects = [],
  availableMajors,
}: ChecklistTemplateManagementPanelProps) {
  const auth = useContext(AuthSessionContext)
  const accessToken = auth?.session?.accessToken
  const [fetchedMajors, setFetchedMajors] = useState<ChecklistMajorOption[]>([])

  const [templates, setTemplates] = useState<MasterChecklistTemplateDto[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [trackCode, setTrackCode] = useState<'IT_ONLY' | 'MKT_ONLY' | 'IT_MKT'>('IT_MKT')
  const [gatePrefix, setGatePrefix] = useState<'G1' | 'G2' | 'G3'>('G3')
  const [name, setName] = useState('Bảng kiểm Master G3')
  const [nameEditedManually, setNameEditedManually] = useState(false)
  const [items, setItems] = useState<EditableChecklistItem[]>(DEFAULT_ITEMS)
  const rowCounter = useRef(DEFAULT_ITEMS.length)
  const [editingTemplate, setEditingTemplate] = useState<MasterChecklistTemplateDto | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<MasterChecklistTemplateDto | null>(null)
  const [publishTarget, setPublishTarget] = useState<MasterChecklistTemplateDto | null>(null)

  const [initProjectId, setInitProjectId] = useState<string>('')
  const [initGateCode, setInitGateCode] = useState<'G1' | 'G2' | 'G3'>('G3')
  const [initTemplateId, setInitTemplateId] = useState<string>('')

  const hasPassedMajors = Array.isArray(availableMajors) && availableMajors.length > 0
  useEffect(() => {
    if (hasPassedMajors || !accessToken) return
    const controller = new AbortController()
    void getAcademicHierarchy(accessToken, { search: '', includeInactive: false }, controller.signal)
      .then(hierarchy => {
        if (controller.signal.aborted || !Array.isArray(hierarchy)) return
        const byId = new Map<number, ChecklistMajorOption>()
        for (const org of hierarchy) {
          for (const dept of org.departments ?? []) {
            for (const m of dept.majors ?? []) {
              if (!byId.has(m.id)) {
                byId.set(m.id, { id: m.id, code: m.code, name: m.name })
              }
            }
          }
        }
        setFetchedMajors(Array.from(byId.values()))
      })
      .catch(() => { /* silent fallback */ })
    return () => controller.abort()
  }, [hasPassedMajors, accessToken])

  const resolvedMajors = useMemo(
    () => (hasPassedMajors ? availableMajors! : fetchedMajors),
    [hasPassedMajors, availableMajors, fetchedMajors],
  )

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listChecklistTemplates(semesterId ? { semesterId } : undefined)
      setTemplates(Array.isArray(list) ? list : [])
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tải danh sách mẫu Bảng kiểm Master.'))
    } finally {
      setLoading(false)
    }
  }, [semesterId])

  useEffect(() => {
    void load()
  }, [load])

  const publishedTemplates = templates.filter(t => t.status === 'PUBLISHED')
  const effectiveProjectId = (initProjectId && projects.some(p => String(p.projectId) === initProjectId))
    ? initProjectId
    : (projects[0] ? String(projects[0].projectId) : '')
  const effectiveTemplateId = (initTemplateId && publishedTemplates.some(t => String(t.id) === initTemplateId))
    ? initTemplateId
    : (publishedTemplates[0] ? String(publishedTemplates[0].id) : '')

  const addItem = () => {
    rowCounter.current += 1
    const seq = rowCounter.current
    setItems(prev => [
      ...prev,
      {
        rowId: `item-${seq}`,
        itemCode: `CHK-${String(prev.length + 1).padStart(2, '0')}`,
        section: 'Kiểm tra chuyên môn',
        trackScope: 'COMMON',
        majorId: null,
        conditionTag: 'NONE',
        coreQuestion: '',
        priority: 'Recommended',
        weight: 1,
      },
    ])
  }

  const updateItem = (rowId: string, updater: (row: EditableChecklistItem) => EditableChecklistItem) => {
    setItems(prev => prev.map(r => (r.rowId === rowId ? updater(r) : r)))
  }

  const startEdit = (tpl: MasterChecklistTemplateDto) => {
    const detectedGate = tpl.code.startsWith('G1') ? 'G1' : tpl.code.startsWith('G2') ? 'G2' : 'G3'
    setEditingTemplate(tpl)
    setGatePrefix(detectedGate)
    setTrackCode(tpl.trackCode)
    setName(tpl.name)
    setNameEditedManually(true)
    setItems(
      tpl.items.map((item) => {
        rowCounter.current += 1
        return {
          ...item,
          majorId: item.majorId ?? null,
          rowId: `edit-${tpl.id}-${rowCounter.current}`,
        }
      }),
    )
    setError(null)
    setNotice(null)
  }

  const cancelEdit = () => {
    setEditingTemplate(null)
    setGatePrefix('G3')
    setTrackCode('IT_MKT')
    setName('Bảng kiểm Master G3')
    setNameEditedManually(false)
    setItems(DEFAULT_ITEMS)
    setError(null)
  }

  const handleSave = async () => {
    const validItems: MasterChecklistItemDefinition[] = items
      .filter(i => i.itemCode.trim() && i.coreQuestion.trim())
      .map(({ rowId: _rowId, ...rest }) => ({
        ...rest,
        itemCode: rest.itemCode.trim(),
        section: rest.section.trim() || 'Kiểm tra chuyên môn',
        conditionTag: rest.conditionTag.trim() || 'NONE',
        coreQuestion: rest.coreQuestion.trim(),
        majorId: (rest.trackScope === 'IT' || rest.trackScope === 'MKT') ? (rest.majorId ?? null) : null,
        weight: Number.isFinite(rest.weight) && rest.weight > 0 ? rest.weight : 1,
      }))
    if (validItems.length === 0) {
      setError('Cần ít nhất 1 tiêu chí có mã và câu hỏi kiểm tra.')
      return
    }

    if (editingTemplate) {
      setBusy(true)
      setError(null)
      setNotice(null)
      try {
        const updated = await updateChecklistTemplate(editingTemplate.id, {
          name: name.trim() || editingTemplate.name,
          concurrencyToken: editingTemplate.concurrencyToken,
          items: validItems,
        })
        cancelEdit()
        setNotice(`Đã cập nhật mẫu Bảng kiểm Master "${updated.name}" (${updated.code}).`)
        await load()
      } catch (reason) {
        setError(humanizeHttpError(reason, 'Không thể cập nhật mẫu Bảng kiểm Master.'))
      } finally {
        setBusy(false)
      }
      return
    }

    if (!semesterId || !leadDepartmentId) {
      setError('Cần chọn học kỳ và phạm vi Bộ môn chủ trì hợp lệ để tạo mẫu Bảng kiểm Master.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const code = `${gatePrefix}_${trackCode}_V${Date.now().toString().slice(-4)}`
      const created = await createChecklistTemplate({
        academicSemesterId: semesterId,
        trackCode,
        code,
        name: name.trim() || `Bảng kiểm Master ${gatePrefix} (${displayLabel(trackCode)})`,
        leadDepartmentId,
        items: validItems,
      })
      setNotice(`Đã tạo mẫu Bảng kiểm Master "${created.name}" (${created.code}) ở trạng thái Bản nháp.`)
      await load()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tạo mẫu Bảng kiểm Master.'))
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await deleteChecklistTemplate(target.id)
      if (editingTemplate?.id === target.id) cancelEdit()
      setDeleteTarget(null)
      setNotice(`Đã xóa mẫu Bảng kiểm nháp "${target.name}" (${target.code}).`)
      await load()
    } catch (reason) {
      setDeleteTarget(null)
      setError(humanizeHttpError(reason, 'Không thể xóa mẫu Bảng kiểm Master.'))
    } finally {
      setBusy(false)
    }
  }

  const handlePublish = async (templateId: number) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const pub = await publishChecklistTemplate(templateId)
      if (editingTemplate?.id === templateId) cancelEdit()
      setPublishTarget(null)
      setNotice(`Đã phát hành mẫu Bảng kiểm "${pub.name}" (${pub.code}). Dự án đang hoạt động mới sẽ tự động khởi tạo từ mẫu này.`)
      await load()
    } catch (reason) {
      setPublishTarget(null)
      setError(humanizeHttpError(reason, 'Không thể phát hành mẫu Bảng kiểm Master.'))
    } finally {
      setBusy(false)
    }
  }

  const handleInitForProject = async () => {
    const pid = Number(effectiveProjectId)
    const tid = Number(effectiveTemplateId)
    if (!pid || !tid) {
      setError('Chọn đồ án và mẫu Bảng kiểm Master đã phát hành để khởi tạo.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const created = await createProjectChecklistFromTemplate(pid, initGateCode, tid)
      setNotice(`Đã khởi tạo Bảng kiểm cổng ${created.gateCode} (v${created.version}) cho đồ án #${pid}.`)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể khởi tạo Bảng kiểm cho đồ án.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div role="status" className="rounded-xl border border-status-success-border bg-status-success-bg px-4 py-3 text-xs font-semibold text-status-success-text">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg px-4 py-3 text-xs font-semibold text-status-error-text">
          {error}
        </div>
      )}

      {/* Existing Master Templates */}
      <section className="rounded-xl border border-hairline bg-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-bold text-ink">Danh mục Bảng kiểm Master (Lớp 1)</h2>
            <p className="text-xs text-ink-muted">
              Mẫu ở trạng thái <strong>Đã phát hành</strong> sẽ tự động khởi tạo cho các đồ án khi chuyển sang trạng thái <strong>Đang hoạt động</strong> theo đúng Học kỳ, Lộ trình và Cổng (G1/G2/G3).
            </p>
          </div>
          <Button size="sm" variant="secondary" icon="refresh" disabled={loading || busy} onClick={() => void load()}>
            Tải lại
          </Button>
        </div>

        {loading ? (
          <p className="text-xs text-ink-muted">Đang tải danh sách mẫu Bảng kiểm…</p>
        ) : templates.length === 0 ? (
          <p className="rounded-lg border border-hairline bg-canvas p-4 text-xs text-ink-muted">
            Chưa có mẫu Bảng kiểm Master nào. Tạo mẫu ở khung bên dưới rồi bấm Phát hành.
          </p>
        ) : (
          <div className="divide-y divide-hairline">
            {templates.map(tpl => (
              <div key={tpl.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-ink">{tpl.code}</span>
                    <span className="font-semibold text-ink">{tpl.name}</span>
                    <span className="rounded bg-canvas px-1.5 py-0.5 text-ink-soft">{displayLabel(tpl.trackCode)}</span>
                    <span className={`rounded px-1.5 py-0.5 font-semibold ${tpl.status === 'PUBLISHED' ? 'bg-status-success-bg text-status-success-text' : 'bg-status-warning-bg text-status-warning-text'}`}>
                      {tpl.status === 'PUBLISHED' ? 'Đã phát hành' : displayLabel(tpl.status)} · v{tpl.version}
                    </span>
                  </div>
                  <p className="text-ink-muted">{tpl.items.length} tiêu chí đánh giá</p>
                </div>
                {tpl.status === 'DRAFT' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => startEdit(tpl)}>
                      Sửa nháp
                    </Button>
                    <Button size="sm" variant="danger" disabled={busy} onClick={() => setDeleteTarget(tpl)}>
                      Xóa nháp
                    </Button>
                    <Button size="sm" disabled={busy} onClick={() => setPublishTarget(tpl)}>
                      Phát hành mẫu
                    </Button>
                  </div>
                ) : tpl.status === 'PUBLISHED' ? (
                  <span className="rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-1 text-xs font-semibold text-status-success-text">
                    Đã phát hành · Chỉ đọc
                  </span>
                ) : (
                  <span className="rounded-full border border-hairline bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-muted">
                    Đã lưu trữ · Chỉ đọc
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Manual initialization for existing ACTIVE projects */}
      {projects.length > 0 && publishedTemplates.length > 0 && (
        <section className="rounded-xl border border-hairline bg-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-ink">Khởi tạo Bảng kiểm (Lớp 2) cho đồ án đang hoạt động</h3>
          <p className="text-xs text-ink-muted">
            Dùng khi mẫu Master được phát hành sau thời điểm đồ án đã kích hoạt.
          </p>
          <div className="grid gap-3 sm:grid-cols-4">
            <select
              aria-label="Chọn đồ án khởi tạo bảng kiểm"
              className="min-h-11 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
              value={effectiveProjectId}
              onChange={e => setInitProjectId(e.target.value)}
            >
              {projects.map(p => (
                <option key={p.projectId} value={p.projectId}>
                  {p.projectCode ? `${p.projectCode} — ${p.projectName ?? ''}` : `Đồ án #${p.projectId}`}
                </option>
              ))}
            </select>
            <select
              aria-label="Chọn cổng kiểm duyệt"
              className="min-h-11 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
              value={initGateCode}
              onChange={e => setInitGateCode(e.target.value as 'G1' | 'G2' | 'G3')}
            >
              <option value="G1">Cổng G1</option>
              <option value="G2">Cổng G2</option>
              <option value="G3">Cổng G3</option>
            </select>
            <select
              aria-label="Chọn mẫu Master đã phát hành"
              className="min-h-11 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
              value={effectiveTemplateId}
              onChange={e => setInitTemplateId(e.target.value)}
            >
              {publishedTemplates.map(t => (
                <option key={t.id} value={String(t.id)}>
                  {t.code} · {t.name} ({displayLabel(t.trackCode)})
                </option>
              ))}
            </select>
            <Button disabled={busy} onClick={() => void handleInitForProject()}>
              Khởi tạo cho đồ án
            </Button>
          </div>
        </section>
      )}

      {/* Create / Edit Master Template */}
      <section className="rounded-xl border border-hairline bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">
            {editingTemplate
              ? `Chỉnh sửa mẫu Bảng kiểm nháp (${editingTemplate.code})`
              : 'Tạo mẫu Bảng kiểm Master mới'}
          </h3>
          {editingTemplate && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={cancelEdit}>
              Hủy chỉnh sửa
            </Button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-ink-soft">
            Cổng áp dụng
            <select
              value={gatePrefix}
              disabled={busy || Boolean(editingTemplate)}
              onChange={e => {
                const next = e.target.value as 'G1' | 'G2' | 'G3'
                setGatePrefix(next)
                if (!nameEditedManually || !name.trim()) {
                  setName(`Bảng kiểm Master ${next}`)
                }
              }}
              className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-xs font-normal text-ink disabled:opacity-60"
            >
              <option value="G1">G1 — Kiểm tra tiến độ 1</option>
              <option value="G2">G2 — Rà soát chuyên môn</option>
              <option value="G3">G3 — Tiền bảo vệ</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-ink-soft">
            Lộ trình áp dụng
            <select
              value={trackCode}
              disabled={busy || Boolean(editingTemplate)}
              onChange={e => setTrackCode(e.target.value as typeof trackCode)}
              className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-xs font-normal text-ink disabled:opacity-60"
            >
              <option value="IT_ONLY">Đơn ngành CNTT</option>
              <option value="MKT_ONLY">Đơn ngành Marketing</option>
              <option value="IT_MKT">Liên ngành CNTT × Marketing</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-ink-soft">
            Tên mẫu Bảng kiểm
            <input
              type="text"
              value={name}
              onChange={e => {
                setName(e.target.value)
                setNameEditedManually(e.target.value.trim().length > 0)
              }}
              className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-xs font-normal text-ink"
            />
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-soft">Danh sách tiêu chí ({items.length})</span>
            <Button size="sm" variant="secondary" icon="add" onClick={addItem}>
              Thêm tiêu chí
            </Button>
          </div>
          {items.map((item, idx) => {
            const supportsMajor = item.trackScope === 'IT' || item.trackScope === 'MKT'
            return (
              <div key={item.rowId} className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
                <div className="grid gap-2 sm:grid-cols-12">
                  <input
                    aria-label={`Mã tiêu chí ${idx + 1}`}
                    className="sm:col-span-2 min-h-10 rounded border border-hairline bg-card px-2 text-xs font-mono text-ink"
                    value={item.itemCode}
                    onChange={e => updateItem(item.rowId, r => ({ ...r, itemCode: e.target.value }))}
                  />
                  <select
                    aria-label={`Phạm vi ${idx + 1}`}
                    className="sm:col-span-2 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
                    value={item.trackScope}
                    onChange={e => {
                      const nextScope = e.target.value as MasterChecklistItemDefinition['trackScope']
                      const keepMajor = nextScope === 'IT' || nextScope === 'MKT'
                      updateItem(item.rowId, r => ({
                        ...r,
                        trackScope: nextScope,
                        majorId: keepMajor ? r.majorId : null,
                      }))
                    }}
                  >
                    <option value="COMMON">Chung cả đồ án</option>
                    <option value="IT">Chuyên ngành CNTT</option>
                    <option value="MKT">Chuyên ngành Marketing</option>
                    <option value="INTEGRATION">Tích hợp liên ngành</option>
                  </select>
                  <select
                    aria-label={`Mức độ ${idx + 1}`}
                    className="sm:col-span-2 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
                    value={item.priority}
                    onChange={e => updateItem(item.rowId, r => ({ ...r, priority: e.target.value as MasterChecklistItemDefinition['priority'] }))}
                  >
                    <option value="Mandatory">Bắt buộc</option>
                    <option value="Recommended">Khuyến nghị</option>
                    <option value="Conditional">Có điều kiện</option>
                  </select>
                  <input
                    aria-label={`Câu hỏi kiểm tra ${idx + 1}`}
                    placeholder="Câu hỏi / yêu cầu kiểm tra lõi…"
                    className="sm:col-span-5 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
                    value={item.coreQuestion}
                    onChange={e => updateItem(item.rowId, r => ({ ...r, coreQuestion: e.target.value }))}
                  />
                  <button
                    type="button"
                    aria-label={`Xóa tiêu chí ${idx + 1}`}
                    onClick={() => setItems(prev => prev.filter(r => r.rowId !== item.rowId))}
                    className="sm:col-span-1 min-h-11 rounded border border-status-error-border bg-card text-xs font-semibold text-status-error-text"
                  >
                    Xóa
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-12">
                  <input
                    aria-label={`Nhóm mục ${idx + 1}`}
                    placeholder="Phân mục…"
                    className="sm:col-span-4 min-h-9 rounded border border-hairline bg-card px-2 text-xs text-ink"
                    value={item.section}
                    onChange={e => updateItem(item.rowId, r => ({ ...r, section: e.target.value }))}
                  />
                  <input
                    aria-label={`Điều kiện áp dụng ${idx + 1}`}
                    placeholder="Thẻ điều kiện (VD: NONE, HAS_AI)"
                    className="sm:col-span-3 min-h-9 rounded border border-hairline bg-card px-2 text-xs font-mono text-ink"
                    value={item.conditionTag}
                    onChange={e => updateItem(item.rowId, r => ({ ...r, conditionTag: e.target.value }))}
                  />
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    aria-label={`Trọng số ${idx + 1}`}
                    placeholder="Trọng số"
                    className="sm:col-span-2 min-h-9 rounded border border-hairline bg-card px-2 text-xs text-ink"
                    value={Number.isFinite(item.weight) ? String(item.weight) : ''}
                    onChange={e => {
                      const parsed = Number(e.target.value)
                      updateItem(item.rowId, r => ({ ...r, weight: Number.isFinite(parsed) && parsed > 0 ? parsed : 1 }))
                    }}
                  />
                  {supportsMajor && (
                    <select
                      aria-label={`Ngành áp dụng ${idx + 1}`}
                      className="sm:col-span-3 min-h-9 rounded border border-hairline bg-card px-2 text-xs text-ink"
                      value={item.majorId != null ? String(item.majorId) : ''}
                      onChange={e => {
                        const raw = e.target.value
                        updateItem(item.rowId, r => ({ ...r, majorId: raw ? Number(raw) : null }))
                      }}
                    >
                      <option value="">Tất cả ngành ({TRACK_SCOPE_LABELS[item.trackScope] ?? item.trackScope})</option>
                      {resolvedMajors.map(m => (
                        <option key={m.id} value={String(m.id)}>
                          {m.code ? `${m.code} — ${m.name}` : m.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {editingTemplate && (
            <Button type="button" variant="secondary" disabled={busy} onClick={cancelEdit}>
              Hủy chỉnh sửa
            </Button>
          )}
          <Button disabled={busy} onClick={() => void handleSave()}>
            {busy
              ? 'Đang lưu…'
              : editingTemplate
                ? 'Cập nhật mẫu nháp'
                : 'Lưu mẫu Bảng kiểm Master (Bản nháp)'}
          </Button>
        </div>
      </section>

      {deleteTarget && (
        <Modal
          open
          title="Xác nhận xóa mẫu Bảng kiểm nháp?"
          description={`Bạn có chắc muốn xóa vĩnh viễn mẫu nháp "${deleteTarget.name}" (${deleteTarget.code})? Thao tác này không thể hoàn tác.`}
          busy={busy}
          onClose={() => setDeleteTarget(null)}
        >
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button type="button" variant="danger" disabled={busy} onClick={() => void handleConfirmDelete()}>
              {busy ? 'Đang xóa…' : 'Xác nhận xóa nháp'}
            </Button>
          </div>
        </Modal>
      )}

      <ImpactDiffSheet
        open={publishTarget !== null}
        title="Xác nhận phát hành mẫu Bảng kiểm Master?"
        summary="Sau khi phát hành, phiên bản mẫu bảng kiểm này sẽ trở thành bất biến (không thể chỉnh sửa hoặc xóa) và được dùng tự động cho các đồ án kích hoạt trong học kỳ."
        confirmLabel="Xác nhận phát hành mẫu"
        busy={busy}
        rows={publishTarget ? [
          { label: 'Mã & Tên mẫu', before: publishTarget.code, after: publishTarget.name, highlight: 'neutral' },
          { label: 'Trạng thái phiên bản', before: `Bản nháp · v${publishTarget.version}`, after: `Đã phát hành · v${publishTarget.version} (Bất biến)`, highlight: 'warning' },
          { label: 'Lộ trình áp dụng', before: 'Nháp nội bộ', after: displayLabel(publishTarget.trackCode), highlight: 'neutral' },
          { label: 'Số lượng tiêu chí', before: 'Chưa hiệu lực', after: `${publishTarget.items.length} tiêu chí đánh giá`, highlight: 'warning' },
        ] : []}
        onClose={() => setPublishTarget(null)}
        onConfirm={async () => {
          if (!publishTarget) return
          await handlePublish(publishTarget.id)
        }}
      />
    </div>
  )
}
