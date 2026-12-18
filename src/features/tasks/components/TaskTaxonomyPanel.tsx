import { useEffect, useState } from 'react'
import {
  createProjectLabel,
  deleteProjectLabel,
  HANDOFF_FLAG_OPTIONS,
  handoffFlagShortLabel,
  listProjectLabels,
  TASK_CATEGORY_GROUPS,
  TASK_SUB_STATUS_GROUPS,
  updateProjectLabel,
  updateTaskTaxonomy,
  type ProjectLabelDto,
} from '../../../services/api/project-labels.api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  cleanTaxonomyOptionLabel,
  safeLocalizeProjectLabel,
  safeLocalizeTaskCategory,
} from '../task-display-utils'
import type { TaskDto } from '../../../types/backend'
import { ProjectLabelPicker } from './ProjectLabelPicker'

interface SwatchDef {
  id: string
  label: string
  token: string
  fallbackChannels: readonly [number, number, number]
}

const LABEL_SWATCHES: readonly SwatchDef[] = [
  { id: 'primary', label: 'Xanh FPT', token: '--color-primary', fallbackChannels: [0, 102, 179] },
  { id: 'emerald', label: 'Xanh lá', token: '--color-academic-emerald', fallbackChannels: [11, 123, 82] },
  { id: 'violet', label: 'Tím', token: '--color-accent-violet', fallbackChannels: [100, 53, 168] },
  { id: 'amber', label: 'Hổ phách', token: '--color-academic-amber', fallbackChannels: [137, 84, 7] },
  { id: 'danger', label: 'Đỏ san hô', token: '--color-danger', fallbackChannels: [190, 38, 56] },
  { id: 'slate', label: 'Xám đá', token: '--color-ink-muted', fallbackChannels: [82, 97, 117] },
]

function channelsToHex(channels: readonly [number, number, number]): string {
  return String.fromCharCode(35) + channels.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()
}

function resolveSwatchHex(swatch: SwatchDef): string {
  if (typeof window !== 'undefined') {
    const computed = window.getComputedStyle(document.documentElement).getPropertyValue(swatch.token).trim()
    if (/^#[0-9a-fA-F]{6}$/.test(computed)) return computed.toUpperCase()
  }
  return channelsToHex(swatch.fallbackChannels)
}

function resolveCatalogLabelDisplay(label: Pick<ProjectLabelDto, 'slug' | 'name' | 'isSystem'>): string {
  const localized = safeLocalizeProjectLabel(label.slug)
  if (!label.name.trim()) return localized
  if (label.name.trim().toLowerCase() === label.slug.trim().toLowerCase()) {
    return localized !== label.slug ? localized : label.name
  }
  if (label.isSystem && localized !== label.slug) return localized
  return label.name
}

function TokenColorSwatchPicker({
  ariaLabel,
  value,
  onChange,
}: {
  ariaLabel: string
  value: string
  onChange: (nextHex: string) => void
}) {
  const normalized = value.trim().toUpperCase()
  return (
    <div className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-hairline bg-card px-2">
      <input
        type="text"
        aria-label={ariaLabel}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="sr-only"
      />
      <div className="inline-flex items-center gap-1.5" role="radiogroup" aria-label={`Bảng ${ariaLabel}`}>
        {LABEL_SWATCHES.map(swatch => {
          const hex = resolveSwatchHex(swatch)
          const selected = normalized === hex.toUpperCase()
          return (
            <button
              key={swatch.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`Chọn màu ${swatch.label}`}
              onClick={() => onChange(hex)}
              className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                selected ? 'border-ink ring-2 ring-primary/30' : 'border-card'
              }`}
              style={{ backgroundColor: `var(${swatch.token})` }}
            />
          )
        })}
      </div>
    </div>
  )
}

function toLabelSlug(rawName: string): string {
  return rawName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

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
  const [newLabelColor, setNewLabelColor] = useState(() => resolveSwatchHex(LABEL_SWATCHES[0]))
  const [editingLabelId, setEditingLabelId] = useState<number | null>(null)
  const [editLabelName, setEditLabelName] = useState('')
  const [editLabelColor, setEditLabelColor] = useState(() => resolveSwatchHex(LABEL_SWATCHES[0]))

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
      setNotice('Đã lưu phân loại và nhãn công việc.')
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
    if (!trimmed) {
      setError('Vui lòng nhập tên nhãn trước khi thêm.')
      return
    }
    const slug = toLabelSlug(trimmed)
    if (!slug) {
      setError('Tên nhãn không hợp lệ — cần chứa ít nhất một chữ cái hoặc chữ số để tạo mã định danh.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const created = await createProjectLabel(projectId, {
        slug,
        name: trimmed,
        colorHex: newLabelColor,
      })
      setCatalog(prev => [...prev.filter(x => x.id !== created.id), created])
      setSelectedLabels(prev => (prev.includes(created.slug) ? prev : [...prev, created.slug]))
      setNewLabelName('')
      setNotice(`Đã tạo nhãn "${created.name}". Nhấn "Lưu phân loại" để gắn vào công việc.`)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tạo nhãn mới.'))
    } finally {
      setBusy(false)
    }
  }

  const startEditLabel = (label: ProjectLabelDto) => {
    setError(null)
    setNotice(null)
    setEditingLabelId(label.id)
    setEditLabelName(label.name)
    setEditLabelColor(label.colorHex || resolveSwatchHex(LABEL_SWATCHES[0]))
  }

  const handleUpdateLabel = async (label: ProjectLabelDto) => {
    const trimmed = editLabelName.trim()
    if (!trimmed) {
      setError('Tên nhãn không được để trống.')
      return
    }
    const slug = toLabelSlug(trimmed)
    if (!slug) {
      setError('Tên nhãn không hợp lệ — cần chứa ít nhất một chữ cái hoặc chữ số để tạo mã định danh.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const updated = await updateProjectLabel(projectId, label.id, {
        slug,
        name: trimmed,
        colorHex: editLabelColor,
        description: label.description ?? null,
      })
      setCatalog(prev => prev.map(item => (item.id === label.id ? updated : item)))
      if (label.slug !== updated.slug) {
        setSelectedLabels(prev => prev.map(s => (s === label.slug ? updated.slug : s)))
      }
      setEditingLabelId(null)
      setNotice(`Đã cập nhật nhãn "${updated.name}".`)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể cập nhật nhãn dự án.'))
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteLabel = async (label: ProjectLabelDto) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await deleteProjectLabel(projectId, label.id)
      setCatalog(prev => prev.filter(item => item.id !== label.id))
      setSelectedLabels(prev => prev.filter(s => s !== label.slug))
      if (editingLabelId === label.id) setEditingLabelId(null)
      setNotice(`Đã xóa nhãn "${label.name}".`)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể xóa nhãn dự án.'))
    } finally {
      setBusy(false)
    }
  }

  const handoffShort = handoffFlagShortLabel(task.handoffFlag)
  const rawSubStatus = task.disciplineSubStatus
    ? (TASK_SUB_STATUS_GROUPS.flatMap(g => g.options).find(opt => opt.value === task.disciplineSubStatus)?.label ?? task.disciplineSubStatus)
    : 'Mặc định'
  const subStatusLabel = cleanTaxonomyOptionLabel(rawSubStatus) || 'Mặc định'
  const rawHandoffLabel = HANDOFF_FLAG_OPTIONS.find(opt => opt.value === (task.handoffFlag ?? 'NONE'))?.label
    ?? handoffShort
    ?? 'Không chờ bàn giao'
  const handoffFullLabel = cleanTaxonomyOptionLabel(rawHandoffLabel) || 'Không chờ bàn giao'

  return (
    <section className="ui-tactile-card p-4 space-y-3" aria-label="Phân loại và nhãn công việc">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">Phân loại &amp; Nhãn công việc</h3>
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
              <span className="font-semibold text-ink-soft">Nhóm hạng mục</span>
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
                    {g.options.map(opt => <option key={opt} value={opt}>{safeLocalizeTaskCategory(opt)}</option>)}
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
                    {g.options.map(opt => <option key={opt.value} value={opt.value}>{cleanTaxonomyOptionLabel(opt.label)}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className="font-semibold text-ink-soft">Cờ chuyển giao liên ngành</span>
              <select
                aria-label="Cờ chuyển giao liên ngành"
                value={handoffFlag}
                disabled={busy}
                onChange={e => setHandoffFlag(e.target.value)}
                className="mt-1 w-full min-h-9 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
              >
                {HANDOFF_FLAG_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{cleanTaxonomyOptionLabel(opt.label)}</option>)}
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink-soft">Nhãn dự án ({selectedLabels.length})</span>
              <div className="flex items-center gap-2">
                {canEditCatalog && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowCreateLabel(v => !v)}
                    className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-ink-soft hover:bg-canvas hover:text-primary"
                  >
                    {showCreateLabel ? 'Đóng quản lý nhãn' : 'Quản lý nhãn'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowPicker(v => !v)}
                  className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-primary hover:bg-primary-subtle"
                >
                  {showPicker ? 'Ẩn bộ chọn nhãn' : 'Chọn nhãn'}
                </button>
              </div>
            </div>
            {selectedLabels.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {selectedLabels.map(slug => {
                  const found = catalog.find(l => l.slug === slug)
                  const labelDisplay = found ? resolveCatalogLabelDisplay(found) : safeLocalizeProjectLabel(slug)
                  return (
                    <span
                      key={slug}
                      className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink"
                    >
                      {found && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: found.colorHex }} />}
                      <span>{labelDisplay}</span>
                      <button
                        type="button"
                        aria-label={`Bỏ nhãn ${labelDisplay}`}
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
              <div className="space-y-2.5 rounded-lg border border-hairline bg-canvas p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    aria-label="Tên nhãn mới"
                    value={newLabelName}
                    onChange={e => { setError(null); setNewLabelName(e.target.value) }}
                    placeholder="Ví dụ: Ưu tiên Chặng 2"
                    className="min-h-11 flex-1 rounded-md border border-hairline bg-card px-2.5 text-xs text-ink"
                  />
                  <TokenColorSwatchPicker
                    ariaLabel="Màu nhãn mới"
                    value={newLabelColor}
                    onChange={setNewLabelColor}
                  />
                  <button
                    type="button"
                    disabled={busy || !newLabelName.trim()}
                    onClick={() => void handleCreateLabel()}
                    className="ex-button ex-button-primary !min-h-11 !py-2 !px-3 !text-xs"
                  >
                    Thêm nhãn
                  </button>
                </div>

                {catalog.length > 0 && (
                  <ul className="divide-y divide-hairline border-t border-hairline pt-2 text-xs" aria-label="Danh sách nhãn dự án">
                    {catalog.map(label => (
                      <li key={label.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                        {editingLabelId === label.id ? (
                          <div className="flex flex-1 flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              aria-label={`Đổi tên nhãn ${label.name}`}
                              value={editLabelName}
                              onChange={e => { setError(null); setEditLabelName(e.target.value) }}
                              className="min-h-11 flex-1 rounded border border-hairline bg-card px-2 text-xs text-ink"
                            />
                            <TokenColorSwatchPicker
                              ariaLabel={`Đổi màu nhãn ${label.name}`}
                              value={editLabelColor}
                              onChange={setEditLabelColor}
                            />
                            <button
                              type="button"
                              disabled={busy || !editLabelName.trim()}
                              onClick={() => void handleUpdateLabel(label)}
                              className="min-h-11 rounded border border-primary bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
                            >
                              Lưu
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setEditingLabelId(null)}
                              className="min-h-11 rounded border border-hairline bg-card px-3 text-xs font-medium text-ink-soft hover:bg-canvas"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: label.colorHex }} />
                              <span>{resolveCatalogLabelDisplay(label)}</span>
                              {label.isSystem && (
                                <span className="rounded bg-card px-1.5 py-0.5 text-xs text-ink-muted">Hệ thống</span>
                              )}
                            </span>
                            {!label.isSystem && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`Sửa nhãn ${label.name}`}
                                  onClick={() => startEditLabel(label)}
                                  className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-primary hover:bg-primary-subtle disabled:opacity-50"
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`Xóa nhãn ${label.name}`}
                                  onClick={() => void handleDeleteLabel(label)}
                                  className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-status-error-text hover:bg-status-error-bg disabled:opacity-50"
                                >
                                  Xóa
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="ex-button ex-button-primary !min-h-11 !py-2 !px-3.5 !text-xs"
            >
              {busy ? 'Đang lưu…' : 'Lưu phân loại'}
            </button>
          </div>
        </div>
      ) : (
        <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-ink-muted">Nhóm hạng mục</dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {task.taskCategory ? safeLocalizeTaskCategory(task.taskCategory) : 'Chưa phân loại'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Trạng thái chuyên môn</dt>
            <dd className="mt-0.5 font-semibold text-ink">{subStatusLabel}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-ink-muted">Cờ chuyển giao liên ngành</dt>
            <dd className="mt-0.5 font-semibold text-ink">{handoffFullLabel}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-ink-muted">Nhãn dự án ({task.labels?.length ?? 0})</dt>
            <dd className="mt-1">
              {task.labels?.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {task.labels.map(slug => {
                    const found = catalog.find(l => l.slug === slug)
                    const labelDisplay = found ? resolveCatalogLabelDisplay(found) : safeLocalizeProjectLabel(slug)
                    return (
                      <span
                        key={slug}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--studio-border)] bg-[var(--studio-surface-soft)] px-2.5 py-0.5 text-xs font-medium text-ink"
                      >
                        {found && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: found.colorHex }} />}
                        <span>{labelDisplay}</span>
                      </span>
                    )
                  })}
                </div>
              ) : (
                <span className="font-medium text-ink-muted">Chưa gắn nhãn nào.</span>
              )}
            </dd>
          </div>
        </dl>
      )}
    </section>
  )
}
