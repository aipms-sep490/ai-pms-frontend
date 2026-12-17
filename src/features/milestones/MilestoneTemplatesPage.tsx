import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { ConfigModeFrame } from '../../components/ui/ConfigModeFrame'
import { FilterToolbar, type ActiveFilterChip } from '../../components/ui/FilterToolbar'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { Modal } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { StatTileRow } from '../../components/ui/StatTileRow'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
import { useClientPagination } from '../../components/ui/useClientPagination'
import { WorkspaceEmptyState } from '../../components/ui/WorkspaceState'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { HttpError, httpGet } from '../../services/http/http-client'
import type { PagedResult, ProjectPeriodDto } from '../../types/backend'
import '../execution/execution.css'
import './milestones-studio.css'
import * as api from './milestone-templates-api'
import { env } from '../../app/config/env'
import { DepartmentAiDraftBar } from '../ai-suite/DepartmentAiDraftBar'
import { applyMilestoneTemplateAiSetup, type AssistantMilestoneTemplateSetupPlan } from '../ai/academic-ai-api'

const emptyItem: api.ItemDraft = { title: '', description: null, startOffsetDays: null, dueOffsetDays: null, sortOrder: 0 }

export function MilestoneTemplatesPage() {
  const [templates, setTemplates] = useState<api.MilestoneTemplate[]>([])
  const [periods, setPeriods] = useState<ProjectPeriodDto[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [versionId, setVersionId] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT'>('ALL')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState<{ id?: number; name: string; description: string } | null>(null)
  const [mode, setMode] = useState<'view' | 'edit'>('view')
  const formRef = useRef<HTMLFormElement>(null)
  const [itemEditor, setItemEditor] = useState<(api.ItemDraft & { id?: number }) | null>(null)
  const [aiDraftOpen, setAiDraftOpen] = useState(false)
  const [aiApplying, setAiApplying] = useState(false)
  const [aiError, setAiError] = useState('')
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [nextTemplates, nextPeriods] = await Promise.all([
        api.getMilestoneTemplates(),
        httpGet<PagedResult<ProjectPeriodDto>>('/academic/project-periods?page=1&pageSize=100')
          .then(result => result.items)
          .catch(() => [] as ProjectPeriodDto[]),
      ])
      setTemplates(nextTemplates)
      setPeriods(nextPeriods)
      setError('')
    } catch (reason) {
      setError(message(reason))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filteredTemplates = useMemo(() => {
    const query = search.trim().toLowerCase()
    return templates.filter(item => {
      if (query && !`${item.name} ${item.description ?? ''}`.toLowerCase().includes(query)) return false
      if (statusFilter === 'PUBLISHED' && !item.versions.some(v => v.status === 'PUBLISHED')) return false
      if (statusFilter === 'DRAFT' && !item.versions.some(v => v.status === 'DRAFT')) return false
      return true
    })
  }, [search, statusFilter, templates])

  const templatePagination = useClientPagination(filteredTemplates, 10)

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = []
    if (search.trim()) chips.push({ id: 'search', label: 'Từ khóa', value: search.trim() })
    if (statusFilter !== 'ALL') {
      chips.push({ id: 'status', label: 'Phiên bản', value: statusFilter === 'PUBLISHED' ? 'Có bản công bố' : 'Có bản nháp' })
    }
    return chips
  }, [search, statusFilter])

  const selected = templates.find(item => item.id === selectedId)
  const version = selected?.versions.find(item => item.id === versionId) ?? selected?.versions.at(-1)
  const writable = version?.status === 'DRAFT'
  const executionPeriods = useMemo(() => assignableExecutionPeriods(periods), [periods])
  const assignedExecutionPeriods = useMemo(
    () => (selected ? executionPeriods.filter(p => p.milestoneTemplateId === selected.id) : []),
    [executionPeriods, selected],
  )

  async function run(operation: () => Promise<unknown>, success: string) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await operation()
      await load()
      setNotice(success)
      setEditor(null)
      setMode('view')
      setItemEditor(null)
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusy(false)
    }
  }

  async function remove(title: string, operation: () => Promise<unknown>) {
    if (
      (await requestConfirmation({
        title: `Xóa ${title}?`,
        description: 'Thao tác chỉ được chấp nhận khi dữ liệu chưa được sử dụng hoặc khóa.',
        confirmLabel: 'Xóa',
        danger: true,
      })) !== null
    ) {
      await run(operation, 'Đã xóa dữ liệu.')
    }
  }

  function saveTemplate(event: FormEvent) {
    event.preventDefault()
    if (!editor?.name.trim()) return
    const body = { name: editor.name.trim(), description: editor.description.trim() || null }
    void run(
      () => (editor.id ? api.updateMilestoneTemplate(editor.id, body) : api.createMilestoneTemplate(body)),
      'Đã lưu mẫu mốc.',
    )
  }

  function saveItem(event: FormEvent) {
    event.preventDefault()
    if (!itemEditor?.title.trim() || !version || !writable) return
    const { id, ...body } = itemEditor
    void run(
      () => (id ? api.updateTemplateItem(id, body) : api.createTemplateItem(version.id, body)),
      'Đã lưu mốc trong mẫu.',
    )
  }

  const original = templates.find(item => item.id === editor?.id)
  const dirty = Boolean(editor && (editor.name !== (original?.name ?? '') || editor.description !== (original?.description ?? '')))
  const publishedTemplateCount = templates.filter(item => item.versions.some(v => v.status === 'PUBLISHED')).length
  const draftVersionCount = templates.reduce((sum, item) => sum + item.versions.filter(v => v.status === 'DRAFT').length, 0)

  return (
    <WorkspacePage
      size="wide"
      className="execution-page milestone-templates-page ms-studio"
      title="Mẫu mốc đồ án"
      eyebrow="Quản trị học vụ"
      description="Chuẩn bị bộ mốc dùng chung, quản lý phiên bản và áp dụng cho từng kỳ đồ án."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <IconActionButton bordered icon="refresh" label="Tải lại" disabled={busy || loading} onClick={() => void load()} />
          {env.academicAiAssistantEnabled && <Button variant="secondary" icon="auto_awesome" disabled={busy} onClick={() => { setAiError(''); setAiDraftOpen(true) }}>Soạn nháp bằng AI</Button>}
          <Button disabled={busy} icon="add" onClick={() => { setEditor({ name: '', description: '' }); setMode('edit') }}>Tạo mẫu</Button>
        </div>
      }
    >
      {confirmationDialog}
      {error && (
        <div role="alert" className="ex-notice ex-notice-error">
          {error}
          <button type="button" className="ex-text-button" onClick={() => void load()}>Tải lại</button>
        </div>
      )}
      {notice && <p role="status" className="ex-notice">{notice}</p>}

      <div className="mb-5">
        <StatTileRow
          tiles={[
            { icon: 'flag', label: 'Tổng mẫu mốc', value: loading ? null : templates.length, caption: 'Bộ mốc chuẩn đang quản lý', hero: true },
            { icon: 'verified', label: 'Có bản công bố', value: loading ? null : publishedTemplateCount, caption: 'Sẵn sàng áp dụng cho kỳ đồ án', tone: 'success' },
            { icon: 'edit_note', label: 'Phiên bản nháp', value: loading ? null : draftVersionCount, caption: 'Đang chỉnh sửa, chưa khóa', tone: draftVersionCount > 0 ? 'warning' : 'neutral' },
            { icon: 'calendar_month', label: 'Kỳ đồ án khả dụng', value: periods.length, caption: 'Có thể gắn bộ mốc chuẩn', tone: 'info' },
          ]}
        />
      </div>

      <div className="mb-4 rounded-xl border border-primary/25 bg-primary-subtle px-4 py-3 text-sm text-ink">
        <p>
          <strong>Lưu ý thứ tự ưu tiên:</strong> Nếu học kỳ đã công bố{' '}
          <Link to="/department/blueprints" className="font-semibold underline">
            Khung kế hoạch học kỳ
          </Link>
          , hệ thống sẽ ưu tiên tự động sinh mốc và công việc lõi từ Khung kế hoạch khi kích hoạt đồ án. Mẫu mốc tiến độ bên dưới được dùng làm bộ mẫu chuẩn dự phòng hoặc tham khảo khi chưa áp dụng Khung kế hoạch.
        </p>
      </div>

      <ConfigModeFrame
        mode={mode}
        dirty={dirty}
        busy={busy}
        onEdit={() => { setEditor({ name: '', description: '' }); setMode('edit') }}
        onCancel={() => { setEditor(null); setMode('view'); setNotice('Đã hủy các thay đổi.') }}
        onSave={() => formRef.current?.requestSubmit()}
        saveLabel="Lưu mẫu"
        saveDisabled={!editor?.name.trim()}
        navigationGuard
        blastRadius="Mẫu đã lưu có thể được dùng để tạo phiên bản mốc cho kỳ đồ án. Phiên bản đã công bố được giữ nguyên; muốn đổi mốc cần tạo phiên bản mới."
      >
        {editor ? (
          <form ref={formRef} className="ex-panel ex-form api-form" onSubmit={saveTemplate}>
            <h2>{editor.id ? 'Chỉnh sửa mẫu' : 'Mẫu mới'}</h2>
            <label>
              Tên mẫu
              <input
                required
                maxLength={200}
                value={editor.name}
                onChange={e => setEditor({ ...editor, name: e.target.value })}
              />
            </label>
            <label>
              Mô tả
              <textarea
                rows={3}
                value={editor.description}
                onChange={e => setEditor({ ...editor, description: e.target.value })}
              />
            </label>
          </form>
        ) : (
          <p className="ex-panel ex-padding ex-muted">
            Chọn một mẫu bên dưới để xem chi tiết phiên bản hoặc nhấn <strong>Tạo mẫu</strong> để khởi tạo bộ mốc mới. Các phiên bản đã công bố chỉ có thể xem và áp dụng.
          </p>
        )}
      </ConfigModeFrame>

      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        <section className="ex-panel flex flex-col lg:col-span-5">
          <div className="ex-panel-heading">
            <div>
              <h2>Các mẫu hiện có</h2>
              <p className="ex-muted">{templates.length} mẫu mốc dùng chung</p>
            </div>
          </div>

          <div className="border-b border-hairline px-5 py-3">
            <FilterToolbar
              embedded
              debounceMs={0}
              ariaLabel="Lọc danh sách mẫu mốc"
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder="Tìm theo tên hoặc mô tả mẫu…"
              searchLabel="Tìm kiếm mẫu mốc"
              activeTab={statusFilter}
              onTabChange={(v) => setStatusFilter(v as 'ALL' | 'PUBLISHED' | 'DRAFT')}
              tabsLabel="Lọc mẫu theo trạng thái phiên bản"
              tabs={[
                { value: 'ALL', label: 'Tất cả', count: templates.length },
                { value: 'PUBLISHED', label: 'Đã công bố' },
                { value: 'DRAFT', label: 'Bản nháp' },
              ]}
              activeChips={activeChips}
              onRemoveChip={(id) => {
                if (id === 'search') setSearch('')
                if (id === 'status') setStatusFilter('ALL')
              }}
              onClearAll={() => { setSearch(''); setStatusFilter('ALL') }}
              hasActiveFilters={activeChips.length > 0}
              pagination={templatePagination.showPagination ? { page: templatePagination.page, pages: templatePagination.pages, total: templatePagination.total, pageSize: templatePagination.pageSize, onPage: templatePagination.setPage } : undefined}
            />
          </div>

          {loading ? (
            <p role="status" className="ex-padding">Đang tải mẫu mốc…</p>
          ) : !filteredTemplates.length ? (
            <div className="ex-padding">
              <WorkspaceEmptyState
                title={templates.length ? 'Không tìm thấy mẫu phù hợp' : 'Chưa có mẫu. Tạo mẫu đầu tiên để bắt đầu.'}
                message={templates.length ? 'Thử thay đổi từ khóa hoặc bộ lọc trạng thái.' : 'Tạo bộ mốc chuẩn để áp dụng nhanh cho nhiều kỳ đồ án.'}
                action={
                  templates.length ? (
                    <Button variant="outline" onClick={() => { setSearch(''); setStatusFilter('ALL') }}>Xóa bộ lọc</Button>
                  ) : (
                    <Button icon="add" onClick={() => { setEditor({ name: '', description: '' }); setMode('edit') }}>Tạo mẫu</Button>
                  )
                }
              />
            </div>
          ) : (
            <>
              <ul className="flex-1">
                {templatePagination.paginatedItems.map(item => {
                  const latest = item.versions.at(-1)
                  const isSelected = selectedId === item.id
                  return (
                    <li
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4 last:border-b-0 transition-colors ${
                        isSelected ? 'bg-primary-subtle/40' : 'hover:bg-canvas'
                      }`}
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        aria-pressed={isSelected}
                        onClick={() => { setSelectedId(item.id); setVersionId(null); setItemEditor(null) }}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-primary">{item.name}</strong>
                          {latest && (
                            <StatusBadge
                              tone={latest.status === 'PUBLISHED' ? 'success' : 'warning'}
                              label={latest.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                            />
                          )}
                        </div>
                        <span className="mt-1 block ex-muted">
                          {item.description || 'Chưa có mô tả'} · {item.versions.length} phiên bản
                        </span>
                      </button>
                      <div className="ui-icon-group gap-1.5">
                        <IconActionButton
                          icon="edit"
                          label="Sửa"
                          className="min-w-9 min-h-9"
                          disabled={busy}
                          onClick={() => { setEditor({ id: item.id, name: item.name, description: item.description || '' }); setMode('edit') }}
                        />
                        <IconActionButton
                          icon="delete_outline"
                          label="Xóa"
                          tone="danger"
                          className="min-w-9 min-h-9"
                          disabled={busy}
                          onClick={() => void remove(`mẫu “${item.name}”`, () => api.deleteMilestoneTemplate(item.id))}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
              {templatePagination.showPagination && (
                <div className="border-t border-hairline px-5 py-3">
                  <Pagination
                    page={templatePagination.page}
                    pages={templatePagination.pages}
                    total={templatePagination.total}
                    pageSize={templatePagination.pageSize}
                    onPage={templatePagination.setPage}
                    onPageSizeChange={templatePagination.setPageSize}
                  />
                </div>
              )}
            </>
          )}
        </section>

        <section className="ex-panel flex flex-col lg:col-span-7">
          {selected ? (
            <>
              <div className="ex-panel-heading">
                <div>
                  <h2>{selected.name}</h2>
                  <p>Phiên bản đã công bố được giữ nguyên; tạo phiên bản mới khi cần thay đổi.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {version && version.items.length > 0 && (
                    <Button
                      variant="secondary"
                      icon="content_copy"
                      disabled={busy}
                      onClick={() => void run(
                        () => api.createTemplateVersion(selected.id, version.id).then(next => setVersionId(next.id)),
                        `Đã nhân bản phiên bản mới từ v${version.versionNumber} (giữ nguyên ${version.items.length} mốc).`,
                      )}
                    >
                      Nhân bản từ v{version.versionNumber}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void run(() => api.createTemplateVersion(selected.id).then(next => setVersionId(next.id)), 'Đã tạo phiên bản mới.')}
                  >
                    Tạo phiên bản
                  </Button>
                </div>
              </div>

              <div className="ex-padding ex-stack">
                {version ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas p-3.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2 text-sm font-medium text-ink-soft">
                          Phiên bản
                          <select
                            className="min-h-10 rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink"
                            value={version.id}
                            onChange={e => { setVersionId(Number(e.target.value)); setItemEditor(null) }}
                          >
                            {selected.versions.map(v => (
                              <option key={v.id} value={v.id}>
                                Phiên bản {v.versionNumber} · {v.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                              </option>
                            ))}
                          </select>
                        </label>
                        <StatusBadge
                          tone={version.status === 'PUBLISHED' ? 'success' : 'warning'}
                          label={version.status === 'PUBLISHED' ? 'Đã công bố (khóa)' : 'Bản nháp'}
                        />
                      </div>
                      {writable && (
                        <div className="flex flex-wrap gap-2">
                          <Button variant="secondary" icon="add" disabled={busy} onClick={() => setItemEditor({ ...emptyItem, sortOrder: version.items.length })}>
                            Thêm mốc
                          </Button>
                          <Button
                            disabled={busy || !version.items.length}
                            onClick={async () => {
                              if (
                                (await requestConfirmation({
                                  title: 'Công bố phiên bản mẫu?',
                                  description: 'Các mốc trong phiên bản này sẽ được khóa sau khi công bố.',
                                  confirmLabel: 'Công bố',
                                })) !== null
                              ) {
                                await run(() => api.publishTemplateVersion(version.id), 'Đã công bố phiên bản.')
                              }
                            }}
                          >
                            Công bố
                          </Button>
                        </div>
                      )}
                    </div>

                    {version.items.length === 0 ? (
                      <WorkspaceEmptyState
                        title="Phiên bản này chưa có mốc nào"
                        message={writable ? 'Thêm mốc đầu tiên trước khi công bố phiên bản.' : 'Phiên bản này không có mốc.'}
                        action={
                          writable ? (
                            <Button variant="secondary" icon="add" onClick={() => setItemEditor({ ...emptyItem, sortOrder: 0 })}>
                              Thêm mốc
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <ul>
                        {version.items.map(item => (
                          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline py-4 last:border-b-0">
                            <div className="min-w-0 flex-1">
                              <strong className="text-ink">{item.title}</strong>
                              {item.description && <p className="mt-1 ex-muted">{item.description}</p>}
                              <p className="mt-1 text-xs text-ink-muted">
                                Bắt đầu: {item.startOffsetDays ?? '—'} ngày · Hạn: {item.dueOffsetDays ?? '—'} ngày · Thứ tự: {item.sortOrder}
                              </p>
                            </div>
                            {writable && (
                              <div className="ui-icon-group gap-1.5">
                                <IconActionButton icon="edit" label="Sửa mốc" className="min-w-9 min-h-9" disabled={busy} onClick={() => setItemEditor(item)} />
                                <IconActionButton icon="delete_outline" label="Xóa mốc" tone="danger" className="min-w-9 min-h-9" disabled={busy} onClick={() => void remove(`mốc “${item.title}”`, () => api.deleteTemplateItem(item.id))} />
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    {version.status === 'PUBLISHED' && (
                      <form
                        className="grid gap-3 border-t border-hairline pt-4"
                        onSubmit={e => {
                          e.preventDefault()
                          const id = Number(new FormData(e.currentTarget).get('period'))
                          if (id > 0) void run(() => api.assignMilestoneTemplate(id, selected.id, version.id), 'Đã áp dụng mẫu cho kỳ Thực hiện. Mốc sẽ tự sinh cho từng nhóm khi đồ án được kích hoạt.')
                        }}
                      >
                        {assignedExecutionPeriods.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">
                            <span className="font-semibold">Đang áp dụng cho kỳ Thực hiện:</span>
                            {assignedExecutionPeriods.map(p => (
                              <span key={p.id} className="rounded-full border border-status-success-border bg-card px-2.5 py-0.5 font-medium text-status-success-text">
                                {p.semesterCode && !p.name.includes(p.semesterCode) ? `${p.semesterCode} · ${p.name}` : p.name}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex flex-wrap items-end gap-3">
                          <label className="grid min-w-[240px] flex-1 gap-2 text-sm font-medium text-ink-soft">
                            Áp dụng cho kỳ Thực hiện
                            <select name="period" required aria-label="Kỳ Thực hiện" className="min-h-10 rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink">
                              <option value="">Chọn kỳ Thực hiện</option>
                              {executionPeriods.map(p => (
                                <option key={p.id} value={p.id}>{periodOptionLabel(p, selected.id)}</option>
                              ))}
                            </select>
                          </label>
                          <Button type="submit" disabled={busy || !executionPeriods.length}>Áp dụng mẫu</Button>
                        </div>
                        <p className="text-xs text-ink-muted">
                          Chỉ hiện kỳ giai đoạn <strong>Thực hiện</strong> còn hiệu lực. Khi đồ án của nhóm được kích hoạt, hệ thống tự sinh trọn bộ mốc từ mẫu này
                          (ngày = ngày bắt đầu kỳ Thực hiện + số ngày lệch), kể cả khi kỳ đã công bố Khung kế hoạch học vụ (trừ khi Khung kế hoạch chọn riêng một mẫu mốc khác).
                          Sau khi áp dụng, phiên bản này bị khóa — muốn đổi mốc hãy tạo phiên bản mới.
                        </p>
                        {!executionPeriods.length && (
                          <p className="ex-muted">Chưa có kỳ Thực hiện nào đang mở. Tạo hoặc mở kỳ Thực hiện trong mục Học kỳ và kỳ đồ án rồi tải lại trang.</p>
                        )}
                      </form>
                    )}
                  </>
                ) : (
                  <p className="ex-muted">Chưa có phiên bản. Tạo phiên bản để thêm các mốc.</p>
                )}
              </div>
            </>
          ) : (
            <div className="ex-padding">
              <WorkspaceEmptyState
                title="Chọn một mẫu mốc để xem chi tiết"
                message="Chọn mẫu ở cột bên trái để quản lý phiên bản, chỉnh sửa danh sách mốc hoặc áp dụng cho kỳ đồ án."
              />
            </div>
          )}
        </section>
      </div>

      {itemEditor && writable && (
        <Modal
          open
          onClose={() => { if (!busy) setItemEditor(null) }}
          title={itemEditor.id ? 'Sửa mốc trong mẫu' : 'Thêm mốc vào mẫu'}
          description="Cấu hình tên, mô tả và khoảng ngày tính từ ngày bắt đầu kỳ đồ án."
          className="max-w-xl"
        >
          <form className="ex-form api-form" onSubmit={saveItem}>
            <label>
              Tên mốc
              <input required value={itemEditor.title} onChange={e => setItemEditor({ ...itemEditor, title: e.target.value })} />
            </label>
            <label>
              Mô tả
              <textarea rows={2} value={itemEditor.description || ''} onChange={e => setItemEditor({ ...itemEditor, description: e.target.value || null })} />
            </label>
            <div className="grid gap-4 sm:grid-cols-3">
              {(['startOffsetDays', 'dueOffsetDays', 'sortOrder'] as const).map(key => (
                <label key={key}>
                  {({
                    startOffsetDays: 'Ngày bắt đầu từ đầu kỳ',
                    dueOffsetDays: 'Ngày đến hạn từ đầu kỳ',
                    sortOrder: 'Thứ tự',
                  })[key]}
                  <input
                    type="number"
                    min={0}
                    value={itemEditor[key] ?? ''}
                    onChange={e => setItemEditor({
                      ...itemEditor,
                      [key]: e.target.value === '' ? (key === 'sortOrder' ? 0 : null) : Number(e.target.value),
                    })}
                  />
                </label>
              ))}
            </div>
            <div className="flex gap-3 pt-2">
              <Button type="submit" disabled={busy}>Lưu mốc</Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setItemEditor(null)}>Hủy</Button>
            </div>
          </form>
        </Modal>
      )}

      <DepartmentAiDraftBar
        open={aiDraftOpen}
        onClose={() => setAiDraftOpen(false)}
        title="Soạn nháp Mẫu mốc đồ án bằng AI"
        description="Tải đề cương hoặc lịch học kỳ (PDF, DOCX, XLSX) để AI gợi ý bản nháp danh sách mốc tiến độ theo độ dài học kỳ."
        toolMode="MILESTONE_TEMPLATE_SETUP"
        pageContext="/department/milestone-templates"
        placeholder="VD: Tạo bộ 4 mốc tiêu chuẩn cho đồ án tốt nghiệp 14 tuần (98 ngày) từ khởi tạo SRS đến bảo vệ cuối kỳ..."
        starters={[
          {
            label: 'Đồ án chuẩn 14 tuần (4 mốc)',
            prompt: 'Soạn mẫu mốc đồ án tốt nghiệp 14 tuần (0-98 ngày) gồm 4 mốc: Khởi tạo & SRS, Thiết kế SDD, Triển khai giữa kỳ, Hoàn thiện & Bảo vệ.',
          },
          {
            label: 'Đồ án chuyên sâu 16 tuần (5 mốc)',
            prompt: 'Soạn mẫu mốc đồ án tốt nghiệp 16 tuần (0-112 ngày) gồm 5 mốc kèm mục tiêu bàn giao rõ ràng.',
          },
          {
            label: 'Trích xuất từ tệp đề cương đính kèm',
            prompt: 'Đọc tệp đề cương đính kèm và trích xuất bộ mốc tiến độ với startOffsetDays và dueOffsetDays hợp lý.',
          },
        ]}
        renderResult={response => {
          const plan: AssistantMilestoneTemplateSetupPlan | null | undefined = response.draft?.milestoneTemplateSetup
          if (!plan) {
            return (
              <div className="rounded-xl border border-hairline bg-canvas p-4 text-sm text-ink-soft whitespace-pre-wrap">
                {response.answer}
              </div>
            )
          }
          return (
            <section className="space-y-3 rounded-xl border border-hairline bg-card p-4" aria-label="Bản nháp Mẫu mốc AI">
              <div className="border-b border-hairline pb-2.5">
                <h3 className="text-base font-bold text-ink">{plan.name}</h3>
                <p className="mt-0.5 text-xs text-ink-muted">{plan.summary}</p>
              </div>
              {plan.warnings.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
                  {plan.warnings.map((w, i) => <li key={i}>• {w}</li>)}
                </ul>
              )}
              <ol className="space-y-2">
                {plan.items.map((item, idx) => (
                  <li key={idx} className="rounded-lg border border-hairline bg-canvas p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm text-ink">{idx + 1}. {item.title}</strong>
                      <span className="rounded-full border border-hairline bg-card px-2 py-0.5 font-mono text-ink-soft">
                        Ngày {item.startOffsetDays ?? '—'} → {item.dueOffsetDays ?? '—'}
                      </span>
                    </div>
                    {item.description && <p className="mt-1 text-ink-soft">{item.description}</p>}
                  </li>
                ))}
              </ol>
              {aiError && <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-2.5 text-xs text-status-error-text">{aiError}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                <span className="text-xs text-ink-muted">
                  Tất cả mốc lưu ở phiên bản DRAFT — Cán bộ bộ môn kiểm tra rồi mới bấm Công bố.
                </span>
                <div className="flex flex-wrap gap-2">
                  {selected && (
                    <Button
                      variant="secondary"
                      disabled={aiApplying}
                      onClick={async () => {
                        setAiApplying(true); setAiError('')
                        try {
                          const key = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-0000-4000-8000-000000000000`
                          const res = await applyMilestoneTemplateAiSetup({
                            idempotencyKey: key,
                            runId: response.runId ?? null,
                            existingTemplateId: selected.id,
                            name: selected.name,
                            description: selected.description,
                            items: plan.items,
                          })
                          setAiDraftOpen(false)
                          setNotice(`Đã tạo phiên bản nháp v${res.versionNumber} (${res.itemsCount} mốc) cho mẫu "${selected.name}".`)
                          await load()
                          setSelectedId(res.templateId)
                          setVersionId(res.versionId)
                        } catch (reason) {
                          setAiError(message(reason))
                        } finally {
                          setAiApplying(false)
                        }
                      }}
                    >
                      Thêm phiên bản nháp vào "{selected.name}"
                    </Button>
                  )}
                  <Button
                    disabled={aiApplying}
                    onClick={async () => {
                      setAiApplying(true); setAiError('')
                      try {
                        const key = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-0000-4000-8000-000000000000`
                        const res = await applyMilestoneTemplateAiSetup({
                          idempotencyKey: key,
                          runId: response.runId ?? null,
                          existingTemplateId: null,
                          name: plan.name,
                          description: plan.description ?? null,
                          items: plan.items,
                        })
                        setAiDraftOpen(false)
                        setNotice(`Đã tạo mẫu mốc mới "${res.name}" (v${res.versionNumber}, ${res.itemsCount} mốc) ở trạng thái DRAFT.`)
                        await load()
                        setSelectedId(res.templateId)
                        setVersionId(res.versionId)
                      } catch (reason) {
                        setAiError(message(reason))
                      } finally {
                        setAiApplying(false)
                      }
                    }}
                  >
                    {aiApplying ? 'Đang lưu bản nháp…' : 'Tạo mẫu mốc mới (DRAFT)'}
                  </Button>
                </div>
              </div>
            </section>
          )
        }}
      />
    </WorkspacePage>
  )
}

const periodStatusLabels: Record<string, string> = { ACTIVE: 'Đang mở', UPCOMING: 'Sắp mở', DRAFT: 'Nháp' }

function assignableExecutionPeriods(periods: ProjectPeriodDto[], now = Date.now()) {
  return periods
    .filter(p => p.periodType?.toUpperCase() === 'EXECUTION')
    .filter(p => !['CLOSED', 'ARCHIVED'].includes(p.status?.toUpperCase()))
    .filter(p => !p.endAt || new Date(p.endAt).getTime() > now)
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
}

function periodOptionLabel(p: ProjectPeriodDto, templateId: number) {
  const status = periodStatusLabels[p.status?.toUpperCase()] ?? p.status
  const semester = p.semesterCode && !p.name.includes(p.semesterCode) ? `${p.semesterCode} · ` : ''
  const assigned = p.milestoneTemplateId
    ? p.milestoneTemplateId === templateId ? ' — đang dùng mẫu này' : ' — đã gắn mẫu khác'
    : ''
  return `${semester}${p.name} (${status})${assigned}`
}

function message(reason: unknown) {
  if (reason instanceof HttpError) {
    if (reason.status === 403) return 'Bạn chưa có quyền quản lý mẫu mốc.'
    if (reason.status === 409) return 'Mẫu đã được sử dụng hoặc dữ liệu vừa thay đổi. Hãy tải lại trước khi sửa.'
    if (reason.status === 400) {
      const firstError = Object.values(reason.problem?.errors ?? {}).flat()[0]
      return firstError || reason.problem?.detail || 'Kiểm tra tên mốc và các ngày trong mẫu.'
    }
  }
  return 'Chưa hoàn tất thao tác. Hãy thử lại.'
}
