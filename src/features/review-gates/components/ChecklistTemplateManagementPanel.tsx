import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  createChecklistTemplate,
  createProjectChecklistFromTemplate,
  listChecklistTemplates,
  publishChecklistTemplate,
  type MasterChecklistItemDefinition,
  type MasterChecklistTemplateDto,
} from '../api/project-checklists-api'

interface ChecklistTemplateManagementPanelProps {
  semesterId?: number | null
  leadDepartmentId?: number | null
  projects?: Array<{ projectId: string; projectCode?: string; projectName?: string }>
}

const DEFAULT_ITEMS: MasterChecklistItemDefinition[] = [
  {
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
}: ChecklistTemplateManagementPanelProps) {
  const [templates, setTemplates] = useState<MasterChecklistTemplateDto[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [trackCode, setTrackCode] = useState<'IT_ONLY' | 'MKT_ONLY' | 'IT_MKT'>('IT_MKT')
  const [gatePrefix, setGatePrefix] = useState<'G1' | 'G2' | 'G3'>('G3')
  const [name, setName] = useState('Bảng kiểm Master G3')
  const [items, setItems] = useState<MasterChecklistItemDefinition[]>(DEFAULT_ITEMS)

  const [initProjectId, setInitProjectId] = useState<string>(projects[0]?.projectId ?? '')
  const [initGateCode, setInitGateCode] = useState<'G1' | 'G2' | 'G3'>('G3')
  const [initTemplateId, setInitTemplateId] = useState<string>('')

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

  const addItem = () => {
    setItems(prev => [
      ...prev,
      {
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

  const handleCreate = async () => {
    if (!semesterId || !leadDepartmentId) {
      setError('Cần chọn học kỳ và phạm vi Bộ môn chủ trì hợp lệ để tạo mẫu Bảng kiểm Master.')
      return
    }
    const validItems = items.filter(i => i.itemCode.trim() && i.coreQuestion.trim())
    if (validItems.length === 0) {
      setError('Cần ít nhất 1 tiêu chí có mã và câu hỏi kiểm tra.')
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
        name: name.trim() || `Bảng kiểm Master ${gatePrefix} (${trackCode})`,
        leadDepartmentId,
        items: validItems,
      })
      setNotice(`Đã tạo mẫu Bảng kiểm Master "${created.name}" (${created.code}) ở trạng thái DRAFT.`)
      await load()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tạo mẫu Bảng kiểm Master.'))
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
      setNotice(`Đã phát hành mẫu Bảng kiểm "${pub.name}" (${pub.code}). Dự án ACTIVE mới sẽ tự động khởi tạo từ mẫu này.`)
      await load()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể phát hành mẫu Bảng kiểm Master.'))
    } finally {
      setBusy(false)
    }
  }

  const handleInitForProject = async () => {
    const pid = Number(initProjectId)
    const tid = Number(initTemplateId || publishedTemplates[0]?.id)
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
              Mẫu ở trạng thái <strong>PUBLISHED</strong> sẽ tự động khởi tạo cho các đồ án khi chuyển sang <code>ACTIVE</code> theo đúng Học kỳ, Track và Cổng (G1/G2/G3).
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
                    <span className="rounded bg-canvas px-1.5 py-0.5 text-ink-soft">{tpl.trackCode}</span>
                    <span className={`rounded px-1.5 py-0.5 font-semibold ${tpl.status === 'PUBLISHED' ? 'bg-status-success-bg text-status-success-text' : 'bg-status-warning-bg text-status-warning-text'}`}>
                      {tpl.status} · v{tpl.version}
                    </span>
                  </div>
                  <p className="text-ink-muted">{tpl.items.length} tiêu chí đánh giá</p>
                </div>
                {tpl.status === 'DRAFT' && (
                  <Button size="sm" disabled={busy} onClick={() => void handlePublish(tpl.id)}>
                    Phát hành mẫu
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Manual initialization for existing ACTIVE projects */}
      {projects.length > 0 && publishedTemplates.length > 0 && (
        <section className="rounded-xl border border-hairline bg-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-ink">Khởi tạo Bảng kiểm (Lớp 2) cho đồ án đã ACTIVE</h3>
          <p className="text-xs text-ink-muted">
            Dùng khi mẫu Master được phát hành sau thời điểm đồ án đã kích hoạt.
          </p>
          <div className="grid gap-3 sm:grid-cols-4">
            <select
              aria-label="Chọn đồ án khởi tạo bảng kiểm"
              className="min-h-11 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
              value={initProjectId}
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
              value={initTemplateId || String(publishedTemplates[0]?.id ?? '')}
              onChange={e => setInitTemplateId(e.target.value)}
            >
              {publishedTemplates.map(t => (
                <option key={t.id} value={String(t.id)}>
                  {t.code} · {t.name} ({t.trackCode})
                </option>
              ))}
            </select>
            <Button disabled={busy} onClick={() => void handleInitForProject()}>
              Khởi tạo cho đồ án
            </Button>
          </div>
        </section>
      )}

      {/* Create New Master Template */}
      <section className="rounded-xl border border-hairline bg-card p-5 space-y-4">
        <h3 className="text-sm font-bold text-ink">Tạo mẫu Bảng kiểm Master mới</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-ink-soft">
            Cổng áp dụng
            <select
              value={gatePrefix}
              onChange={e => {
                const next = e.target.value as 'G1' | 'G2' | 'G3'
                setGatePrefix(next)
                setName(`Bảng kiểm Master ${next}`)
              }}
              className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-xs font-normal text-ink"
            >
              <option value="G1">G1 — Kiểm tra tiến độ 1</option>
              <option value="G2">G2 — Rà soát chuyên môn</option>
              <option value="G3">G3 — Tiền bảo vệ</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-ink-soft">
            Track áp dụng
            <select
              value={trackCode}
              onChange={e => setTrackCode(e.target.value as typeof trackCode)}
              className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-xs font-normal text-ink"
            >
              <option value="IT_ONLY">IT_ONLY</option>
              <option value="MKT_ONLY">MKT_ONLY</option>
              <option value="IT_MKT">IT_MKT (Liên ngành)</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-ink-soft">
            Tên mẫu Bảng kiểm
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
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
          {items.map((item, idx) => (
            <div key={idx} className="grid gap-2 rounded-lg border border-hairline bg-canvas p-3 sm:grid-cols-12">
              <input
                aria-label={`Mã tiêu chí ${idx + 1}`}
                className="sm:col-span-2 min-h-10 rounded border border-hairline bg-card px-2 text-xs font-mono text-ink"
                value={item.itemCode}
                onChange={e => setItems(prev => prev.map((r, i) => i === idx ? { ...r, itemCode: e.target.value } : r))}
              />
              <select
                aria-label={`Phạm vi ${idx + 1}`}
                className="sm:col-span-2 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
                value={item.trackScope}
                onChange={e => setItems(prev => prev.map((r, i) => i === idx ? { ...r, trackScope: e.target.value as MasterChecklistItemDefinition['trackScope'] } : r))}
              >
                <option value="COMMON">COMMON</option>
                <option value="IT">IT</option>
                <option value="MKT">MKT</option>
                <option value="INTEGRATION">INTEGRATION</option>
              </select>
              <select
                aria-label={`Mức độ ${idx + 1}`}
                className="sm:col-span-2 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
                value={item.priority}
                onChange={e => setItems(prev => prev.map((r, i) => i === idx ? { ...r, priority: e.target.value as MasterChecklistItemDefinition['priority'] } : r))}
              >
                <option value="Mandatory">Mandatory</option>
                <option value="Recommended">Recommended</option>
                <option value="Conditional">Conditional</option>
              </select>
              <input
                aria-label={`Câu hỏi kiểm tra ${idx + 1}`}
                placeholder="Câu hỏi / yêu cầu kiểm tra lõi…"
                className="sm:col-span-5 min-h-10 rounded border border-hairline bg-card px-2 text-xs text-ink"
                value={item.coreQuestion}
                onChange={e => setItems(prev => prev.map((r, i) => i === idx ? { ...r, coreQuestion: e.target.value } : r))}
              />
              <button
                type="button"
                aria-label={`Xóa tiêu chí ${idx + 1}`}
                onClick={() => setItems(prev => prev.filter((_, i) => i !== idx))}
                className="sm:col-span-1 min-h-10 rounded border border-status-error-border bg-card text-xs font-semibold text-status-error-text"
              >
                Xóa
              </button>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <Button disabled={busy} onClick={() => void handleCreate()}>
            {busy ? 'Đang lưu…' : 'Lưu mẫu Bảng kiểm Master (DRAFT)'}
          </Button>
        </div>
      </section>
    </div>
  )
}
