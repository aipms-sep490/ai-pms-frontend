import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { displayLabel } from '../../../components/ui/display-label'
import { EmbeddedWorkspaceProvider } from '../../../components/ui/EmbeddedWorkspaceContext'
import { EntitySearchSelect, type EntitySearchOption } from '../../../components/ui/EntitySearchSelect'
import { DateTimePicker } from '../../../components/ui/DateTimePicker'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { ListLoading } from '../../../components/ui/ListLoading'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { SubnavButtonTabs } from '../../../components/ui/SubnavTabs'
import { AcademicWorkflowContext } from '../../../app/context'
import { getProjects } from '../../../services/api/projects.api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  autoSlotStageReviews,
  listStageReviewSessions,
  publishStageReviewSession,
  saveStageReviewSession,
  type AutoSlotStageReviewsResultDto,
  type StageReviewSessionDto,
} from '../../../services/api/stage-reviews.api'
import { updateDefenseEligibility } from '../../../services/api/external-portals.api'
import { getStudentReviewTimeline } from '../../review-gates/api/review-gates-api'
import { expandEachStudentRequirements } from '../../review-gates/api/project-checklists-api'
import { getPlannerRooms, type RoomDto } from '../../defense/room-planner-api'
import type { StudentGateInstance } from '../../review-gates/types/review-gates.types'
import type { ProjectSummaryDto } from '../../../types/backend'
import { splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'

const ReviewGateGovernancePage = lazy(() =>
  import('../../review-gates/pages/ReviewGateGovernancePage').then((m) => ({ default: m.ReviewGateGovernancePage })),
)

type StageReviewsTab = 'coi' | 'sessions' | 'policy'

const sessionStatusLabel: Record<string, string> = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đã công bố',
  CANCELLED: 'Đã hủy',
}

const eligibilityLabel: Record<'ELIGIBLE' | 'NOT_ELIGIBLE' | 'SECOND_DEFENSE', string> = {
  ELIGIBLE: 'Đủ điều kiện bảo vệ đợt chính',
  SECOND_DEFENSE: 'Chuyển bảo vệ đợt 2',
  NOT_ELIGIBLE: 'Không đủ điều kiện bảo vệ',
}

function toIsoWithVnOffset(localValue: string): string {
  if (!localValue) return ''
  return localValue.includes('Z') || /[+-]\d{2}:\d{2}$/.test(localValue) ? localValue : `${localValue}:00+07:00`
}

export function DepartmentStageReviewsPage() {
  const workflow = useContext(AcademicWorkflowContext)
  const [searchParams, setSearchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')
  const activeTab: StageReviewsTab =
    urlTab === 'coi' ? 'coi' : urlTab === 'policy' ? 'policy' : 'sessions'
  const handleTabChange = (nextTab: StageReviewsTab) => {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'sessions') next.delete('tab')
    else next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }
  const periods = workflow?.academic?.periods ?? []

  const [projects, setProjects] = useState<ProjectSummaryDto[]>([])
  const [rooms, setRooms] = useState<RoomDto[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState<number | string | null>(null)
  const [selectedProjectOption, setSelectedProjectOption] = useState<EntitySearchOption | null>(null)
  const [projectGates, setProjectGates] = useState<StudentGateInstance[]>([])
  const [sessions, setSessions] = useState<StageReviewSessionDto[]>([])

  // Manual schedule form (Step 2 Gate EntitySearchSelect)
  const [selectedGateInstanceId, setSelectedGateInstanceId] = useState<number | string | null>(null)
  const [selectedGateOption, setSelectedGateOption] = useState<EntitySearchOption | null>(null)
  const [mode, setMode] = useState<'ONLINE' | 'OFFLINE'>('ONLINE')
  const [scheduledStartAt, setScheduledStartAt] = useState('')
  const [scheduledEndAt, setScheduledEndAt] = useState('')
  const [roomCode, setRoomCode] = useState('')
  const [meetingUrl, setMeetingUrl] = useState('')

  // Auto-slot form
  const [periodId, setPeriodId] = useState(periods[0]?.id ? String(periods[0].id) : '')
  const [autoStageSequence, setAutoStageSequence] = useState(1)
  const [autoMode, setAutoMode] = useState<'ONLINE' | 'OFFLINE'>('ONLINE')
  const [autoStartAt, setAutoStartAt] = useState('')
  const [autoSlotMinutes, setAutoSlotMinutes] = useState(30)
  const [autoMeetingUrl, setAutoMeetingUrl] = useState('')
  const [autoRoomCode, setAutoRoomCode] = useState('')
  const [autoSlotResult, setAutoSlotResult] = useState<AutoSlotStageReviewsResultDto | null>(null)

  // Defense eligibility form
  const [eligibility, setEligibility] = useState<'ELIGIBLE' | 'NOT_ELIGIBLE' | 'SECOND_DEFENSE'>('ELIGIBLE')
  const [note, setNote] = useState('')
  const [eligibilityBusy, setEligibilityBusy] = useState(false)
  const [eligibilityFeedback, setEligibilityFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)

  const projectId = selectedProjectId ? String(selectedProjectId) : ''

  useEffect(() => {
    if (!periodId && periods[0]?.id) {
      setPeriodId(String(periods[0].id))
    }
  }, [periodId, periods])

  useEffect(() => {
    let active = true
    void Promise.resolve(getProjects({ page: 1, pageSize: 100 }))
      .then((res) => {
        if (active && Array.isArray(res?.items)) setProjects(res.items)
      })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve(getPlannerRooms(controller.signal))
      .then((list) => {
        if (!controller.signal.aborted && Array.isArray(list)) setRooms(list)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  const projectOptions = useMemo<EntitySearchOption[]>(() => {
    return projects.map((p) => {
      const displayTitle = splitProjectDisplayTitle(p.title)
      return {
        id: p.id,
        primaryLabel: `${p.code} — ${displayTitle.shortTitle}`,
        secondaryLabel: [
          p.teamName ? `Nhóm: ${p.teamName}` : null,
          displayTitle.subtitle ? p.title : (!p.teamName ? `Đồ án #${p.id}` : null),
        ].filter(Boolean).join(' · '),
        badgeLabel: displayLabel(p.status),
      }
    })
  }, [projects])

  const gateOptions = useMemo<EntitySearchOption[]>(() => {
    const byId = new Map<string, EntitySearchOption>()
    for (const gate of projectGates) {
      const idNum = Number(gate.gateInstanceId)
      const key = Number.isFinite(idNum) && idNum > 0 ? String(idNum) : gate.gateInstanceId
      if (!key) continue
      byId.set(key, {
        id: Number.isFinite(idNum) && idNum > 0 ? idNum : key,
        primaryLabel: `${gate.code} — ${gate.title}`,
        secondaryLabel: gate.objective || `Trạng thái: ${displayLabel(gate.status)}`,
        metaLabel: gate.code,
        badgeLabel: displayLabel(gate.status),
      })
    }
    for (const s of sessions) {
      const key = String(s.gateInstanceId)
      if (byId.has(key)) continue
      byId.set(key, {
        id: s.gateInstanceId,
        primaryLabel: `Chặng ${s.sequence} (${s.gateCode})`,
        secondaryLabel: `Phiên đã lưu · ${sessionStatusLabel[s.status] ?? s.status}`,
        metaLabel: s.gateCode,
        badgeLabel: sessionStatusLabel[s.status] ?? s.status,
      })
    }
    return [...byId.values()]
  }, [projectGates, sessions])

  const selectedGateCode = useMemo(() => {
    const gateFromTimeline = projectGates.find((g) => String(g.gateInstanceId) === String(selectedGateInstanceId ?? ''))
    if (gateFromTimeline?.code) return gateFromTimeline.code
    const sessionMatch = sessions.find((s) => String(s.gateInstanceId) === String(selectedGateInstanceId ?? ''))
    if (sessionMatch?.gateCode) return sessionMatch.gateCode
    return selectedGateOption?.metaLabel ?? null
  }, [projectGates, selectedGateInstanceId, selectedGateOption?.metaLabel, sessions])

  const loadProjectGatesAndSessions = useCallback(async (targetProjectId?: number, preserveFeedback = false) => {
    const id = targetProjectId ?? Number(selectedProjectId || 0)
    if (!id) return
    setBusy(true)
    if (!preserveFeedback) setFeedback(null)
    try {
      const [sessionResult, timelineResult] = await Promise.allSettled([
        listStageReviewSessions(id),
        getStudentReviewTimeline(String(id)),
      ])
      if (sessionResult.status === 'fulfilled') {
        setSessions(Array.isArray(sessionResult.value) ? sessionResult.value : [])
      } else {
        setSessions([])
        setFeedback({ tone: 'error', text: humanizeHttpError(sessionResult.reason, 'Không thể tải lịch đánh giá Chặng 1–3.') })
      }
      if (timelineResult.status === 'fulfilled' && Array.isArray(timelineResult.value?.gates)) {
        setProjectGates(timelineResult.value.gates)
      } else {
        setProjectGates([])
      }
    } finally {
      setBusy(false)
    }
  }, [selectedProjectId])

  async function handleSaveSession(e: React.FormEvent) {
    e.preventDefault()
    const gateNum = Number(selectedGateInstanceId || 0)
    if (!projectId.trim() || !gateNum || !scheduledStartAt || !scheduledEndAt) {
      setFeedback({ tone: 'error', text: 'Vui lòng chọn đầy đủ đồ án, Chặng thẩm định và khung giờ bắt đầu/kết thúc.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const existing = sessions.find((s) => s.gateInstanceId === gateNum)
      await saveStageReviewSession(Number(projectId), {
        gateInstanceId: gateNum,
        mode,
        scheduledStartAt: toIsoWithVnOffset(scheduledStartAt),
        scheduledEndAt: toIsoWithVnOffset(scheduledEndAt),
        roomCode: mode === 'OFFLINE' ? roomCode.trim() || null : null,
        meetingUrl: mode === 'ONLINE' ? meetingUrl.trim() || null : null,
        concurrencyToken: existing?.concurrencyToken ?? null,
      })
      setFeedback({ tone: 'success', text: 'Đã lưu lịch phiên đánh giá Chặng thành công (không trùng giờ).' })
      await loadProjectGatesAndSessions(Number(projectId), true)
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể lưu lịch phiên đánh giá Chặng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleExpandStudentRequirements() {
    if (!projectId.trim() || !selectedGateCode) {
      setFeedback({ tone: 'error', text: 'Vui lòng chọn đồ án và Chặng (VD: G3) trước khi mở rộng hạng mục theo từng sinh viên.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const result = await expandEachStudentRequirements(Number(projectId), selectedGateCode)
      setFeedback({
        tone: 'success',
        text: `Đã mở rộng hạng mục cá nhân theo từng sinh viên cho Chặng ${result.gateCode}: tạo mới ${result.createdRequirementCount} hạng mục (${result.activeStudentCount} sinh viên hoạt động).`,
      })
      await loadProjectGatesAndSessions(Number(projectId), true)
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể mở rộng hạng mục theo từng sinh viên cho Chặng này.') })
    } finally {
      setBusy(false)
    }
  }

  async function handlePublish(session: StageReviewSessionDto) {
    setBusy(true)
    setFeedback(null)
    try {
      await publishStageReviewSession(session.id, session.concurrencyToken)
      setFeedback({ tone: 'success', text: `Đã công bố lịch phiên đánh giá Chặng ${session.sequence} và đồng bộ lên Lịch.` })
      await loadProjectGatesAndSessions(Number(projectId), true)
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể công bố phiên đánh giá Chặng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleAutoSlot(e: React.FormEvent) {
    e.preventDefault()
    if (!periodId.trim()) {
      setFeedback({ tone: 'error', text: 'Vui lòng chọn hoặc nhập đợt đồ án để xếp lịch tự động.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const result = await autoSlotStageReviews(Number(periodId), {
        stageSequence: autoStageSequence,
        mode: autoMode,
        windowStartAt: autoStartAt ? toIsoWithVnOffset(autoStartAt) : null,
        slotMinutes: autoSlotMinutes,
        defaultMeetingUrl: autoMode === 'ONLINE' ? autoMeetingUrl.trim() || null : null,
        defaultRoomCode: autoMode === 'OFFLINE' ? autoRoomCode.trim() || null : null,
      })
      setAutoSlotResult(result)
      setFeedback({
        tone: result.scheduledCount > 0 ? 'success' : 'info',
        text: `Xếp lịch tự động Chặng ${result.stageSequence}: đã xếp ${result.scheduledCount} nhóm, bỏ qua ${result.skippedCount} nhóm.`,
      })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể chạy xếp lịch tự động cho Chặng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleUpdateEligibility(e: React.FormEvent) {
    e.preventDefault()
    if (!projectId.trim()) return
    setBusy(true)
    setEligibilityBusy(true)
    setFeedback(null)
    setEligibilityFeedback(null)
    try {
      await updateDefenseEligibility(Number(projectId), eligibility, note.trim() || null)
      const msg = `Đã chốt điều kiện bảo vệ đồ án ${selectedProjectOption?.primaryLabel ?? `#${projectId}`}: ${eligibilityLabel[eligibility]}.`
      setFeedback({ tone: 'success', text: msg })
      setEligibilityFeedback({ tone: 'success', text: msg })
    } catch (err) {
      const errMsg = humanizeHttpError(err, 'Không thể cập nhật điều kiện bảo vệ.')
      setFeedback({ tone: 'error', text: errMsg })
      setEligibilityFeedback({ tone: 'error', text: errMsg })
    } finally {
      setBusy(false)
      setEligibilityBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Điều phối Chặng 1–3"
      eyebrow="Quản trị học vụ · Thẩm định Chặng"
      description="Phân công Phản biện Chặng (kiểm soát xung đột lợi ích), xếp lịch Phiên đánh giá Chặng không trùng giờ và quản trị chính sách / gia hạn Chặng."
    >
      <SubnavButtonTabs
        ariaLabel="Khu vực điều phối Chặng 1–3"
        activeId={activeTab}
        onChange={handleTabChange}
        items={[
          { id: 'coi', label: 'Phân công phản biện', icon: 'verified_user' },
          { id: 'sessions', label: 'Xếp lịch Phiên', icon: 'calendar_month' },
          { id: 'policy', label: 'Chính sách & Gia hạn', icon: 'rule_settings' },
        ]}
      />

      {activeTab === 'coi' && (
        <div className="space-y-4">
          <InlineAlert tone="info">
            <strong>Kiểm tra xung đột lợi ích:</strong> Giảng viên hướng dẫn chính và Cố vấn chuyên ngành của đồ án không được phân công làm Phản biện Chặng cho chính đồ án đó. Hệ thống tự động kiểm tra xung đột khi phân công.
          </InlineAlert>
          <Suspense fallback={<ListLoading label="Đang tải bảng phân công Phản biện Chặng…" />}>
            <EmbeddedWorkspaceProvider>
              <ReviewGateGovernancePage embeddedTab="matrix" />
            </EmbeddedWorkspaceProvider>
          </Suspense>
        </div>
      )}

      {activeTab === 'policy' && (
        <Suspense fallback={<ListLoading label="Đang tải chính sách & gia hạn Chặng…" />}>
          <EmbeddedWorkspaceProvider>
            <ReviewGateGovernancePage embeddedTab="deadlines" />
          </EmbeddedWorkspaceProvider>
        </Suspense>
      )}

      {activeTab === 'sessions' && (
        <>
          {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}

          <section className="ui-tactile-card p-6 space-y-4">
            <h2 className="font-heading text-base font-bold text-ink">1. Danh sách &amp; Công bố lịch đánh giá Chặng theo Đồ án</h2>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-72 flex-1 max-w-lg">
                <EntitySearchSelect
                  label="Bước 1 · Chọn đồ án"
                  required
                  value={selectedProjectId}
                  selectedOption={selectedProjectOption}
                  options={projectOptions}
                  onChange={(val, opt) => {
                    setSelectedProjectId(val)
                    setSelectedProjectOption(opt)
                    setSelectedGateInstanceId(null)
                    setSelectedGateOption(null)
                    setSessions([])
                    setProjectGates([])
                    if (val) void loadProjectGatesAndSessions(Number(val))
                  }}
                  placeholder="Tìm đồ án theo mã, tên đề tài hoặc tên nhóm…"
                  emptyText="Không tìm thấy đồ án trong phạm vi Khoa."
                />
              </div>
              <button
                type="button"
                onClick={() => void loadProjectGatesAndSessions()}
                disabled={busy || !projectId.trim()}
                className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Tải lịch Chặng 1–3
              </button>
            </div>

            {sessions.length > 0 ? (
              <div className="space-y-2.5">
                {sessions.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-surface-soft)]/50 p-4">
                    <div>
                      <p className="font-semibold text-ink">
                        Chặng {s.sequence} ({s.gateCode}) · {s.mode === 'OFFLINE' ? 'Trực tiếp' : 'Trực tuyến'}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {new Date(s.scheduledStartAt).toLocaleString('vi-VN')} → {new Date(s.scheduledEndAt).toLocaleString('vi-VN')}
                        {s.roomCode ? ` · Phòng ${s.roomCode}` : ''}
                        {s.meetingUrl ? ` · ${s.meetingUrl}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        tone={s.status === 'PUBLISHED' ? 'success' : 'neutral'}
                        label={sessionStatusLabel[s.status] ?? s.status}
                      />
                      {s.status !== 'PUBLISHED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePublish(s)}
                          className="min-h-9 rounded-lg border border-hairline px-3 text-xs font-semibold text-primary disabled:opacity-50"
                        >
                          Công bố lịch
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">Chưa có phiên đánh giá Chặng 1–3 nào được tải.</p>
            )}

            <form onSubmit={handleSaveSession} className="pt-4 border-t border-hairline grid gap-4 max-w-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">Lên lịch hoặc điều chỉnh phiên đánh giá Chặng</h3>
                <button
                  type="button"
                  disabled={busy || !projectId.trim() || !selectedGateCode}
                  onClick={() => void handleExpandStudentRequirements()}
                  title="Tự động nhân bản các hạng mục cá nhân (ví dụ Chặng 3) cho từng sinh viên đang hoạt động trong nhóm"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-subtle px-3 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">group_add</span>
                  <span>Mở rộng hạng mục theo từng SV{selectedGateCode ? ` (${selectedGateCode})` : ''}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <EntitySearchSelect
                  label="Bước 2 · Chọn Chặng thẩm định"
                  required
                  disabled={!projectId.trim()}
                  value={selectedGateInstanceId}
                  selectedOption={selectedGateOption}
                  options={gateOptions}
                  onChange={(val, opt) => {
                    setSelectedGateInstanceId(val)
                    setSelectedGateOption(opt)
                  }}
                  placeholder={projectId.trim() ? 'Chọn Chặng (G1 / G2 / G3)…' : 'Chọn đồ án ở Bước 1 trước…'}
                  emptyText="Đồ án này chưa có Chặng thẩm định nào được khởi tạo."
                />
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Hình thức tổ chức
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as 'ONLINE' | 'OFFLINE')}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  >
                    <option value="ONLINE">Trực tuyến</option>
                    <option value="OFFLINE">Trực tiếp tại phòng</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  <span>Bắt đầu (Giờ Việt Nam) <span className="text-status-error-text" aria-hidden="true">*</span></span>
                  <DateTimePicker
                    disablePast
                    value={scheduledStartAt}
                    max={scheduledEndAt || undefined}
                    onChange={setScheduledStartAt}
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  <span>Kết thúc (Giờ Việt Nam) <span className="text-status-error-text" aria-hidden="true">*</span></span>
                  <DateTimePicker
                    disablePast
                    value={scheduledEndAt}
                    min={scheduledStartAt || undefined}
                    onChange={setScheduledEndAt}
                    required
                  />
                </label>
              </div>
              {mode === 'OFFLINE' ? (
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Phòng tổ chức
                  {rooms.length > 0 ? (
                    <select
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value)}
                      className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    >
                      <option value="">— Chọn phòng học —</option>
                      {rooms.map((room) => (
                        <option key={room.id} value={room.code}>
                          {room.code} · {room.building} (Sức chứa {room.capacity})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value)}
                      className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                      placeholder="VD: DE-302"
                    />
                  )}
                </label>
              ) : (
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Đường dẫn phòng họp trực tuyến
                  <input
                    type="url"
                    value={meetingUrl}
                    onChange={(e) => setMeetingUrl(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="https://meet.google.com/..."
                  />
                </label>
              )}
              <div>
                <button
                  type="submit"
                  disabled={busy || !projectId.trim() || !selectedGateInstanceId}
                  className="min-h-10 rounded-lg border border-primary px-4 text-sm font-semibold text-primary disabled:opacity-50"
                >
                  Lưu lịch phiên đánh giá
                </button>
              </div>
            </form>
          </section>

          <section className="ui-tactile-card p-6 space-y-4">
            <h2 className="font-heading text-base font-bold text-ink">2. Xếp lịch tự động toàn đợt (không trùng giờ)</h2>
            <form onSubmit={handleAutoSlot} className="grid gap-4 max-w-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Đợt đồ án
                  {periods.length > 0 ? (
                    <select
                      value={periodId}
                      onChange={(e) => setPeriodId(e.target.value)}
                      className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                      required
                    >
                      <option value="">— Chọn đợt —</option>
                      {periods.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.code} — {p.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      min={1}
                      value={periodId}
                      onChange={(e) => setPeriodId(e.target.value)}
                      className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                      placeholder="Mã đợt đồ án"
                      required
                    />
                  )}
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Chặng cần xếp
                  <select
                    value={autoStageSequence}
                    onChange={(e) => setAutoStageSequence(Number(e.target.value))}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  >
                    <option value={1}>Chặng 1</option>
                    <option value={2}>Chặng 2</option>
                    <option value={3}>Chặng 3</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Thời lượng mỗi nhóm (phút)
                  <input
                    type="number"
                    min={15}
                    max={120}
                    value={autoSlotMinutes}
                    onChange={(e) => setAutoSlotMinutes(Number(e.target.value) || 30)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Hình thức mặc định
                  <select
                    value={autoMode}
                    onChange={(e) => setAutoMode(e.target.value as 'ONLINE' | 'OFFLINE')}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  >
                    <option value="ONLINE">Trực tuyến</option>
                    <option value="OFFLINE">Trực tiếp</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Khung giờ bắt đầu (tùy chọn)
                  <DateTimePicker
                    disablePast
                    value={autoStartAt}
                    onChange={setAutoStartAt}
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  {autoMode === 'OFFLINE' ? 'Phòng mặc định' : 'Link họp mặc định'}
                  {autoMode === 'OFFLINE' && rooms.length > 0 ? (
                    <select
                      value={autoRoomCode}
                      onChange={(e) => setAutoRoomCode(e.target.value)}
                      className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    >
                      <option value="">— Chọn phòng mặc định —</option>
                      {rooms.map((room) => (
                        <option key={room.id} value={room.code}>
                          {room.code} · {room.building} (Sức chứa {room.capacity})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={autoMode === 'OFFLINE' ? autoRoomCode : autoMeetingUrl}
                      onChange={(e) => (autoMode === 'OFFLINE' ? setAutoRoomCode(e.target.value) : setAutoMeetingUrl(e.target.value))}
                      className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                      placeholder={autoMode === 'OFFLINE' ? 'VD: DE-302' : 'https://meet.google.com/...'}
                    />
                  )}
                </label>
              </div>
              <div>
                <button
                  type="submit"
                  disabled={busy || !periodId.trim()}
                  className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Chạy xếp lịch tự động
                </button>
              </div>
            </form>
            {autoSlotResult && autoSlotResult.warnings.length > 0 && (
              <InlineAlert tone="warning">
                <p className="font-semibold">Lưu ý từ bộ xếp lịch ({autoSlotResult.warnings.length})</p>
                <ul className="mt-1 list-disc pl-5 text-xs space-y-0.5">
                  {autoSlotResult.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              </InlineAlert>
            )}
          </section>

          <section className="ui-tactile-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-base font-bold text-ink">3. Chốt Điều kiện Bảo vệ sau Chặng 3</h2>
              {selectedProjectOption ? (
                <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800">
                  Đang chọn: {selectedProjectOption.primaryLabel}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900">
                  Chưa chọn đồ án — hãy chọn ở Bước 1 phía trên
                </span>
              )}
            </div>
            <form onSubmit={handleUpdateEligibility} className="grid gap-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="grid gap-1 text-sm font-medium text-ink">
                  Kết luận điều kiện bảo vệ
                  <select
                    value={eligibility}
                    onChange={(e) => setEligibility(e.target.value as 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'SECOND_DEFENSE')}
                    className="min-h-10 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  >
                    <option value="ELIGIBLE">Đủ điều kiện bảo vệ đợt chính</option>
                    <option value="SECOND_DEFENSE">Chuyển bảo vệ đợt 2</option>
                    <option value="NOT_ELIGIBLE">Không đủ điều kiện bảo vệ</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-medium text-ink">
                  Ghi chú quyết định
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="Ghi chú biên bản Chặng 3..."
                  />
                </label>
              </div>
              <div className="space-y-3">
                <button
                  type="submit"
                  disabled={busy || eligibilityBusy || !projectId.trim()}
                  className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {eligibilityBusy ? 'Đang lưu điều kiện bảo vệ...' : 'Cập nhật điều kiện bảo vệ'}
                </button>
                {eligibilityFeedback && (
                  <InlineAlert tone={eligibilityFeedback.tone}>{eligibilityFeedback.text}</InlineAlert>
                )}
              </div>
            </form>
          </section>
        </>
      )}
    </WorkspacePage>
  )
}
