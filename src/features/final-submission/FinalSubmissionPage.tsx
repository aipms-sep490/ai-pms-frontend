import { displayLabel } from '../../components/ui/display-label'
import { BackLink } from '../../components/ui/BackLink'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useStudentJourney } from '../../app/context'
import { AuthSessionContext } from '../auth/context/auth-session-context'
import { deleteDeliverable, downloadDeliverableFile, getDeliverables, getDeliverableVersions, submitDeliverableVersion } from '../../services/api/deliverables.api'
import { HttpError } from '../../services/http/http-client'
import { hasMappedHttpErrorCode, humanizeHttpError } from '../../services/http/humanize-http-error'
import { Button } from '../../components/ui/Button'
import { DateTimePicker } from '../../components/ui/DateTimePicker'
import { ButtonLink } from '../../components/ui/ButtonLink'
import { DocumentPreviewModal } from '../../components/ui/DocumentPreviewModal'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { getFileSafePreview } from '../../services/api/office-preview.api'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { ActionVerdict } from '../../components/ui/ActionVerdict'
import { ListLoading } from '../../components/ui/ListLoading'
import { PageLoading } from '../../components/ui/PageLoading'
import { ScanStatusBadge } from '../../components/ui/ScanStatusBadge'
import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
import { services } from '../../services/service-gateway'
import type { Deliverable, DeliverableVersion } from '../deliverables/deliverable-types'
import { getPreDefenseLockStatus, requestFinalLock, type PreDefenseLockStatusDto } from '../review-gates/api/project-checklists-api'
import { PreDefenseLockPanel } from './PreDefenseLockPanel'
import * as api from './final-submission-api'
import type { FinalChecklist, FinalDraft, FinalPeriod, FinalRequirements, LockedFinalSubmission } from './final-submission-api'
import { SubmissionPreflightPanel } from '../ai-suite/SubmissionPreflightPanel'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { SubnavLinkTabs } from '../../components/ui/SubnavTabs'
import { v5Label } from '../../shared/v5-terminology'
import { resolveMajorDisplayName } from '../../shared/major-labels'
import { splitProjectDisplayTitle } from '../../utils/projectDisplayTitle'

function getFinalFileStyle(fileName: string, contentType?: string): {
  cardClass: string
  tileKind: 'pdf' | 'archive' | 'doc'
  icon: string
} {
  const lower = fileName.toLowerCase()
  const mime = (contentType ?? '').toLowerCase()
  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    return { cardClass: 'ui-file-card--pdf', tileKind: 'pdf', icon: 'picture_as_pdf' }
  }
  if (lower.endsWith('.zip') || lower.endsWith('.rar') || mime.includes('zip')) {
    return { cardClass: 'ui-file-card--zip', tileKind: 'archive', icon: 'folder_zip' }
  }
  return { cardClass: 'ui-file-card--doc', tileKind: 'doc', icon: 'description' }
}

function resolveMentorMajorSummary(reviews?: NonNullable<PreDefenseLockStatusDto['mentorReviews']> | null): string | null {
  const list = reviews ?? []
  if (list.length === 0) return null
  const pending = list.filter((r) => r.decision !== 'APPROVED')
  const source = pending.length > 0 ? pending : list
  const names = Array.from(
    new Set(source.map((r) => resolveMajorDisplayName(r)).filter((n): n is string => Boolean(n))),
  )
  return names.length > 0 ? names.join(', ') : null
}

function shouldFetchLockedSubmission(
  status: PreDefenseLockStatusDto | null | undefined,
  fallbackProjectStatus?: string | null,
): boolean {
  if (!status) return true
  if (status.lockWorkflowStatus === 'LOCKED' || Boolean(status.finalSubmissionId)) return true
  const st = (status.projectStatus ?? fallbackProjectStatus ?? '').toUpperCase()
  return st === 'FINAL_SUBMISSION' || st === 'COMPLETED' || st === 'ARCHIVED'
}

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
  ALREADY_SUBMITTED: 'Hồ sơ cuối kỳ đã được xác nhận',
  DRAFT_REQUIRED: 'Chưa có bản nháp bàn giao',
  REQUIREMENTS_NOT_CONFIGURED: 'Khoa chưa cấu hình hạng mục bắt buộc',
  VERSION_NOT_IN_PROJECT: 'Có phiên bản sản phẩm không thuộc đồ án',
  EMPTY_PACKAGE: 'Gói bàn giao chưa chọn phiên bản sản phẩm',
  DUPLICATE_DELIVERABLE_VERSION: 'Một hạng mục đang có nhiều phiên bản trong gói',
  GATE_3_NOT_PASSED: 'Chặng 3 chưa đạt điều kiện bảo vệ',
  PEER_VOTING_REQUIRED: 'Nhóm chưa hoàn tất Đánh giá chéo thành viên',
  BOX_VOTING_INCOMPLETE: 'Nhóm chưa hoàn tất Đánh giá chéo thành viên',
  MENTOR_MKT_REVIEW_REQUIRED: 'Đang chờ Cố vấn chuyên ngành kiểm tra trước khi GVHD chính xác nhận',
  MENTOR_REVIEW_PENDING: 'Đang chờ Cố vấn chuyên ngành kiểm tra trước khi GVHD chính xác nhận',
  FINAL_LOCK_PENDING: 'Hồ sơ đang chờ xác nhận — tạm dừng chỉnh sửa bản nháp',
  LEGACY_ONE_STEP_FINAL_LOCK_DISABLED: 'Hệ thống áp dụng quy trình xác nhận nhiều bước trước khi nộp EduNext',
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
  const auth = useContext(AuthSessionContext)
  if (journey.isLoading) return <PageLoading label="Đang tải hồ sơ bàn giao…" />
  if (!journey.project) return (
    <div className="workspace-page workspace-flat workspace-page--wide space-y-5">
      <header className="ui-canvas-header">
        <div className="ui-canvas-header__left">
          <h1 className="ui-canvas-header__title">Nộp hồ sơ cuối kỳ</h1>
        </div>
      </header>
      <p role="alert" className="ui-tactile-card border-status-warning-border bg-status-warning-bg p-5 text-sm text-status-warning-text">Không tìm thấy đồ án thuộc nhóm hiện tại.</p>
    </div>
  )
  const currentUserId = journey.profile?.id ?? auth?.session?.user?.id ?? null
  const isTeamLeader = Boolean(
    currentUserId != null
    && journey.team?.members?.some(member => Number(member.userId) === Number(currentUserId) && member.isLeader),
  )
  return (
    <FinalSubmissionWorkspace
      key={journey.project.id}
      projectId={journey.project.id}
      projectStatus={journey.project.status}
      isTeamLeader={isTeamLeader}
      onSubmitted={journey.refreshAll}
    />
  )
}

function FinalSubmissionWorkspace({
  projectId,
  projectStatus,
  isTeamLeader,
  onSubmitted,
}: {
  projectId: number
  projectStatus: string
  isTeamLeader: boolean
  onSubmitted: () => Promise<void>
}) {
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
      // Fetch lock-status first so we avoid noisy 404 requests to GET /final-submission while still in draft.
      const nextLockStatus = await Promise.resolve(getPreDefenseLockStatus(projectId)).catch(() => null)
      const [periodOptions, nextDraft, nextChecklist, nextLocked, nextDeliverables] = await Promise.all([
        allPeriods(projectId),
        api.getFinalDraft(projectId),
        api.getFinalChecklist(projectId),
        shouldFetchLockedSubmission(nextLockStatus, projectStatus)
          ? api.getLockedFinalSubmission(projectId)
          : Promise.resolve(null),
        allDeliverables(projectId),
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
    } catch (reason) { setError(message(reason)) }
    finally { if (!silent) setLoading(false) }
  }, [projectId, projectStatus])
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
  const isPendingMentorCheck = lockWorkflowStatus === 'PENDING_MENTOR_CHECK'
  const isPendingSupervisorLock = lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK'
  const isPendingAnyApproval = isPendingMentorCheck || isPendingSupervisorLock
  const submissionCycle = lockStatus?.submissionCycle ?? draft?.submissionCycle ?? 0
  const submissionCycleLabel = submissionCycle > 0 ? `Đợt nộp #${submissionCycle}` : 'Chưa gửi đợt nộp'
  const flmPortalUrl = lockStatus?.externalPortals?.flmUrl?.trim() || 'https://flm.fpt.edu.vn'
  const eduNextPortalUrl = lockStatus?.externalPortals?.eduNextUrl?.trim() || 'https://fu-edunext.fpt.edu.vn'
  const boxVotingStatus = lockStatus?.boxVotingStatus ?? draft?.boxVotingStatus ?? null
  const isBoxVotingDone = !boxVotingStatus || ['CLOSED', 'EXEMPT', 'CLOSED_BY_OVERRIDE'].includes(boxVotingStatus.toUpperCase())
  const mentorReviews = lockStatus?.mentorReviews ?? draft?.mentorReviews ?? []
  const mentorMajorSummary = resolveMentorMajorSummary(mentorReviews)
  const mentorRoleLabel = mentorMajorSummary ? `Cố vấn ${mentorMajorSummary}` : 'Cố vấn chuyên ngành'
  const mentorPartLabel = mentorMajorSummary ? `phần ${mentorMajorSummary}` : 'phần chuyên ngành'
  const preDefenseBlockers = lockStatus?.blockers ?? []
  const effectiveDraftToken = lockStatus?.draftConcurrencyToken ?? checklist?.draftConcurrencyToken ?? draft?.concurrencyToken ?? null
  const effectiveChecklistBlockers = (checklist?.blockers ?? []).filter(code => {
    if (lockStatus && code === 'REQUIREMENTS_NOT_CONFIGURED') return false
    return true
  })
  const mergedBlockerCodes = Array.from(new Set([...effectiveChecklistBlockers, ...preDefenseBlockers]))
  const canPrepareDraft = !isPendingAnyApproval && projectStatus === 'ACTIVE' && (draft ? draft.canEdit : periods.some(item => item.canPrepareDraft))
  const canSubmit = !isPendingAnyApproval
    && projectStatus === 'ACTIVE'
    && Boolean(effectiveDraftToken)
    && preDefenseBlockers.length === 0
    && effectiveChecklistBlockers.length === 0
    && (Boolean(checklist?.canSubmit) || (!checklist && Boolean(lockStatus && draft)))
  const submissionReasons = (checklist || lockStatus) ? [
    ...mergedBlockerCodes.map(code => describeBlocker(code, deliverables)),
    ...(isPendingMentorCheck ? [`Đang chờ ${mentorRoleLabel} kiểm tra ${mentorPartLabel}`] : []),
    ...(isPendingSupervisorLock ? [blockerLabels.FINAL_LOCK_PENDING] : []),
    ...(projectStatus !== 'ACTIVE' && !mergedBlockerCodes.includes('PROJECT_NOT_ACTIVE') ? ['Đồ án chưa ở trạng thái đang thực hiện'] : []),
    ...(!canSubmit && mergedBlockerCodes.length === 0 && !isPendingAnyApproval && projectStatus === 'ACTIVE'
      ? [effectiveDraftToken ? 'Danh mục kiểm tra chưa xác nhận đủ điều kiện gửi xác nhận.' : 'Hãy tạo và lưu bản nháp bàn giao cuối trước khi gửi xác nhận.']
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
      title: 'Gửi xác nhận phiên bản cuối?',
      description: 'Hồ sơ bàn giao cuối kỳ sẽ được gửi tới Cố vấn chuyên ngành (nếu đồ án liên ngành) và GVHD chính kiểm tra, xác nhận phiên bản cuối trước khi nhóm nộp lên cổng EduNext.',
      confirmLabel: 'Gửi xác nhận phiên bản cuối',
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
      const lockRes = await requestFinalLock(projectId, tokenToLock)
      setLockStatus(lockRes)
      // Immediately re-fetch lock-status so mentorReviews & draftItems populate without requiring F5.
      const refreshedLockStatus = await Promise.resolve(getPreDefenseLockStatus(projectId)).catch(() => lockRes)
      if (refreshedLockStatus) setLockStatus(refreshedLockStatus)
    }, true, 'Đã gửi yêu cầu xác nhận phiên bản cuối. Sau khi được xác nhận, nhóm tải gói tài liệu và nộp chính thức lên EduNext.')
  }

  const formatVersionBadge = (versionId: number | null, explicitNumber?: number | null) => {
    if (!versionId) return 'chưa chọn'
    const num = explicitNumber ?? versionNumberById[versionId]
    return num ? `phiên bản v${num}` : 'đã chọn phiên bản'
  }

  const requiredProgressValue = checklist
    ? checklist.items.length > 0
      ? `${checklist.items.filter(i => i.isComplete).length}/${checklist.items.length}`
      : deliverables.length > 0
        ? `${Object.keys(selectedVersionIds).length}/${deliverables.length}`
        : 'Chưa cấu hình'
    : '—'
  const handoverStatusLabel = isPendingMentorCheck
    ? `Chờ ${mentorRoleLabel}`
    : isPendingSupervisorLock
      ? 'Chờ GVHD xác nhận'
      : draft
        ? 'Đang soạn thảo'
        : 'Chưa khởi tạo'
  const handoverSteps = [
    {
      step: 'Bước 1',
      title: 'Đánh giá chéo thành viên',
      desc: boxVotingStatus ? v5Label(boxVotingStatus, 'Chưa mở') : 'Hoàn tất trước khi gửi xác nhận',
      state: boxVotingStatus && isBoxVotingDone ? 'done' : !isBoxVotingDone ? 'current' : 'upcoming',
    },
    {
      step: 'Bước 2',
      title: `${mentorRoleLabel} kiểm tra`,
      desc: isPendingMentorCheck
        ? `Đang chờ kiểm tra ${mentorPartLabel}`
        : mentorReviews.length > 0 && mentorReviews.every(r => r.decision === 'APPROVED')
          ? `Đã xác nhận ${mentorPartLabel} đạt`
          : 'Áp dụng với đồ án liên ngành',
      state: mentorReviews.length > 0 && mentorReviews.every(r => r.decision === 'APPROVED')
        ? 'done'
        : isPendingMentorCheck
          ? 'current'
          : 'upcoming',
    },
    {
      step: 'Bước 3',
      title: 'GVHD chính xác nhận',
      desc: isPendingSupervisorLock ? 'Đang chờ GVHD chính xác nhận' : 'Chốt phiên bản cuối',
      state: isPendingSupervisorLock || canSubmit ? 'current' : 'upcoming',
    },
    {
      step: 'Bước 4',
      title: 'Nộp EduNext & Biên nhận',
      desc: 'Tải gói nộp và lưu mã biên nhận',
      state: (lockStatus?.edunextReceipt?.receiptCode || lockStatus?.edunextReceipt?.submissionUrl) ? 'done' : 'upcoming',
    },
  ] as const

  return <div className="workspace-page workspace-flat workspace-page--wide space-y-5">
    <header className="ui-canvas-header">
      <div className="ui-canvas-header__left">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="ui-canvas-header__title">Nộp hồ sơ cuối kỳ</h1>
          <span className="ui-code-pill">{submissionCycleLabel}</span>
        </div>
        <p className="text-sm text-ink-muted">Hoàn thiện hồ sơ cuối kỳ, gửi xác nhận phiên bản cuối và cập nhật biên nhận nộp trên cổng EduNext.</p>
      </div>
      <div className="ui-canvas-header__actions">
        <a
          href={flmPortalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/40 hover:text-primary"
          title="Mở cổng FLM xem biểu mẫu chuẩn của Trường"
        >
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">school</span>
          <span>FLM · Biểu mẫu chuẩn ↗</span>
        </a>
        <IconActionButton
          icon="refresh"
          label="Làm mới"
          bordered
          disabled={loading || busy}
          onClick={() => void load()}
        />
      </div>
    </header>

    <SubnavLinkTabs
      ariaLabel="Bàn giao cuối EduNext và Kết quả FAP"
      items={[
        { id: 'handover', label: 'Bàn giao cuối EduNext', to: '/project/final-handover', icon: 'inventory_2', active: true },
        { id: 'result', label: 'Kết quả FAP', to: '/project/result', icon: 'workspace_premium', active: false },
      ]}
    />
    {confirmationDialog}
    {error && <p role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{error} <button type="button" className="min-h-10 font-semibold underline" onClick={() => void load()}>Tải lại</button></p>}
    {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
    {loading && <ListLoading label="Đang tải hồ sơ bàn giao…" />}
    {!loading && loaded && locked && (
      <div className="space-y-5">
        <LockedPackageView
          projectId={projectId}
          packageData={locked}
          lockStatus={lockStatus}
          projectStatus={projectStatus}
          allowEdunextReceipt={isTeamLeader}
          onReceiptSaved={() => void load(true)}
        />
      </div>
    )}
    {!loading && loaded && !locked && <>
      <section aria-label="Quy trình xác nhận bàn giao cuối kỳ" className="ui-tactile-card overflow-hidden">
        <div className="flex flex-col gap-4 px-6 pt-5 pb-4">
          <div className="min-w-0 space-y-1">
            <h2 className="font-heading text-base font-bold text-ink">Lộ trình bàn giao EduNext &amp; Xác nhận phiên bản cuối</h2>
            <p className="text-sm text-ink-soft">
              1. Tải gói .zip + Phiếu xác nhận · 2. Nộp bài chính thức trên EduNext · 3. {isTeamLeader ? 'Dán biên nhận EduNext để hoàn tất' : 'Trưởng nhóm dán biên nhận EduNext'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline/70 pt-3.5">
            <div className="grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-ink-muted">Trạng thái</p>
                <p className="mt-0.5 text-sm font-bold text-ink">{handoverStatusLabel}</p>
              </div>
              <div className="min-w-0 border-l border-hairline pl-4">
                <p className="text-xs font-medium text-ink-muted">Hạng mục</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-primary tabular-nums">{requiredProgressValue}</p>
              </div>
              <div className="min-w-0 border-l border-hairline pl-4">
                <p className="text-xs font-medium text-ink-muted">Đánh giá chéo thành viên</p>
                <p className={`mt-0.5 text-sm font-bold ${isBoxVotingDone ? 'text-status-success-text' : 'text-status-warning-text'}`}>
                  {boxVotingStatus ? v5Label(boxVotingStatus, 'Chưa mở') : '—'}
                </p>
              </div>
              <div className="min-w-0 border-l border-hairline pl-4">
                <p className="text-xs font-medium text-ink-muted">Điều kiện gửi xác nhận</p>
                <p className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                  !(checklist || lockStatus)
                    ? 'text-ink-muted'
                    : isPendingAnyApproval
                      ? 'text-primary'
                      : canSubmit && submissionReasons.length === 0
                        ? 'text-status-success-text'
                        : 'text-status-warning-text'
                }`}>
                  {!(checklist || lockStatus)
                    ? '—'
                    : isPendingAnyApproval
                      ? 'Đã gửi xác nhận'
                      : submissionReasons.length > 0
                        ? `Còn ${submissionReasons.length} mục`
                        : canSubmit
                          ? 'Sẵn sàng gửi'
                          : 'Chưa sẵn sàng'}
                </p>
              </div>
            </div>
            <a
              href={eduNextPortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white shadow-primary transition-colors hover:bg-primary-hover"
            >
              <span>Mở EduNext ↗</span>
            </a>
          </div>
        </div>
        <div className="border-t border-[var(--studio-border)] bg-card/85 px-6 py-4">
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {handoverSteps.map((item) => (
              <li key={item.step} className="ui-progress-node" data-state={item.state}>
                <div className="ui-progress-node__bar" aria-hidden="true" />
                <span className="ui-progress-node__week">
                  {item.state === 'done' ? `✓ ${item.step}` : item.step}
                </span>
                <span className="ui-progress-node__label">{item.title}</span>
                <span className="text-xs text-ink-muted">{item.desc}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
      {!isBoxVotingDone && (
        <InlineAlert
          tone="warning"
          action={
            <Link to="/project/peer-contribution" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover">
              Hoàn tất Đánh giá chéo →
            </Link>
          }
        >
          <strong>Chưa hoàn tất Đánh giá chéo thành viên:</strong> Nhóm cần chốt đủ phiếu đánh giá chéo trước khi gửi xác nhận phiên bản cuối.
        </InlineAlert>
      )}
      {isPendingMentorCheck && (
        <InlineAlert tone="warning">
          <strong>Đang chờ {mentorRoleLabel} kiểm tra:</strong> Hồ sơ đang được {mentorRoleLabel} rà soát trước khi chuyển sang GVHD chính xác nhận.
        </InlineAlert>
      )}
      {isPendingSupervisorLock && (
        <InlineAlert tone="warning">
          <strong>Đang chờ GVHD chính xác nhận:</strong> Bản nháp tạm khóa chỉnh sửa cho tới khi GVHD chính xác nhận phiên bản cuối hoặc trả về bổ sung.
        </InlineAlert>
      )}
      {mentorReviews.length > 0 && (
        <section className="ui-tactile-card p-5 space-y-3" aria-label="Kiểm tra của Cố vấn chuyên ngành">
          <h2 className="font-heading text-base font-semibold text-ink">Kiểm tra của Cố vấn chuyên ngành</h2>
          <ul className="divide-y divide-hairline text-sm">
            {mentorReviews.map((review) => {
              const reviewMajorLabel = resolveMajorDisplayName(review)
              return (
                <li key={review.reviewId} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-1 last:pb-0">
                  <div>
                    <strong className="text-ink">{review.reviewerName}</strong>
                    {reviewMajorLabel ? <span className="ml-1.5 text-ink-muted">({reviewMajorLabel})</span> : null}
                    {review.feedbackNotes ? <p className="mt-0.5 text-ink-soft">{review.feedbackNotes}</p> : null}
                  </div>
                  <StatusBadge
                    tone={review.decision === 'APPROVED' ? 'success' : review.decision === 'RETURNED' ? 'danger' : 'warning'}
                    label={
                      review.decision === 'APPROVED'
                        ? (reviewMajorLabel ? `Phần ${reviewMajorLabel} đạt` : 'Phần chuyên ngành đạt')
                        : review.decision === 'RETURNED'
                          ? 'Trả về chỉnh sửa'
                          : 'Đang kiểm tra'
                    }
                  />
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {isPendingAnyApproval && lockStatus && (lockStatus.draftItems?.length ?? 0) > 0 && (
        <PendingDraftPackageView lockStatus={lockStatus} />
      )}
      {!isPendingAnyApproval && lockStatus?.lastReturnReason && (
        <InlineAlert tone="warning">
          <strong>Hồ sơ được trả về chỉnh sửa{lockStatus.lastReturnedAt ? ` (${formatDate(lockStatus.lastReturnedAt)})` : ''}:</strong>{' '}
          {lockStatus.lastReturnReason}
        </InlineAlert>
      )}
      {(draft?.editBlockers.includes('LEADER_REQUIRED') || checklist?.blockers.includes('LEADER_REQUIRED')) && (
        <div className="rounded-xl border border-primary/20 bg-primary-subtle p-4 text-xs text-primary">
          <strong>Phân quyền trong nhóm:</strong> Chỉ Trưởng nhóm được lập bản nháp và gửi xác nhận phiên bản cuối. Thành viên khác vẫn có thể tải tệp lên từng hạng mục được phân công.
        </div>
      )}
      {checklist?.blockers.includes('REQUIREMENTS_NOT_CONFIGURED') && (
        <InlineAlert tone="info">
          <strong>Đang chờ Khoa chủ trì công bố hạng mục cuối kỳ:</strong> Khi Cán bộ Khoa chủ trì tạo danh sách hạng mục cần nộp, các mục bắt buộc sẽ tự động hiển thị tại đây để nhóm tải tệp và gửi Mentor / GVHD chính xác nhận trước khi nộp lên EduNext.
        </InlineAlert>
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
          const canUploadHere = projectStatus === 'ACTIVE' && !isPendingAnyApproval && item.status !== 'ACCEPTED' && item.status !== 'CLOSED'
          return (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/55 px-4 py-3 transition-colors hover:border-[var(--studio-border-strong)]">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-col items-start gap-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`material-symbols-outlined shrink-0 text-[18px] ${selectedVerId ? 'text-status-success-text' : 'text-ink-muted'}`} aria-hidden="true">
                      {selectedVerId ? 'check_circle' : 'radio_button_unchecked'}
                    </span>
                    <strong className="truncate text-ink">{item.title}</strong>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${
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
          <section className="ui-tactile-card p-5 space-y-3.5" aria-label="Nộp nhanh hạng mục bàn giao">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-base font-semibold text-ink">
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
              <div className="rounded-2xl border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-surface-soft)]/45 p-3.5 space-y-2.5">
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
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)] lg:items-stretch">
        <section className="ui-tactile-card flex h-full flex-col p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-base font-semibold text-ink">Bản nháp bàn giao</h2>
              <p className="mt-1 text-sm text-ink-muted">Chọn rõ phiên bản của từng hạng mục hoặc bổ sung ghi chú gửi GVHD Chính.</p>
            </div>
            {!canPrepareDraft && <StatusBadge tone="neutral" label="Chỉ xem" />}
          </div>
          {canPrepareDraft ? (
            <form className="mt-4 flex flex-1 flex-col space-y-4" onSubmit={saveDraft}>
              <label className="block text-sm font-medium text-ink-soft">Đợt bàn giao<select className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" value={periodId ?? ''} disabled={busy} onChange={event => setPeriodId(Number(event.target.value) || null)}><option value="">Chọn đợt</option>{periods.map(period => <option key={period.id} value={period.id} disabled={!period.canPrepareDraft && period.id !== draft?.projectPeriodId}>{period.name} · {displayLabel(period.status)}</option>)}</select></label>
              <label className="block text-sm font-medium text-ink-soft">Ghi chú<textarea className="mt-1 w-full rounded-lg border border-hairline bg-card p-3 font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" rows={3} maxLength={10000} value={notes} disabled={busy} onChange={event => setNotes(event.target.value)} /></label>
              <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium text-ink-soft">Hạng mục<select className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" value={selectedDeliverableId ?? ''} disabled={busy} onChange={event => void chooseDeliverable(Number(event.target.value))}><option value="">Chọn hạng mục</option>{deliverables.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="text-sm font-medium text-ink-soft">Phiên bản<select className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" value={selectedDeliverableId ? selectedVersionIds[selectedDeliverableId] ?? '' : ''} disabled={!selectedDeliverableId || loadingVersions || busy} onChange={event => { if (selectedDeliverableId) setSelectedVersionIds(current => ({ ...current, [selectedDeliverableId]: Number(event.target.value) })) }}><option value="">{loadingVersions ? 'Đang tải phiên bản hợp lệ…' : 'Chọn phiên bản hợp lệ'}</option>{versions.map(item => <option key={item.id} value={item.id}>v{item.versionNumber} · {item.status === 'ACCEPTED' ? 'Đã chấp nhận' : displayLabel(item.status)}</option>)}</select></label></div>
              {Object.keys(selectedVersionIds).length > 0 && (
                <ul className="divide-y divide-hairline rounded-xl border border-hairline text-sm">{Object.entries(selectedVersionIds).map(([deliverableId, versionId]) => <li key={deliverableId} className="flex min-h-12 flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"><span className="font-medium text-ink">{deliverables.find(item => item.id === Number(deliverableId))?.title ?? 'Hạng mục sản phẩm'} · <span className="text-primary">{formatVersionBadge(versionId)}</span></span><IconActionButton icon="close" label="Bỏ khỏi bản nháp" tone="danger" size="sm" disabled={busy} onClick={() => setSelectedVersionIds(current => { const next = { ...current }; delete next[Number(deliverableId)]; return next })} /></li>)}</ul>
              )}
              {draft?.editBlockers.length ? <p className="text-sm text-status-warning-text">Không thể sửa: {draft.editBlockers.map(code => describeBlocker(code, deliverables)).join(', ')}</p> : null}
              <div className="mt-auto pt-2"><Button type="submit" variant="secondary" disabled={busy || !periodId}>{draft ? 'Lưu bản nháp' : 'Tạo bản nháp'}</Button></div>
            </form>
          ) : (
            <div className="mt-4 flex flex-1 flex-col space-y-3 text-sm">
              <dl className="grid gap-2.5 rounded-xl border border-hairline bg-canvas p-3.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="font-medium text-ink-muted">Đợt bàn giao</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{periods.find(p => p.id === periodId)?.name ?? 'Chưa chọn đợt'}</dd>
                </div>
                <div>
                  <dt className="font-medium text-ink-muted">Hạng mục đã gắn</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{Object.keys(selectedVersionIds).length} hạng mục</dd>
                </div>
                {notes.trim() && (
                  <div className="sm:col-span-2">
                    <dt className="font-medium text-ink-muted">Ghi chú</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-ink-soft">{notes}</dd>
                  </div>
                )}
              </dl>
              {Object.keys(selectedVersionIds).length > 0 && (
                <ul className="divide-y divide-hairline rounded-xl border border-hairline text-sm">
                  {Object.entries(selectedVersionIds).map(([deliverableId, versionId]) => (
                    <li key={deliverableId} className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                      <span className="font-medium text-ink">{deliverables.find(item => item.id === Number(deliverableId))?.title ?? 'Hạng mục sản phẩm'}</span>
                      <span className="ui-code-pill">{formatVersionBadge(versionId)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {draft?.editBlockers.length ? (
                <p className="text-xs text-status-warning-text">Chưa thể chỉnh sửa bản nháp: {draft.editBlockers.map(code => describeBlocker(code, deliverables)).join(', ')}</p>
              ) : (
                <p className="mt-auto text-xs text-ink-muted">Bản nháp đang ở chế độ chỉ đọc do trạng thái đồ án hoặc phân quyền hiện tại.</p>
              )}
            </div>
          )}
        </section>
        {(checklist || lockStatus) && (
          <section className="ui-tactile-card flex h-full flex-col p-5">
            <h2 className="font-heading text-base font-semibold text-ink">Kiểm tra trước khi gửi xác nhận</h2>
            <p className="mt-1 text-sm text-ink-muted">Hạn: {checklist?.deadline ? formatDate(checklist.deadline) : 'Chưa có'}</p>
            {checklist && checklist.items.length > 0 && (
              <ul className="mt-3 divide-y divide-hairline rounded-xl border border-hairline text-sm">
                {checklist.items.map(item => (
                  <li key={item.deliverableId} className="flex min-h-12 items-center justify-between gap-2 px-3.5 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className={`material-symbols-outlined text-[18px] ${item.isComplete ? 'text-status-success-text' : 'text-ink-muted'}`} aria-hidden="true">
                        {item.isComplete ? 'check_circle' : 'radio_button_unchecked'}
                      </span>
                      <span>{item.title}</span>
                    </span>
                    <span className="ui-code-pill">{formatVersionBadge(item.selectedVersionId, item.selectedVersionNumber)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div id="final-submission-blockers" className="mt-4">
              <ActionVerdict actions={[{ code: 'SUBMIT_FINAL_PACKAGE', allowed: canSubmit, reasons: submissionReasons }]} actionCode="SUBMIT_FINAL_PACKAGE" status="ready" okLabel="Đủ điều kiện gửi xác nhận phiên bản cuối" blockedLabel="Chưa đủ điều kiện gửi xác nhận" />
            </div>
            {canSubmit ? (
              <>
                <label className="mt-4 flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-line-strong text-primary focus:ring-primary" />
                  <span>Tôi xác nhận đã hoàn tất hạng mục bàn giao cuối kỳ và gửi xác nhận phiên bản cuối để nộp lên EduNext.</span>
                </label>
                <div className="mt-auto pt-4">
                  <Button type="button" disabled={!confirmed || busy || !effectiveDraftToken} onClick={() => void handleRequestTwoStepLock()}>
                    {busy ? 'Đang gửi xác nhận…' : 'Gửi xác nhận phiên bản cuối'}
                  </Button>
                </div>
              </>
            ) : (
              <p className="mt-auto pt-4 text-xs text-ink-muted">
                Nút gửi xác nhận phiên bản cuối sẽ mở tự động ngay khi đáp ứng đủ các điều kiện ở trên.
              </p>
            )}
          </section>
        )}
      </div>
      <SubmissionPreflightPanel projectId={projectId} target="FINAL_SUBMISSION" />
    </>}
  </div>
}

export function LockedPackageView({
  projectId,
  packageData,
  lockStatus,
  projectStatus,
  hideLockMetadata = false,
  allowEdunextReceipt = false,
  onReceiptSaved,
}: {
  projectId: number
  packageData: LockedFinalSubmission
  lockStatus?: PreDefenseLockStatusDto | null
  projectStatus?: string | null
  hideLockMetadata?: boolean
  allowEdunextReceipt?: boolean
  onReceiptSaved?: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [downloadingBundle, setDownloadingBundle] = useState(false)
  const [previewFile, setPreviewFile] = useState<{ id: number; fileName: string; contentType?: string; sizeBytes?: number } | null>(null)
  const [edunextUrlInput, setEdunextUrlInput] = useState(lockStatus?.edunextReceipt?.submissionUrl ?? '')
  const [receiptCodeInput, setReceiptCodeInput] = useState(lockStatus?.edunextReceipt?.receiptCode ?? '')
  const [savingReceipt, setSavingReceipt] = useState(false)
  const [receiptNotice, setReceiptNotice] = useState<string | null>(null)
  const [receiptError, setReceiptError] = useState<string | null>(null)

  const serverSubmissionUrl = lockStatus?.edunextReceipt?.submissionUrl
  const serverReceiptCode = lockStatus?.edunextReceipt?.receiptCode
  useEffect(() => {
    if (serverSubmissionUrl !== undefined) setEdunextUrlInput(serverSubmissionUrl ?? '')
    if (serverReceiptCode !== undefined) setReceiptCodeInput(serverReceiptCode ?? '')
  }, [serverSubmissionUrl, serverReceiptCode])

  const eduNextPortalUrl = lockStatus?.externalPortals?.eduNextUrl?.trim() || 'https://fu-edunext.fpt.edu.vn'
  const flmPortalUrl = lockStatus?.externalPortals?.flmUrl?.trim() || 'https://flm.fpt.edu.vn'
  const hasReceipt = Boolean(lockStatus?.edunextReceipt?.submissionUrl || lockStatus?.edunextReceipt?.receiptCode)
  const normalizedProjectStatus = (projectStatus ?? lockStatus?.projectStatus ?? '').toUpperCase()
  const isProjectFinalized = normalizedProjectStatus === 'COMPLETED' || normalizedProjectStatus === 'ARCHIVED'

  const handleSaveEdunextReceipt = async (event: FormEvent) => {
    event.preventDefault()
    if (!edunextUrlInput.trim() && !receiptCodeInput.trim()) {
      setReceiptError('Vui lòng nhập đường dẫn bài nộp hoặc mã biên nhận trên EduNext.')
      return
    }
    setSavingReceipt(true)
    setReceiptError(null)
    setReceiptNotice(null)
    try {
      await api.saveEdunextReceipt(projectId, {
        submissionUrl: edunextUrlInput.trim() || null,
        receiptCode: receiptCodeInput.trim() || null,
      })
      setReceiptNotice('Đã lưu biên nhận nộp bài EduNext thành công.')
      onReceiptSaved?.()
    } catch (reason) {
      setReceiptError(message(reason))
    } finally {
      setSavingReceipt(false)
    }
  }

  const download = async (fileId: number, fileName: string) => {
    setDownloadingId(fileId)
    try {
      const blob = await api.downloadLockedFile(projectId, fileId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setError(null)
    } catch { setError('Không thể tải tệp trong hồ sơ đã xác nhận.') }
    finally { setDownloadingId(null) }
  }

  const downloadBundle = async () => {
    setDownloadingBundle(true)
    try {
      const blob = await api.downloadLockedBundle(projectId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `AI-PMS_Project_${projectId}_Final_Confirmed.zip`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setError(null)
    } catch {
      setError('Không thể tải gói .zip hồ sơ đã xác nhận.')
    } finally {
      setDownloadingBundle(false)
    }
  }
  return (
    <section className="ui-tactile-card p-6 text-ink space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px] text-status-success-text" aria-hidden="true">verified</span>
          <h2 className="font-heading text-base font-bold text-ink">Hồ sơ cuối kỳ đã xác nhận</h2>
        </div>
        <span className="inline-flex items-center rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text">
          {isProjectFinalized ? 'Đã hoàn thành & lưu trữ' : 'Đã xác nhận'}
        </span>
      </div>
      <p className="text-sm text-ink-soft">
        Xác nhận lúc {formatDate(packageData.submittedAt)} · hạn {formatDate(packageData.deadline)} · {packageData.items.length} phiên bản tài liệu
      </p>
      <p className="text-sm font-medium text-status-success-text">
        {isProjectFinalized
          ? 'Hồ sơ đã hoàn tất và lưu trữ bất biến để đối chiếu học vụ.'
          : 'Phiên bản cuối đã được xác nhận. Hãy tải hồ sơ, nộp bài chính thức trên EduNext và lưu biên nhận bên dưới.'}
      </p>

      {/* Sunlit 3-Step EduNext Handover Bar & Receipt Form khi đã xác nhận (LOCKED) */}
      <div
        className="rounded-2xl border border-[var(--studio-border)] p-5 space-y-4"
        style={{ background: 'var(--studio-hero-wash)' }}
        aria-label="Nộp bài chính thức trên EduNext"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink">Quy trình 3 bước nộp chính thức trên EduNext</h3>
            <p className="mt-0.5 text-xs text-ink-soft">
              {hasReceipt
                ? 'Đã ghi nhận biên nhận EduNext. Bạn có thể cập nhật lại đường dẫn hoặc mã biên nhận nếu cần.'
                : 'Tải gói tài liệu & Phiếu Xác nhận bên dưới, nộp lên cổng EduNext rồi dán đường dẫn và mã biên nhận tại đây.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon="folder_zip"
              disabled={downloadingBundle}
              onClick={() => void downloadBundle()}
            >
              {downloadingBundle ? 'Đang nén gói .zip…' : 'Tải trọn bộ gói .zip'}
            </Button>
            <a
              href={flmPortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 py-2 text-xs font-semibold text-ink-soft hover:border-primary/40 hover:text-primary"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">school</span>
              <span>FLM Biểu mẫu chuẩn ↗</span>
            </a>
            <a
              href={eduNextPortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              <span>Mở EduNext nộp bài chính thức ↗</span>
            </a>
          </div>
        </div>

        <ol className="grid gap-2 sm:grid-cols-3 text-xs">
          <li className="flex items-center gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-white font-bold">1</span>
            <span className="font-semibold text-ink">Tải gói .zip + Phiếu Xác nhận</span>
          </li>
          <li className="flex items-center gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-white font-bold">2</span>
            <a href={eduNextPortalUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
              Mở EduNext ↗
            </a>
          </li>
          <li className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${hasReceipt ? 'border-status-success-border bg-status-success-bg' : 'border-hairline bg-card'}`}>
            <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-bold ${hasReceipt ? 'bg-status-success-text text-white' : 'bg-primary-subtle text-primary'}`}>
              {hasReceipt ? '✓' : '3'}
            </span>
            <span className="font-semibold text-ink">
              {allowEdunextReceipt ? 'Dán biên nhận bên dưới' : 'Trưởng nhóm dán biên nhận'}
            </span>
          </li>
        </ol>

        {receiptNotice && <InlineAlert tone="success">{receiptNotice}</InlineAlert>}
        {receiptError && <InlineAlert tone="error">{receiptError}</InlineAlert>}

        {allowEdunextReceipt ? (
          <form onSubmit={(e) => void handleSaveEdunextReceipt(e)} className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-semibold text-ink-soft">
              Đường dẫn bài nộp trên EduNext
              <input
                type="url"
                value={edunextUrlInput}
                disabled={savingReceipt}
                onChange={(e) => setEdunextUrlInput(e.target.value)}
                placeholder="https://fu-edunext.fpt.edu.vn/..."
                className="min-h-10 rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink-soft">
              Mã biên nhận EduNext
              <input
                type="text"
                value={receiptCodeInput}
                disabled={savingReceipt}
                onChange={(e) => setReceiptCodeInput(e.target.value)}
                placeholder="VD: EDN-2026-FA26-0842"
                className="min-h-10 rounded-lg border border-hairline bg-card px-3 font-mono text-sm font-normal text-ink"
              />
            </label>
            <div className="sm:col-span-2">
              <Button type="submit" variant="secondary" size="sm" disabled={savingReceipt}>
                {savingReceipt ? 'Đang lưu biên nhận…' : 'Lưu biên nhận EduNext'}
              </Button>
            </div>
          </form>
        ) : hasReceipt ? (
          <div className="rounded-lg border border-hairline bg-card px-3 py-2 text-xs text-ink-soft space-y-1">
            {lockStatus?.edunextReceipt?.receiptCode && (
              <p><strong>Mã biên nhận:</strong> <span className="font-mono">{lockStatus.edunextReceipt.receiptCode}</span></p>
            )}
            {lockStatus?.edunextReceipt?.submissionUrl && (
              <p>
                <strong>Liên kết bài nộp:</strong>{' '}
                <a href={lockStatus.edunextReceipt.submissionUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  {lockStatus.edunextReceipt.submissionUrl}
                </a>
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-ink-muted">
            Biên nhận nộp bài trên EduNext sẽ do Trưởng nhóm cập nhật sau khi nộp chính thức.
          </p>
        )}
      </div>

      {!hideLockMetadata && lockStatus?.coldManifestSha256 && (
        <p className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/70 px-3.5 py-2.5 font-mono text-xs text-ink-soft break-all">
          <strong>Mã kiểm toàn vẹn SHA-256:</strong> {lockStatus.coldManifestSha256}
        </p>
      )}
      {!hideLockMetadata && lockStatus?.forceLockReason && (
        <p className="rounded-xl border border-status-warning-border bg-status-warning-bg px-3.5 py-2.5 text-xs text-status-warning-text">
          <strong>Xác nhận thay (Quá hạn) bởi Khoa chủ trì:</strong> {lockStatus.forceLockReason}
        </p>
      )}
      {packageData.notes && <p className="mt-3 whitespace-pre-wrap rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/70 p-3.5 text-sm text-ink-soft"><strong>Ghi chú:</strong> {packageData.notes}</p>}
      {error && <InlineAlert tone="error" className="mt-3">{error}</InlineAlert>}
      <ul className="mt-3 space-y-3 text-sm">
        {packageData.items.map(item => (
          <li key={item.deliverableVersionId} className="rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-ink">{item.title} · phiên bản v{item.versionNumber}</strong>
              <span className="rounded-full border border-hairline bg-card px-2.5 py-1 text-xs text-ink-soft">
                {item.wasRequired ? 'Bắt buộc' : 'Tùy chọn'} · {item.statusAtSubmission === 'ACCEPTED' ? 'Đã chấp nhận' : displayLabel(item.statusAtSubmission)}
              </span>
            </div>
            {item.files.length === 0 ? (
              <p className="mt-2 text-xs text-ink-muted">Bản bàn giao này không có tệp để tải xuống.</p>
            ) : (
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {item.files.map(file => {
                  const fileStyle = getFinalFileStyle(file.fileName, file.contentType)
                  return (
                    <li key={file.id} className={`ui-file-card ${fileStyle.cardClass}`}>
                      <button
                        type="button"
                        className="inline-flex min-h-9 min-w-0 flex-1 items-center gap-3 text-left font-semibold text-ink transition-colors hover:text-primary"
                        onClick={() => setPreviewFile(file)}
                        title="Nhấn để xem trước tài liệu"
                      >
                        <span className="ui-file-tile" data-kind={fileStyle.tileKind} aria-hidden="true">
                          <span className="material-symbols-outlined">{fileStyle.icon}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{file.fileName}</span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-normal text-ink-muted">
                            {file.sizeBytes ? <span className="font-mono">{formatBytes(file.sizeBytes)}</span> : null}
                            <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                          </span>
                        </span>
                      </button>
                      <div className="ui-icon-group">
                        <IconActionButton
                          icon="visibility"
                          label="Xem trước"
                          tone="primary"
                          disabled={downloadingId !== null}
                          onClick={() => setPreviewFile(file)}
                        />
                        <IconActionButton
                          icon="download"
                          label="Tải xuống"
                          loading={downloadingId === file.id}
                          disabled={downloadingId !== null && downloadingId !== file.id}
                          onClick={() => void download(file.id, file.fileName)}
                        />
                      </div>
                    </li>
                  )
                })}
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
          annotationContext={{
            projectId,
            targetType: 'PROJECT_FILE',
            targetId: previewFile.id,
            fileVersion: 1,
          }}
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
  const totalDraftFiles = items.reduce((sum, item) => sum + (item.files?.length ?? 0), 0)
  const pendingMajorSummary = resolveMentorMajorSummary(lockStatus.mentorReviews)
  const pendingMentorTitle = pendingMajorSummary
    ? `Hồ sơ chờ Cố vấn ${pendingMajorSummary} kiểm tra`
    : 'Hồ sơ chờ Cố vấn chuyên ngành kiểm tra'
  const pendingMentorBadge = pendingMajorSummary
    ? `Chờ Cố vấn ${pendingMajorSummary} kiểm tra`
    : 'Chờ Cố vấn chuyên ngành kiểm tra'
  const isPendingMentor = lockStatus.lockWorkflowStatus === 'PENDING_MENTOR_CHECK'
  const isPending = lockStatus.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK' || isPendingMentor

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
    <section className="ui-tactile-card p-6 text-ink" aria-label="Hồ sơ bản nháp chờ xác nhận">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">draft</span>
          <h2 className="font-semibold text-ink">
            {isPendingMentor
              ? pendingMentorTitle
              : isPending
                ? 'Hồ sơ chờ GVHD chính xác nhận'
                : 'Hồ sơ bản nháp hiện tại của nhóm'}
          </h2>
        </div>
        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
          isPending
            ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
            : 'border-hairline bg-canvas text-ink-soft'
        }`}>
          {isPendingMentor ? pendingMentorBadge : isPending ? 'Chờ GVHD chính xác nhận' : 'Đang soạn thảo'}
        </span>
      </div>
      <p className="mt-1.5 text-sm text-ink-soft">
        {lockStatus.lockRequestedAt ? `Gửi yêu cầu xác nhận lúc ${formatDate(lockStatus.lockRequestedAt)} · ` : ''}
        {items.length} phiên bản tài liệu · {totalDraftFiles} tệp đính kèm trong bản nháp
      </p>
      <p className="mt-1 text-xs text-ink-muted">
        {isPending
          ? 'Kiểm tra trực tiếp từng tệp tài liệu bên dưới trước khi xác nhận hoặc trả về nhóm chỉnh sửa.'
          : 'Nhóm đang chuẩn bị bản nháp trước khi gửi xác nhận phiên bản cuối.'}
      </p>
      {lockStatus.draftNotes && (
        <p className="mt-3 whitespace-pre-wrap rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/70 p-3.5 text-sm text-ink-soft">
          <strong>Ghi chú bản nháp:</strong> {lockStatus.draftNotes}
        </p>
      )}
      {error && <InlineAlert tone="error" className="mt-3">{error}</InlineAlert>}
      {items.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/50 p-4 text-sm text-ink-muted">
          Bản nháp hiện chưa chọn phiên bản sản phẩm nào.
        </p>
      ) : (
        <ul className="mt-3 space-y-3 text-sm">
          {items.map(item => (
            <li key={item.deliverableVersionId} className="rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/50 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-ink">{item.title} · phiên bản v{item.versionNumber}</strong>
                <span className="rounded-full border border-hairline bg-card px-2.5 py-1 text-xs text-ink-soft">
                  {item.wasRequired ? 'Bắt buộc' : 'Tùy chọn'} · {item.versionStatus === 'ACCEPTED' ? 'Đã chấp nhận' : displayLabel(item.versionStatus)}
                </span>
              </div>
              {item.files.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">Phiên bản này chưa có tệp đính kèm.</p>
              ) : (
                <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {item.files.map(file => {
                    const fileStyle = getFinalFileStyle(file.fileName, file.contentType)
                    return (
                      <li key={file.id} className={`ui-file-card ${fileStyle.cardClass}`}>
                        <button
                          type="button"
                          className="inline-flex min-h-9 min-w-0 flex-1 items-center gap-3 text-left font-semibold text-ink transition-colors hover:text-primary"
                          onClick={() => setPreviewFile(file)}
                          title="Nhấn để xem trước tài liệu"
                        >
                          <span className="ui-file-tile" data-kind={fileStyle.tileKind} aria-hidden="true">
                            <span className="material-symbols-outlined">{fileStyle.icon}</span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{file.fileName}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-normal text-ink-muted">
                              {file.sizeBytes ? <span className="font-mono">{formatBytes(file.sizeBytes)}</span> : null}
                              <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                            </span>
                          </span>
                        </button>
                        <div className="ui-icon-group">
                          <IconActionButton
                            icon="visibility"
                            label="Xem trước"
                            tone="primary"
                            disabled={downloadingId !== null}
                            onClick={() => setPreviewFile(file)}
                          />
                          <IconActionButton
                            icon="download"
                            label="Tải xuống"
                            loading={downloadingId === file.id}
                            disabled={downloadingId !== null && downloadingId !== file.id}
                            onClick={() => void download(file.id, file.fileName)}
                          />
                        </div>
                      </li>
                    )
                  })}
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
          annotationContext={{
            projectId: lockStatus.projectId,
            targetType: 'PROJECT_FILE',
            targetId: previewFile.id,
            fileVersion: 1,
          }}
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
  mentorReviewActions = false,
  scopeNotice,
  topPanel,
}: {
  backTo?: string
  backLabel?: string
  departmentLeadActions?: boolean
  mentorReviewActions?: boolean
  scopeNotice?: string
  topPanel?: ReactNode | ((reload: () => void) => ReactNode)
}) {
  const location = useLocation()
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
      const [status, proj] = await Promise.all([
        Promise.resolve(getPreDefenseLockStatus(projectId)).catch(() => null),
        services.project?.getProject ? Promise.resolve(services.project.getProject(projectId)).catch(() => null) : Promise.resolve(null),
      ])
      const result = shouldFetchLockedSubmission(status, proj?.status)
        ? await api.getLockedFinalSubmission(projectId)
        : null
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
    ((departmentLeadActions || mentorReviewActions) && Number.isInteger(projectId) && projectId > 0) || topPanel,
  )
  return (
    <div className="workspace-page workspace-flat workspace-page--wide space-y-5">
      <header className="ui-canvas-header">
        <div className="ui-canvas-header__left">
          {backTo && (
            <BackLink fallback={backTo} exact className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-primary hover:underline">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
              <span>{backLabel}</span>
            </BackLink>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="ui-canvas-header__title">Gói bàn giao cuối</h1>
            {projectMeta?.code && <span className="ui-code-pill">{projectMeta.code}</span>}
          </div>
          <p className="text-sm text-ink-muted" title={projectMeta ? splitProjectDisplayTitle(projectMeta.title).fullTitle : undefined}>
            {projectMeta ? `${splitProjectDisplayTitle(projectMeta.title).shortTitle} · Nội dung và tệp trong bản bàn giao đã chốt.` : 'Nội dung và tệp trong bản bàn giao đã chốt.'}
          </p>
        </div>
        {Number.isInteger(projectId) && projectId > 0 && (
          <div className="ui-canvas-header__actions">
            {isDepartmentRoute && isProjectFinalized && (
              <>
                <ButtonLink to={`/department/projects/${projectId}/archive-view`} variant="secondary" icon="inventory">
                  Hồ sơ lưu trữ
                </ButtonLink>
                <ButtonLink to={`/department/projects/${projectId}/result`} variant="primary" icon="verified">
                  Xem hồ sơ kết quả
                </ButtonLink>
              </>
            )}
            <IconActionButton
              icon="refresh"
              label="Làm mới"
              bordered
              disabled={loading}
              onClick={() => void load()}
            />
          </div>
        )}
      </header>
      {scopeNotice && <InlineAlert tone="info">{scopeNotice}</InlineAlert>}
      {typeof topPanel === 'function' ? topPanel(() => { void load() }) : topPanel}
      {mentorReviewActions && Number.isInteger(projectId) && projectId > 0 && (
        <PreDefenseLockPanel
          projectId={projectId}
          mode="mentor"
          projectStatus={effectiveProjectStatus}
          onChanged={() => void load()}
        />
      )}
      {departmentLeadActions && Number.isInteger(projectId) && projectId > 0 && (
        <PreDefenseLockPanel
          projectId={projectId}
          mode="department"
          projectStatus={effectiveProjectStatus}
          onChanged={() => void load()}
        />
      )}
      {loading && <ListLoading label="Đang tải hồ sơ bàn giao cuối kỳ…" />}
      {error && (
        <InlineAlert
          tone="error"
          action={<button type="button" className="inline-flex min-h-8 items-center rounded-md px-2.5 py-1 text-xs font-bold text-primary hover:bg-card/80" onClick={() => void load()}>Tải lại</button>}
        >
          {error}
        </InlineAlert>
      )}
      {!loading && !error && !packageData && lockStatus && (lockStatus.lockWorkflowStatus === 'PENDING_MENTOR_CHECK' || lockStatus.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK' || (lockStatus.draftItems && lockStatus.draftItems.length > 0)) && (
        <PendingDraftPackageView lockStatus={lockStatus} />
      )}
      {!loading && !error && !packageData && !(lockStatus && (lockStatus.lockWorkflowStatus === 'PENDING_MENTOR_CHECK' || lockStatus.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK' || (lockStatus.draftItems && lockStatus.draftItems.length > 0))) && (
        <section className="ui-tactile-card ui-empty-calm">
          <span className="material-symbols-outlined" aria-hidden="true">inventory_2</span>
          <h2 className="text-base font-semibold text-ink">Chưa có hồ sơ bàn giao cuối đã xác nhận</h2>
          <p className="text-sm text-ink-muted">Đồ án chưa hoàn tất xác nhận phiên bản cuối kỳ.</p>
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
    </div>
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
        services.project?.getProject ? Promise.resolve(services.project.getProject(projectId)).catch(() => null) : Promise.resolve(null),
        typeof api.getLockedFinalSubmission === 'function'
          ? Promise.resolve(api.getLockedFinalSubmission(projectId)).catch(() => null)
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
  const isLeadDepartmentStaff = requirements?.canManage !== false
  const canEditRequirements = isLeadDepartmentStaff && !isProjectFinalized && !isPackageLocked && (!normalizedStatus || normalizedStatus === 'ACTIVE')

  const createStandardPresetItems = async () => {
    if (!canEditRequirements || creating || busy) return
    const presets = [
      { title: 'Báo cáo tổng kết cuối kỳ', deliverableType: 'REPORT', description: 'Báo cáo đồ án tốt nghiệp bản hoàn chỉnh (PDF/DOCX) theo mẫu chuẩn FPTU.' },
      { title: 'Slide bảo vệ hội đồng', deliverableType: 'SLIDE', description: 'Bài thuyết trình bảo vệ cuối kỳ trước hội đồng (PDF/PPTX).' },
      { title: 'Gói mã nguồn & Sản phẩm', deliverableType: 'CODE', description: 'Tệp nén mã nguồn, hướng dẫn cài đặt hoặc tài liệu minh chứng sản phẩm cuối kỳ.' },
    ]
    const existingTitles = new Set(deliverables.map((d) => d.title.trim().toLowerCase()))
    const toCreate = presets.filter((p) => !existingTitles.has(p.title.toLowerCase()))
    if (toCreate.length === 0) {
      setSuccess('Đồ án đã có đủ 3 hạng mục chuẩn cuối kỳ.')
      return
    }
    setCreating(true); setSuccess(null); setError(null)
    try {
      for (const preset of toCreate) {
        await api.createRequiredDeliverable(projectId, {
          title: preset.title,
          description: preset.description,
          deliverableType: preset.deliverableType,
          dueAt: null,
          markAsRequired: true,
        })
      }
      await load()
      setSuccess(`Đã tạo nhanh ${toCreate.length} hạng mục bắt buộc cuối kỳ và thông báo tới nhóm sinh viên.`)
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) await load()
      setError(message(reason))
    } finally {
      setCreating(false)
    }
  }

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
          className={`flex min-h-11 items-center justify-between gap-3 rounded-2xl border p-3.5 text-sm transition-colors ${
            isSelected
              ? 'border-status-success-border bg-status-success-bg/35'
              : 'border-[var(--studio-border)] bg-card hover:bg-[var(--studio-surface-soft)]/60'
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
                  <span className="inline-flex items-center rounded-full border border-status-success-border bg-card px-2 py-0.5 text-xs font-semibold text-status-success-text">
                    Bắt buộc cuối kỳ
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-hairline bg-canvas px-2 py-0.5 text-xs font-medium text-ink-muted">
                    {item.isSupervisorCreated ? 'Khoa chủ trì tạo' : 'Nhóm / AI tạo'}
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
              <IconActionButton
                icon="delete_outline"
                label={`Xóa hạng mục ${item.title}`}
                tone="danger"
                loading={deletingId === item.id}
                disabled={busy || creating || (deletingId !== null && deletingId !== item.id)}
                onClick={() => void handleDeleteDeliverable(item)}
              />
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
      description={projectMeta ? `${splitProjectDisplayTitle(projectMeta.title).shortTitle} · Chọn các hạng mục bắt buộc nộp khi bàn giao cuối kỳ và quản lý các hạng mục chưa nộp.` : 'Tạo hạng mục cần nộp và cấu hình yêu cầu bàn giao cuối kỳ cho nhóm.'}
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
          tone={isLeadDepartmentStaff ? 'success' : 'info'}
          action={
            isLeadDepartmentStaff ? (
              <Link
                to={isProjectFinalized ? `/department/projects/${projectId}/result` : `/department/projects/${projectId}/final-submission`}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                <span>{isProjectFinalized ? 'Xem hồ sơ kết quả' : 'Xem hồ sơ đã xác nhận'}</span>
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
              </Link>
            ) : undefined
          }
        >
          {!isLeadDepartmentStaff ? (
            <>
              <strong>Chế độ chỉ xem:</strong> Chỉ Cán bộ <strong>Khoa chủ trì</strong> của đồ án mới có quyền tạo hoặc thay đổi danh sách hạng mục bàn giao cuối kỳ.
            </>
          ) : isProjectFinalized ? (
            <>
              <strong>Đồ án đã hoàn thành &amp; lưu trữ:</strong> Bộ yêu cầu bàn giao đã chốt và chuyển sang chế độ chỉ xem, không thể thêm, xóa hay chỉnh sửa.
            </>
          ) : (
            <>
              <strong>Hồ sơ bàn giao cuối đã được xác nhận:</strong> Không thể thay đổi danh sách yêu cầu bàn giao sau khi nhóm đã chốt phiên bản cuối kỳ.
            </>
          )}
        </InlineAlert>
      )}
      {loading && <ListLoading label="Đang tải yêu cầu…" />}
      {!loading && requirements && (
        <>
          {canEditRequirements && (
            <section className="ui-tactile-card p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-ink">Tạo hạng mục cần nộp mới (Khoa chủ trì)</h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    Hạng mục tạo tại đây sẽ tự động thông báo và hiển thị trong trang <strong>Bàn giao cuối — EduNext</strong> của sinh viên để nhóm tải tệp lên và gửi GVHD chính / Mentor xác nhận.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon="auto_awesome"
                  disabled={creating || busy}
                  onClick={() => void createStandardPresetItems()}
                >
                  Thêm nhanh 3 hạng mục chuẩn cuối kỳ
                </Button>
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
                      <option value="REPORT">Báo cáo</option>
                      <option value="CODE">Mã nguồn</option>
                      <option value="SLIDE">Bài thuyết trình</option>
                      <option value="DOCUMENT">Tài liệu kỹ thuật</option>
                      <option value="OTHER">Khác</option>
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
                    <DateTimePicker
                      disablePast
                      value={newDueAt}
                      disabled={creating || busy}
                      onChange={setNewDueAt}
                      className="mt-1"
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

          <section className="ui-tactile-card p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-ink">Cấu hình hạng mục bắt buộc bàn giao</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Sinh viên chỉ bắt buộc nộp các mục được tích chọn bên dưới khi gửi xác nhận phiên bản cuối kỳ.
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

          <div className="flex flex-wrap gap-2">
            <Link
              to={`/department/projects/${projectId}/final-submission`}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-hairline bg-card px-3.5 py-2 text-sm font-semibold text-ink-soft transition-colors hover:bg-canvas"
            >
              <span>Xem hồ sơ bàn giao cuối</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
            </Link>
            <Link
              to="/department/council-proposals"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-primary/30 bg-primary-subtle px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/15"
            >
              <span>Đề xuất Hội đồng bảo vệ</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">gavel</span>
            </Link>
          </div>
        </>
      )}
    </WorkspacePage>
  )
}

function formatDate(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Không xác định' : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }) }
function formatBytes(value: number) { return value < 1024 ? `${value} B` : value < 1024 * 1024 ? `${Math.ceil(value / 1024)} KB` : `${(value / 1024 / 1024).toFixed(1)} MB` }

