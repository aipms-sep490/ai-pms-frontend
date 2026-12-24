import { useCallback, useEffect, useRef, useState } from 'react'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { Modal } from '../../../components/ui/Modal'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { updateDefenseEligibility } from '../../../services/api/external-portals.api'
import {
  applyAutoSchedule,
  createCouncilPlanExport,
  createCouncilPlanRevision,
  downloadCouncilPlanExport,
  getOrCreateCouncilPlan,
  listCouncilPlanCandidates,
  moveProjectBetweenCouncils,
  previewAutoSchedule,
  reorderCouncilProjects,
  replaceOrSwapCouncilMember,
  setCouncilPlanRooms,
  toggleCouncilLock,
  updateCouncilPlan,
  upsertSecondDefenseRegistration,
  validateCouncilPlan,
  type AutoSchedulePreviewDto,
  type CouncilCandidatePageDto,
  type CouncilExportVersionDto,
  type CouncilPlanDetailDto,
  type CouncilPlanValidationResultDto,
  type CouncilProposalDto,
  type WorkingWindowDto,
} from '../../../services/api/council-proposals.api'
import type { RoomDto } from '../../defense/room-planner-api'
import { splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'

interface Props {
  semesterId: number
  defenseRound: 'MAIN' | 'SECOND_DEFENSE'
  allRooms: RoomDto[]
  refreshKey?: number
  onPlanProposalsSynced?: (proposals: CouncilProposalDto[]) => void
  onPlanDetailSynced?: (plan: CouncilPlanDetailDto) => void
  onEditProposal?: (proposal: CouncilProposalDto) => void
}

const bucketLabels: Record<string, string> = {
  MANDATORY: 'Bắt buộc',
  EARLY_DRAFT: 'Nháp sớm',
  PENDING: 'Chờ xét',
  EXCLUDED: 'Bị loại',
}

const bucketPillClass: Record<string, string> = {
  MANDATORY: 'border-emerald-300 bg-emerald-100 text-emerald-800',
  EARLY_DRAFT: 'border-sky-300 bg-sky-100 text-sky-800',
  PENDING: 'border-amber-300 bg-amber-100 text-amber-900',
  EXCLUDED: 'border-rose-300 bg-rose-100 text-rose-800',
}

const planStatusLabel: Record<string, string> = {
  DRAFT: 'Bản nháp',
  HAS_CONFLICTS: 'Có xung đột',
  CONFLICT_FREE: 'Đạt kiểm tra',
  EXPORTED: 'Đã xuất gửi Khảo thí',
}

const planStatusPillClass: Record<string, string> = {
  DRAFT: 'border-slate-300 bg-slate-100 text-slate-700',
  HAS_CONFLICTS: 'border-rose-300 bg-rose-100 text-rose-800',
  CONFLICT_FREE: 'border-emerald-300 bg-emerald-100 text-emerald-800',
  EXPORTED: 'border-indigo-300 bg-indigo-100 text-indigo-800',
}

const rolePillClass: Record<string, string> = {
  CHAIR: 'border-indigo-300 bg-indigo-50 text-indigo-800',
  SECRETARY: 'border-teal-300 bg-teal-50 text-teal-800',
  MEMBER: 'border-slate-200 bg-slate-100 text-slate-700',
}

const roleText: Record<string, string> = {
  CHAIR: 'Chủ tịch',
  SECRETARY: 'Thư ký',
  MEMBER: 'Ủy viên',
}

const modePillClass: Record<string, string> = {
  IT_ONLY: 'border-blue-200 bg-blue-50 text-blue-800',
  MKT_ONLY: 'border-purple-200 bg-purple-50 text-purple-800',
  IT_MKT: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800',
  OTHER: 'border-slate-200 bg-slate-50 text-slate-700',
}

function ColorPill({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${className}`}>
      {children}
    </span>
  )
}

function fmtVn(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false })
}

function getVnTodayYmd(): string {
  const vn = new Date(Date.now() + 7 * 60 * 60 * 1000)
  return vn.toISOString().slice(0, 10)
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + days))
  return dt.toISOString().slice(0, 10)
}

function isWeekendYmd(ymd: string): boolean {
  const [y, m, d] = ymd.split('-').map(Number)
  const dow = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1)).getUTCDay()
  return dow === 0 || dow === 6
}

function buildPresetDates(existingWindows: WorkingWindowDto[], proposals: CouncilProposalDto[]): string[] {
  const dates = new Set<string>()
  if (existingWindows.length > 0) {
    for (const w of existingWindows) {
      if (w.date) dates.add(w.date)
    }
  } else {
    for (const p of proposals) {
      if (p.scheduledStartAt) {
        const d = new Date(p.scheduledStartAt)
        if (!Number.isNaN(d.getTime())) {
          dates.add(new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10))
        }
      }
    }
    let cur = addDaysYmd(getVnTodayYmd(), 1)
    let addedWeekdays = 0
    while (addedWeekdays < 5) {
      if (!isWeekendYmd(cur)) {
        dates.add(cur)
        addedWeekdays++
      }
      cur = addDaysYmd(cur, 1)
    }
  }
  return Array.from(dates).sort()
}

function hasSlotTimeMismatch(proposal: CouncilProposalDto): boolean {
  if (!proposal.scheduledStartAt || !proposal.scheduledEndAt || proposal.projects.length === 0) return false
  const pStart = new Date(proposal.scheduledStartAt).getTime()
  const pEnd = new Date(proposal.scheduledEndAt).getTime()
  if (Number.isNaN(pStart) || Number.isNaN(pEnd)) return false
  return proposal.projects.some((pr) => {
    if (!pr.slotStartAt || !pr.slotEndAt) return true
    const s = new Date(pr.slotStartAt).getTime()
    const e = new Date(pr.slotEndAt).getTime()
    return Number.isNaN(s) || Number.isNaN(e) || s < pStart || e > pEnd
  })
}

export function CouncilPlanWorkspacePanel({
  semesterId,
  defenseRound,
  allRooms,
  refreshKey = 0,
  onPlanProposalsSynced,
  onPlanDetailSynced,
  onEditProposal,
}: Props) {
  const [plan, setPlan] = useState<CouncilPlanDetailDto | null>(null)
  const [candidatePage, setCandidatePage] = useState<CouncilCandidatePageDto | null>(null)
  const [validation, setValidation] = useState<CouncilPlanValidationResultDto | null>(null)
  const [preview, setPreview] = useState<AutoSchedulePreviewDto | null>(null)
  const [allowPartialApply, setAllowPartialApply] = useState(false)

  // Server-side candidate pagination & filters (T07)
  const [candSearch, setCandSearch] = useState('')
  const [candBucket, setCandBucket] = useState<string>('ALL')
  const [candPageNum, setCandPageNum] = useState(1)

  // Plan configuration form (T07)
  const [minutesPerProject, setMinutesPerProject] = useState(45)
  const [bufferMinutes, setBufferMinutes] = useState(15)
  const [allowEarlyDraft, setAllowEarlyDraft] = useState(false)
  const [windows, setWindows] = useState<WorkingWindowDto[]>([])
  const [selectedRoomIds, setSelectedRoomIds] = useState<number[]>([])

  // 2nd defense registration modal (T07)
  const [sdModalProject, setSdModalProject] = useState<{ id: number; label: string } | null>(null)
  const [sdFirstDate, setSdFirstDate] = useState('')
  const [sdMemberCount, setSdMemberCount] = useState('3')
  const [sdRefCode, setSdRefCode] = useState('')
  const [sdDeadlineDate, setSdDeadlineDate] = useState('')

  // Atomic manual edits modals (T08)
  const [moveModal, setMoveModal] = useState<{
    source: CouncilProposalDto
    projectId: number
    projectCode: string
    projectLabel: string
    targetId: string
  } | null>(null)
  const [lockModal, setLockModal] = useState<{ proposal: CouncilProposalDto; lock: boolean; reason: string } | null>(null)
  const [swapModal, setSwapModal] = useState<{
    proposal: CouncilProposalDto
    replaceUserId: string
    newUserId: string
    newRole: string
    swapWithUserId: string
  } | null>(null)

  // Concurrency 409 comparison banner (T08)
  const [conflictRefreshNotice, setConflictRefreshNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [forbiddenState, setForbiddenState] = useState(false)

  const planAbortRef = useRef<AbortController | null>(null)
  const candAbortRef = useRef<AbortController | null>(null)

  const syncPlanState = useCallback(
    (data: CouncilPlanDetailDto | null) => {
      if (!data) return
      setPlan(data)
      setMinutesPerProject(data.minutesPerProject)
      setBufferMinutes(data.roomSwitchBufferMinutes)
      setAllowEarlyDraft(data.allowEarlyDraft)
      setWindows(data.workingWindows ?? [])
      setSelectedRoomIds(data.rooms.map((r) => r.roomId))
      onPlanProposalsSynced?.(data.proposals)
      onPlanDetailSynced?.(data)
    },
    [onPlanProposalsSynced, onPlanDetailSynced],
  )

  const loadPlan = useCallback(async (opts?: { preserveValidation?: boolean; preserveFeedback?: boolean }) => {
    if (!semesterId || typeof getOrCreateCouncilPlan !== 'function') return
    planAbortRef.current?.abort()
    const ctrl = new AbortController()
    planAbortRef.current = ctrl

    setBusy(true)
    setForbiddenState(false)
    setPreview(null)
    if (!opts?.preserveValidation) setValidation(null)
    if (!opts?.preserveFeedback) setFeedback(null)
    try {
      const data = await getOrCreateCouncilPlan(semesterId, defenseRound, null, ctrl.signal)
      if (!ctrl.signal.aborted) {
        syncPlanState(data)
        return data
      }
      return null
    } catch (err) {
      if (ctrl.signal.aborted) return null
      if (err instanceof HttpError && err.status === 403) {
        setForbiddenState(true)
        setPlan(null)
      }
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể tải kế hoạch đề xuất hội đồng.') })
      return null
    } finally {
      if (!ctrl.signal.aborted) setBusy(false)
    }
  }, [semesterId, defenseRound, syncPlanState])

  const loadCandidates = useCallback(
    async (planId: number, pageNum: number, search: string, bucket: string) => {
      if (typeof listCouncilPlanCandidates !== 'function') return
      candAbortRef.current?.abort()
      const ctrl = new AbortController()
      candAbortRef.current = ctrl
      try {
        const res = await listCouncilPlanCandidates(
          planId,
          { page: pageNum, pageSize: 20, search, bucket },
          ctrl.signal,
        )
        if (!ctrl.signal.aborted) setCandidatePage(res)
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể tải danh sách nhóm ứng viên.') })
        }
      }
    },
    [],
  )

  // Reload plan whenever semesterId, defenseRound, or external manual mutation refreshKey changes
  useEffect(() => {
    setCandPageNum(1)
    void loadPlan(refreshKey > 0 ? { preserveFeedback: true } : undefined)
    return () => {
      planAbortRef.current?.abort()
      candAbortRef.current?.abort()
    }
  }, [loadPlan, refreshKey])

  // Reload server-side paginated candidates when plan/page/filter changes
  useEffect(() => {
    if (!plan?.id) return
    void loadCandidates(plan.id, candPageNum, candSearch, candBucket)
  }, [plan?.id, plan?.sourceDataVersion, candPageNum, candSearch, candBucket, loadCandidates])

  async function handleConcurrency409(err: unknown, fallback: string) {
    if (err instanceof HttpError && err.status === 409) {
      const msg = humanizeHttpError(err, fallback)
      setFeedback({ tone: 'error', text: msg })
      if (err.problem?.code === 'STALE_CONCURRENCY_TOKEN' || err.problem?.code === 'PREVIEW_EXPIRED_OR_STALE') {
        setConflictRefreshNotice(
          'Dữ liệu trên máy chủ đã thay đổi. Biểu mẫu đang nhập vẫn được giữ nguyên — hãy bấm "Tải bản mới để đối chiếu" trước khi áp dụng lại.',
        )
      }
      return
    }
    setFeedback({ tone: 'error', text: humanizeHttpError(err, fallback) })
  }

  function applyWindowPreset(mode: 'AFTERNOON' | 'FULL_CONTINUOUS' | 'FULL_WITH_BREAK' | 'MORNING' | 'DEFAULT_CLEAR') {
    if (mode === 'DEFAULT_CLEAR') {
      setWindows([])
      return
    }
    const dates = buildPresetDates(windows, plan?.proposals ?? [])
    const presetConfig: Record<Exclude<typeof mode, 'DEFAULT_CLEAR'>, Omit<WorkingWindowDto, 'date'>> = {
      AFTERNOON: { startTime: '13:30', endTime: '17:30', breakStart: null, breakEnd: null },
      FULL_CONTINUOUS: { startTime: '08:00', endTime: '17:30', breakStart: null, breakEnd: null },
      FULL_WITH_BREAK: { startTime: '08:00', endTime: '17:30', breakStart: '12:00', breakEnd: '13:30' },
      MORNING: { startTime: '08:00', endTime: '12:00', breakStart: null, breakEnd: null },
    }
    const cfg = presetConfig[mode]
    setWindows(dates.map((date) => ({ date, ...cfg })))
  }

  function addWorkingWindowRow() {
    const lastDate = windows.length > 0 ? windows[windows.length - 1].date : getVnTodayYmd()
    const nextDate = addDaysYmd(lastDate, 1)
    const template = windows[windows.length - 1]
    setWindows((prev) => [
      ...prev,
      {
        date: nextDate,
        startTime: template?.startTime || '13:30',
        endTime: template?.endTime || '17:30',
        breakStart: template?.breakStart ?? null,
        breakEnd: template?.breakEnd ?? null,
      },
    ])
  }

  function updateWorkingWindowRow(index: number, patch: Partial<WorkingWindowDto>) {
    setWindows((prev) => prev.map((w, i) => (i === index ? { ...w, ...patch } : w)))
  }

  function removeWorkingWindowRow(index: number) {
    setWindows((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault()
    if (!plan) return
    const normalizedWindows: WorkingWindowDto[] = windows.map((w) => ({
      date: w.date.trim(),
      startTime: w.startTime.trim(),
      endTime: w.endTime.trim(),
      breakStart: w.breakStart?.trim() || null,
      breakEnd: w.breakEnd?.trim() || null,
    }))
    for (const w of normalizedWindows) {
      if (!w.date || !w.startTime || !w.endTime || w.startTime >= w.endTime) {
        setFeedback({
          tone: 'error',
          text: `Khung giờ ngày ${w.date || '(trống)'} không hợp lệ: giờ kết thúc phải sau giờ bắt đầu.`,
        })
        return
      }
      if ((w.breakStart && !w.breakEnd) || (!w.breakStart && w.breakEnd)) {
        setFeedback({
          tone: 'error',
          text: `Khung giờ ngày ${w.date}: vui lòng điền đủ cả giờ bắt đầu và kết thúc nghỉ trưa, hoặc để trống cả hai.`,
        })
        return
      }
      if (w.breakStart && w.breakEnd && w.breakStart >= w.breakEnd) {
        setFeedback({
          tone: 'error',
          text: `Khung giờ nghỉ trưa ngày ${w.date} không hợp lệ: giờ kết thúc nghỉ phải sau giờ bắt đầu nghỉ.`,
        })
        return
      }
    }
    setBusy(true)
    setFeedback(null)
    setConflictRefreshNotice(null)
    try {
      const updated = await updateCouncilPlan(plan.id, {
        academicSemesterId: semesterId,
        defenseRound,
        minutesPerProject,
        roomSwitchBufferMinutes: bufferMinutes,
        allowEarlyDraft,
        workingWindows: normalizedWindows,
        concurrencyToken: plan.concurrencyToken,
      })
      const withRooms = await setCouncilPlanRooms(updated.id, selectedRoomIds, updated.concurrencyToken)
      syncPlanState(withRooms)
      setFeedback({ tone: 'success', text: 'Đã lưu cấu hình kế hoạch, khung giờ làm việc và danh sách phòng.' })
    } catch (err) {
      await handleConcurrency409(err, 'Không thể lưu cấu hình kế hoạch.')
    } finally {
      setBusy(false)
    }
  }

  async function handleValidatePlan() {
    if (!plan) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await validateCouncilPlan(plan.id)
      setValidation(res)
      await loadPlan({ preserveValidation: true, preserveFeedback: true })
      setFeedback({
        tone: res.overallStatus === 'CONFLICT_FREE' ? 'success' : 'error',
        text:
          res.overallStatus === 'CONFLICT_FREE'
            ? 'Kiểm tra toàn bộ H1–H9 đạt 0 lỗi chặn. Kế hoạch sẵn sàng xuất đề xuất.'
            : `Phát hiện ${res.conflicts.length} vấn đề cần xử lý trước khi xuất.`,
      })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể kiểm tra kế hoạch.') })
    } finally {
      setBusy(false)
    }
  }

  async function handlePreviewAutoSchedule() {
    if (!plan) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await previewAutoSchedule(plan.id, {
        maxSearchMilliseconds: 1800,
        includeEarlyDraft: allowEarlyDraft,
      })
      setPreview(res)
      setAllowPartialApply(false)
      setFeedback({
        tone: res.unscheduledProjects.length === 0 ? 'success' : 'info',
        text: `Đã tạo bản xem trước trong ${res.elapsedMs}ms: xếp ${res.scheduledCount}/${res.totalCandidates} nhóm (${res.proposedCouncils.length} hội đồng). Dữ liệu đã lưu chưa thay đổi.`,
      })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể chạy Tự động đề xuất.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleApplyPreview() {
    if (!plan || !preview) return
    setBusy(true)
    setFeedback(null)
    setConflictRefreshNotice(null)
    try {
      const updated = await applyAutoSchedule(plan.id, {
        sourceFingerprint: preview.sourceFingerprint,
        planConcurrencyToken: plan.concurrencyToken,
        proposedCouncils: preview.proposedCouncils,
        allowPartialApply,
        idempotencyKey: `apply-${preview.previewId}`,
      })
      syncPlanState(updated)
      setPreview(null)
      setFeedback({ tone: 'success', text: 'Đã áp dụng phương án đề xuất nguyên tử vào hệ thống.' })
    } catch (err) {
      await handleConcurrency409(err, 'Không thể áp dụng bản xem trước.')
    } finally {
      setBusy(false)
    }
  }

  async function handleMoveProject(e: React.FormEvent) {
    e.preventDefault()
    if (!plan || !moveModal || !moveModal.targetId) return
    const target = plan.proposals.find((p) => p.id === Number(moveModal.targetId))
    if (!target) return
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await moveProjectBetweenCouncils(plan.id, {
        sourceProposalId: moveModal.source.id,
        targetProposalId: target.id,
        projectId: moveModal.projectId,
        sourceConcurrencyToken: moveModal.source.concurrencyToken,
        targetConcurrencyToken: target.concurrencyToken,
        planConcurrencyToken: plan.concurrencyToken,
      })
      syncPlanState(updated)
      setMoveModal(null)
      setFeedback({
        tone: 'success',
        text: `Đã chuyển ${moveModal.projectLabel} từ ${moveModal.source.councilCode} sang ${target.councilCode}.`,
      })
    } catch (err) {
      await handleConcurrency409(err, 'Không thể chuyển nhóm sang hội đồng đích.')
    } finally {
      setBusy(false)
    }
  }

  async function handleToggleLock(e: React.FormEvent) {
    e.preventDefault()
    if (!lockModal) return
    setBusy(true)
    setFeedback(null)
    try {
      await toggleCouncilLock(lockModal.proposal.id, {
        isLocked: lockModal.lock,
        reason: lockModal.reason.trim() || null,
        concurrencyToken: lockModal.proposal.concurrencyToken,
      })
      setLockModal(null)
      await loadPlan()
      setFeedback({
        tone: 'success',
        text: lockModal.lock
          ? `Đã cố định hội đồng ${lockModal.proposal.councilCode}.`
          : `Đã bỏ cố định hội đồng ${lockModal.proposal.councilCode}.`,
      })
    } catch (err) {
      await handleConcurrency409(err, 'Không thể cập nhật trạng thái cố định.')
    } finally {
      setBusy(false)
    }
  }

  async function handleReplaceOrSwap(e: React.FormEvent) {
    e.preventDefault()
    if (!swapModal) return
    setBusy(true)
    setFeedback(null)
    try {
      await replaceOrSwapCouncilMember(swapModal.proposal.id, {
        replaceLecturerUserId: swapModal.replaceUserId ? Number(swapModal.replaceUserId) : null,
        newLecturerUserId: swapModal.newUserId ? Number(swapModal.newUserId) : null,
        newRoleCode: swapModal.newRole || null,
        swapWithLecturerUserId: swapModal.swapWithUserId ? Number(swapModal.swapWithUserId) : null,
        concurrencyToken: swapModal.proposal.concurrencyToken,
      })
      setSwapModal(null)
      await loadPlan()
      setFeedback({ tone: 'success', text: `Đã cập nhật thành viên/chức danh hội đồng ${swapModal.proposal.councilCode}.` })
    } catch (err) {
      await handleConcurrency409(err, 'Không thể thay giảng viên hoặc hoán đổi chức danh.')
    } finally {
      setBusy(false)
    }
  }

  async function handleMoveOrder(proposal: CouncilProposalDto, projectId: number, direction: -1 | 1) {
    const ids = proposal.projects.map((p) => p.projectId)
    const idx = ids.indexOf(projectId)
    const targetIdx = idx + direction
    if (idx < 0 || targetIdx < 0 || targetIdx >= ids.length) return
    ;[ids[idx], ids[targetIdx]] = [ids[targetIdx], ids[idx]]
    setBusy(true)
    setFeedback(null)
    try {
      await reorderCouncilProjects(proposal.id, ids, proposal.concurrencyToken)
      await loadPlan()
      setFeedback({ tone: 'success', text: `Đã cập nhật thứ tự nhóm trong ${proposal.councilCode}.` })
    } catch (err) {
      await handleConcurrency409(err, 'Không thể đổi thứ tự nhóm.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSyncCouncilSlots(proposal: CouncilProposalDto) {
    if (proposal.projects.length === 0) return
    const orderedIds = [...proposal.projects]
      .sort((a, b) => a.slotOrder - b.slotOrder)
      .map((pr) => pr.projectId)
    setBusy(true)
    setFeedback(null)
    try {
      await reorderCouncilProjects(proposal.id, orderedIds, proposal.concurrencyToken)
      await loadPlan({ preserveFeedback: true })
      setFeedback({
        tone: 'success',
        text: `Đã đồng bộ lại ca bảo vệ của ${orderedIds.length} nhóm theo khung giờ mới của ${proposal.councilCode}. Bấm "Kiểm tra toàn bộ (H1–H9)" để xác nhận.`,
      })
    } catch (err) {
      await handleConcurrency409(err, `Không thể đồng bộ lại ca cho ${proposal.councilCode}.`)
    } finally {
      setBusy(false)
    }
  }

  async function handleCreateAndDownloadExport() {
    if (!plan) return
    setBusy(true)
    setFeedback(null)
    let created: CouncilExportVersionDto
    try {
      created = await createCouncilPlanExport(plan.id, `export-p${plan.id}-v${plan.sourceDataVersion}`)
    } catch (err) {
      setBusy(false)
      setFeedback({ tone: 'error', text: `Lỗi tạo phiên bản xuất: ${humanizeHttpError(err)}` })
      return
    }

    try {
      const blob = await downloadCouncilPlanExport(plan.id, created.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = created.fileName
      a.click()
      URL.revokeObjectURL(url)
      await loadPlan()
      setFeedback({ tone: 'success', text: `Đã tạo tệp đề xuất (${created.fileName}) và tải xuống thành công.` })
    } catch (err) {
      await loadPlan()
      setFeedback({
        tone: 'error',
        text: `Đã tạo phiên bản v${created.exportVersion} nhưng tải tệp thất bại: ${humanizeHttpError(err)}. Bạn có thể bấm Tải lại trong lịch sử phiên bản.`,
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleRedownloadExport(ev: CouncilExportVersionDto) {
    if (!plan) return
    setBusy(true)
    setFeedback(null)
    try {
      const blob = await downloadCouncilPlanExport(plan.id, ev.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = ev.fileName
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setFeedback({ tone: 'error', text: `Không thể tải lại phiên bản v${ev.exportVersion}: ${humanizeHttpError(err)}` })
    } finally {
      setBusy(false)
    }
  }

  async function handleCreateRevision() {
    if (!plan) return
    setBusy(true)
    setFeedback(null)
    try {
      const next = await createCouncilPlanRevision(plan.id, 'Mở phiên bản điều chỉnh sau khi xuất')
      syncPlanState(next)
      setFeedback({ tone: 'success', text: `Đã mở phiên bản điều chỉnh v${next.versionNumber} (giữ nguyên tệp xuất cũ).` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể mở phiên bản điều chỉnh.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleQuickEligibility(projectId: number, projectLabel: string, nextEligibility: 'ELIGIBLE' | 'NOT_ELIGIBLE') {
    setBusy(true)
    setFeedback(null)
    try {
      await updateDefenseEligibility(
        projectId,
        nextEligibility,
        nextEligibility === 'ELIGIBLE' ? 'Khoa duyệt đủ điều kiện bảo vệ' : 'Khoa đánh dấu không đủ điều kiện bảo vệ',
      )
      const refreshed = await loadPlan({ preserveFeedback: true })
      const targetPlanId = refreshed?.id ?? plan?.id
      if (targetPlanId) {
        await loadCandidates(targetPlanId, candPageNum, candSearch, candBucket)
      }
      setFeedback({
        tone: 'success',
        text:
          nextEligibility === 'ELIGIBLE'
            ? `Đã duyệt ${projectLabel} → Đủ điều kiện bảo vệ (ELIGIBLE).`
            : `Đã đánh dấu ${projectLabel} → Không đủ điều kiện (NOT_ELIGIBLE).`,
      })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, `Không thể cập nhật điều kiện bảo vệ cho ${projectLabel}.`) })
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveSecondDefense(e: React.FormEvent) {
    e.preventDefault()
    if (!sdModalProject) return
    setBusy(true)
    setFeedback(null)
    try {
      await upsertSecondDefenseRegistration({
        academicSemesterId: semesterId,
        projectId: sdModalProject.id,
        registrationStatus: 'CONFIRMED',
        firstDefenseActualDate: sdFirstDate || null,
        firstCouncilMemberCount: sdMemberCount ? Number(sdMemberCount) : null,
        schoolReferenceCode: sdRefCode.trim() || null,
        schoolDeadlineDate: sdDeadlineDate || null,
      })
      setSdModalProject(null)
      const refreshed = await loadPlan({ preserveFeedback: true })
      const targetPlanId = refreshed?.id ?? plan?.id
      if (targetPlanId) {
        await loadCandidates(targetPlanId, candPageNum, candSearch, candBucket)
      }
      setFeedback({ tone: 'success', text: 'Đã cập nhật hồ sơ bảo vệ đợt 2.' })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể lưu hồ sơ đợt 2.') })
    } finally {
      setBusy(false)
    }
  }

  if (typeof getOrCreateCouncilPlan !== 'function') return null

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Kế hoạch đề xuất hội đồng V5.2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Kế hoạch đề xuất hội đồng — {defenseRound === 'SECOND_DEFENSE' ? 'Đợt bảo vệ 2' : 'Đợt bảo vệ chính'}
            {plan ? ` (Phiên bản v${plan.versionNumber})` : ''}
          </h3>
          <p className="text-xs text-slate-500">
            Nguồn chân lý từ máy chủ: phân trang ứng viên, kiểm tra chung H1–H9, tự động đề xuất có giải thích và xuất Excel 3 sheet theo phiên bản.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {plan && (
            <ColorPill className={planStatusPillClass[plan.status] ?? 'border-slate-300 bg-slate-100 text-slate-700'}>
              {planStatusLabel[plan.status] ?? plan.status}
            </ColorPill>
          )}
          <button
            type="button"
            disabled={busy || !plan?.canEdit}
            onClick={handlePreviewAutoSchedule}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            Tự động đề xuất (Xem trước)
          </button>
          <button
            type="button"
            disabled={busy || !plan}
            onClick={handleValidatePlan}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Kiểm tra toàn bộ (H1–H9)
          </button>
          <button
            type="button"
            disabled={busy || !plan?.canExport}
            title={plan && !plan.canExport ? plan.exportBlockReasons.join(' | ') : 'Tạo phiên bản Excel đề xuất 3 sheet'}
            onClick={handleCreateAndDownloadExport}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            Tạo phiên bản & Xuất Excel
          </button>
          {plan?.status === 'EXPORTED' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleCreateRevision}
              className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              Mở phiên bản điều chỉnh
            </button>
          )}
        </div>
      </div>

      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}
      {conflictRefreshNotice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <span>{conflictRefreshNotice}</span>
          <button
            type="button"
            onClick={() => {
              setConflictRefreshNotice(null)
              void loadPlan()
            }}
            className="rounded bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700"
          >
            Tải bản mới để đối chiếu
          </button>
        </div>
      )}

      {forbiddenState && (
        <InlineAlert tone="error">Bạn không có quyền truy cập kế hoạch đề xuất của Khoa này (403).</InlineAlert>
      )}

      {plan && (
        <>
          {/* 4-Step Visual Workflow Stepper */}
          {(() => {
            const step1Done = plan.coverage.mandatoryTotal > 0 || (plan.allowEarlyDraft && plan.coverage.earlyDraftTotal > 0)
            const step2Done = plan.proposals.length > 0 && plan.coverage.mandatoryUnscheduled === 0 && step1Done
            const step3Done = plan.status === 'CONFLICT_FREE' || plan.status === 'EXPORTED'
            const step4Done = plan.status === 'EXPORTED'
            const steps = [
              { num: 1, title: 'Duyệt nhóm & Chọn phòng', done: step1Done, active: !step1Done },
              { num: 2, title: 'Tự động chia hội đồng', done: step2Done, active: step1Done && !step2Done },
              { num: 3, title: 'Kiểm tra H1–H9', done: step3Done, active: step2Done && !step3Done },
              { num: 4, title: 'Xuất Excel gửi Khảo thí', done: step4Done, active: step3Done && !step4Done },
            ]
            return (
              <ol className="grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Tiến trình lập đề xuất hội đồng">
                {steps.map((s) => (
                  <li
                    key={s.num}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                      s.done
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : s.active
                          ? 'border-indigo-400 bg-indigo-50 text-indigo-950 ring-1 ring-indigo-200'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        s.done
                          ? 'bg-emerald-600 text-white'
                          : s.active
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {s.done ? '✓' : s.num}
                    </span>
                    <span className="truncate">{s.title}</span>
                  </li>
                ))}
              </ol>
            )
          })()}

          {plan.status === 'EXPORTED' && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-950">
              <strong>Phiên bản v{plan.versionNumber} đã chốt &amp; xuất gửi Khảo thí.</strong> Các nút chỉnh sửa và xét nhanh điều kiện đang tạm khóa để bảo toàn bản đã xuất. Muốn thêm/duyệt nhóm mới hoặc điều chỉnh hội đồng, hãy bấm nút màu vàng <strong>Mở phiên bản điều chỉnh</strong> ở góc trên phải.
            </div>
          )}

          {/* Coverage strip from server scope */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
              <div className="text-xs text-slate-500">Bắt buộc</div>
              <div className="text-lg font-bold text-slate-900">{plan.coverage.mandatoryTotal}</div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-center">
              <div className="text-xs text-emerald-700">Đã xếp</div>
              <div className="text-lg font-bold text-emerald-800">{plan.coverage.mandatoryScheduled}</div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-center">
              <div className="text-xs text-amber-700">Chưa xếp</div>
              <div className="text-lg font-bold text-amber-800">{plan.coverage.mandatoryUnscheduled}</div>
            </div>
            <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 text-center">
              <div className="text-xs text-sky-700">Nháp sớm</div>
              <div className="text-lg font-bold text-sky-800">{plan.coverage.earlyDraftTotal}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-2 text-center">
              <div className="text-xs text-slate-500">Chờ xét / Loại</div>
              <div className="text-lg font-bold text-slate-700">
                {plan.coverage.pendingTotal} / {plan.coverage.excludedTotal}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-2 text-center">
              <div className="text-xs text-slate-500">Phòng khả dụng</div>
              <div className="text-lg font-bold text-slate-800">{plan.coverage.availableRoomCount}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-2 text-center" title="Số giảng viên đã được Khoa đề cử vào danh sách nguồn (pool) của kế hoạch">
              <div className="text-xs text-slate-500">GV pool đề cử</div>
              <div className="text-lg font-bold text-slate-800">{plan.coverage.availableLecturerCount}</div>
            </div>
          </div>

          {/* Export block reasons */}
          {!plan.canExport && plan.exportBlockReasons.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
              <div className="font-semibold">Lý do khóa nút Xuất Excel ({plan.exportBlockReasons.length}):</div>
              <ul className="mt-1 list-disc pl-5">
                {plan.exportBlockReasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Plan Config & Rooms (T07) */}
          <form onSubmit={handleSaveConfig} className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-4">
            <label className="text-xs font-medium text-slate-700">
              Thời lượng / nhóm (phút)
              <input
                type="number"
                min={15}
                max={180}
                value={minutesPerProject}
                onChange={(e) => setMinutesPerProject(Number(e.target.value))}
                disabled={!plan.canEdit}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Đệm chuyển ca / đổi phòng (≥ 15 phút)
              <input
                type="number"
                min={15}
                max={120}
                value={bufferMinutes}
                onChange={(e) => setBufferMinutes(Number(e.target.value))}
                disabled={!plan.canEdit}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 pt-5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={allowEarlyDraft}
                onChange={(e) => setAllowEarlyDraft(e.target.checked)}
                disabled={!plan.canEdit}
              />
              <span>Cho phép xếp Nháp sớm (ACTIVE · G3 Đạt)</span>
            </label>
            <div className="flex items-end justify-end">
              <button
                type="submit"
                disabled={busy || !plan.canEdit}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-900 disabled:opacity-50"
              >
                Lưu cấu hình kế hoạch
              </button>
            </div>

            {/* Working Windows (Morning / Afternoon / Continuous) */}
            <div className="space-y-2 border-t border-slate-200 pt-2.5 md:col-span-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Khung giờ tổ chức hội đồng (Sáng / Chiều / Nghỉ trưa)
                  </div>
                  <p className="text-xs text-slate-500">
                    {windows.length === 0
                      ? 'Đang dùng mặc định máy chủ (08:00–17:30, nghỉ trưa 12:00–13:30 → Tự động đề xuất luôn ưu tiên xếp ca sáng đến 11:45 trước). Chọn "Chỉ ca chiều" hoặc "Cả ngày không nghỉ trưa" rồi bấm Lưu để xếp buổi chiều.'
                      : `Đang cấu hình ${windows.length} khung giờ. Bấm "Lưu cấu hình kế hoạch" để áp dụng trước khi chạy Tự động đề xuất.`}
                  </p>
                </div>
                {plan.canEdit && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyWindowPreset('AFTERNOON')}
                      className="rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                    >
                      Chỉ ca chiều (13:30–17:30)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyWindowPreset('FULL_CONTINUOUS')}
                      className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      Cả ngày không nghỉ trưa (08:00–17:30)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyWindowPreset('FULL_WITH_BREAK')}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Sáng &amp; Chiều (nghỉ 12:00–13:30)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyWindowPreset('MORNING')}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Chỉ ca sáng (08:00–12:00)
                    </button>
                    <button
                      type="button"
                      onClick={addWorkingWindowRow}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      + Thêm ngày
                    </button>
                    {windows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => applyWindowPreset('DEFAULT_CLEAR')}
                        className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        Về mặc định
                      </button>
                    )}
                  </div>
                )}
              </div>

              {windows.length > 0 && (
                <div className="space-y-1.5">
                  {windows.map((w, idx) => (
                    <div
                      key={`${w.date}-${idx}`}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <label className="inline-flex items-center gap-1 text-slate-600">
                        <span>Ngày</span>
                        <input
                          type="date"
                          value={w.date}
                          disabled={!plan.canEdit}
                          onChange={(e) => updateWorkingWindowRow(idx, { date: e.target.value })}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-900"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 text-slate-600">
                        <span>Từ</span>
                        <input
                          type="time"
                          value={w.startTime}
                          disabled={!plan.canEdit}
                          onChange={(e) => updateWorkingWindowRow(idx, { startTime: e.target.value })}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-900"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 text-slate-600">
                        <span>Đến</span>
                        <input
                          type="time"
                          value={w.endTime}
                          disabled={!plan.canEdit}
                          onChange={(e) => updateWorkingWindowRow(idx, { endTime: e.target.value })}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-900"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 text-slate-600">
                        <span>Nghỉ trưa</span>
                        <input
                          type="time"
                          value={w.breakStart ?? ''}
                          disabled={!plan.canEdit}
                          onChange={(e) => updateWorkingWindowRow(idx, { breakStart: e.target.value || null })}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-900"
                          aria-label={`Bắt đầu nghỉ trưa ngày ${w.date}`}
                        />
                        <span>–</span>
                        <input
                          type="time"
                          value={w.breakEnd ?? ''}
                          disabled={!plan.canEdit}
                          onChange={(e) => updateWorkingWindowRow(idx, { breakEnd: e.target.value || null })}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-900"
                          aria-label={`Kết thúc nghỉ trưa ngày ${w.date}`}
                        />
                      </label>
                      {plan.canEdit && (
                        <button
                          type="button"
                          onClick={() => removeWorkingWindowRow(idx)}
                          aria-label={`Xóa khung giờ ngày ${w.date}`}
                          className="ml-auto rounded border border-rose-200 px-2 py-0.5 text-xs text-rose-700 hover:bg-rose-50"
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {allRooms.length > 0 && (
              <div className="md:col-span-4">
                <div className="mb-1 text-xs font-medium text-slate-700">Phòng dự kiến của kế hoạch:</div>
                <div className="flex flex-wrap gap-2">
                  {allRooms
                    .filter((r) => r.status === 'ACTIVE')
                    .map((r) => {
                      const checked = selectedRoomIds.includes(r.id)
                      return (
                        <label key={r.id} className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!plan.canEdit}
                            onChange={() =>
                              setSelectedRoomIds((prev) =>
                                checked ? prev.filter((id) => id !== r.id) : [...prev, r.id],
                              )
                            }
                          />
                          {r.code} ({r.capacity} chỗ)
                        </label>
                      )
                    })}
                </div>
              </div>
            )}
          </form>

          {/* Auto-schedule Preview & Diff (T08) */}
          {preview && (
            <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-indigo-950">
                  Bản xem trước Tự động đề xuất ({preview.scheduledCount}/{preview.totalCandidates} nhóm · {preview.elapsedMs}ms
                  {preview.timedOut ? ' · Đã chạm giới hạn thời gian' : ''})
                </div>
                <div className="flex items-center gap-2">
                  {preview.unscheduledProjects.length > 0 && (
                    <label className="flex items-center gap-1 text-xs text-indigo-900">
                      <input
                        type="checkbox"
                        checked={allowPartialApply}
                        onChange={(e) => setAllowPartialApply(e.target.checked)}
                      />
                      Xác nhận lưu phần đã xếp ({preview.scheduledCount} nhóm)
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={busy || (preview.unscheduledProjects.length > 0 && !allowPartialApply)}
                    onClick={handleApplyPreview}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Áp dụng phương án
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreview(null)
                      setFeedback(null)
                    }}
                    className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs text-indigo-900"
                  >
                    Hủy xem trước
                  </button>
                </div>
              </div>

              {preview.totalCandidates === 0 && (
                <div className="rounded border border-indigo-200 bg-white/80 p-2 text-xs text-slate-700">
                  Hiện có <strong>0 nhóm</strong> đủ điều kiện tự động xếp ({plan.coverage.pendingTotal} nhóm đang ở trạng thái Chờ xét sau G3
                  {!plan.allowEarlyDraft ? ' và chế độ Nháp sớm đang tắt' : ''}). Hãy xét điều kiện <code>ELIGIBLE</code> cho nhóm hoặc bật tùy chọn Nháp sớm rồi chạy lại.
                </div>
              )}

              <div className="space-y-1 text-xs text-indigo-950">
                {preview.diff.map((d, i) => (
                  <div key={i}>
                    <span className="font-semibold">[{d.changeType}]</span> {d.summary}
                  </div>
                ))}
              </div>

              {preview.unscheduledProjects.length > 0 && (
                <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                  <div className="font-semibold">Nhóm chưa xếp được ({preview.unscheduledProjects.length}):</div>
                  <ul className="mt-1 list-disc pl-5">
                    {preview.unscheduledProjects.map((u) => {
                      const uTitle = splitProjectDisplayTitle(u.projectTitle, u.projectCode)
                      return (
                        <li key={u.projectId} title={uTitle.fullTitle}>
                          <strong>{uTitle.shortTitle}</strong>
                          {uTitle.shortTitle !== u.projectCode && (
                            <span className="ml-1 font-mono text-amber-800">({u.projectCode})</span>
                          )}
                          : {u.reason}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Full Validation Conflicts Panel */}
          {validation && validation.conflicts.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-950">
              <div className="font-semibold">Chi tiết vi phạm H1–H9 ({validation.conflicts.length}):</div>
              <ul className="mt-1 space-y-1">
                {validation.conflicts.map((c, idx) => (
                  <li key={idx} className="rounded bg-white/80 p-2">
                    <span className="font-mono font-semibold text-rose-700">[{c.constraintCode}]</span>{' '}
                    <strong>{c.councilCode}</strong>: {c.message}
                    {c.suggestion && <div className="text-slate-600">Gợi ý: {c.suggestion}</div>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Atomic Manual Edit Controls per Council (T08) */}
          {plan.proposals.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Điều chỉnh nguyên tử & Cố định theo hội đồng ({plan.proposals.length})
              </h4>
              <div className={`grid grid-cols-1 gap-2 ${plan.proposals.length > 1 ? 'lg:grid-cols-2' : ''}`}>
                {plan.proposals.map((p) => (
                  <div key={p.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                        <span>{p.councilCode} — {p.name} {p.isLocked ? '🔒' : ''}</span>
                        <ColorPill className={planStatusPillClass[p.status] ?? 'border-slate-300 bg-slate-100 text-slate-700'}>
                          {planStatusLabel[p.status] ?? p.status}
                        </ColorPill>
                      </div>
                      <div className="flex flex-wrap shrink-0 gap-1">
                        {onEditProposal && (
                          <button
                            type="button"
                            disabled={busy || !plan.canEdit || p.isLocked}
                            onClick={() => onEditProposal(p)}
                            className="whitespace-nowrap rounded border border-indigo-300 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Đổi giờ / Phòng
                          </button>
                        )}
                        {hasSlotTimeMismatch(p) && (
                          <button
                            type="button"
                            disabled={busy || !plan.canEdit || p.isLocked}
                            onClick={() => void handleSyncCouncilSlots(p)}
                            className="whitespace-nowrap rounded border border-amber-400 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Đồng bộ ca theo giờ HĐ
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy || !plan.canEdit}
                          onClick={() =>
                            setLockModal({
                              proposal: p,
                              lock: !p.isLocked,
                              reason: p.isLocked ? '' : 'Khoa đã chốt nội bộ',
                            })
                          }
                          className="whitespace-nowrap rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {p.isLocked ? 'Bỏ cố định' : 'Cố định'}
                        </button>
                        <button
                          type="button"
                          disabled={busy || !plan.canEdit || p.isLocked}
                          onClick={() =>
                            setSwapModal({
                              proposal: p,
                              replaceUserId: String(p.members[0]?.lecturerUserId ?? ''),
                              newUserId: '',
                              newRole: '',
                              swapWithUserId: String(p.members[1]?.lecturerUserId ?? ''),
                            })
                          }
                          className="whitespace-nowrap rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Đổi GV / Chức danh
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 text-slate-500">
                      Phòng: <strong className="text-slate-700">{p.roomCode ?? '—'}</strong> · {fmtVn(p.scheduledStartAt)} → {fmtVn(p.scheduledEndAt)}
                    </div>
                    {p.members.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {p.members.map((m) => (
                          <ColorPill key={m.id} className={rolePillClass[m.roleCode] ?? rolePillClass.MEMBER}>
                            {m.fullName} ({roleText[m.roleCode] ?? m.roleCode})
                          </ColorPill>
                        ))}
                      </div>
                    )}
                    <div className="mt-2 space-y-1">
                      {p.projects.map((pr, idx) => {
                        const prTitle = splitProjectDisplayTitle(pr.projectTitle, pr.projectCode)
                        const prLabel = prTitle.shortTitle !== pr.projectCode
                          ? `${prTitle.shortTitle} (${pr.projectCode})`
                          : pr.projectCode
                        return (
                          <div key={pr.id} className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-1">
                            <span className="min-w-0" title={prTitle.fullTitle}>
                              #{pr.slotOrder} <strong className="text-slate-900">{prTitle.shortTitle}</strong>
                              {prTitle.shortTitle !== pr.projectCode && (
                                <span className="ml-1 font-mono text-slate-500">({pr.projectCode})</span>
                              )}{' '}
                              <span className="text-slate-500">
                                · {fmtVn(pr.slotStartAt)}
                                {pr.slotEndAt ? ` → ${fmtVn(pr.slotEndAt)}` : ''}
                              </span>
                              {idx > 0 && p.projects[idx - 1]?.slotEndAt && pr.slotStartAt && (() => {
                                const gapMin = Math.round(
                                  (new Date(pr.slotStartAt).getTime() - new Date(p.projects[idx - 1].slotEndAt!).getTime()) / 60000,
                                )
                                return gapMin > 0 ? (
                                  <span className="ml-1.5 inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0 text-xs font-medium text-amber-800">
                                    đệm {gapMin}p
                                  </span>
                                ) : null
                              })()}
                            </span>
                            <div className="flex shrink-0 gap-1">
                              <button
                                type="button"
                                aria-label={`Đưa ${pr.projectCode} lên`}
                                disabled={busy || !plan.canEdit || p.isLocked || idx === 0}
                                onClick={() => handleMoveOrder(p, pr.projectId, -1)}
                                className="rounded border px-1.5 py-0.5 disabled:opacity-40"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                aria-label={`Đưa ${pr.projectCode} xuống`}
                                disabled={busy || !plan.canEdit || p.isLocked || idx === p.projects.length - 1}
                                onClick={() => handleMoveOrder(p, pr.projectId, 1)}
                                className="rounded border px-1.5 py-0.5 disabled:opacity-40"
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                disabled={busy || !plan.canEdit || p.isLocked || plan.proposals.length < 2}
                                onClick={() =>
                                  setMoveModal({
                                    source: p,
                                    projectId: pr.projectId,
                                    projectCode: pr.projectCode,
                                    projectLabel: prLabel,
                                    targetId: String(plan.proposals.find((x) => x.id !== p.id)?.id ?? ''),
                                  })
                                }
                                className="rounded border border-indigo-300 px-1.5 py-0.5 text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
                              >
                                Chuyển HĐ
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Server-side Paginated Candidates Table (T07 — supports 125+ groups) */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Danh sách nhóm ứng viên từ máy chủ ({candidatePage?.totalCount ?? 0} nhóm)
              </h4>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  placeholder="Tìm mã nhóm / mã đồ án / tên..."
                  value={candSearch}
                  onChange={(e) => {
                    setCandSearch(e.target.value)
                    setCandPageNum(1)
                  }}
                  className="min-w-[260px] rounded border border-slate-300 px-2.5 py-1 text-xs"
                />
                <select
                  value={candBucket}
                  onChange={(e) => {
                    setCandBucket(e.target.value)
                    setCandPageNum(1)
                  }}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  <option value="ALL">Tất cả phân loại</option>
                  <option value="MANDATORY">Bắt buộc</option>
                  <option value="EARLY_DRAFT">Nháp sớm</option>
                  <option value="PENDING">Chờ xét</option>
                  <option value="EXCLUDED">Bị loại</option>
                </select>
              </div>
            </div>

            <Table className="min-w-full text-xs">
              <TableHead>
                <TableRow head>
                  <TableHeaderCell className="px-2 py-1.5">Đồ án / Nhóm</TableHeaderCell>
                  <TableHeaderCell className="px-2 py-1.5">Mô hình</TableHeaderCell>
                  <TableHeaderCell className="px-2 py-1.5">Phân loại</TableHeaderCell>
                  <TableHeaderCell className="px-2 py-1.5">Lý do từ máy chủ</TableHeaderCell>
                  <TableHeaderCell className="px-2 py-1.5">Hội đồng</TableHeaderCell>
                  {defenseRound === 'MAIN' && plan.canEdit && <TableHeaderCell className="px-2 py-1.5">Xét nhanh ĐK</TableHeaderCell>}
                  {defenseRound === 'SECOND_DEFENSE' && <TableHeaderCell className="px-2 py-1.5">Hồ sơ đợt 2</TableHeaderCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {(candidatePage?.items ?? []).map((c) => {
                  const displayTitle = splitProjectDisplayTitle(c.projectTitle, c.projectCode)
                  const showCodeInMeta = displayTitle.shortTitle !== c.projectCode
                  const projectLabel = showCodeInMeta
                    ? `${displayTitle.shortTitle} (${c.projectCode})`
                    : c.projectCode
                  return (
                    <TableRow key={c.projectId}>
                      <TableCell className="max-w-[300px] px-2 py-1.5">
                        <div className="font-semibold text-slate-900 leading-snug" title={displayTitle.fullTitle}>
                          {displayTitle.shortTitle}
                        </div>
                        {displayTitle.subtitle && (
                          <div className="truncate text-xs text-slate-600" title={displayTitle.fullTitle}>
                            {displayTitle.subtitle}
                          </div>
                        )}
                        <div className="mt-0.5 text-xs text-slate-500">
                          {showCodeInMeta && (
                            <>
                              <span className="font-mono">{c.projectCode}</span>
                              {' · '}
                            </>
                          )}
                          {c.teamCode} · {c.studentCount} SV
                        </div>
                      </TableCell>
                      <TableCell className="px-2 py-1.5">
                        <ColorPill className={modePillClass[c.projectMode] ?? modePillClass.OTHER}>{c.projectMode}</ColorPill>
                      </TableCell>
                      <TableCell className="px-2 py-1.5">
                        <ColorPill className={bucketPillClass[c.bucket] ?? 'border-slate-300 bg-slate-100 text-slate-700'}>
                          {bucketLabels[c.bucket] ?? c.bucket}
                        </ColorPill>
                      </TableCell>
                      <TableCell className="px-2 py-1.5 text-slate-600">{c.reason}</TableCell>
                      <TableCell className="px-2 py-1.5">
                        {c.assignedCouncilCode ? (
                          <ColorPill className="border-indigo-300 bg-indigo-50 text-indigo-800">{c.assignedCouncilCode}</ColorPill>
                        ) : (
                          <span className="text-slate-400">Chưa xếp</span>
                        )}
                      </TableCell>
                      {defenseRound === 'MAIN' && plan.canEdit && (
                        <TableCell className="px-2 py-1.5">
                          {c.projectStatus === 'COMPLETED' || c.projectStatus === 'ARCHIVED' ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="flex gap-1">
                              {c.defenseEligibility !== 'ELIGIBLE' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleQuickEligibility(c.projectId, projectLabel, 'ELIGIBLE')}
                                  className="whitespace-nowrap rounded border border-emerald-400 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                                >
                                  Duyệt Đủ ĐK
                                </button>
                              )}
                              {c.defenseEligibility !== 'NOT_ELIGIBLE' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleQuickEligibility(c.projectId, projectLabel, 'NOT_ELIGIBLE')}
                                  className="whitespace-nowrap rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-40"
                                >
                                  Loại
                                </button>
                              )}
                            </div>
                          )}
                        </TableCell>
                      )}
                      {defenseRound === 'SECOND_DEFENSE' && (
                        <TableCell className="px-2 py-1.5">
                          <button
                            type="button"
                            disabled={c.projectStatus === 'COMPLETED' || c.projectStatus === 'ARCHIVED'}
                            title={
                              c.projectStatus === 'COMPLETED' || c.projectStatus === 'ARCHIVED'
                                ? `Đồ án đã ở trạng thái ${c.projectStatus}, không thể đăng ký bảo vệ đợt 2`
                                : 'Cập nhật hồ sơ đăng ký đợt 2'
                            }
                            onClick={() => {
                              setSdModalProject({ id: c.projectId, label: projectLabel })
                              setSdFirstDate(c.secondDefense?.firstDefenseActualDate ?? '')
                              setSdMemberCount(String(c.secondDefense?.firstCouncilMemberCount ?? 3))
                              setSdRefCode(c.secondDefense?.schoolReferenceCode ?? '')
                              setSdDeadlineDate(c.secondDefense?.schoolDeadlineDate ?? '')
                            }}
                            className="whitespace-nowrap rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Cập nhật hồ sơ
                          </button>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
                {candidatePage && candidatePage.items.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="px-2 py-4 text-center text-slate-500">
                      Không có nhóm nào khớp bộ lọc.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>

            {candidatePage && candidatePage.totalCount > candidatePage.pageSize && (
              <div className="flex items-center justify-end gap-2 text-xs">
                <button
                  type="button"
                  disabled={candPageNum <= 1}
                  onClick={() => setCandPageNum((p) => Math.max(1, p - 1))}
                  className="rounded border px-2 py-1 disabled:opacity-40"
                >
                  Trang trước
                </button>
                <span>
                  Trang {candidatePage.page} / {Math.ceil(candidatePage.totalCount / candidatePage.pageSize)}
                </span>
                <button
                  type="button"
                  disabled={candPageNum * candidatePage.pageSize >= candidatePage.totalCount}
                  onClick={() => setCandPageNum((p) => p + 1)}
                  className="rounded border px-2 py-1 disabled:opacity-40"
                >
                  Trang sau
                </button>
              </div>
            )}
          </div>

          {/* Export Version History (T08) */}
          {plan.exportVersions.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Lịch sử phiên bản Excel đã xuất ({plan.exportVersions.length})
              </h4>
              <div className="space-y-1.5">
                {plan.exportVersions.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">
                        Phiên bản v{ev.exportVersion} — {ev.fileName}
                      </span>
                      <div className="text-slate-500">
                        Xuất bởi {ev.exportedByName} lúc {fmtVn(ev.exportedAt)} · {ev.councilCount} HĐ · {ev.projectCount} nhóm
                      </div>
                      {ev.hasPostExportWarning && (
                        <div className="mt-0.5 font-medium text-amber-700">
                          ⚠ {ev.postExportWarningNote ?? 'Dữ liệu nguồn thay đổi sau khi xuất.'}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRedownloadExport(ev)}
                      className="rounded border border-emerald-400 bg-white px-2.5 py-1 font-medium text-emerald-800 hover:bg-emerald-50"
                    >
                      Tải lại đúng bản này
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Move Project Modal */}
      {moveModal && plan && (
        <Modal open title={`Chuyển nhóm ${moveModal.projectLabel}`} onClose={() => setMoveModal(null)}>
          <form onSubmit={handleMoveProject} className="space-y-3 text-xs">
            <div className="rounded bg-slate-50 p-2">
              Hội đồng nguồn: <strong>{moveModal.source.councilCode}</strong> ({fmtVn(moveModal.source.scheduledStartAt)})
            </div>
            <label className="block">
              Chọn hội đồng đích:
              <select
                value={moveModal.targetId}
                onChange={(e) => setMoveModal({ ...moveModal, targetId: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              >
                {plan.proposals
                  .filter((p) => p.id !== moveModal.source.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.councilCode} — {p.roomCode ?? 'Chưa chọn phòng'} ({fmtVn(p.scheduledStartAt)})
                    </option>
                  ))}
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMoveModal(null)} className="rounded border px-3 py-1.5">
                Hủy
              </button>
              <button type="submit" disabled={busy} className="rounded bg-indigo-600 px-3 py-1.5 text-white">
                Xác nhận chuyển
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Lock / Unlock Modal */}
      {lockModal && (
        <Modal
          open
          title={`${lockModal.lock ? 'Cố định' : 'Bỏ cố định'} hội đồng ${lockModal.proposal.councilCode}`}
          onClose={() => setLockModal(null)}
        >
          <form onSubmit={handleToggleLock} className="space-y-3 text-xs">
            <label className="block">
              Lý do {!lockModal.lock && <span className="text-rose-600">(bắt buộc)</span>}:
              <textarea
                rows={3}
                required={!lockModal.lock}
                value={lockModal.reason}
                onChange={(e) => setLockModal({ ...lockModal, reason: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 p-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLockModal(null)} className="rounded border px-3 py-1.5">
                Hủy
              </button>
              <button type="submit" disabled={busy} className="rounded bg-slate-800 px-3 py-1.5 text-white">
                Xác nhận
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Replace / Swap Member Modal */}
      {swapModal && (
        <Modal open title={`Đổi GV / Hoán đổi chức danh — ${swapModal.proposal.councilCode}`} onClose={() => setSwapModal(null)}>
          <form onSubmit={handleReplaceOrSwap} className="space-y-3 text-xs">
            <label className="block">
              Thành viên hiện tại:
              <select
                value={swapModal.replaceUserId}
                onChange={(e) => setSwapModal({ ...swapModal, replaceUserId: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              >
                {swapModal.proposal.members.map((m) => (
                  <option key={m.lecturerUserId} value={m.lecturerUserId}>
                    {m.fullName} ({m.roleCode})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              Hoán đổi chức danh với thành viên khác (để trống nếu thay bằng GV mới):
              <select
                value={swapModal.swapWithUserId}
                onChange={(e) => setSwapModal({ ...swapModal, swapWithUserId: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              >
                <option value="">-- Không hoán đổi --</option>
                {swapModal.proposal.members
                  .filter((m) => String(m.lecturerUserId) !== swapModal.replaceUserId)
                  .map((m) => (
                    <option key={m.lecturerUserId} value={m.lecturerUserId}>
                      {m.fullName} ({m.roleCode})
                    </option>
                  ))}
              </select>
            </label>
            {!swapModal.swapWithUserId && (
              <label className="block">
                Mã ID Giảng viên thay thế:
                <input
                  type="number"
                  value={swapModal.newUserId}
                  onChange={(e) => setSwapModal({ ...swapModal, newUserId: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSwapModal(null)} className="rounded border px-3 py-1.5">
                Hủy
              </button>
              <button type="submit" disabled={busy} className="rounded bg-indigo-600 px-3 py-1.5 text-white">
                Lưu nguyên tử
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Second Defense Registration Modal */}
      {sdModalProject && (
        <Modal open title={`Hồ sơ bảo vệ đợt 2 — ${sdModalProject.label}`} onClose={() => setSdModalProject(null)}>
          <form onSubmit={handleSaveSecondDefense} className="space-y-3 text-xs">
            <label className="block">
              Ngày bảo vệ thực tế lần đầu (yyyy-MM-dd):
              <input
                type="date"
                required
                value={sdFirstDate}
                onChange={(e) => setSdFirstDate(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              Số thành viên hội đồng lần đầu (3–5):
              <input
                type="number"
                min={3}
                max={5}
                required
                value={sdMemberCount}
                onChange={(e) => setSdMemberCount(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              Căn cứ / Số quyết định của Trường:
              <input
                type="text"
                required
                value={sdRefCode}
                onChange={(e) => setSdRefCode(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              Hạn cụ thể theo văn bản Trường (nếu chặt hơn 1 tháng):
              <input
                type="date"
                value={sdDeadlineDate}
                onChange={(e) => setSdDeadlineDate(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSdModalProject(null)} className="rounded border px-3 py-1.5">
                Hủy
              </button>
              <button type="submit" disabled={busy} className="rounded bg-indigo-600 px-3 py-1.5 text-white">
                Lưu hồ sơ đợt 2
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  )
}
