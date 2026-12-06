import { displayLabel } from '../../components/ui/display-label'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useStudentJourney } from '../../app/context'
import { deleteDeliverable, downloadDeliverableFile, getDeliverables, getDeliverableVersions, submitDeliverableVersion } from '../../services/api/deliverables.api'
import { HttpError } from '../../services/http/http-client'
import { hasMappedHttpErrorCode, humanizeHttpError } from '../../services/http/humanize-http-error'
import { Button } from '../../components/ui/Button'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { DocumentPreviewModal } from '../../components/ui/DocumentPreviewModal'
import { getFileSafePreview } from '../../services/api/office-preview.api'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { ActionVerdict } from '../../components/ui/ActionVerdict'
import { ListLoading } from '../../components/ui/ListLoading'
import { PageLoading } from '../../components/ui/PageLoading'
import { ScanStatusBadge } from '../../components/ui/ScanStatusBadge'
import { StatTileRow } from '../../components/ui/StatTileRow'
import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
import { services } from '../../services/service-gateway'
import type { Deliverable, DeliverableVersion } from '../deliverables/deliverable-types'
import { getPreDefenseLockStatus, requestFinalLock, type PreDefenseLockStatusDto } from '../review-gates/api/project-checklists-api'
import { PreDefenseLockPanel } from './PreDefenseLockPanel'
import * as api from './final-submission-api'
import type { FinalChecklist, FinalDraft, FinalPeriod, FinalRequirements, LockedFinalSubmission } from './final-submission-api'
import { SubmissionPreflightPanel } from '../ai-suite/SubmissionPreflightPanel'
import { InlineColdSubmissionSection, type ColdSummarySnapshot } from './InlineColdSubmissionSection'

async function allDeliverables(projectId: number): Promise<Deliverable[]> {
  const result: Deliverable[] = []
  let page = 1
  while (true) {
    const response = await getDeliverables(projectId, { page, pageSize: 100 })
    result.push(...response.items)
    if (result.length >= response.totalCount || response.items.length === 0) return result
    page += 1
  }
}

async function allPeriods(projectId: number): Promise<FinalPeriod[]> {
  const periods: FinalPeriod[] = []
  let page = 1
  while (true) {
    const response = await api.getFinalPeriods(projectId, page)
    periods.push(...response.items)
    if (periods.length >= response.totalCount || response.items.length === 0) return periods
    page += 1
  }
}

async function allEligibleVersions(deliverableId: number): Promise<DeliverableVersion[]> {
  const versions: DeliverableVersion[] = []
  let page = 1
  while (true) {
    const response = await getDeliverableVersions(deliverableId, page, 100)
    versions.push(...response.items.filter(item => item.status === 'SUBMITTED' || item.status === 'ACCEPTED'))
    if (page * 100 >= response.totalCount || response.items.length === 0) return versions
    page += 1
  }
}

function message(reason: unknown): string {
  if (reason instanceof HttpError) {
    const code = reason.problem?.code ?? reason.problem?.errorCode
    if (hasMappedHttpErrorCode(code)) return humanizeHttpError(reason)
    if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    if (reason.status === 403) return 'Hệ thống không cấp quyền thao tác với hồ sơ bàn giao này.'
    if (reason.status === 404) return 'Không tìm thấy hồ sơ hoặc gói bàn giao trong phạm vi hiện tại.'
    if (reason.status === 409) return 'Dữ liệu hoặc hạn nộp đã thay đổi. Dữ liệu mới đã được tải lại; hãy kiểm tra trước khi thao tác tiếp.'
    if (reason.status === 422 || reason.status === 400) return 'Thông tin bàn giao chưa hợp lệ hoặc chưa đáp ứng điều kiện hiện tại. Kiểm tra checklist, phiên bản đã chọn và thời hạn rồi thử lại.'
  }
  return 'Không thể xử lý hồ sơ bàn giao. Vui lòng thử lại.'
}

const blockerLabels: Record<string, string> = {
  LEADER_REQUIRED: 'Chỉ trưởng nhóm được chuẩn bị và nộp bản cuối',
  PROJECT_NOT_ACTIVE: 'Đồ án chưa ở trạng thái đang thực hiện',
  ACADEMIC_SCOPE_INACTIVE: 'Phạm vi học vụ của đồ án chưa còn hiệu lực',
  FINAL_SUBMISSION_PERIOD_REQUIRED: 'Chưa đến đợt bàn giao cuối đang hiệu lực',
  SEMESTER_CLOSED: 'Học kỳ đã đóng',
  PERIOD_INACTIVE: 'Đợt bàn giao cuối chưa hoạt động',
  WINDOW_NOT_STARTED: 'Chưa đến thời gian mở bàn giao cuối',
  WINDOW_CLOSED: 'Đã hết thời gian bàn giao cuối',
  AMBIGUOUS_FINAL_SUBMISSION_WINDOW: 'Có nhiều cửa sổ bàn giao cuối trùng thời gian; cần cán bộ học vụ xử lý',
  ALREADY_SUBMITTED: 'Gói cuối đã được nộp và khóa',
  DRAFT_REQUIRED: 'Chưa có bản nháp bàn giao',
  REQUIREMENTS_NOT_CONFIGURED: 'Bộ môn chưa cấu hình hạng mục bắt buộc',
  VERSION_NOT_IN_PROJECT: 'Có phiên bản sản phẩm không thuộc đồ án',
  EMPTY_PACKAGE: 'Gói bàn giao chưa chọn phiên bản sản phẩm',
  DUPLICATE_DELIVERABLE_VERSION: 'Một hạng mục đang có nhiều phiên bản trong gói',
  GATE_3_NOT_PASSED: 'Cổng Gate 3 (và các cổng chặn bảo vệ) chưa đạt PASSED',
  FINAL_LOCK_PENDING: 'Hồ sơ đang chờ GVHD chính ký khóa — tạm khóa chỉnh sửa bản nháp',
  COLD_PACKAGE_INCOMPLETE: 'Hồ sơ chấm nguội (Cold) chưa nộp đủ các đầu mục bắt buộc',
  COLD_REPORT_REQUIRED: 'Chưa nộp đủ hồ sơ chấm nguội (Cold) bắt buộc',
  LEGACY_ONE_STEP_FINAL_LOCK_DISABLED: 'Hệ thống áp dụng quy trình khóa 2 bước (Trưởng nhóm gửi duyệt → GVHD chính ký khóa)',
}
const describeBlocker = (code: string, deliverables: Deliverable[] = []) => {
  const [kind, id] = code.split(':', 2)
  const numericId = Number(id)
  const matchedDeliverable = Number.isInteger(numericId) ? deliverables.find(d => d.id === numericId)?.title : undefined
  if (kind === 'VERSION_INELIGIBLE') return 'Một phiên bản đã chọn chưa hợp lệ để bàn giao'
  if (kind === 'FILE_CONTENT_INVALID') return 'Một tệp đính kèm không còn hợp lệ để bàn giao'
  if (kind === 'REQUIRED_DELIVERABLE_MISSING') return matchedDeliverable ? `Thiếu phiên bản hợp lệ cho hạng mục bắt buộc: ${matchedDeliverable}` : 'Thiếu phiên bản hợp lệ cho một hạng mục bắt buộc'
  return blockerLabels[code] ?? 'Điều kiện bàn giao chưa được đáp ứng. Tải lại danh sách kiểm tra.'
}

export function StudentFinalSubmissionPage() {
  const journey = useStudentJourney()
  if (journey.isLoading) return <PageLoading label="Đang tải hồ sơ bàn giao…" />
  if (!journey.project) return <WorkspacePage title="Bàn giao cuối đồ án" eyebrow="Hoàn tất đồ án"><p role="alert" className="rounded-lg border border-status-warning-border bg-status-warning-bg p-5 text-sm text-status-warning-text">Không tìm thấy đồ án thuộc nhóm hiện tại.</p></WorkspacePage>
  return <FinalSubmissionWorkspace key={journey.project.id} projectId={journey.project.id} projectStatus={journey.project.status} onSubmitted={journey.refreshAll} />
}

function FinalSubmissionWorkspace({ projectId, projectStatus, onSubmitted }: { projectId: number; projectStatus: string; onSubmitted: () => Promise<void> }) {
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
  const [periods, setPeriods] = useState<FinalPeriod[]>([])
  const [draft, setDraft] = useState<FinalDraft | null>(null)
  const [checklist, setChecklist] = useState<FinalChecklist | null>(null)
  const [locked, setLocked] = useState<LockedFinalSubmission | null>(null)
  const [lockStatus, setLockStatus] = useState<PreDefenseLockStatusDto | null>(null)
  const [deliverables, setDeliverables] = useState<Deliverable[]>([])
  const [versions, setVersions] = useState<DeliverableVersion[]>([])
  const [loadingVersions, setLoadingVersions] = useState(false)
  const [selectedDeliverableId, setSelectedDeliverableId] = useState<number | null>(null)
  const [selectedVersionIds, setSelectedVersionIds] = useState<Record<number, number>>({})
  const [versionNumberById, setVersionNumberById] = useState<Record<number, number>>({})
  const [periodId, setPeriodId] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploadingDeliverableId, setUploadingDeliverableId] = useState<number | null>(null)
  const [showOptionalDeliverables, setShowOptionalDeliverables] = useState(false)
  const [coldSummary, setColdSummary] = useState<ColdSummarySnapshot | null>(null)
  const [coldRefreshKey, setColdRefreshKey] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const deliverableFileInputRefs = useRef<Record<number, HTMLInputElement | null>>({})

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true)
      setLoaded(false)
      setDraft(null); setChecklist(null); setLocked(null); setLockStatus(null); setDeliverables([])
    }
    try {
      const [periodOptions, nextDraft, nextChecklist, nextLocked, nextDeliverables, nextLockStatus] = await Promise.all([
        allPeriods(projectId), api.getFinalDraft(projectId), api.getFinalChecklist(projectId),
        api.getLockedFinalSubmission(projectId), allDeliverables(projectId),
        getPreDefenseLockStatus(projectId).catch(() => null),
      ])
      setPeriods(periodOptions)
      setDraft(nextDraft)
      setChecklist(nextChecklist)
      setLocked(nextLocked)
      setLockStatus(nextLockStatus)
      setDeliverables(nextDeliverables)
      setPeriodId(nextDraft?.projectPeriodId ?? periodOptions.find(item => item.canPrepareDraft)?.id ?? null)
      setNotes(nextDraft?.notes ?? '')
      setSelectedVersionIds(Object.fromEntries(nextDraft?.items.map(item => [item.deliverableId, item.deliverableVersionId]) ?? []))
      setVersionNumberById(Object.fromEntries(nextDraft?.items.map(item => [item.deliverableVersionId, item.versionNumber]) ?? []))
      setConfirmed(false)
      setLoaded(true)
      setError(null)
      if (silent) setColdRefreshKey(k => k + 1)
    } catch (reason) { setError(message(reason)) }
    finally { if (!silent) setLoading(false) }
  }, [projectId])
  useEffect(() => { void load(false) }, [load])

  const chooseDeliverable = async (id: number) => {
    setSelectedDeliverableId(id || null)
    setVersions([])
    if (!id) return
    setLoadingVersions(true)
    try {
      const nextVersions = await allEligibleVersions(id)
      setVersions(nextVersions)
      setVersionNumberById(current => ({
        ...current,
        ...Object.fromEntries(nextVersions.map(v => [v.id, v.versionNumber])),
      }))
    }
    catch (reason) { setError(message(reason)) }
    finally { setLoadingVersions(false) }
  }

  const run = async (operation: () => Promise<unknown>, submitted = false, successNotice?: string) => {
    setBusy(true)
    setError(null)
    try {
      await operation()
      await load(true)
      if (successNotice) setNotice(successNotice)
      if (submitted) await onSubmitted()
    }
    catch (reason) { if (reason instanceof HttpError && reason.status === 409) await load(true); setError(message(reason)) }
    finally { setBusy(false) }
  }

  const isDraftDirty = Boolean(
    draft
      ? (periodId !== draft.projectPeriodId
        || notes.trim() !== (draft.notes ?? '').trim()
        || JSON.stringify(Object.entries(selectedVersionIds).sort(([a], [b]) => Number(a) - Number(b)))
          !== JSON.stringify(draft.items.map(i => [String(i.deliverableId), i.deliverableVersionId]).sort(([a], [b]) => Number(a) - Number(b))))
      : (notes.trim().length > 0 || Object.keys(selectedVersionIds).length > 0),
  )

  const saveDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (projectStatus !== 'ACTIVE') { setError('Đồ án đã kết thúc giai đoạn thực hiện. Bạn có thể xem bản bàn giao đã chốt nếu được cấp quyền.'); return }
    if (!periodId) { setError('Chọn đợt bàn giao do hệ thống cho phép.'); return }
    const body = { projectPeriodId: periodId, notes: notes.trim() || null, deliverableVersionIds: Object.values(selectedVersionIds) }
    setNotice(null)
    void run(
      () => draft
        ? api.updateFinalDraft(projectId, { ...body, concurrencyToken: draft.concurrencyToken })
        : api.createFinalDraft(projectId, body),
      false,
      draft ? 'Đã lưu thay đổi bản nháp bàn giao cuối.' : 'Đã tạo bản nháp bàn giao cuối.',
    )
  }

  const lockWorkflowStatus = lockStatus?.lockWorkflowStatus ?? draft?.lockWorkflowStatus ?? 'OPEN'
  const isPendingSupervisorLock = lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK'
  const preDefenseBlockers = lockStatus?.blockers ?? []
  const effectiveDraftToken = lockStatus?.draftConcurrencyToken ?? checklist?.draftConcurrencyToken ?? draft?.concurrencyToken ?? null
  const noRequiredDeliverablesConfigured = Boolean(lockStatus && checklist && checklist.items.length === 0)
  const coldSatisfiesEmptyFinalPackage = Boolean(
    noRequiredDeliverablesConfigured
    && !preDefenseBlockers.some(code => code.startsWith('COLD_REPORT_REQUIRED:') || code === 'EMPTY_PACKAGE' || code.startsWith('REQUIRED_DELIVERABLE_MISSING:'))
    && (coldSummary?.applied ? coldSummary.allRequiredDone : Boolean(lockStatus?.coldPackageId)),
  )
  const effectiveChecklistBlockers = (checklist?.blockers ?? []).filter(code => {
    if (lockStatus && code === 'REQUIREMENTS_NOT_CONFIGURED') return false
    if (coldSatisfiesEmptyFinalPackage && (code === 'EMPTY_PACKAGE' || code === 'DRAFT_REQUIRED')) return false
    return true
  })
  const mergedBlockerCodes = Array.from(new Set([...effectiveChecklistBlockers, ...preDefenseBlockers]))
  const legacyOnlyRequirementsMissing = Boolean(
    lockStatus
    && checklist
    && checklist.blockers.length > 0
    && checklist.blockers.every(code =>
      code === 'REQUIREMENTS_NOT_CONFIGURED'
      || (coldSatisfiesEmptyFinalPackage && (code === 'EMPTY_PACKAGE' || code === 'DRAFT_REQUIRED')),
    ),
  )
  const canPrepareDraft = !isPendingSupervisorLock && projectStatus === 'ACTIVE' && (draft ? draft.canEdit : periods.some(item => item.canPrepareDraft))
  const canAutoCreateDraftForLock = Boolean(coldSatisfiesEmptyFinalPackage && !effectiveDraftToken && projectStatus === 'ACTIVE' && !isPendingSupervisorLock)
  const canSubmit = !isPendingSupervisorLock
    && projectStatus === 'ACTIVE'
    && (Boolean(effectiveDraftToken) || canAutoCreateDraftForLock)
    && preDefenseBlockers.length === 0
    && effectiveChecklistBlockers.length === 0
    && (Boolean(checklist?.canSubmit) || (legacyOnlyRequirementsMissing && (Boolean(draft) || canAutoCreateDraftForLock)) || (!checklist && Boolean(lockStatus && draft)))
  const submissionReasons = (checklist || lockStatus) ? [
    ...mergedBlockerCodes.map(code => describeBlocker(code, deliverables)),
    ...(isPendingSupervisorLock ? [blockerLabels.FINAL_LOCK_PENDING] : []),
    ...(projectStatus !== 'ACTIVE' && !mergedBlockerCodes.includes('PROJECT_NOT_ACTIVE') ? ['Đồ án chưa ở trạng thái đang thực hiện'] : []),
    ...(!canSubmit && mergedBlockerCodes.length === 0 && !isPendingSupervisorLock && projectStatus === 'ACTIVE'
      ? [effectiveDraftToken ? 'Danh mục kiểm tra chưa xác nhận đủ điều kiện gửi duyệt khóa.' : 'Hãy tạo và lưu bản nháp bàn giao cuối trước khi gửi duyệt khóa.']
      : []),
  ] : []

  const handleInlineDeliverableUpload = async (item: Deliverable, file: File) => {
    setUploadingDeliverableId(item.id)
    setError(null)
    setNotice(null)
    try {
      const uploaded = await submitDeliverableVersion(item.id, item.latestVersion, file)
      const nextSelected = { ...selectedVersionIds, [item.id]: uploaded.id }
      setSelectedVersionIds(nextSelected)
      setVersionNumberById(current => ({ ...current, [uploaded.id]: uploaded.versionNumber }))

      // Automatically attach the uploaded version to the final submission draft when editable
      const targetPeriodId = periodId ?? periods.find(p => p.canPrepareDraft)?.id ?? null
      if (canPrepareDraft && targetPeriodId) {
        const draftBody = {
          projectPeriodId: targetPeriodId,
          notes: notes.trim() || null,
          deliverableVersionIds: Object.values(nextSelected),
        }
        if (draft) {
          await api.updateFinalDraft(projectId, { ...draftBody, concurrencyToken: draft.concurrencyToken })
        } else {
          await api.createFinalDraft(projectId, draftBody)
        }
      }
      await load(true)
      setNotice(`Đã tải lên tệp cho hạng mục "${item.title}" (phiên bản v${uploaded.versionNumber}) và tự động đưa vào gói bàn giao cuối.`)
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) await load(true)
      setError(message(reason))
    } finally {
      setUploadingDeliverableId(null)
      const input = deliverableFileInputRefs.current[item.id]
      if (input) input.value = ''
    }
  }

  const handleRequestTwoStepLock = async () => {
    if (!canSubmit) return
    const decision = await requestConfirmation({
      title: 'Gửi duyệt khóa hồ sơ cho GVHD Chính?',
      description: 'Sau khi gửi, toàn bộ hạng mục bàn giao cuối và hồ sơ Chấm nguội sẽ được chuyển tới GVHD Chính kiểm tra và ký khóa. Khi GVHD Chính xác nhận, hồ sơ sẽ tự động chuyển sang Khoa/Bộ môn để phân công người chấm.',
      confirmLabel: 'Gửi duyệt khóa cho GVHD',
    })
    if (decision === null) return
    setNotice(null)
    await run(async () => {
      let tokenToLock = effectiveDraftToken ?? undefined
      if (isDraftDirty && periodId && canPrepareDraft) {
        const body = { projectPeriodId: periodId, notes: notes.trim() || null, deliverableVersionIds: Object.values(selectedVersionIds) }
        const saved = draft
          ? await api.updateFinalDraft(projectId, { ...body, concurrencyToken: draft.concurrencyToken })
          : await api.createFinalDraft(projectId, body)
        tokenToLock = saved.concurrencyToken
      }
      await requestFinalLock(projectId, tokenToLock)
    }, true, 'Đã gửi yêu cầu khóa hồ sơ tới GVHD Chính. Khi GVHD ký khóa, hồ sơ sẽ tự động chuyển sang Khoa phân công người chấm.')
  }

  const formatVersionBadge = (versionId: number | null, explicitNumber?: number | null) => {
    if (!versionId) return 'chưa chọn'
    const num = explicitNumber ?? versionNumberById[versionId]
    return num ? `phiên bản v${num}` : 'đã chọn phiên bản'
  }

  return <WorkspacePage
    size="wide"
    className="space-y-5"
    title="Bàn giao cuối đồ án"
    eyebrow="Hoàn tất đồ án"
    description="Chuẩn bị các phiên bản sản phẩm và gửi yêu cầu khóa 2 bước cho GVHD Chính."
    action={
      <Button variant="secondary" size="sm" icon="refresh" aria-label="Làm mới" disabled={loading || busy} onClick={() => void load()} />
    }
  >
    {confirmationDialog}
    {error && <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{error} <button type="button" className="min-h-11 font-semibold underline" onClick={() => void load()}>Tải lại</button></p>}
    {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
    {loading && <ListLoading label="Đang tải hồ sơ bàn giao…" />}
    {!loading && loaded && locked && (
      <div className="space-y-5">
        <LockedPackageView projectId={projectId} packageData={locked} lockStatus={lockStatus} projectStatus={projectStatus} />
        <InlineColdSubmissionSection projectId={projectId} mode="readonly" fullPageLink="/project/cold-reports" />
      </div>
    )}
    {!loading && loaded && !locked && <>
      <section aria-label="Quy trình nộp và duyệt bàn giao cuối kỳ" className="rounded-xl border border-hairline bg-card p-4 shadow-2xs">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: '1',
              title: 'Nộp hạng mục bàn giao',
              desc: checklist && checklist.items.length > 0
                ? `${checklist.items.filter(i => i.isComplete).length}/${checklist.items.length} hạng mục Bộ môn yêu cầu`
                : 'Tùy chọn / theo yêu cầu Bộ môn',
              done: Boolean(checklist ? checklist.items.every(i => i.isComplete) : false),
            },
            {
              step: '2',
              title: 'Nộp hồ sơ Chấm nguội',
              desc: coldSummary?.applied
                ? `${coldSummary.requiredDone}/${coldSummary.requiredTotal} báo cáo bắt buộc`
                : 'Theo mẫu ngành do Bộ môn áp dụng',
              done: Boolean(!coldSummary?.applied || coldSummary.allRequiredDone),
            },
            {
              step: '3',
              title: 'GVHD Chính duyệt & ký khóa',
              desc: isPendingSupervisorLock ? 'Đang chờ GVHD Chính ký khóa' : 'Khóa đồng thời Final + Cold',
              done: false,
              active: isPendingSupervisorLock || canSubmit,
            },
            {
              step: '4',
              title: 'Khoa phân công người chấm',
              desc: 'Tự động chuyển sau khi GVHD ký khóa',
              done: false,
            },
          ].map(item => (
            <li
              key={item.step}
              className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${
                item.done
                  ? 'border-status-success-border bg-status-success-bg/50'
                  : item.active
                    ? 'border-primary/30 bg-primary-subtle/50'
                    : 'border-hairline bg-canvas'
              }`}
            >
              <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                item.done
                  ? 'bg-status-success-text text-white'
                  : item.active
                    ? 'bg-primary text-white'
                    : 'border border-hairline bg-card text-ink-muted'
              }`}>
                {item.done ? '✓' : item.step}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">{item.title}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{item.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <StatTileRow
        tiles={[
          {
            icon: 'inventory_2',
            label: 'Trạng thái bàn giao',
            value: isPendingSupervisorLock ? 'Chờ GVHD ký khóa' : draft ? 'Đang soạn nháp' : 'Chưa khởi tạo',
            hero: true,
            caption: isPendingSupervisorLock
              ? 'Đã gửi Bước 1; chờ GVHD Chính ký khóa hoặc trả về sửa.'
              : canSubmit ? 'Sẵn sàng gửi duyệt khóa cho GVHD Chính.' : 'Hoàn thiện checklist trước khi gửi duyệt khóa.',
          },
          { icon: 'checklist', label: 'Hạng mục đã đủ', value: checklist ? `${checklist.items.filter(i => i.isComplete).length}/${checklist.items.length}` : '—', tone: 'success', caption: 'Theo danh mục yêu cầu bắt buộc.' },
          { icon: 'layers', label: 'Phiên bản đã chọn', value: Object.keys(selectedVersionIds).length, tone: 'info', caption: 'Số sản phẩm đính kèm vào gói cuối.' },
          { icon: 'warning', label: 'Điều kiện chưa đạt', value: submissionReasons.length, tone: submissionReasons.length > 0 ? 'warning' : 'success', caption: submissionReasons.length > 0 ? 'Cần xử lý trước khi khóa gói.' : 'Không còn vướng mắc.' },
        ]}
      />
      {isPendingSupervisorLock && (
        <InlineAlert tone="warning">
          <strong>Đang chờ GVHD Chính ký khóa:</strong> Trưởng nhóm đã gửi yêu cầu khóa gói bàn giao cuối. Biểu mẫu bản nháp tạm khóa chỉnh sửa cho tới khi GVHD ký khóa chính thức hoặc trả về để nhóm bổ sung.
        </InlineAlert>
      )}
      {!isPendingSupervisorLock && lockStatus?.lastReturnReason && (
        <InlineAlert tone="warning">
          <strong>GVHD Chính đã trả về hồ sơ để chỉnh sửa{lockStatus.lastReturnedAt ? ` (${formatDate(lockStatus.lastReturnedAt)})` : ''}:</strong>{' '}
          {lockStatus.lastReturnReason}
        </InlineAlert>
      )}
      {(draft?.editBlockers.includes('LEADER_REQUIRED') || checklist?.blockers.includes('LEADER_REQUIRED')) && (
        <div className="rounded-xl border border-primary/20 bg-primary-subtle p-4 text-xs text-primary shadow-2xs">
          <strong>Thông báo quyền hạn:</strong> Bạn đang đăng nhập với vai trò Thành viên nhóm. Quyền chuẩn bị bản nháp và gửi duyệt khóa gói bàn giao cuối thuộc về Trưởng nhóm. Bạn vẫn có thể tải tệp lên từng hạng mục và báo cáo Chấm nguội trong phạm vi của mình.
        </div>
      )}
      {deliverables.length > 0 && (() => {
        const requiredIdSet = new Set((checklist?.items ?? []).map(i => i.deliverableId))
        const requiredDeliverables = requiredIdSet.size > 0
          ? deliverables.filter(item => requiredIdSet.has(item.id))
          : deliverables
        const optionalDeliverables = requiredIdSet.size > 0
          ? deliverables.filter(item => !requiredIdSet.has(item.id))
          : []
        const renderDeliverableRow = (item: Deliverable) => {
          const reqEntry = checklist?.items.find(i => i.deliverableId === item.id)
          const isRequired = Boolean(reqEntry)
          const selectedVerId = selectedVersionIds[item.id] ?? reqEntry?.selectedVersionId ?? null
          const isUploading = uploadingDeliverableId === item.id
          const canUploadHere = projectStatus === 'ACTIVE' && !isPendingSupervisorLock && item.status !== 'ACCEPTED' && item.status !== 'CLOSED'
          return (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas px-3.5 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`material-symbols-outlined text-[18px] ${selectedVerId ? 'text-status-success-text' : 'text-ink-muted'}`} aria-hidden="true">
                    {selectedVerId ? 'check_circle' : 'radio_button_unchecked'}
                  </span>
                  <strong className="text-ink">{item.title}</strong>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    isRequired
                      ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                      : 'border-hairline bg-card text-ink-muted'
                  }`}>
                    {isRequired ? 'Bắt buộc bàn giao cuối kỳ' : 'Tùy chọn (không bắt buộc)'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {selectedVerId
                    ? `Đang chọn ${formatVersionBadge(selectedVerId, reqEntry?.selectedVersionNumber)} trong gói bàn giao`
                    : item.latestVersion > 0
                      ? `Đã có phiên bản v${item.latestVersion} · Hãy chọn trong Bản nháp hoặc tải bản mới`
                      : 'Chưa nộp tệp nào'}
                  {item.dueAt ? ` · Hạn: ${formatDate(item.dueAt)}` : ''}
                </p>
              </div>
              {canUploadHere && (
                <div className="flex items-center gap-2">
                  <input
                    ref={el => { deliverableFileInputRefs.current[item.id] = el }}
                    type="file"
                    className="sr-only"
                    aria-label={`Tải tệp cho hạng mục ${item.title}`}
                    onChange={e => {
                      const file = e.target.files?.[0]
                      if (file) void handleInlineDeliverableUpload(item, file)
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy || uploadingDeliverableId !== null}
                    onClick={() => deliverableFileInputRefs.current[item.id]?.click()}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-primary/30 bg-primary-subtle px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">upload_file</span>
                    <span>{isUploading ? 'Đang tải lên…' : item.latestVersion > 0 ? 'Tải bản mới' : 'Tải tệp & Nộp'}</span>
                  </button>
                </div>
              )}
            </li>
          )
        }

        return (
          <section className="workspace-surface workspace-surface-padding space-y-3" aria-label="Nộp nhanh hạng mục bàn giao">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-ink">
                  {requiredIdSet.size > 0
                    ? `1. Hạng mục bắt buộc bàn giao cuối kỳ (${requiredDeliverables.length})`
                    : '1. Hạng mục cần nộp bàn giao cuối kỳ'}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {requiredIdSet.size > 0
                    ? 'Chỉ cần nộp đủ các hạng mục bắt buộc do Khoa/Bộ môn quy định bên dưới — hệ thống tự động gắn phiên bản mới nhất vào bản nháp bàn giao.'
                    : 'Tải tệp trực tiếp cho từng hạng mục do Khoa/Bộ môn tạo hoặc của nhóm — hệ thống tự động gắn phiên bản mới nhất vào bản nháp bàn giao.'}
                </p>
              </div>
              <Link to="/project/deliverables" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs font-semibold text-ink-soft hover:border-primary/40 hover:text-primary">
                <span>Quản lý chi tiết hạng mục</span>
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">open_in_new</span>
              </Link>
            </div>
            <ul className="space-y-2 text-sm">
              {requiredDeliverables.map(renderDeliverableRow)}
            </ul>
            {optionalDeliverables.length > 0 && (
              <div className="rounded-xl border border-dashed border-hairline bg-canvas/40 p-3 space-y-2.5">
                <button
                  type="button"
                  aria-expanded={showOptionalDeliverables}
                  onClick={() => setShowOptionalDeliverables(prev => !prev)}
                  className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-ink-soft hover:text-primary"
                >
                  <span>
                    {showOptionalDeliverables
                      ? `Ẩn ${optionalDeliverables.length} hạng mục thực hiện khác (tùy chọn — không bắt buộc)`
                      : `Xem thêm ${optionalDeliverables.length} hạng mục thực hiện khác của nhóm (tùy chọn — không bắt buộc bàn giao cuối)`}
                  </span>
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {showOptionalDeliverables ? 'expand_less' : 'expand_more'}
                  </span>
                </button>
                {showOptionalDeliverables && (
                  <ul className="space-y-2 text-sm">
                    {optionalDeliverables.map(renderDeliverableRow)}
                  </ul>
                )}
              </div>
            )}
          </section>
        )
      })()}
      <InlineColdSubmissionSection
        projectId={projectId}
        mode="student"
        readOnlyLocked={isPendingSupervisorLock || projectStatus !== 'ACTIVE'}
        fullPageLink="/project/cold-reports"
        refreshKey={coldRefreshKey}
        onChanged={() => void load(true)}
        onSummaryChange={setColdSummary}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)] lg:items-stretch">
        <section className="workspace-surface workspace-surface-padding flex h-full flex-col"><h2 className="font-semibold text-ink">Bản nháp bàn giao</h2><p className="mt-1 text-sm text-ink-muted">Chọn rõ phiên bản của từng hạng mục hoặc bổ sung ghi chú gửi GVHD Chính.</p>
          <form className="mt-4 flex flex-1 flex-col space-y-4" onSubmit={saveDraft}>
            <label className="block text-sm font-medium text-ink-soft">Đợt bàn giao<select className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:bg-canvas disabled:text-ink-muted" value={periodId ?? ''} disabled={busy || !canPrepareDraft} onChange={event => setPeriodId(Number(event.target.value) || null)}><option value="">Chọn đợt</option>{periods.map(period => <option key={period.id} value={period.id} disabled={!period.canPrepareDraft && period.id !== draft?.projectPeriodId}>{period.name} · {displayLabel(period.status)}</option>)}</select></label>
            <label className="block text-sm font-medium text-ink-soft">Ghi chú<textarea className="mt-1 w-full rounded-lg border border-hairline bg-card p-3 font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:bg-canvas disabled:text-ink-muted" rows={3} maxLength={10000} value={notes} disabled={busy || !canPrepareDraft} onChange={event => setNotes(event.target.value)} /></label>
            <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium text-ink-soft">Hạng mục<select className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:bg-canvas disabled:text-ink-muted" value={selectedDeliverableId ?? ''} disabled={busy || !canPrepareDraft} onChange={event => void chooseDeliverable(Number(event.target.value))}><option value="">Chọn hạng mục</option>{deliverables.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="text-sm font-medium text-ink-soft">Phiên bản<select className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:bg-canvas disabled:text-ink-muted" value={selectedDeliverableId ? selectedVersionIds[selectedDeliverableId] ?? '' : ''} disabled={!selectedDeliverableId || loadingVersions || busy || !canPrepareDraft} onChange={event => { if (selectedDeliverableId) setSelectedVersionIds(current => ({ ...current, [selectedDeliverableId]: Number(event.target.value) })) }}><option value="">{loadingVersions ? 'Đang tải phiên bản hợp lệ…' : 'Chọn phiên bản hợp lệ'}</option>{versions.map(item => <option key={item.id} value={item.id}>v{item.versionNumber} · {item.status === 'ACCEPTED' ? 'Đã chấp nhận' : displayLabel(item.status)}</option>)}</select></label></div>
            {Object.keys(selectedVersionIds).length > 0 && (
              <ul className="space-y-2 text-sm">{Object.entries(selectedVersionIds).map(([deliverableId, versionId]) => <li key={deliverableId} className="workspace-record-row flex flex-wrap items-center justify-between gap-3"><span className="font-medium text-ink">{deliverables.find(item => item.id === Number(deliverableId))?.title ?? 'Hạng mục sản phẩm'} · <span className="text-primary">{formatVersionBadge(versionId)}</span></span><Button variant="ghost" size="sm" disabled={busy || !canPrepareDraft} onClick={() => setSelectedVersionIds(current => { const next = { ...current }; delete next[Number(deliverableId)]; return next })}>Bỏ</Button></li>)}</ul>
            )}
            {draft?.editBlockers.length ? <p className="text-sm text-status-warning-text">Không thể sửa: {draft.editBlockers.map(code => describeBlocker(code, deliverables)).join(', ')}</p> : null}
            <div className="mt-auto pt-2"><Button type="submit" variant="secondary" disabled={busy || !periodId || !canPrepareDraft}>{draft ? 'Lưu bản nháp' : 'Tạo bản nháp'}</Button></div>
          </form>
        </section>
        {(checklist || lockStatus) && <section className="workspace-surface workspace-surface-padding flex h-full flex-col"><h2 className="font-semibold text-ink">Kiểm tra trước khi bàn giao</h2><p className="mt-1 text-sm text-ink-muted">Hạn: {checklist?.deadline ? formatDate(checklist.deadline) : 'Chưa có'}</p>{checklist && checklist.items.length > 0 && <ul className="mt-3 space-y-2 text-sm">{checklist.items.map(item => <li key={item.deliverableId} className="workspace-record-row flex items-center justify-between gap-2"><span className="flex items-center gap-2"><span className={`material-symbols-outlined text-[18px] ${item.isComplete ? 'text-status-success-text' : 'text-ink-muted'}`} aria-hidden="true">{item.isComplete ? 'check_circle' : 'radio_button_unchecked'}</span><span>{item.title}</span></span><span className="text-xs font-semibold text-ink-muted">{formatVersionBadge(item.selectedVersionId, item.selectedVersionNumber)}</span></li>)}</ul>}<div id="final-submission-blockers" className="mt-4"><ActionVerdict actions={[{ code: 'SUBMIT_FINAL_PACKAGE', allowed: canSubmit, reasons: submissionReasons }]} actionCode="SUBMIT_FINAL_PACKAGE" status="ready" okLabel="Đủ điều kiện gửi duyệt khóa cho GVHD" blockedLabel="Chưa đủ điều kiện gửi duyệt khóa" /></div><label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={!canSubmit || busy} onChange={event => setConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-line-strong text-primary focus:ring-primary" /><span>Tôi xác nhận đã nộp đủ hạng mục bàn giao &amp; hồ sơ Chấm nguội, gửi GVHD Chính kiểm tra và ký khóa chuyển Khoa chấm điểm.</span></label><div className="mt-auto pt-4"><Button type="button" aria-describedby={!canSubmit && mergedBlockerCodes.length > 0 ? "final-submission-blockers" : undefined} disabled={!canSubmit || !confirmed || busy || (!effectiveDraftToken && !canAutoCreateDraftForLock)} onClick={() => void handleRequestTwoStepLock()}>{busy ? 'Đang gửi duyệt…' : 'Gửi duyệt khóa cho GVHD'}</Button></div></section>}
      </div>
      <SubmissionPreflightPanel projectId={projectId} target="FINAL_SUBMISSION" />
    </>}
  </WorkspacePage>
}

export function LockedPackageView({
  projectId,
  packageData,
  lockStatus,
  projectStatus,
  hideLockMetadata = false,
}: {
  projectId: number
  packageData: LockedFinalSubmission
  lockStatus?: PreDefenseLockStatusDto | null
  projectStatus?: string | null
  hideLockMetadata?: boolean
}) {
  const [error, setError] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [previewFile, setPreviewFile] = useState<{ id: number; fileName: string; contentType?: string; sizeBytes?: number } | null>(null)
  const normalizedProjectStatus = (projectStatus ?? lockStatus?.projectStatus ?? '').toUpperCase()
  const isProjectFinalized = normalizedProjectStatus === 'COMPLETED' || normalizedProjectStatus === 'ARCHIVED'
  const download = async (fileId: number, fileName: string) => {
    setDownloadingId(fileId)
    try {
      const blob = await api.downloadLockedFile(projectId, fileId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setError(null)
    } catch { setError('Không thể tải tệp trong bản tổng hợp đã khóa.') }
    finally { setDownloadingId(null) }
  }
  return (
    <section className="rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-5 text-ink shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px] text-status-success-text" aria-hidden="true">verified</span>
          <h2 className="font-semibold text-ink">Gói đã khóa và nộp</h2>
        </div>
        <span className="inline-flex items-center rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text">
          {isProjectFinalized ? 'Đã hoàn tất & lưu trữ' : 'Đã khóa'}
        </span>
      </div>
      <p className="mt-1.5 text-sm text-ink-soft">
        Nộp lúc {formatDate(packageData.submittedAt)} · hạn {formatDate(packageData.deadline)} · {packageData.items.length > 0 ? `${packageData.items.length} phiên bản sản phẩm` : 'Chốt cùng hồ sơ Chấm nguội'}
      </p>
      <p className="mt-1 text-xs font-medium text-status-success-text">
        {isProjectFinalized
          ? 'Bản bàn giao đã chốt · Đồ án đã hoàn thành và công bố kết quả chính thức; hồ sơ chỉ được xem.'
          : lockStatus?.lockedBySupervisorId && !lockStatus?.forceLockReason
            ? 'Bản bàn giao đã được GVHD Chính duyệt & ký khóa · Tự động chuyển sang Khoa/Bộ môn để phân công người chấm.'
            : 'Bản bàn giao đã chốt · Không có thao tác sửa, xóa hoặc nộp lại.'}
      </p>
      {!hideLockMetadata && lockStatus?.coldManifestSha256 && (
        <p className="mt-2 rounded-lg border border-hairline bg-canvas px-3 py-2 font-mono text-xs text-ink-soft break-all">
          <strong>ColdManifest SHA-256:</strong> {lockStatus.coldManifestSha256}
        </p>
      )}
      {!hideLockMetadata && lockStatus?.forceLockReason && (
        <p className="mt-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
          <strong>Khóa cưỡng chế bởi Khoa chủ trì:</strong> {lockStatus.forceLockReason}
        </p>
      )}
      {packageData.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg border border-hairline bg-canvas p-3 text-sm text-ink-soft"><strong>Ghi chú:</strong> {packageData.notes}</p>}
      {error && <InlineAlert tone="error" className="mt-3">{error}</InlineAlert>}
      <ul className="mt-3 space-y-3 text-sm">
        {packageData.items.map(item => (
          <li key={item.deliverableVersionId} className="rounded-lg border border-hairline bg-canvas p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-ink">{item.title} · phiên bản v{item.versionNumber}</strong>
              <span className="rounded-full border border-hairline bg-card px-2.5 py-1 text-xs text-ink-soft">
                {item.wasRequired ? 'Bắt buộc' : 'Tùy chọn'} · {item.statusAtSubmission === 'ACCEPTED' ? 'Đã chấp nhận' : displayLabel(item.statusAtSubmission)}
              </span>
            </div>
            {item.files.length === 0 ? (
              <p className="mt-2 text-xs text-ink-muted">Bản bàn giao này không có tệp để tải xuống.</p>
            ) : (
              <ul className="mt-2.5 space-y-1.5">
                {item.files.map(file => (
                  <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
                    <button
                      type="button"
                      className="inline-flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left font-semibold text-ink transition-colors hover:text-primary hover:underline"
                      onClick={() => setPreviewFile(file)}
                      title="Nhấn để xem trước tài liệu"
                    >
                      <span className="material-symbols-outlined shrink-0 text-[18px] text-primary" aria-hidden="true">description</span>
                      <span className="truncate">{file.fileName}</span>
                      {file.sizeBytes ? <span className="shrink-0 font-mono text-xs font-normal text-ink-muted">· {formatBytes(file.sizeBytes)}</span> : null}
                      <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={downloadingId !== null}
                        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-primary/25 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
                        onClick={() => setPreviewFile(file)}
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">visibility</span>
                        <span>Xem trước</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId !== null}
                        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-hairline bg-card px-2.5 py-1 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/35 hover:text-primary disabled:opacity-50"
                        onClick={() => void download(file.id, file.fileName)}
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">download</span>
                        <span>{downloadingId === file.id ? 'Đang tải…' : 'Tải xuống'}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {previewFile && (
        <DocumentPreviewModal
          open
          fileId={previewFile.id}
          fileName={previewFile.fileName}
          fileSize={previewFile.sizeBytes}
          contentType={previewFile.contentType}
          loadBlob={() => api.downloadLockedFile(projectId, previewFile.id)}
          loadSafePreview={signal => getFileSafePreview(previewFile.id, signal)}
          onDownload={() => void download(previewFile.id, previewFile.fileName)}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </section>
  )
}

function PendingDraftPackageView({ lockStatus }: { lockStatus: PreDefenseLockStatusDto }) {
  const [error, setError] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [previewFile, setPreviewFile] = useState<{ id: number; fileName: string; contentType?: string; sizeBytes?: number } | null>(null)
  const items = lockStatus.draftItems ?? []
  const isPending = lockStatus.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK'

  const download = async (fileId: number, fileName: string) => {
    setDownloadingId(fileId)
    try {
      const blob = await downloadDeliverableFile(fileId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setError(null)
    } catch { setError('Không thể tải tệp trong bản nháp bàn giao cuối.') }
    finally { setDownloadingId(null) }
  }

  return (
    <section className="rounded-xl border border-hairline border-l-4 border-l-primary bg-card p-5 text-ink shadow-xs" aria-label="Hồ sơ bản nháp chờ ký khóa">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">draft</span>
          <h2 className="font-semibold text-ink">
            {isPending ? 'Hồ sơ bản nháp chờ GVHD ký khóa' : 'Hồ sơ bản nháp hiện tại của nhóm'}
          </h2>
        </div>
        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
          isPending
            ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
            : 'border-hairline bg-canvas text-ink-soft'
        }`}>
          {isPending ? 'Chờ GVHD ký khóa' : 'Đang soạn nháp'}
        </span>
      </div>
      <p className="mt-1.5 text-sm text-ink-soft">
        {lockStatus.lockRequestedAt ? `Gửi yêu cầu khóa lúc ${formatDate(lockStatus.lockRequestedAt)} · ` : ''}
        {items.length} phiên bản sản phẩm trong bản nháp
      </p>
      <p className="mt-1 text-xs text-ink-muted">
        {isPending
          ? 'Kiểm tra trực tiếp từng tệp minh chứng bên dưới trước khi bấm Ký khóa Final & Cold hoặc Trả về nhóm chỉnh sửa.'
          : 'Nhóm vẫn đang chỉnh sửa bản nháp này trước khi gửi yêu cầu ký khóa.'}
      </p>
      {lockStatus.draftNotes && (
        <p className="mt-3 whitespace-pre-wrap rounded-lg border border-hairline bg-canvas p-3 text-sm text-ink-soft">
          <strong>Ghi chú bản nháp:</strong> {lockStatus.draftNotes}
        </p>
      )}
      {error && <InlineAlert tone="error" className="mt-3">{error}</InlineAlert>}
      {items.length === 0 ? (
        <p className="mt-3 rounded-lg border border-hairline bg-canvas p-4 text-sm text-ink-muted">
          Bản nháp hiện chưa chọn phiên bản sản phẩm nào.
        </p>
      ) : (
        <ul className="mt-3 space-y-3 text-sm">
          {items.map(item => (
            <li key={item.deliverableVersionId} className="rounded-lg border border-hairline bg-canvas p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-ink">{item.title} · phiên bản v{item.versionNumber}</strong>
                <span className="rounded-full border border-hairline bg-card px-2.5 py-1 text-xs text-ink-soft">
                  {item.wasRequired ? 'Bắt buộc' : 'Tùy chọn'} · {item.versionStatus === 'ACCEPTED' ? 'Đã chấp nhận' : displayLabel(item.versionStatus)}
                </span>
              </div>
              {item.files.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">Phiên bản này chưa có tệp đính kèm.</p>
              ) : (
                <ul className="mt-2.5 space-y-1.5">
                  {item.files.map(file => (
                    <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
                      <button
                        type="button"
                        className="inline-flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left font-semibold text-ink transition-colors hover:text-primary hover:underline"
                        onClick={() => setPreviewFile(file)}
                        title="Nhấn để xem trước tài liệu"
                      >
                        <span className="material-symbols-outlined shrink-0 text-[18px] text-primary" aria-hidden="true">description</span>
                        <span className="truncate">{file.fileName}</span>
                        {file.sizeBytes ? <span className="shrink-0 font-mono text-xs font-normal text-ink-muted">· {formatBytes(file.sizeBytes)}</span> : null}
                        <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={downloadingId !== null}
                          className="inline-flex min-h-9 items-center gap-1 rounded-md border border-primary/25 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
                          onClick={() => setPreviewFile(file)}
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">visibility</span>
                          <span>Xem trước</span>
                        </button>
                        <button
                          type="button"
                          disabled={downloadingId !== null}
                          className="inline-flex min-h-9 items-center gap-1 rounded-md border border-hairline bg-card px-2.5 py-1 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/35 hover:text-primary disabled:opacity-50"
                          onClick={() => void download(file.id, file.fileName)}
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">download</span>
                          <span>{downloadingId === file.id ? 'Đang tải…' : 'Tải xuống'}</span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {previewFile && (
        <DocumentPreviewModal
          open
          fileId={previewFile.id}
          fileName={previewFile.fileName}
          fileSize={previewFile.sizeBytes}
          contentType={previewFile.contentType}
          loadBlob={signal => downloadDeliverableFile(previewFile.id, signal)}
          loadSafePreview={signal => getFileSafePreview(previewFile.id, signal)}
          onDownload={() => void download(previewFile.id, previewFile.fileName)}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </section>
  )
}

/** Uses the locked-package endpoint and surfaces pending draft items for supervisor/department review before locking. */
export function FinalSubmissionViewerPage({
  backTo = '/projects/lifecycle',
  backLabel = 'Hồ sơ đồ án',
  departmentLeadActions = false,
  scopeNotice,
  topPanel,
}: {
  backTo?: string
  backLabel?: string
  departmentLeadActions?: boolean
  scopeNotice?: string
  topPanel?: ReactNode | ((reload: () => void) => ReactNode)
}) {
  const location = useLocation()
  const assignmentReturn = location.pathname.startsWith('/evaluator/') && typeof location.state?.assignmentReturn === 'string' && /^\/evaluator\/assignments\/[1-9]\d*$/.test(location.state.assignmentReturn) ? location.state.assignmentReturn : null
  const projectId = Number(useParams().projectId)
  const [projectMeta, setProjectMeta] = useState<{ code: string; title: string; status?: string | null } | null>(null)
  const [packageData, setPackageData] = useState<LockedFinalSubmission | null>(null)
  const [lockStatus, setLockStatus] = useState<PreDefenseLockStatusDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (!Number.isInteger(projectId) || projectId < 1) { setError('Mã đồ án không hợp lệ.'); setLoading(false); return }
    setLoading(true); setError(null); setPackageData(null); setLockStatus(null)
    try {
      const [result, proj, status] = await Promise.all([
        api.getLockedFinalSubmission(projectId),
        services.project?.getProject ? services.project.getProject(projectId).catch(() => null) : Promise.resolve(null),
        getPreDefenseLockStatus(projectId).catch(() => null),
      ])
      setPackageData(result)
      setLockStatus(status)
      if (proj) setProjectMeta({ code: proj.code, title: proj.title, status: proj.status })
    } catch (reason) { setError(message(reason)) }
    finally { setLoading(false) }
  }, [projectId])
  useEffect(() => { void load() }, [load])
  const effectiveProjectStatus = projectMeta?.status ?? lockStatus?.projectStatus ?? null
  const isProjectFinalized = ['COMPLETED', 'ARCHIVED'].includes((effectiveProjectStatus ?? '').toUpperCase())
  const isDepartmentRoute = location.pathname.startsWith('/department/')
  const hasLockPanelAbove = Boolean(
    (departmentLeadActions && Number.isInteger(projectId) && projectId > 0) || topPanel,
  )
  return (
    <WorkspacePage
      className="space-y-5"
      title="Gói bàn giao cuối"
      eyebrow={projectMeta?.code ?? 'Bàn giao cuối kỳ'}
      backTo={assignmentReturn ?? backTo}
      backLabel={assignmentReturn ? 'Quay lại chấm điểm' : backLabel}
      description={projectMeta ? `${projectMeta.title} · Nội dung và tệp trong bản bàn giao đã chốt.` : 'Nội dung và tệp trong bản bàn giao đã chốt.'}
      action={
        isDepartmentRoute && Number.isInteger(projectId) && projectId > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {isProjectFinalized ? (
              <>
                <ButtonLink to={`/department/projects/${projectId}/archive-view`} variant="secondary" icon="inventory">
                  Hồ sơ lưu trữ
                </ButtonLink>
                <ButtonLink to={`/department/projects/${projectId}/result`} variant="primary" icon="verified">
                  Xem kết quả đã công bố
                </ButtonLink>
              </>
            ) : (
              <Button variant="secondary" size="sm" icon="refresh" aria-label="Làm mới" disabled={loading} onClick={() => void load()} />
            )}
          </div>
        ) : undefined
      }
    >
      {scopeNotice && <InlineAlert tone="info">{scopeNotice}</InlineAlert>}
      {typeof topPanel === 'function' ? topPanel(() => { void load() }) : topPanel}
      {departmentLeadActions && Number.isInteger(projectId) && projectId > 0 && (
        <PreDefenseLockPanel
          projectId={projectId}
          mode="department"
          projectStatus={effectiveProjectStatus}
          onChanged={() => void load()}
        />
      )}
      {loading && <ListLoading label="Đang tải gói bàn giao đã khóa…" />}
      {error && (
        <InlineAlert
          tone="error"
          action={<button type="button" className="inline-flex min-h-8 items-center rounded-md px-2.5 py-1 text-xs font-bold text-primary hover:bg-card/80" onClick={() => void load()}>Tải lại</button>}
        >
          {error}
        </InlineAlert>
      )}
      {!loading && !error && !packageData && lockStatus && (lockStatus.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK' || (lockStatus.draftItems && lockStatus.draftItems.length > 0)) && (
        <PendingDraftPackageView lockStatus={lockStatus} />
      )}
      {!loading && !error && !packageData && !(lockStatus && (lockStatus.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK' || (lockStatus.draftItems && lockStatus.draftItems.length > 0))) && (
        <section className="rounded-2xl border border-hairline bg-card p-8 text-center shadow-xs">
          <span className="material-symbols-outlined text-4xl text-ink-muted" aria-hidden="true">inventory_2</span>
          <h2 className="mt-3 text-base font-semibold text-ink">Chưa có gói bàn giao cuối đã khóa</h2>
          <p className="mt-1 text-sm text-ink-muted">Đồ án chưa chốt gói bàn giao cuối kỳ.</p>
        </section>
      )}
      {!loading && packageData && (
        <LockedPackageView
          projectId={projectId}
          packageData={packageData}
          lockStatus={lockStatus}
          projectStatus={effectiveProjectStatus}
          hideLockMetadata={hasLockPanelAbove}
        />
      )}
      {!loading && !error && Number.isInteger(projectId) && projectId > 0 && (packageData || lockStatus) && (
        <InlineColdSubmissionSection
          projectId={projectId}
          mode="readonly"
          fullPageLink={
            location.pathname.startsWith('/department/')
              ? `/department/projects/${projectId}/cold-reports`
              : location.pathname.startsWith('/supervisor/')
                ? `/supervisor/projects/${projectId}/cold-reports`
                : undefined
          }
        />
      )}
    </WorkspacePage>
  )
}

export function FinalRequirementsPage() {
  const projectId = Number(useParams().projectId)
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
  const [projectMeta, setProjectMeta] = useState<{ code: string; title: string; status?: string | null } | null>(null)
  const [lockedPackage, setLockedPackage] = useState<LockedFinalSubmission | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [requirements, setRequirements] = useState<FinalRequirements | null>(null)
  const [deliverables, setDeliverables] = useState<Deliverable[]>([])
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [newTitle, setNewTitle] = useState('')
  const [newType, setNewType] = useState('REPORT')
  const [newDueAt, setNewDueAt] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [markNewAsRequired, setMarkNewAsRequired] = useState(true)
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [showOptionalWhenReadOnly, setShowOptionalWhenReadOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (!Number.isInteger(projectId) || projectId < 1) { setError('Mã đồ án không hợp lệ.'); setLoading(false); return }
    setLoading(true)
    setRequirements(null); setDeliverables([]); setLockedPackage(null)
    try {
      const [defs, items, proj, locked] = await Promise.all([
        api.getFinalRequirements(projectId),
        allDeliverables(projectId),
        services.project?.getProject ? services.project.getProject(projectId).catch(() => null) : Promise.resolve(null),
        typeof api.getLockedFinalSubmission === 'function'
          ? api.getLockedFinalSubmission(projectId).catch(() => null)
          : Promise.resolve(null),
      ])
      setRequirements(defs); setDeliverables(items); setSelectedIds(defs.items.map(item => item.deliverableId))
      setLockedPackage(locked)
      if (proj) setProjectMeta({ code: proj.code, title: proj.title, status: proj.status })
      setError(null)
    }
    catch (reason) { setError(message(reason)) }
    finally { setLoading(false) }
  }, [projectId])
  useEffect(() => { void load() }, [load])

  const normalizedStatus = (projectMeta?.status ?? '').toUpperCase()
  const isProjectFinalized = normalizedStatus === 'COMPLETED' || normalizedStatus === 'ARCHIVED'
  const isPackageLocked = Boolean(lockedPackage)
  const canEditRequirements = !isProjectFinalized && !isPackageLocked && (!normalizedStatus || normalizedStatus === 'ACTIVE')

  const createDeliverableItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canEditRequirements) return
    const trimmed = newTitle.trim()
    if (!trimmed) { setError('Vui lòng nhập tên hạng mục cần nộp.'); return }
    setCreating(true); setSuccess(null); setError(null)
    try {
      const dueIso = newDueAt ? new Date(newDueAt).toISOString() : null
      const created = await api.createRequiredDeliverable(projectId, {
        title: trimmed,
        description: newDescription.trim() || null,
        deliverableType: newType,
        dueAt: dueIso,
        markAsRequired: markNewAsRequired,
      })
      setNewTitle('')
      setNewDescription('')
      setNewDueAt('')
      await load()
      setSuccess(
        markNewAsRequired
          ? `Đã tạo hạng mục bắt buộc "${created.deliverable.title}". Sinh viên sẽ thấy và tải tệp lên trực tiếp tại trang Bàn giao cuối kỳ.`
          : `Đã tạo hạng mục "${created.deliverable.title}" cho đồ án.`,
      )
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) await load()
      setError(message(reason))
    } finally {
      setCreating(false)
    }
  }
  const save = async () => {
    if (!canEditRequirements) return
    if (!requirements || selectedIds.length === 0) { setError('Chọn ít nhất một hạng mục bắt buộc.'); return }
    setBusy(true); setSuccess(null); setError(null)
    try { await api.configureFinalRequirements(projectId, selectedIds, requirements.concurrencyToken); await load(); setSuccess('Đã lưu bộ yêu cầu bàn giao.') }
    catch (reason) { if (reason instanceof HttpError && reason.status === 409) await load(); setError(message(reason)) }
    finally { setBusy(false) }
  }
  const handleDeleteDeliverable = async (item: Deliverable) => {
    if (!canEditRequirements || deletingId !== null) return
    const decision = await requestConfirmation({
      title: `Xóa hạng mục "${item.title}"?`,
      description: 'Chỉ có thể xóa hạng mục chưa có phiên bản nộp nào (v0). Thao tác này sẽ gỡ hạng mục khỏi đồ án và khỏi danh sách sinh viên nhìn thấy.',
      confirmLabel: 'Xác nhận xóa',
      danger: true,
    })
    if (decision === null) return
    setDeletingId(item.id); setSuccess(null); setError(null)
    try {
      await deleteDeliverable(item.id)
      await load()
      setSuccess(`Đã xóa hạng mục chưa nộp "${item.title}" khỏi đồ án.`)
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) await load()
      setError(message(reason))
    } finally {
      setDeletingId(null)
    }
  }

  const requiredDeliverables = deliverables.filter(item => selectedIds.includes(item.id))
  const optionalDeliverables = deliverables.filter(item => !selectedIds.includes(item.id))

  const renderRequirementRow = (item: Deliverable, isSelected: boolean) => {
    const canDeleteItem = canEditRequirements && item.latestVersion === 0 && ['DRAFT', 'OPEN'].includes(item.status)
    return (
      <li key={item.id}>
        <div
          className={`flex min-h-11 items-center justify-between gap-3 rounded-lg border p-3 text-sm transition-colors ${
            isSelected
              ? 'border-status-success-border bg-status-success-bg/35'
              : 'border-hairline bg-card hover:bg-canvas'
          }`}
        >
          <label className={`flex min-w-0 flex-1 items-start gap-3 ${canEditRequirements ? 'cursor-pointer' : 'cursor-default'}`}>
            <input
              type="checkbox"
              checked={isSelected}
              disabled={!canEditRequirements || busy || creating || deletingId !== null}
              onChange={event => setSelectedIds(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))}
              className="mt-1 h-4 w-4 shrink-0 rounded border-hairline text-primary focus:ring-primary"
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{item.title}</span>
                {isSelected ? (
                  <span className="inline-flex items-center rounded-full border border-status-success-border bg-card px-2 py-0.5 text-[11px] font-semibold text-status-success-text">
                    Bắt buộc cuối kỳ
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-hairline bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                    {item.isSupervisorCreated ? 'Khoa / GVHD tạo' : 'Nhóm / AI tạo'}
                  </span>
                )}
              </span>
              {item.description ? <span className="mt-0.5 block whitespace-pre-line text-xs text-ink-muted line-clamp-2">{item.description}</span> : null}
            </span>
          </label>
          <div className="flex shrink-0 items-center gap-2">
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              item.latestVersion > 0
                ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                : 'border-hairline bg-canvas text-ink-muted'
            }`}>
              {item.latestVersion > 0 ? `Đã nộp v${item.latestVersion}` : 'Chưa nộp (v0)'}
            </span>
            {canDeleteItem && (
              <button
                type="button"
                disabled={busy || creating || deletingId !== null}
                aria-label={`Xóa hạng mục ${item.title}`}
                onClick={() => void handleDeleteDeliverable(item)}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-status-error-border bg-card px-2.5 py-1 text-xs font-semibold text-status-error-text transition-colors hover:bg-status-error-bg disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">delete</span>
                <span>{deletingId === item.id ? 'Đang xóa…' : 'Xóa'}</span>
              </button>
            )}
          </div>
        </div>
      </li>
    )
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Yêu cầu bàn giao"
      eyebrow={projectMeta?.code ?? 'Cấu hình bàn giao'}
      backTo="/department/portfolio"
      backLabel="Danh mục đồ án"
      description={projectMeta ? `${projectMeta.title} · Chọn các hạng mục bắt buộc nộp khi bàn giao cuối kỳ và quản lý các hạng mục chưa nộp.` : 'Tạo hạng mục cần nộp và cấu hình yêu cầu bàn giao cuối kỳ cho nhóm.'}
    >
      {confirmationDialog}
      {error && (
        <InlineAlert
          tone="error"
          action={<button type="button" className="inline-flex min-h-8 items-center rounded-md px-2.5 py-1 text-xs font-bold text-primary hover:bg-card/80" onClick={() => void load()}>Tải lại</button>}
        >
          {error}
        </InlineAlert>
      )}
      {success && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-hairline border-l-4 border-l-status-success-text bg-card p-4 text-sm text-ink shadow-xs">
          <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">check_circle</span>
          <span>{success}</span>
        </p>
      )}
      {!loading && !canEditRequirements && (
        <InlineAlert
          tone="success"
          action={
            <Link
              to={isProjectFinalized ? `/department/projects/${projectId}/result` : `/department/projects/${projectId}/final-submission`}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              <span>{isProjectFinalized ? 'Xem kết quả đã công bố' : 'Xem gói đã khóa'}</span>
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
            </Link>
          }
        >
          {isProjectFinalized ? (
            <>
              <strong>Đồ án đã hoàn thành &amp; công bố kết quả:</strong> Bộ yêu cầu bàn giao đã chốt và chuyển sang chế độ chỉ xem, không thể thêm, xóa hay chỉnh sửa.
            </>
          ) : (
            <>
              <strong>Gói bàn giao cuối đã được khóa:</strong> Không thể thay đổi danh sách yêu cầu bàn giao sau khi nhóm đã chốt nộp gói cuối kỳ.
            </>
          )}
        </InlineAlert>
      )}
      {loading && <ListLoading label="Đang tải yêu cầu…" />}
      {!loading && requirements && (
        <>
          {canEditRequirements && (
            <section className="rounded-xl border border-hairline bg-card p-5 shadow-xs space-y-4">
              <div>
                <h2 className="font-semibold text-ink">Tạo hạng mục cần nộp mới</h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Hạng mục tạo tại đây sẽ xuất hiện trực tiếp trong trang <strong>Bàn giao cuối kỳ</strong> của sinh viên để nhóm tải tệp lên cùng với hồ sơ Chấm nguội và gửi GVHD Chính ký khóa.
                </p>
              </div>
              <form className="space-y-3" onSubmit={e => void createDeliverableItem(e)}>
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="block text-xs font-semibold text-ink-soft md:col-span-2">
                    Tên hạng mục cần nộp *
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={newTitle}
                      disabled={creating || busy}
                      onChange={e => setNewTitle(e.target.value)}
                      placeholder="Ví dụ: Báo cáo khóa luận tổng hợp, Mã nguồn & tài liệu triển khai, Slide bảo vệ..."
                      className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-ink-soft">
                    Loại sản phẩm
                    <select
                      value={newType}
                      disabled={creating || busy}
                      onChange={e => setNewType(e.target.value)}
                      className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    >
                      <option value="REPORT">Báo cáo (REPORT)</option>
                      <option value="CODE">Mã nguồn (CODE)</option>
                      <option value="SLIDE">Slide thuyết trình (SLIDE)</option>
                      <option value="DOCUMENT">Tài liệu kỹ thuật (DOCUMENT)</option>
                      <option value="OTHER">Khác (OTHER)</option>
                    </select>
                  </label>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="block text-xs font-semibold text-ink-soft md:col-span-2">
                    Mô tả hướng dẫn (tùy chọn)
                    <input
                      type="text"
                      maxLength={2000}
                      value={newDescription}
                      disabled={creating || busy}
                      onChange={e => setNewDescription(e.target.value)}
                      placeholder="Yêu cầu định dạng tệp, nội dung bắt buộc phải có..."
                      className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-ink-soft">
                    Hạn nộp (tùy chọn)
                    <input
                      type="datetime-local"
                      value={newDueAt}
                      disabled={creating || busy}
                      onChange={e => setNewDueAt(e.target.value)}
                      className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-soft">
                    <input
                      type="checkbox"
                      checked={markNewAsRequired}
                      disabled={creating || busy}
                      onChange={e => setMarkNewAsRequired(e.target.checked)}
                      className="h-4 w-4 rounded border-hairline text-primary focus:ring-primary"
                    />
                    <span>Tự động đánh dấu là hạng mục bắt buộc bàn giao cuối kỳ</span>
                  </label>
                  <Button type="submit" icon="add" disabled={creating || busy || !newTitle.trim()}>
                    {creating ? 'Đang tạo…' : 'Tạo hạng mục cần nộp'}
                  </Button>
                </div>
              </form>
            </section>
          )}

          <section className="rounded-xl border border-hairline bg-card p-5 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-ink">Cấu hình hạng mục bắt buộc bàn giao</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Sinh viên chỉ bắt buộc nộp các mục được tích chọn bên dưới khi khóa gói bàn giao cuối kỳ.
                </p>
              </div>
              <span className="inline-flex items-center rounded-full border border-status-success-border bg-status-success-bg px-3 py-1 font-mono text-xs font-semibold text-status-success-text">
                {selectedIds.length} hạng mục bắt buộc{optionalDeliverables.length > 0 ? ` · ${optionalDeliverables.length} không bắt buộc` : ''}
              </span>
            </div>

            {deliverables.length === 0 ? (
              <p className="text-sm text-ink-muted">Đồ án chưa có hạng mục cần nộp. Sử dụng biểu mẫu phía trên để tạo hạng mục đầu tiên.</p>
            ) : (
              <div className="space-y-5">
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-status-success-text">
                    Đang yêu cầu bắt buộc bàn giao ({requiredDeliverables.length})
                  </h3>
                  {requiredDeliverables.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-hairline bg-canvas/50 p-3 text-xs text-ink-muted">
                      Chưa chọn hạng mục nào bắt buộc bàn giao cuối kỳ. Hãy tích chọn ít nhất 1 hạng mục bên dưới hoặc tạo mới.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {requiredDeliverables.map(item => renderRequirementRow(item, true))}
                    </ul>
                  )}
                </div>

                {optionalDeliverables.length > 0 && (
                  <div className="space-y-2 border-t border-hairline pt-4">
                    {!canEditRequirements ? (
                      <>
                        <button
                          type="button"
                          aria-expanded={showOptionalWhenReadOnly}
                          onClick={() => setShowOptionalWhenReadOnly(prev => !prev)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-hairline bg-canvas/40 px-3.5 py-2.5 text-left text-xs font-semibold text-ink-soft hover:border-primary/40 hover:text-primary"
                        >
                          <span>
                            {showOptionalWhenReadOnly
                              ? `Ẩn ${optionalDeliverables.length} hạng mục thực hiện khác của nhóm / AI tạo (không bắt buộc)`
                              : `Xem ${optionalDeliverables.length} hạng mục thực hiện khác của nhóm / AI tạo (không bắt buộc bàn giao cuối)`}
                          </span>
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            {showOptionalWhenReadOnly ? 'expand_less' : 'expand_more'}
                          </span>
                        </button>
                        {showOptionalWhenReadOnly && (
                          <ul className="space-y-2">
                            {optionalDeliverables.map(item => renderRequirementRow(item, false))}
                          </ul>
                        )}
                      </>
                    ) : (
                      <>
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                            Hạng mục thực hiện khác của nhóm / AI tạo ({optionalDeliverables.length})
                          </h3>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            Các mục dưới đây không bắt buộc khi nộp gói cuối kỳ (vẫn nằm trong mục Hạng mục cần nộp của nhóm). Tích chọn nếu muốn bắt buộc nộp, hoặc bấm Xóa đối với mục thừa chưa có tệp (v0).
                          </p>
                        </div>
                        <ul className="space-y-2">
                          {optionalDeliverables.map(item => renderRequirementRow(item, false))}
                        </ul>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {canEditRequirements && (
              <div className="border-t border-hairline pt-4">
                <Button
                  type="button"
                  disabled={busy || creating || deletingId !== null || !requirements || selectedIds.length === 0}
                  onClick={() => void save()}
                >
                  {busy ? 'Đang lưu…' : `Lưu yêu cầu (${selectedIds.length} mục bắt buộc)`}
                </Button>
              </div>
            )}
          </section>

          <InlineColdSubmissionSection
            projectId={projectId}
            mode="readonly"
            fullPageLink={`/department/projects/${projectId}/cold-reports`}
          />

          <div className="flex flex-wrap gap-2">
            <Link
              to={`/department/projects/${projectId}/cold-reports`}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-card px-3.5 py-2 text-sm font-semibold text-ink-soft transition-all hover:bg-canvas"
            >
              <span>Hồ sơ Chấm nguội (Cold)</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">fact_check</span>
            </Link>
            <Link
              to={`/department/projects/${projectId}/final-submission`}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-card px-3.5 py-2 text-sm font-semibold text-ink-soft transition-all hover:bg-canvas"
            >
              <span>Xem gói đã khóa</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
            </Link>
            <Link
              to={`/department/projects/${projectId}/evaluators`}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary/30 bg-primary-subtle px-3.5 py-2 text-sm font-semibold text-primary transition-all hover:bg-primary/15"
            >
              <span>Phân công người chấm</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">grading</span>
            </Link>
          </div>
        </>
      )}
    </WorkspacePage>
  )
}

function formatDate(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Không xác định' : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }) }
function formatBytes(value: number) { return value < 1024 ? `${value} B` : value < 1024 * 1024 ? `${Math.ceil(value / 1024)} KB` : `${(value / 1024 / 1024).toFixed(1)} MB` }

