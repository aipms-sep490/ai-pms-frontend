import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useStudentJourney } from '../../../app/context'
import { RegistrationAcademicScope } from '../components/RegistrationAcademicScope'
import { RegistrationReadinessChecklist } from '../components/RegistrationReadinessChecklist'
import { RevisionAlert } from '../components/RevisionAlert'
import { isMarketingMajor, normalizeProjectStatus, splitProjectTags, toProjectForm, useProjectRegistration, type ProjectRegistrationField } from '../hooks/useProjectRegistration'
import { useRegistrationAutosave } from '../hooks/useRegistrationAutosave'
import { projectStatusLabel } from '../utils/project-status'
import { PageLoading } from '../../../components/ui/PageLoading'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { services } from '../../../services/service-gateway'
import type { TopicSimilarityResultDto } from '../../../types/backend'
import { AiTopicSimilarityCheck } from '../components/AiTopicSimilarityCheck'
import { env } from '../../../app/config/env'

export function ProjectRegistrationFormPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const journey = useStudentJourney()
  const registeringNewAfterRejection = normalizeProjectStatus(journey.project?.status) === 'REJECTED'
    && location.pathname.includes('/project/register')
  const registrationProject = registeringNewAfterRejection ? null : journey.project
  const registration = useProjectRegistration({
    ...journey,
    project: registrationProject,
    projectActions: registeringNewAfterRejection ? null : journey.projectActions,
  })
  const hasProject = Boolean(registrationProject)
  const revision = registration.status === 'REVISIONREQUIRED'
  const editable = registration.canEdit
  const submitting = registration.submitting || registration.resubmitting
  const validationSummaryRef = useRef<HTMLDivElement>(null)
  const [similarity, setSimilarity] = useState<{ title: string; result: TopicSimilarityResultDto } | null>(null)
  const [similarityLoading, setSimilarityLoading] = useState(false)
  const [deselectingTopic, setDeselectingTopic] = useState(false)
  const [deselectError, setDeselectError] = useState<string | null>(null)
  const isPublishedTopic = registrationProject?.proposalSource === 'PUBLISHED_TOPIC'
  const isInterdisciplinaryScope =
    registration.isInterdisciplinaryScope
    || registrationProject?.academicScope?.trackCode === 'IT_MKT'
  const hasMarketingScope = Boolean(
    isInterdisciplinaryScope
    || registration.isMarketingScope
    || registrationProject?.academicScope?.trackCode === 'MKT_ONLY'
    || registrationProject?.academicScope?.trackCode === 'IT_MKT'
    || registrationProject?.majors?.some((m) => isMarketingMajor(m)),
  )
  // A result only applies to the title it was computed for — once the title changes again,
  // it's stale and hidden without needing a separate effect to clear it out.
  const currentSimilarity = similarity?.title === registration.form.title.trim() ? similarity.result : null

  const handleDeselectTopic = async () => {
    if (!registrationProject || !editable || !isPublishedTopic) return
    setDeselectError(null)
    setDeselectingTopic(true)
    try {
      await services.project.deselectTopic(registrationProject.id, registrationProject.concurrencyToken)
      await journey.refreshAll()
    } catch (reason) {
      setDeselectError(reason instanceof Error ? reason.message : 'Không thể hủy chọn đề tài lúc này.')
    } finally {
      setDeselectingTopic(false)
    }
  }

  const baselineForm = useMemo(() => toProjectForm(registrationProject), [registrationProject])
  const isDirty = useMemo(
    () => editable && JSON.stringify(registration.form) !== JSON.stringify(baselineForm),
    [baselineForm, editable, registration.form],
  )

  const autosave = useRegistrationAutosave(
    registration.form,
    async () => {
      const saved = await registration.saveDraft()
      if (!saved) throw new Error('Chưa thể tự động lưu nháp lúc này.')
    },
    15000,
    hasProject && editable && isDirty && !registration.saving && !registration.creating && !submitting,
  )

  const autosaveTimeText = autosave.lastSavedAt
    ? new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(autosave.lastSavedAt)
    : null

  useEffect(() => {
    if (!isDirty && !registration.saving && !registration.creating && !submitting) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty, registration.creating, registration.saving, submitting])

  useEffect(() => {
    if (registration.error?.kind === 'validation') validationSummaryRef.current?.focus()
  }, [registration.error])

  const checkSimilarity = async () => {
    const title = registration.form.title.trim()
    if (!title) return
    setSimilarityLoading(true)
    try {
      const selectedTopicId = registrationProject?.topicId ?? registrationProject?.selectedTopic?.id ?? undefined
      const result = await services.topic.getTopicSimilarity({
        title, keywords: splitProjectTags(registration.form.keywords),
        leadDepartmentId: registration.academicScope?.leadDepartmentId,
        excludeTopicId: selectedTopicId ?? undefined,
        excludeProjectId: registrationProject?.id,
      })
      setSimilarity({ title, result })
    } catch { setSimilarity(null) }
    finally { setSimilarityLoading(false) }
  }

  const save = async () => {
    const saved = await registration.saveDraft()
    if (saved && !hasProject) navigate('/project/edit', { replace: true })
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!registration.validateBeforeSubmit()) return
    let latestProject = registrationProject
    let freshlySaved = false
    if (isDirty) {
      const saved = await registration.saveDraft()
      if (!saved) return
      latestProject = saved
      freshlySaved = true
    }
    const result = revision
      ? await registration.resubmit(latestProject, freshlySaved)
      : await registration.submit(latestProject, freshlySaved)
    if (result) navigate('/project/status')
  }

  if (journey.isLoading) return <LoadingState />
  if (journey.error) return <FailureState message={journey.error} onRetry={() => void journey.refreshAll()} />

  if (hasProject && !editable && !revision) {
    return (
      <WorkspacePage
        size="standard"
        eyebrow="Đăng ký đề cương đồ án"
        title="Đề cương đang ở chế độ chỉ xem"
        backTo="/project/overview"
      >
        <section className="mx-auto max-w-3xl rounded-xl border border-hairline bg-card p-6 text-center shadow-xs">
          <span className="material-symbols-outlined text-4xl text-primary" aria-hidden="true">task_alt</span>
          <h2 className="mt-3 font-heading text-xl font-bold text-ink">Hồ sơ đã khóa chỉnh sửa</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-ink-muted">Hồ sơ đang ở trạng thái <strong>{projectStatusLabel(journey.project?.status ?? '')}</strong> và hiện chưa thể chỉnh sửa.</p>
          <button type="button" onClick={() => navigate('/project/status')} className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-primary-hover">Xem trạng thái đề cương</button>
        </section>
      </WorkspacePage>
    )
  }

  const aiScopeKey = JSON.stringify([
    journey.profile?.id ?? null,
    journey.team?.id ?? null,
    registrationProject?.id ?? null,
    registration.academicScope?.leadDepartmentId ?? null,
    registration.academicScope?.projectMode ?? null,
  ])

  const hasActiveSupervisor = Boolean(journey.assignments?.some((item) => !item.endedAt))
  const filledFieldCount = [
    registration.form.title,
    registration.form.domain,
    registration.form.description,
    registration.form.problemStatement,
    registration.form.objectives,
    registration.form.expectedOutput,
    registration.form.technologies,
    registration.form.keywords,
  ].filter((value) => value.trim().length > 0).length

  return (
    <WorkspacePage
      size="wide"
      eyebrow="Đăng ký đề cương đồ án"
      title={revision ? 'Chỉnh sửa và nộp lại đề cương' : hasProject ? 'Chỉnh sửa đề cương đồ án' : 'Tạo bản nháp đề cương'}
      description={`Nhóm: ${journey.team?.name ?? 'Chưa có nhóm'}. ${hasProject ? 'Hoàn thiện nội dung đề cương, mời GVHD/Mentor rồi gửi Bộ môn thẩm định.' : 'Nhập Tên đề tài và Lĩnh vực để tạo bản nháp nhanh, sau đó bổ sung chi tiết trước khi nộp.'}`}
      backTo="/project/overview"
      action={
        <div className="flex flex-wrap items-center gap-2">
          {autosave.status === 'saving' && <StatusBadge tone="info" label="Đang tự lưu nháp…" />}
          {autosave.status === 'saved' && autosaveTimeText && !isDirty && (
            <StatusBadge tone="success" label={`Đã lưu nháp lúc ${autosaveTimeText}`} />
          )}
          {isDirty && <StatusBadge tone="warning" label="Có thay đổi chưa lưu" />}
          {editable && (
            <button type="button" onClick={() => navigate('/topics')} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-primary/40 bg-primary-subtle px-3.5 py-2 text-xs font-bold text-primary transition-colors hover:bg-primary hover:text-white">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">lightbulb</span>
              Chọn đề tài đã công bố
            </button>
          )}
          <button type="button" onClick={() => navigate('/project/status')} className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-hairline bg-card px-3.5 py-2 text-xs font-semibold text-ink-soft transition-colors hover:border-primary hover:bg-primary-subtle hover:text-primary">Xem trạng thái</button>
        </div>
      }
      className="pb-16"
    >
      <div className="flex flex-col gap-5">
      {!hasProject && !registration.canCreate && <FailureState message="Chưa thể tạo bản nháp. Nhóm cần đủ điều kiện đăng ký và bạn cần là trưởng nhóm." onRetry={() => void journey.refreshAll()} />}
      {registeringNewAfterRejection && <section className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-xs text-status-error-text"><strong>Đăng ký đề tài mới sau khi đề tài trước bị từ chối.</strong><p className="mt-1">Biểu mẫu này tạo một bản nháp hoàn toàn mới; đề cương cũ vẫn được giữ trong lịch sử.</p></section>}
      {revision && registration.latestRevision && <RevisionAlert reason={registration.latestRevision.reason} reviewerName={registration.latestRevision.changedByName || 'Hệ thống'} timestamp={registration.latestRevision.changedAt} />}

      {/* Compact 3-step student draft flow guide */}
      <ol aria-label="Quy trình hoàn thiện đề cương" className="grid gap-2.5 sm:grid-cols-3">
        <li className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-xs ${!hasProject ? 'border-primary/40 bg-primary-subtle/70 text-primary' : 'border-hairline bg-card text-ink-soft'}`}>
          <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-bold ${!hasProject ? 'bg-primary text-white' : 'bg-status-success-bg text-status-success-text'}`}>
            {hasProject ? '✓' : '1'}
          </span>
          <div className="min-w-0">
            <p className="font-bold text-ink">Tạo &amp; soạn bản nháp</p>
            <p className="truncate text-ink-muted">{hasProject ? `Đã điền ${filledFieldCount}/8 mục đề cương` : 'Chỉ cần Tên đề tài + Lĩnh vực trước'}</p>
          </div>
        </li>
        <li className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-xs ${hasProject && registration.canContinueToSupervisor && !hasActiveSupervisor ? 'border-primary/40 bg-primary-subtle/70 text-primary' : 'border-hairline bg-card text-ink-soft'}`}>
          <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-bold ${hasActiveSupervisor ? 'bg-status-success-bg text-status-success-text' : hasProject && registration.canContinueToSupervisor ? 'bg-primary text-white' : 'bg-canvas text-ink-muted'}`}>
            {hasActiveSupervisor ? '✓' : '2'}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink">Mời GVHD / Mentor</p>
            <p className="truncate text-ink-muted">
              {hasProject
                ? <Link to="/project/supervisor" className="font-semibold text-primary underline underline-offset-2">{hasActiveSupervisor ? 'Đã có GVHD · Xem phân công →' : 'Mở trang chọn giảng viên →'}</Link>
                : 'Mở sau khi tạo bản nháp thành công'}
            </p>
          </div>
        </li>
        <li className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-xs ${hasProject && (revision ? registration.canResubmit : registration.canSubmit) ? 'border-status-success-border bg-status-success-bg/60' : 'border-hairline bg-card text-ink-soft'}`}>
          <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-bold ${hasProject && (revision ? registration.canResubmit : registration.canSubmit) ? 'bg-status-success-text text-white' : 'bg-canvas text-ink-muted'}`}>
            3
          </span>
          <div className="min-w-0">
            <p className="font-bold text-ink">{revision ? 'Nộp lại thẩm định' : 'Nộp Bộ môn thẩm định'}</p>
            <p className="truncate text-ink-muted">{hasProject && (revision ? registration.canResubmit : registration.canSubmit) ? 'Sẵn sàng nộp ngay' : 'Hoàn tất đủ điều kiện rồi nộp'}</p>
          </div>
        </li>
      </ol>

      {registrationProject ? (
        <ProjectProvenance
          project={registrationProject}
          canDeselect={editable && isPublishedTopic}
          deselecting={deselectingTopic}
          deselectError={deselectError}
          onDeselect={() => void handleDeselectTopic()}
        />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.85fr)] lg:items-start">
        <form onSubmit={submit} className="flex flex-col gap-6 rounded-2xl border border-hairline bg-card p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-4">
            <div>
              <h2 className="font-heading text-base font-bold text-ink">Nội dung đề cương</h2>
              <p className="mt-0.5 text-xs text-ink-muted">Các trường có dấu <span className="font-bold text-status-error-text" aria-hidden="true">*</span> là bắt buộc để lưu bản nháp.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-hairline bg-canvas px-3 py-1 text-xs font-semibold text-ink-soft">
                Hoàn thiện {filledFieldCount}/8 mục
              </span>
              {isDirty && <span className="text-xs font-semibold text-status-warning-text">Chưa lưu</span>}
            </div>
          </div>

          {registration.error?.kind === 'validation' && <ValidationSummary summaryRef={validationSummaryRef} fields={registration.error.fields} message={registration.error.message} />}

          {/* Section 1: Core identity (required to create draft) */}
          <fieldset className="space-y-4">
            <legend className="flex w-full items-center justify-between gap-2 border-b border-hairline/70 pb-2 text-xs font-bold uppercase tracking-wider text-primary">
              <span>1. Thông tin cơ bản</span>
              <span className="rounded-full bg-primary-subtle px-2.5 py-0.5 text-xs font-semibold normal-case tracking-normal text-primary">
                Bắt buộc để tạo bản nháp
              </span>
            </legend>
            <TextField
              id="project-title"
              label="Tên đề tài"
              placeholder="Ví dụ: Nền tảng phân tích hành vi người dùng và tối ưu chiến dịch Marketing..."
              hint={isPublishedTopic ? 'Tên đề tài đã công bố được khóa theo danh mục Khoa. Hủy chọn đề tài nếu muốn tự đề xuất tên khác.' : undefined}
              value={registration.form.title}
              required
              disabled={!editable || isPublishedTopic}
              error={registration.error?.fields?.title}
              onChange={(value) => registration.setField('title', value)}
            />
            <TextField
              id="project-domain"
              label="Lĩnh vực"
              placeholder="Ví dụ: Thương mại điện tử, EdTech, FinTech, Martech..."
              value={registration.form.domain}
              required
              disabled={!editable}
              error={registration.error?.fields?.domain}
              onChange={(value) => registration.setField('domain', value)}
            />
            <TextArea
              id="project-description"
              label="Mô tả ngắn"
              placeholder="Tóm tắt ngắn gọn ý tưởng cốt lõi, đối tượng người dùng và giá trị chính của đồ án (2–4 câu)..."
              value={registration.form.description}
              disabled={!editable}
              onChange={(value) => registration.setField('description', value)}
            />
          </fieldset>

          {/* Section 2: Detailed proposal content */}
          <fieldset className="space-y-4">
            <legend className="flex w-full items-center justify-between gap-2 border-b border-hairline/70 pb-2 text-xs font-bold uppercase tracking-wider text-ink-soft">
              <span>2. Nội dung đề cương chi tiết</span>
              <span className="rounded-full border border-hairline bg-canvas px-2.5 py-0.5 text-xs font-semibold normal-case tracking-normal text-ink-muted">
                Cần điền đủ trước khi nộp thẩm định
              </span>
            </legend>
            {(isInterdisciplinaryScope || hasMarketingScope) && (
              <div className="rounded-xl border border-hairline border-l-4 border-l-primary bg-canvas/70 p-3.5 text-xs text-ink-soft space-y-1.5">
                <p className="font-bold uppercase tracking-wider text-primary">
                  {isInterdisciplinaryScope ? 'Gợi ý viết đề cương liên ngành IT × Marketing' : 'Gợi ý viết đề cương ngành Marketing'}
                </p>
                {isInterdisciplinaryScope && (
                  <p>
                    <strong>Sản phẩm dùng chung giữa 2 ngành:</strong> Trong ô <em>Sản phẩm kỳ vọng</em>, hãy mô tả rõ phần IT và Marketing phối hợp trực tiếp với nhau (ví dụ: website có gắn theo dõi hành vi / A/B test để nhóm Marketing chạy và đánh giá chiến dịch).
                  </p>
                )}
                {hasMarketingScope && (
                  <p>
                    <strong>Cách đánh giá hiệu quả Marketing:</strong> Trong ô <em>Mục tiêu đề tài</em>, nhóm không cần cam kết doanh thu thực tế — chỉ cần nêu rõ dữ liệu sẽ dùng để đánh giá (ví dụ: kết quả khảo sát, thử nghiệm A/B, lượt truy cập thử nghiệm).
                  </p>
                )}
              </div>
            )}
            <TextArea
              id="project-problem"
              label="Bối cảnh và vấn đề cần giải quyết"
              placeholder="Thực trạng hiện tại đang gặp vấn đề gì? Vì sao nhóm chọn giải quyết bài toán này?"
              value={registration.form.problemStatement}
              disabled={!editable}
              onChange={(value) => registration.setField('problemStatement', value)}
            />
            <TextArea
              id="project-objectives"
              label="Mục tiêu đề tài"
              placeholder={hasMarketingScope
                ? 'Liệt kê mục tiêu cụ thể của phần kỹ thuật và Marketing (nêu rõ chỉ số / dữ liệu dùng để đánh giá như khảo sát, A/B test)...'
                : 'Liệt kê các mục tiêu chính về nghiệp vụ và kỹ thuật mà đồ án cần đạt được...'}
              value={registration.form.objectives}
              disabled={!editable}
              onChange={(value) => registration.setField('objectives', value)}
            />
            <TextArea
              id="project-output"
              label="Sản phẩm kỳ vọng"
              placeholder={isInterdisciplinaryScope
                ? 'Liệt kê phần mềm/hệ thống, tài liệu và hạng mục tích hợp dùng chung giữa IT và Marketing...'
                : 'Liệt kê các sản phẩm bàn giao: ứng dụng web/mobile, tài liệu đặc tả, báo cáo kiểm thử...'}
              value={registration.form.expectedOutput}
              disabled={!editable}
              onChange={(value) => registration.setField('expectedOutput', value)}
            />
            {isInterdisciplinaryScope && (
              <TextArea
                id="project-integration-deliverable"
                label="Hạng mục tích hợp liên ngành IT × Marketing (bắt buộc)"
                placeholder="VD: INT-01: Website thương mại điện tử tích hợp GA4/A-B Testing để nhóm Marketing chạy chiến dịch và đo lường chuyển đổi..."
                value={registration.form.integrationDeliverableSummary}
                required
                disabled={!editable}
                error={registration.error?.fields?.integrationDeliverableSummary}
                onChange={(value) => registration.setField('integrationDeliverableSummary', value)}
              />
            )}
            {hasMarketingScope && (
              <TextArea
                id="project-mkt-attribution"
                label="Giới hạn ghi nhận dữ liệu Marketing — POL-04 (bắt buộc)"
                placeholder="VD: Đánh giá hiệu quả qua khảo sát người dùng, thử nghiệm A/B trên môi trường sandbox và dữ liệu traffic thực nghiệm (không cam kết doanh thu thật)."
                value={registration.form.mktAttributionLimits}
                required
                disabled={!editable}
                error={registration.error?.fields?.mktAttributionLimits}
                onChange={(value) => registration.setField('mktAttributionLimits', value)}
              />
            )}
          </fieldset>

          {/* Section 3: Tech stack & keywords */}
          <fieldset className="space-y-4">
            <legend className="flex w-full items-center justify-between gap-2 border-b border-hairline/70 pb-2 text-xs font-bold uppercase tracking-wider text-ink-soft">
              <span>3. Công nghệ &amp; Từ khóa</span>
              <span className="text-xs font-normal normal-case tracking-normal text-ink-muted">Phân cách từng mục bằng dấu phẩy</span>
            </legend>
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                id="project-technologies"
                label="Công nghệ"
                placeholder="React, .NET, SQL Server, Docker"
                hint="Phân cách bằng dấu phẩy"
                value={registration.form.technologies}
                disabled={!editable}
                error={registration.error?.fields?.technologies}
                onChange={(value) => registration.setField('technologies', value)}
              />
              <TextField
                id="project-keywords"
                label="Từ khóa"
                placeholder="A/B testing, analytics, landing page"
                hint="Phân cách bằng dấu phẩy"
                value={registration.form.keywords}
                disabled={!editable}
                error={registration.error?.fields?.keywords}
                onChange={(value) => registration.setField('keywords', value)}
              />
            </div>
          </fieldset>

          {registration.error && registration.error.kind !== 'validation' && <ErrorMessage kind={registration.error.kind} message={registration.error.message} onRetry={registration.error.kind === 'system' ? () => void journey.refreshAll() : undefined} />}

          <footer className="flex flex-col justify-between gap-3 border-t border-hairline pt-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void save()}
                disabled={!registration.canEdit || registration.creating || registration.saving || submitting}
                className={hasProject
                  ? 'inline-flex min-h-11 items-center justify-center rounded-lg border border-line-strong bg-card px-4 py-2.5 text-sm font-semibold text-ink-soft transition-colors hover:border-primary hover:bg-primary-subtle hover:text-primary disabled:opacity-50'
                  : 'inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover shadow-primary disabled:opacity-50'}
              >
                {registration.creating ? 'Đang tạo nháp...' : registration.saving ? 'Đang lưu...' : hasProject ? 'Lưu thay đổi' : 'Tạo bản nháp'}
              </button>
              {!hasProject && (
                <Link
                  to="/project/source"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-hairline bg-card px-4 py-2.5 text-xs font-semibold text-ink-soft transition-colors hover:border-primary hover:text-primary"
                >
                  Đổi cách đăng ký
                </Link>
              )}
            </div>
            {hasProject ? (() => {
              const isContentOnlyBlocker = (code: string) =>
                code.startsWith('PROPOSAL_CONTENT_INCOMPLETE')
                || code === 'INTEGRATION_DELIVERABLE_REQUIRED'
                || code === 'ATTRIBUTION_LIMITS_REQUIRED'
                || code === 'DUPLICATE_TOPIC_TITLE'
              const canSubmitNow = revision ? registration.canResubmit : registration.canSubmit
              const canAutoSaveAndSubmit = Boolean(
                isDirty
                && editable
                && registration.submitReasons.length > 0
                && registration.submitReasons.every((code) => isContentOnlyBlocker(code)),
              )
              return (
                <button
                  type="submit"
                  disabled={submitting || registration.saving || (!canSubmitNow && !canAutoSaveAndSubmit)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-primary-hover shadow-primary disabled:opacity-50"
                >
                  {registration.submitting
                    ? 'Đang nộp...'
                    : registration.resubmitting
                      ? 'Đang nộp lại...'
                      : revision
                        ? (isDirty ? 'Lưu & Nộp lại sau chỉnh sửa' : 'Nộp lại sau chỉnh sửa')
                        : (isDirty ? 'Lưu & Nộp đề cương' : 'Nộp đề cương')}
                </button>
              )
            })() : <p className="text-xs text-ink-muted">Sau khi tạo bản nháp, bạn có thể tiếp tục hoàn thiện, mời GVHD/Mentor và nộp thẩm định.</p>}
          </footer>
        </form>

        <aside className="flex flex-col gap-5 lg:sticky lg:top-6">
          {hasProject && (
            <RegistrationReadinessChecklist
              reasons={registration.submitReasons}
              resolveMajorName={(majorId) => registrationProject?.majors?.find((m) => m.majorId === majorId)?.majorName}
            />
          )}
          {hasProject && registration.canContinueToSupervisor && (
            <section className="rounded-xl border border-primary/25 bg-primary-subtle/60 p-4 shadow-xs space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">school</span>
                <h2 className="font-heading text-sm font-bold text-ink">Mời GVHD chính &amp; Mentor</h2>
              </div>
              <p className="text-xs leading-relaxed text-ink-soft">
                Bạn có thể mời Giảng viên hướng dẫn ngay ở trạng thái bản nháp để kịp xác nhận trước khi nộp đề cương.
              </p>
              <Link
                to="/project/supervisor"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-hover"
              >
                Chọn giảng viên hướng dẫn
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
              </Link>
            </section>
          )}
          {editable && (
            isPublishedTopic ? (
              <section className="rounded-xl border border-status-success-border bg-status-success-bg/50 p-5 shadow-xs">
                <div className="mb-2 flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-status-success-text" aria-hidden="true">verified</span>
                  <h2 className="font-heading text-base font-bold text-ink">Đề tài đã được Bộ môn thẩm định</h2>
                </div>
                <p className="text-xs leading-relaxed text-ink-soft">
                  Đề cương đang sử dụng <strong>đề tài thuộc Danh mục đã công bố của Bộ môn</strong> nên không cần kiểm tra trùng lặp đề tài hay ý tưởng. Bạn có thể hoàn thiện nội dung đề cương, mời GVHD/Mentor và nộp thẩm định.
                </p>
              </section>
            ) : (
              <section className="rounded-xl border border-hairline bg-card p-5 shadow-xs">
                <div className="mb-3 flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">fact_check</span>
                  <h2 className="font-heading text-base font-bold text-ink">Kiểm tra trùng đề tài &amp; Ý tưởng</h2>
                </div>
                {env.aiSuiteEnabled ? (
                  <AiTopicSimilarityCheck key={aiScopeKey} input={{
                    teamId: journey.team?.id ?? 0,
                    ...(registrationProject ? { projectId: registrationProject.id } : {}),
                    title: registration.form.title.trim(),
                    problemStatement: registration.form.problemStatement,
                    objectives: registration.form.objectives,
                    expectedOutput: registration.form.expectedOutput,
                    domain: registration.form.domain,
                    keywords: splitProjectTags(registration.form.keywords),
                  }}>
                    <button type="button" onClick={() => void checkSimilarity()} disabled={!registration.form.title.trim() || similarityLoading} className="min-h-11 rounded-lg border border-hairline px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50">
                      {similarityLoading ? 'Đang kiểm tra…' : 'Kiểm tra trùng đề tài'}
                    </button>
                  </AiTopicSimilarityCheck>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => void checkSimilarity()} disabled={!registration.form.title.trim() || similarityLoading} className="min-h-11 rounded-lg border border-hairline px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50">
                      {similarityLoading ? 'Đang kiểm tra…' : 'Kiểm tra trùng đề tài'}
                    </button>
                  </div>
                )}
                <SimilarityResult result={currentSimilarity} />
              </section>
            )
          )}
          <RegistrationAcademicScope scope={registration.academicScope} organizationId={journey.semester?.organizationId} />
        </aside>
      </div>
      </div>
    </WorkspacePage>
  )
}

function ProjectProvenance({
  project,
  canDeselect,
  deselecting,
  deselectError,
  onDeselect,
}: {
  project: NonNullable<ReturnType<typeof useStudentJourney>['project']>
  canDeselect: boolean
  deselecting: boolean
  deselectError: string | null
  onDeselect: () => void
}) {
  const source = project.proposalSource ?? 'STUDENT_PROPOSAL'
  return (
    <section className="rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-5 text-sm text-ink shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">check_circle</span>
          <p className="text-xs font-bold uppercase tracking-wider text-status-success-text">Nguồn đề tài</p>
        </div>
        {canDeselect && (
          <button
            type="button"
            disabled={deselecting}
            onClick={onDeselect}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-status-error-border bg-card px-3 py-1.5 text-xs font-semibold text-status-error-text hover:bg-status-error-bg disabled:opacity-50"
          >
            {deselecting ? 'Đang hủy chọn…' : 'Hủy chọn đề tài'}
          </button>
        )}
      </div>
      {source === 'PUBLISHED_TOPIC' ? (
        <p className="mt-2 text-xs text-ink-soft">
          <strong className="text-ink">Đề tài đã công bố</strong> · {project.selectedTopic ? `${project.selectedTopic.code} · ${project.selectedTopic.title}` : 'Chưa tải được thông tin chi tiết của đề tài đã chọn.'}
        </p>
      ) : (
        <p className="mt-2 text-xs text-ink-soft">
          <strong className="text-ink">Đề xuất của sinh viên</strong> · Hồ sơ này được khởi tạo từ đề xuất của nhóm.
        </p>
      )}
      <p className="mt-1.5 text-xs text-ink-muted">Nội dung đề cương được nhóm rà soát và cập nhật riêng trong biểu mẫu này.</p>
      {deselectError && <p role="alert" className="mt-2 text-xs font-medium text-status-error-text">{deselectError}</p>}
    </section>
  )
}

/** Soft, client-side pre-check only — the backend is the sole enforcer (422
 * DUPLICATE_TOPIC_TITLE on submit). An exact match is called out as a strong warning;
 * near matches are informational so the student can judge for themselves. */
function SimilarityResult({ result }: { result: TopicSimilarityResultDto | null }) {
  if (!result) return null
  if (!result.exactMatch && result.similar.length === 0) {
    return (
      <p role="status" className="mt-3 flex items-start gap-2 rounded-lg border border-hairline border-l-4 border-l-status-success-text bg-card p-3 text-xs text-ink shadow-2xs">
        <span className="material-symbols-outlined text-[16px] shrink-0 text-status-success-text" aria-hidden="true">check_circle</span>
        <span>Chưa phát hiện tên đề tài trùng khớp trực tiếp trong danh mục hiện tại.</span>
      </p>
    )
  }
  return <div className="mt-3 space-y-2">
    {result.exactMatch && <p role="alert" className="rounded-md border border-status-error-border bg-status-error-bg p-3 text-xs text-status-error-text">
      Tên đề tài trùng với đề tài đã có: <strong>{result.exactMatch.title}</strong>. Hệ thống sẽ từ chối khi nộp nếu không đổi tên.
    </p>}
    {result.similar.length > 0 && <div className="rounded-md border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text">
      <p className="font-semibold">Có thể gần giống các đề tài sau:</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        {result.similar.map((item) => <li key={item.id}>{item.title} · kỳ {item.semesterCode} · giống {Math.round(item.score * 100)}%</li>)}
      </ul>
    </div>}
  </div>
}

function TextField({ id, label, placeholder, hint, value, required, disabled, error, onChange }: { id: string; label: string; placeholder?: string; hint?: string; value: string; required?: boolean; disabled: boolean; error?: string; onChange: (value: string) => void }) { const helpId = `${id}-help`; return <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wider text-ink-soft">{label}{required ? <span className="text-status-error-text" aria-hidden="true"> *</span> : ''}<input id={id} placeholder={placeholder} value={value} disabled={disabled} aria-invalid={Boolean(error)} aria-describedby={hint || error ? helpId : undefined} onChange={(event) => onChange(event.target.value)} className={`mt-1.5 min-h-11 w-full rounded-lg border bg-card px-3.5 py-2.5 text-sm font-normal text-ink normal-case tracking-normal placeholder:text-ink-muted focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20 disabled:bg-canvas disabled:text-ink-muted ${error ? 'border-status-error-border' : 'border-line-strong'}`} />{error ? <span id={helpId} className="mt-1 block text-xs font-medium normal-case tracking-normal text-status-error-text">{error}</span> : hint ? <span id={helpId} className="mt-1 block text-xs font-normal normal-case tracking-normal text-ink-muted">{hint}</span> : null}</label> }
function TextArea({ id, label, placeholder, hint, value, required, disabled, error, onChange }: { id: string; label: string; placeholder?: string; hint?: string; value: string; required?: boolean; disabled: boolean; error?: string; onChange: (value: string) => void }) {
  const helpId = `${id}-help`
  return (
    <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
      {label}
      {required ? <span className="text-status-error-text" aria-hidden="true"> *</span> : ''}
      <textarea
        id={id}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        rows={3}
        aria-required={required || undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={hint || error ? helpId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={`mt-1.5 w-full rounded-lg border bg-card px-3.5 py-2.5 text-sm font-normal text-ink normal-case tracking-normal placeholder:text-ink-muted focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20 disabled:bg-canvas disabled:text-ink-muted ${error ? 'border-status-error-border' : 'border-line-strong'}`}
      />
      {error ? (
        <span id={helpId} className="mt-1 block text-xs font-medium normal-case tracking-normal text-status-error-text">{error}</span>
      ) : hint ? (
        <span id={helpId} className="mt-1 block text-xs font-normal normal-case tracking-normal text-ink-muted">{hint}</span>
      ) : null}
    </label>
  )
}
function ValidationSummary({ fields = {}, message, summaryRef }: { fields?: Partial<Record<ProjectRegistrationField, string>>; message: string; summaryRef: RefObject<HTMLDivElement | null> }) {
  const labels: Record<ProjectRegistrationField, string> = {
    title: 'Tên đề tài',
    domain: 'Lĩnh vực',
    technologies: 'Công nghệ',
    keywords: 'Từ khóa',
    integrationDeliverableSummary: 'Hạng mục tích hợp liên ngành IT × Marketing (POL-05)',
    mktAttributionLimits: 'Giới hạn ghi nhận dữ liệu Marketing (POL-04)',
  }
  const anchors: Record<ProjectRegistrationField, string> = {
    title: 'project-title',
    domain: 'project-domain',
    technologies: 'project-technologies',
    keywords: 'project-keywords',
    integrationDeliverableSummary: 'project-integration-deliverable',
    mktAttributionLimits: 'project-mkt-attribution',
  }
  return <div ref={summaryRef} role="alert" tabIndex={-1} className="rounded-md border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">
    <p className="font-bold">{message}</p>
    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
      {Object.entries(fields).map(([field, detail]) => <li key={field}><a className="underline underline-offset-2" href={`#${anchors[field as ProjectRegistrationField] ?? `project-${field}`}`}>{labels[field as ProjectRegistrationField]}: {detail}</a></li>)}
    </ul>
  </div>
}
function LoadingState() { return <WorkspacePage size="wide" eyebrow="Đăng ký đề cương đồ án" title="Đề cương đồ án"><PageLoading label="Đang tải biểu mẫu đề cương…" /></WorkspacePage> }
function FailureState({ message, onRetry }: { message: string; onRetry: () => void }) { return <section className="rounded-xl border border-status-warning-border bg-status-warning-bg p-5 text-sm text-status-warning-text" role="alert"><p>{message}</p><button type="button" onClick={onRetry} className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-status-warning-border bg-card px-3.5 py-2 text-xs font-bold text-status-warning-text hover:bg-canvas">Tải lại</button></section> }
function ErrorMessage({ kind: _kind, message, onRetry }: { kind: string; message: string; onRetry?: () => void }) {
  const needsEligibility = message.includes('kiểm tra điều kiện còn hiệu lực')
  return <div className="rounded-md border border-status-error-border bg-status-error-bg p-3 text-xs text-status-error-text" role="alert">
    <span>{message}</span>
    {needsEligibility && <Link to="/team" className="ml-2 inline-block font-bold underline">Mở kiểm tra điều kiện nhóm</Link>}
    {onRetry && <button type="button" onClick={onRetry} className="ml-2 font-bold underline">Thử lại</button>}
  </div>
}
