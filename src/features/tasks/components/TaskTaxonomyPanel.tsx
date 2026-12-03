import { useEffect, useState } from 'react'
import {
  createProjectLabel,
  HANDOFF_FLAG_OPTIONS,
  handoffFlagShortLabel,
  listProjectLabels,
  TASK_CATEGORY_GROUPS,
  TASK_SUB_STATUS_GROUPS,
  updateTaskTaxonomy,
  type ProjectLabelDto,
} from '../../../services/api/project-labels.api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import type { TaskDto } from '../../../types/backend'
import { ProjectLabelPicker } from './ProjectLabelPicker'

export function TaskTaxonomyPanel({
  projectId,
  task,
  canEdit,
  canEditCatalog = false,
  onUpdated,
}: {
  projectId: number
  task: TaskDto
  canEdit: boolean
  canEditCatalog?: boolean
  onUpdated: () => void
}) {
  const [catalog, setCatalog] = useState<ProjectLabelDto[]>([])
  const [showPicker, setShowPicker] = useState(false)
  const [showCreateLabel, setShowCreateLabel] = useState(false)
  const [newLabelName, setNewLabelName] = useState('')
  const [newLabelColor, setNewLabelColor] = useState('#2563EB')

  const [taskCategory, setTaskCategory] = useState(task.taskCategory ?? '')
  const [disciplineSubStatus, setDisciplineSubStatus] = useState(task.disciplineSubStatus ?? '')
  const [handoffFlag, setHandoffFlag] = useState(task.handoffFlag ?? 'NONE')
  const [selectedLabels, setSelectedLabels] = useState<string[]>(task.labels ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setTaskCategory(task.taskCategory ?? '')
    setDisciplineSubStatus(task.disciplineSubStatus ?? '')
    setHandoffFlag(task.handoffFlag ?? 'NONE')
    setSelectedLabels(task.labels ?? [])
  }, [task.id, task.taskCategory, task.disciplineSubStatus, task.handoffFlag, task.labels])

  useEffect(() => {
    const controller = new AbortController()
    void listProjectLabels(projectId, controller.signal)
      .then(items => { if (!controller.signal.aborted && Array.isArray(items)) setCatalog(items) })
      .catch(() => { /* Optional label catalog */ })
    return () => controller.abort()
  }, [projectId])

  const toggleLabel = (slug: string) => {
    setSelectedLabels(prev => (prev.includes(slug) ? prev.filter(s => s !== slug) : [...prev, slug]))
  }

  const handleSave = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await updateTaskTaxonomy(task.id, {
        taskCategory: taskCategory || null,
        disciplineSubStatus: disciplineSubStatus || null,
        handoffFlag: handoffFlag || 'NONE',
        labels: selectedLabels,
        concurrencyToken: task.concurrencyToken ?? null,
      })
      setNotice('Đã lưu phân loại 5 trục & nhãn công việc.')
      setShowPicker(false)
      onUpdated()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể cập nhật phân loại công việc.'))
    } finally {
      setBusy(false)
    }
  }

  const handleCreateLabel = async () => {
    const trimmed = newLabelName.trim()
    if (!trimmed) return
    const slug = trimmed
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    if (!slug) return
    setBusy(true)
    setError(null)
    try {
      const created = await createProjectLabel(projectId, {
        slug,
        name: trimmed,
        colorHex: newLabelColor,
      })
      setCatalog(prev => [...prev.filter(x => x.id !== created.id), created])
      setSelectedLabels(prev => (prev.includes(created.slug) ? prev : [...prev, created.slug]))
      setNewLabelName('')
      setShowCreateLabel(false)
      setNotice(`Đã tạo nhãn "${created.name}". Nhấn "Lưu phân loại" để gắn vào công việc.`)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tạo nhãn mới.'))
    } finally {
      setBusy(false)
    }
  }

  const handoffShort = handoffFlagShortLabel(task.handoffFlag)

  return (
    <section className="rounded-lg border border-hairline bg-card p-4 space-y-3" aria-label="Phân loại 5 trục và nhãn công việc">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">Phân loại 5 trục &amp; Nhãn</h3>
        {handoffShort && (
          <span className="inline-flex items-center rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-bold text-status-warning-text">
            {handoffShort}
          </span>
        )}
      </div>

      {error && <p role="alert" className="rounded-md border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-text">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">{notice}</p>}

      {canEdit ? (
        <div className="space-y-3 text-xs">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className="font-semibold text-ink-soft">Nhóm hạng mục (Category)</span>
              <select
                aria-label="Nhóm hạng mục công việc"
                value={taskCategory}
                disabled={busy}
                onChange={e => setTaskCategory(e.target.value)}
                className="mt-1 w-full min-h-9 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
              >
                <option value="">— Chưa phân loại —</option>
                {TASK_CATEGORY_GROUPS.map(g => (
                  <optgroup key={g.group} label={g.group}>
                    {g.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-semibold text-ink-soft">Trạng thái chuyên môn</span>
              <select
                aria-label="Trạng thái chuyên môn"
                value={disciplineSubStatus}
                disabled={busy}
                onChange={e => setDisciplineSubStatus(e.target.value)}
                className="mt-1 w-full min-h-9 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
              >
                <option value="">— Mặc định —</option>
                {TASK_SUB_STATUS_GROUPS.map(g => (
                  <optgroup key={g.group} label={g.group}>
                    {g.options.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className="font-semibold text-ink-soft">Cờ chuyển giao liên ngành (Handoff SLA)</span>
              <select
                aria-label="Cờ chuyển giao liên ngành"
                value={handoffFlag}
                disabled={busy}
                onChange={e => setHandoffFlag(e.target.value)}
                className="mt-1 w-full min-h-9 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
              >
                {HANDOFF_FLAG_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink-soft">Nhãn dự án ({selectedLabels.length})</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowPicker(v => !v)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                {showPicker ? 'Ẩn bộ chọn nhãn' : 'Chọn nhãn'}
              </button>
            </div>
            {selectedLabels.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {selectedLabels.map(slug => {
                  const found = catalog.find(l => l.slug === slug)
                  return (
                    <span
                      key={slug}
                      className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink"
                    >
                      {found && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: found.colorHex }} />}
                      <span>{found?.name ?? slug}</span>
                      <button
                        type="button"
                        aria-label={`Bỏ nhãn ${found?.name ?? slug}`}
                        onClick={() => toggleLabel(slug)}
                        className="ml-0.5 text-ink-muted hover:text-status-error-text"
                      >
                        ×
                      </button>
                    </span>
                  )
                })}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Chưa gắn nhãn nào.</p>
            )}

            {showPicker && (
              <div className="pt-1">
                <ProjectLabelPicker
                  labels={catalog}
                  selectedSlugs={selectedLabels}
                  canEditCatalog={canEditCatalog}
                  onToggle={toggleLabel}
                  onEditCatalog={() => setShowCreateLabel(v => !v)}
                />
              </div>
            )}

            {showCreateLabel && canEditCatalog && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-hairline bg-canvas p-2.5">
                <input
                  type="text"
                  aria-label="Tên nhãn mới"
                  value={newLabelName}
                  onChange={e => setNewLabelName(e.target.value)}
                  placeholder="Ví dụ: hotfix-g2"
                  className="min-h-8 flex-1 rounded-md border border-hairline bg-card px-2 text-xs text-ink"
                />
                <input
                  type="color"
                  aria-label="Màu nhãn mới"
                  value={newLabelColor}
                  onChange={e => setNewLabelColor(e.target.value)}
                  className="h-8 w-10 cursor-pointer rounded border border-hairline bg-card"
                />
                <button
                  type="button"
                  disabled={busy || !newLabelName.trim()}
                  onClick={() => void handleCreateLabel()}
                  className="ex-button ex-button-primary !min-h-8 !py-1 !px-2.5 !text-xs"
                >
                  Thêm nhãn
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="ex-button ex-button-primary !min-h-9 !py-1.5 !px-3 !text-xs"
            >
              {busy ? 'Đang lưu…' : 'Lưu phân loại'}
            </button>
          </div>
        </div>
      ) : (
        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-ink-muted">Nhóm hạng mục</dt>
            <dd className="font-semibold text-ink">{task.taskCategory || 'Chưa phân loại'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Trạng thái chuyên môn</dt>
            <dd className="font-semibold text-ink">{task.disciplineSubStatus || 'Mặc định'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Cờ chuyển giao</dt>
            <dd className="font-semibold text-ink">{handoffShort || 'Không chờ bàn giao'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Nhãn</dt>
            <dd className="font-semibold text-ink">{task.labels?.length ? task.labels.join(', ') : 'Chưa gắn nhãn'}</dd>
          </div>
        </dl>
      )}
    </section>
  )
}
