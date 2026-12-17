import { lazy, Suspense, useContext, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { AcademicWorkflowContext } from '../../../app/context'
import { EmbeddedWorkspaceProvider } from '../../../components/ui/EmbeddedWorkspaceContext'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { ListLoading } from '../../../components/ui/ListLoading'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { SubnavButtonTabs, type SubnavTabButtonItem } from '../../../components/ui/SubnavTabs'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { AuthSessionContext } from '../../auth/context/auth-session-context'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { upsertExternalPortal, type ExternalPortalConfigDto } from '../../../services/api/external-portals.api'

const AcademicGovernancePage = lazy(() =>
  import('../../academic/pages/AcademicGovernancePage').then((m) => ({ default: m.AcademicGovernancePage })),
)
const PreSemesterSetupHubPage = lazy(() =>
  import('./PreSemesterSetupHubPage').then((m) => ({ default: m.PreSemesterSetupHubPage })),
)
const ReviewGateGovernancePage = lazy(() =>
  import('../../review-gates/pages/ReviewGateGovernancePage').then((m) => ({ default: m.ReviewGateGovernancePage })),
)
const MilestoneTemplatesPage = lazy(() =>
  import('../../milestones/MilestoneTemplatesPage').then((m) => ({ default: m.MilestoneTemplatesPage })),
)
const AcademicBlueprintManagementPage = lazy(() =>
  import('../../academic/pages/AcademicBlueprintManagementPage').then((m) => ({ default: m.AcademicBlueprintManagementPage })),
)
const AcademicStructurePage = lazy(() =>
  import('../../academic/pages/AcademicStructurePage').then((m) => ({ default: m.AcademicStructurePage })),
)
const RubricManagementPage = lazy(() =>
  import('../../evaluations/RubricManagementPage').then((m) => ({ default: m.RubricManagementPage })),
)
const DepartmentDocumentsPage = lazy(() =>
  import('../../department-documents/DepartmentDocumentsPage').then((m) => ({ default: m.DepartmentDocumentsPage })),
)
const AcademicKnowledgeManagementPage = lazy(() =>
  import('../../ai/AcademicKnowledgeManagementPage').then((m) => ({ default: m.AcademicKnowledgeManagementPage })),
)

export type AcademicSetupTab = 'portals' | 'periods' | 'stages' | 'templates' | 'structure' | 'resources'

const VALID_SETUP_TABS: readonly AcademicSetupTab[] = ['portals', 'periods', 'stages', 'templates', 'structure', 'resources']

const DEFAULT_PORTAL_URLS: Record<'FLM' | 'EDUNEXT' | 'FAP', string> = {
  FLM: 'https://flm.fpt.edu.vn',
  EDUNEXT: 'https://fu-edunext.fpt.edu.vn',
  FAP: 'https://fap.fpt.edu.vn',
}

export function ExternalPortalsConfigSection({
  adminOrgDefaultMode = false,
}: {
  adminOrgDefaultMode?: boolean
} = {}) {
  const workflow = useContext(AcademicWorkflowContext)
  const semesters = workflow?.academic?.currentSemesters ?? []
  const selectedSemesterId = workflow?.academic?.selectedSemester?.id ?? semesters[0]?.id ?? null
  const departments = workflow?.academic?.departments ?? []
  const majors = workflow?.academic?.majors ?? []

  const [semesterId, setSemesterId] = useState(selectedSemesterId ? String(selectedSemesterId) : '')
  const [departmentId, setDepartmentId] = useState(
    adminOrgDefaultMode ? '' : (departments[0]?.id ? String(departments[0].id) : ''),
  )
  const [majorId, setMajorId] = useState('')
  const [portalType, setPortalType] = useState<'FLM' | 'EDUNEXT' | 'FAP'>('FLM')
  const [url, setUrl] = useState(DEFAULT_PORTAL_URLS.FLM)
  const [label, setLabel] = useState('')
  const [lastSaved, setLastSaved] = useState<ExternalPortalConfigDto | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null)

  useEffect(() => {
    if (!semesterId && selectedSemesterId) {
      setSemesterId(String(selectedSemesterId))
    }
  }, [semesterId, selectedSemesterId])

  useEffect(() => {
    if (adminOrgDefaultMode) {
      setDepartmentId('')
      setMajorId('')
      return
    }
    if (!departmentId && departments[0]?.id) {
      setDepartmentId(String(departments[0].id))
    }
  }, [adminOrgDefaultMode, departmentId, departments])

  async function handleSavePortal(e: React.FormEvent) {
    e.preventDefault()
    if (!semesterId.trim() || !url.trim().startsWith('https://')) {
      setFeedback({ tone: 'error', text: 'Vui lòng chọn học kỳ và nhập đường dẫn hợp lệ bắt đầu bằng https://.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const saved = await upsertExternalPortal({
        academicSemesterId: Number(semesterId),
        departmentId: adminOrgDefaultMode ? null : (departmentId.trim() ? Number(departmentId) : null),
        majorId: adminOrgDefaultMode ? null : (majorId.trim() ? Number(majorId) : null),
        portalType,
        url: url.trim(),
        label: label.trim() || null,
        concurrencyToken:
          lastSaved && lastSaved.portalType === portalType && lastSaved.academicSemesterId === Number(semesterId)
            ? lastSaved.concurrencyToken
            : null,
      })
      setLastSaved(saved)
      setFeedback({
        tone: 'success',
        text: adminOrgDefaultMode
          ? `Đã lưu cấu hình mặc định toàn trường cho cổng ${portalType} thành công.`
          : `Đã lưu cấu hình cổng ${portalType} thành công.`,
      })
    } catch (err) {
      if (adminOrgDefaultMode && err instanceof HttpError && err.status === 403) {
        setFeedback({
          tone: 'warning',
          text: 'Máy chủ hiện tại chưa mở quyền ADMIN cấu hình Cổng mặc định toàn trường (HTTP 403). Biểu mẫu đã gửi đúng phạm vi mặc định toàn trường (departmentId = null) và sẽ tự động hoạt động khi BE-W4-01 được triển khai.',
        })
      } else {
        setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể lưu cấu hình cổng trường.') })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">
          {adminOrgDefaultMode
            ? 'Cấu hình đường dẫn Cổng Trường Mặc định Toàn trường (FLM · EduNext · FAP)'
            : 'Cấu hình đường dẫn Cổng Trường (FLM · EduNext · FAP)'}
        </h2>
        {adminOrgDefaultMode && (
          <StatusBadge tone="info" label="Mặc định Toàn trường (Org-wide)" />
        )}
      </div>
      <p className="text-sm text-ink-muted">
        {adminOrgDefaultMode
          ? 'Thiết lập đường dẫn mặc định áp dụng toàn trường (departmentId = null) cho các cổng FLM, EduNext và FAP theo học kỳ. Các Khoa vẫn có thể cấu hình riêng ghi đè nếu cần.'
          : <>Biểu mẫu chuẩn do Trường đăng trên <strong>FLM</strong>; Khoa chỉ đăng <strong>Tài liệu gợi ý tham khảo</strong>. Khi đồ án kích hoạt hoặc mở Chặng 1–3, hệ thống tự động gửi kèm đường dẫn FLM tương ứng.</>}
      </p>

      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}

      <form noValidate onSubmit={handleSavePortal} className="grid gap-4 max-w-2xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="grid gap-1 text-sm font-medium text-ink">
            <span>Học kỳ áp dụng <span className="text-status-error-text" aria-hidden="true">*</span></span>
            {semesters.length > 0 ? (
              <select
                value={semesterId}
                onChange={(e) => setSemesterId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                required
              >
                <option value="">— Chọn học kỳ —</option>
                {semesters.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                value={semesterId}
                onChange={(e) => setSemesterId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="Nhập mã số học kỳ (VD: 60004)"
                required
              />
            )}
          </label>

          <label className="grid gap-1 text-sm font-medium text-ink">
            <span>Loại cổng trường <span className="text-status-error-text" aria-hidden="true">*</span></span>
            <select
              value={portalType}
              onChange={(e) => {
                const v = e.target.value as 'FLM' | 'EDUNEXT' | 'FAP'
                setPortalType(v)
                setUrl(DEFAULT_PORTAL_URLS[v])
              }}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
            >
              <option value="FLM">FLM — Biểu mẫu chuẩn</option>
              <option value="EDUNEXT">EduNext — Cổng nộp bản cuối</option>
              <option value="FAP">FAP — Cổng kết quả tốt nghiệp</option>
            </select>
          </label>
        </div>

        {adminOrgDefaultMode ? (
          <div className="rounded-lg border border-hairline bg-canvas px-3.5 py-2.5 text-xs text-ink-soft flex flex-wrap items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">public</span>
            <span>
              Phạm vi áp dụng: <strong className="text-ink">Mặc định toàn trường</strong> (không giới hạn Khoa / Chuyên ngành).
            </span>
          </div>
        ) : (departments.length > 0 || majors.length > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {departments.length > 0 && (
              <label className="grid gap-1 text-sm font-medium text-ink">
                Phạm vi Khoa (tùy chọn)
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                >
                  <option value="">Toàn trường / Mặc định theo Khoa hiện tại</option>
                  {departments.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {majors.length > 0 && (
              <label className="grid gap-1 text-sm font-medium text-ink">
                Phạm vi Chuyên ngành (tùy chọn)
                <select
                  value={majorId}
                  onChange={(e) => setMajorId(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                >
                  <option value="">Áp dụng chung toàn Khoa</option>
                  {majors.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.code} — {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}

        <label className="grid gap-1 text-sm font-medium text-ink">
          <span>Đường dẫn HTTPS <span className="text-status-error-text" aria-hidden="true">*</span></span>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
            required
          />
        </label>

        <label className="grid gap-1 text-sm font-medium text-ink">
          Nhãn hiển thị (tùy chọn)
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
            placeholder="VD: Cổng FLM Học kỳ Fall 2026"
          />
        </label>

        <div>
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? 'Đang lưu…' : 'Lưu cấu hình cổng'}
          </button>
        </div>
      </form>

      {lastSaved && (
        <div className="rounded-lg border border-hairline bg-canvas p-4 text-xs text-ink-soft space-y-1">
          <p className="font-semibold text-ink">Cấu hình vừa cập nhật</p>
          <p>
            Cổng <strong>{lastSaved.portalType}</strong>: <a href={lastSaved.url} target="_blank" rel="noopener noreferrer" className="text-primary underline">{lastSaved.url}</a>
            {lastSaved.label ? ` (${lastSaved.label})` : ''}
          </p>
          <p className="text-ink-muted">Cập nhật lúc: {new Date(lastSaved.updatedAt).toLocaleString('vi-VN')}</p>
        </div>
      )}
    </section>
  )
}

export function DepartmentAcademicSetupPage({ adminPortalOnly = false }: { adminPortalOnly?: boolean } = {}) {
  const auth = useContext(AuthSessionContext)
  const workflow = useContext(AcademicWorkflowContext)
  const [searchParams, setSearchParams] = useSearchParams()
  const roles = (auth?.session?.user.roles ?? []).map((r) => r.toUpperCase())
  const isAdminOnly = adminPortalOnly || (roles.includes('ADMIN') && !roles.includes('DEPARTMENT_STAFF'))
  const periods = workflow?.academic?.periods ?? []

  const rawTab = searchParams.get('tab') as AcademicSetupTab | null
  const activeTab: AcademicSetupTab = isAdminOnly
    ? 'portals'
    : (rawTab && VALID_SETUP_TABS.includes(rawTab) ? rawTab : 'portals')

  const rawSub = searchParams.get('sub') ?? ''
  const periodsView: 'governance' | 'pre-semester' = rawSub === 'pre-semester' ? 'pre-semester' : 'governance'
  const templatesView: 'milestones' | 'blueprints' = rawSub === 'blueprints' ? 'blueprints' : 'milestones'
  const resourcesView: 'rubrics' | 'documents' | 'knowledge' =
    rawSub === 'documents'
      ? 'documents'
      : rawSub === 'knowledge' && env.academicAiAssistantEnabled
        ? 'knowledge'
        : 'rubrics'

  const handleSubChange = (nextSub: string) => {
    const next = new URLSearchParams(searchParams)
    if (nextSub === 'governance' || nextSub === 'milestones' || nextSub === 'rubrics') {
      next.delete('sub')
    } else {
      next.set('sub', nextSub)
    }
    setSearchParams(next, { replace: true })
  }

  const handleTabChange = (nextTab: AcademicSetupTab) => {
    if (isAdminOnly) return
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'portals') next.delete('tab')
    else next.set('tab', nextTab)
    next.delete('sub')
    next.delete('childTab')
    setSearchParams(next, { replace: true })
  }

  const setupTabs: SubnavTabButtonItem<AcademicSetupTab>[] = isAdminOnly
    ? [{ id: 'portals', label: 'Cổng FLM/EduNext/FAP (Toàn trường)', icon: 'school' }]
    : [
        { id: 'portals', label: 'Cổng FLM/EduNext/FAP', icon: 'school' },
        { id: 'periods', label: 'Kỳ & Cửa sổ N1', icon: 'date_range' },
        { id: 'stages', label: '3 Chặng & Mốc 4', icon: 'flag_circle' },
        { id: 'templates', label: 'Chu kỳ báo cáo & Mẫu cột mốc', icon: 'flag' },
        { id: 'structure', label: 'Cấu trúc đào tạo & Phòng', icon: 'account_balance' },
        { id: 'resources', label: 'Tiêu chí, Tài liệu gợi ý & Tri thức AI', icon: 'grading' },
      ]

  const primaryPeriodId = periods[0]?.id ?? null

  return (
    <WorkspacePage
      className="space-y-5"
      title={isAdminOnly ? 'Cấu hình Cổng Trường Mặc định (Admin)' : 'Cấu hình Học vụ (6 Tab)'}
      eyebrow={isAdminOnly ? 'AI-PMS V5.2 · Quản trị Hệ thống' : 'AI-PMS V5.2 · Học vụ Khoa'}
      description={
        isAdminOnly
          ? 'Quản trị viên thiết lập đường dẫn mặc định toàn trường cho FLM, EduNext và FAP (departmentId = null).'
          : 'Cấu hình tập trung 6 nhóm thiết lập học vụ: Cổng FPTU, Kỳ & Cửa sổ N1, 3 Chặng + Mốc 4, Chu kỳ & Mẫu cột mốc, Cấu trúc đào tạo & Phòng, Tiêu chí & Tri thức AI.'
      }
    >
      <SubnavButtonTabs
        ariaLabel={isAdminOnly ? 'Cấu hình cổng trường mặc định' : '6 nhóm cấu hình học vụ Khoa'}
        activeId={activeTab}
        onChange={handleTabChange}
        items={setupTabs}
      />

      {/* Tab 1: Cổng FLM / EduNext / FAP */}
      {activeTab === 'portals' && (
        <ExternalPortalsConfigSection adminOrgDefaultMode={isAdminOnly} />
      )}

      {/* Tab 2: Kỳ & Cửa sổ N1 */}
      {activeTab === 'periods' && (
        <div className="space-y-4">
          <div className="ws-toolbar">
            <div className="ws-toolbar__segments" role="group" aria-label="Chuyển mục Kỳ và Chuẩn bị đầu kỳ">
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={periodsView === 'governance'}
                onClick={() => handleSubChange('governance')}
              >
                Học kỳ &amp; Cửa sổ giai đoạn (N1)
              </button>
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={periodsView === 'pre-semester'}
                onClick={() => handleSubChange('pre-semester')}
              >
                Chuẩn bị đầu kỳ (Checklist &amp; Kế thừa)
              </button>
            </div>
          </div>
          <Suspense fallback={<ListLoading label="Đang tải cấu hình kỳ đồ án…" />}>
            <EmbeddedWorkspaceProvider>
              {periodsView === 'governance' ? <AcademicGovernancePage /> : <PreSemesterSetupHubPage />}
            </EmbeddedWorkspaceProvider>
          </Suspense>
        </div>
      )}

      {/* Tab 3: 3 Chặng & Mốc 4 */}
      {activeTab === 'stages' && (
        <Suspense fallback={<ListLoading label="Đang tải cấu hình 3 Chặng & Mốc 4…" />}>
          <EmbeddedWorkspaceProvider>
            <ReviewGateGovernancePage />
          </EmbeddedWorkspaceProvider>
        </Suspense>
      )}

      {/* Tab 4: Chu kỳ báo cáo & Mẫu cột mốc */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          <div className="ws-toolbar">
            <div className="ws-toolbar__segments" role="group" aria-label="Chuyển Mẫu cột mốc và Khung kế hoạch">
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={templatesView === 'milestones'}
                onClick={() => handleSubChange('milestones')}
              >
                Mẫu cột mốc &amp; Chu kỳ báo cáo
              </button>
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={templatesView === 'blueprints'}
                onClick={() => handleSubChange('blueprints')}
              >
                Khung kế hoạch học vụ (Blueprints)
              </button>
            </div>
          </div>
          <Suspense fallback={<ListLoading label="Đang tải mẫu cột mốc & khung kế hoạch…" />}>
            <EmbeddedWorkspaceProvider>
              {templatesView === 'milestones' ? <MilestoneTemplatesPage /> : <AcademicBlueprintManagementPage />}
            </EmbeddedWorkspaceProvider>
          </Suspense>
        </div>
      )}

      {/* Tab 5: Cấu trúc đào tạo & Phòng */}
      {activeTab === 'structure' && (
        <div className="space-y-4">
          {env.roomPlannerEnabled && primaryPeriodId && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-card px-4 py-3 text-xs">
              <span className="text-ink-soft">Quản lý danh mục phòng họp / phòng Review theo đợt đồ án hiện tại.</span>
              <Link
                to={`/academic/project-periods/${primaryPeriodId}/room-planner`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 font-semibold text-white hover:bg-primary-hover"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">meeting_room</span>
                Mở Xếp phòng &amp; Lịch phiên
              </Link>
            </div>
          )}
          <Suspense fallback={<ListLoading label="Đang tải cấu trúc đào tạo…" />}>
            <EmbeddedWorkspaceProvider>
              <AcademicStructurePage />
            </EmbeddedWorkspaceProvider>
          </Suspense>
        </div>
      )}

      {/* Tab 6: Tiêu chí, Tài liệu gợi ý & Tri thức AI */}
      {activeTab === 'resources' && (
        <div className="space-y-4">
          <div className="ws-toolbar">
            <div className="ws-toolbar__segments" role="group" aria-label="Chuyển Tiêu chí, Tài liệu gợi ý và Tri thức AI">
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={resourcesView === 'rubrics'}
                onClick={() => handleSubChange('rubrics')}
              >
                Bộ tiêu chí tham khảo
              </button>
              <button
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={resourcesView === 'documents'}
                onClick={() => handleSubChange('documents')}
              >
                Tài liệu gợi ý Khoa
              </button>
              {env.academicAiAssistantEnabled && (
                <button
                  type="button"
                  className="ws-toolbar__segment"
                  aria-pressed={resourcesView === 'knowledge'}
                  onClick={() => handleSubChange('knowledge')}
                >
                  Kho tri thức AI học vụ
                </button>
              )}
            </div>
          </div>
          <Suspense fallback={<ListLoading label="Đang tải học liệu & tiêu chí…" />}>
            <EmbeddedWorkspaceProvider>
              {resourcesView === 'rubrics' ? (
                <RubricManagementPage />
              ) : resourcesView === 'documents' ? (
                <DepartmentDocumentsPage manager />
              ) : (
                <AcademicKnowledgeManagementPage />
              )}
            </EmbeddedWorkspaceProvider>
          </Suspense>
        </div>
      )}
    </WorkspacePage>
  )
}
