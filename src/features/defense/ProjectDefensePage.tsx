import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { env } from '../../app/config/env'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { ActionVerdict } from '../../components/ui/ActionVerdict'
import { Button } from '../../components/ui/Button'
import { EntityIdentityStrip } from '../../components/ui/EntityIdentityStrip'
import { Modal } from '../../components/ui/Modal'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useStudentJourney } from '../../app/context'
import { localDateTime, toUtcDateTime } from '../execution/execution-utils'
import { HttpError } from '../../services/http/http-client'
import { DefenseMockPanel } from '../ai-suite/DefenseMockPanel'
import {
  cancelDefense,
  createDefenseCommittee,
  confirmDefenseCommittee,
  getDefenseCommitteeCandidates,
  getDefenseCommittees,
  getProjectDefenseSessions,
  scheduleDefense,
} from './defense-api'
import type {
  CommitteeMember,
  DefenseCommittee,
  DefenseCommitteeCandidate,
  DefenseSession,
  DefenseSessionStatus,
} from './defense-types'

const statusText: Record<string, string> = { SCHEDULED: 'Đã lên lịch', CANCELLED: 'Đã hủy' }
const statusTone: Record<string, string> = {
  SCHEDULED: 'border-primary/20 bg-primary-subtle text-primary',
  CANCELLED: 'border-status-error-border bg-status-error-bg text-status-error-text',
}
export const describeStatus = (status: DefenseSessionStatus) => statusText[status] ?? status
export const toneFor = (status: DefenseSessionStatus) => statusTone[status] ?? 'border-hairline bg-canvas text-ink-muted'

export const formatRange = (start: string, end: string) => {
  const startDate = new Date(start)
  if (Number.isNaN(startDate.getTime())) return start
  const dayPart = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(startDate)
  const startTime = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }).format(startDate)
  const endDate = new Date(end)
  const endTime = !Number.isNaN(endDate.getTime()) ? new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }).format(endDate) : null
  return `${dayPart} · ${startTime}${endTime ? `–${endTime}` : ''}`
}

function mapConflictReason(reason: unknown, fallback: string): string {
  if (reason instanceof HttpError) {
    const code = (reason.message || '').toUpperCase()
    if (code.includes('DEFENSE_SCHEDULE_CONFLICT')) return 'Xung đột lịch: Đồ án, phòng hoặc giảng viên đã có lịch bảo vệ trùng giờ.'
    if (code.includes('DEFENSE_ALREADY_SCHEDULED')) return 'Đồ án đã có lịch bảo vệ đang hoạt động. Cần hủy lịch trước khi xếp lịch mới.'
    if (code.includes('DEFENSE_MAJOR_COVERAGE_REQUIRED')) return 'Hội đồng phải bao quát đầy đủ tất cả các chuyên ngành trong phạm vi đồ án.'
    if (code.includes('DEFENSE_MEMBER_NOT_QUALIFIED')) return 'Giảng viên chưa đủ điều kiện chuyên môn hoặc không thuộc khoa phụ trách ngành.'
    if (code.includes('DEFENSE_SUPERVISOR_CONFLICT')) return 'Giảng viên đang hướng dẫn nhóm này nên không thể tham gia hội đồng chấm bảo vệ.'
    if (code.includes('DEFENSE_SCHEDULE_BUSY')) return 'Hệ thống đang xử lý lịch bảo vệ khác; vui lòng thử lại sau giây lát.'
    if (reason.status === 403) return 'Bạn không có quyền quản lý lịch bảo vệ hoặc hội đồng của đồ án này.'
    if (reason.status === 409) return reason.message || 'Xung đột phiên làm việc hoặc xung đột lịch bảo vệ. Hãy thử lại.'
  }
  return fallback
}


export function normalizeDefenseRoom(room: string): string {
  return room.trim().replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').toUpperCase()
}

export function findSessionConflicts(sessions: DefenseSession[] | null): Array<[DefenseSession, DefenseSession]> {
  if (!sessions || sessions.length < 2) return []
  const scheduled = sessions.filter((s) => s.status === 'SCHEDULED')
  const conflicts: Array<[DefenseSession, DefenseSession]> = []
  for (let i = 0; i < scheduled.length; i++) {
    for (let j = i + 1; j < scheduled.length; j++) {
      const a = scheduled[i]
      const b = scheduled[j]
      const aStart = new Date(a.startAt).getTime()
      const aEnd = new Date(a.endAt).getTime()
      const bStart = new Date(b.startAt).getTime()
      const bEnd = new Date(b.endAt).getTime()
      if (aStart < bEnd && aEnd > bStart) {
        conflicts.push([a, b])
      }
    }
  }
  return conflicts
}

export function DefenseScheduleView({
  projectId: _projectId,
  sessions,
  showManageVerdict = false,
  onCancelled,
}: {
  projectId: number
  sessions: DefenseSession[] | null
  showManageVerdict?: boolean
  onCancelled?: () => void
}) {
  const scheduled = sessions?.find((session) => session.status === 'SCHEDULED')
  const conflicts = findSessionConflicts(sessions)
  const cancelledSessions = sessions?.filter((session) => session.status === 'CANCELLED') ?? []
  const mostRecentCancelled = cancelledSessions.at(-1)
  const highlighted = scheduled ?? mostRecentCancelled ?? null
  const previousSessions = (sessions ?? []).filter((session) => session.id !== highlighted?.id)

  const [showCancelModal, setShowCancelModal] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')

  async function handleCancel() {
    if (!scheduled || !cancelReason.trim()) return
    setCancelling(true)
    setCancelError('')
    try {
      await cancelDefense(scheduled.id, {
        concurrencyToken: scheduled.concurrencyToken,
        reason: cancelReason.trim(),
      })
      setShowCancelModal(false)
      setCancelReason('')
      onCancelled?.()
    } catch (err) {
      setCancelError(mapConflictReason(err, 'Không thể hủy lịch bảo vệ. Hãy thử lại.'))
    } finally {
      setCancelling(false)
    }
  }

  if (!highlighted) {
    return <p className="rounded-lg border border-hairline bg-card p-5 text-sm text-ink-muted">Đồ án chưa được xếp lịch bảo vệ. Bạn sẽ được thông báo khi có lịch.</p>
  }
  return (
    <div className="space-y-4">
      {conflicts.length > 0 && (
        <div role="alert" className="rounded-lg border border-status-warning-border bg-status-warning-bg p-4 text-sm font-medium text-status-warning-text">
          <div className="flex items-center gap-2 font-bold">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">warning</span>
            <span>Cảnh báo trùng lịch bảo vệ</span>
          </div>
          <p className="mt-1">Trùng khoảng thời gian giữa các phiên bảo vệ trong cùng đồ án. Hãy kiểm tra hoặc hủy phiên trùng.</p>
        </div>
      )}
      <section className="space-y-3 rounded-xl border border-hairline bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Thời gian</p>
          <h2 className="mt-1 text-base font-bold text-ink">{formatRange(highlighted.startAt, highlighted.endAt)}</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${toneFor(highlighted.status)}`}>
            {describeStatus(highlighted.status)}
          </span>
          {scheduled?.canCancel && !showCancelModal && (
            <button
              type="button"
              className="min-h-11 px-2 text-xs font-semibold text-status-error-text underline underline-offset-4"
              onClick={() => setShowCancelModal(true)}
            >
              Hủy lịch
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
        <p><span className="font-semibold">Phòng:</span> {highlighted.room}</p>
        {env.campusMapEnabled && highlighted.room && (
          <Link
            to={`/campus-map?roomCode=${encodeURIComponent(highlighted.room)}&navigate=true`}
            className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10 transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">explore</span>
            <span>Xem phòng &amp; Chỉ đường 3D</span>
          </Link>
        )}
      </div>
      {highlighted.status === 'CANCELLED' && highlighted.cancellationReason && (
        <p className="text-sm text-status-error-text"><span className="font-semibold">Lý do hủy:</span> {highlighted.cancellationReason}</p>
      )}

      {showCancelModal && scheduled && (
        <Modal
          open
          title="Hủy lịch bảo vệ"
          busy={cancelling}
          onClose={() => { setShowCancelModal(false); setCancelError('') }}
        >
          <div className="space-y-3">
            <p className="text-sm text-ink-soft">
              Hủy phiên bảo vệ tại phòng <strong className="text-ink">{scheduled.room}</strong> ({formatRange(scheduled.startAt, scheduled.endAt)}).
            </p>
            <label className="block text-xs font-semibold text-ink-soft">
              Lý do hủy lịch bảo vệ (bắt buộc)
              <textarea
                className="mt-1.5 w-full rounded-lg border border-hairline bg-card p-2.5 font-normal text-sm text-ink"
                rows={3}
                value={cancelReason}
                placeholder="vd: Điều chỉnh phòng bảo vệ theo yêu cầu khoa"
                disabled={cancelling}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </label>
            {cancelError && <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-2.5 text-xs text-status-error-text">{cancelError}</p>}
            <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
              <button
                type="button"
                className="min-h-11 rounded-lg border border-hairline px-3.5 text-xs font-semibold text-ink-muted hover:bg-canvas"
                disabled={cancelling}
                onClick={() => { setShowCancelModal(false); setCancelError('') }}
              >
                Đóng
              </button>
              <button
                type="button"
                className="min-h-11 rounded-lg border border-status-error-border bg-status-error-bg px-4 text-xs font-semibold text-status-error-text disabled:opacity-50"
                disabled={cancelling || !cancelReason.trim()}
                onClick={() => void handleCancel()}
              >
                {cancelling ? 'Đang hủy…' : 'Xác nhận hủy lịch'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {scheduled && (scheduled.canCancel || showManageVerdict) && (
        <div className="mt-3">
          <ActionVerdict
            actions={[{
              code: 'CANCEL_DEFENSE_SESSION',
              allowed: Boolean(scheduled.canCancel),
              reasons: !scheduled.canCancel ? ['Phiên bảo vệ không ở trạng thái cho phép hủy.'] : [],
            }]}
            actionCode="CANCEL_DEFENSE_SESSION"
            status="ready"
            okLabel="Đủ điều kiện hủy lịch bảo vệ"
            blockedLabel="Không thể hủy lịch bảo vệ"
          />
        </div>
      )}
    </section>
      {previousSessions.length > 0 && (
        <section className="rounded-xl border border-hairline bg-card p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">Lịch sử phiên bảo vệ trước đó ({previousSessions.length})</h3>
          <ul className="mt-2.5 divide-y divide-hairline text-sm">
            {previousSessions.map((session) => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{formatRange(session.startAt, session.endAt)} · Phòng {session.room}</p>
                  {session.cancellationReason && <p className="mt-0.5 text-xs text-status-error-text">Lý do hủy: {session.cancellationReason}</p>}
                </div>
                <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneFor(session.status)}`}>
                  {describeStatus(session.status)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
  </div>
  )
}

export function DefenseManagementPanel({
  projectId,
  hasScheduledSession,
  onSessionScheduled,
}: {
  projectId: number
  hasScheduledSession: boolean
  onSessionScheduled?: () => void
}) {
  const [committees, setCommittees] = useState<DefenseCommittee[]>([])
  const [loadingCommittees, setLoadingCommittees] = useState(false)
  const [committeeError, setCommitteeError] = useState('')
  const [candidates, setCandidates] = useState<DefenseCommitteeCandidate[]>([])
  const [candidateState, setCandidateState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [candidateRevision, setCandidateRevision] = useState(0)

  // Create committee state
  const [committeeName, setCommitteeName] = useState('')
  const [memberRows, setMemberRows] = useState<{ userId: string; majorId: string; role: 'MEMBER' | 'CHAIR' | 'SECRETARY' }[]>([{ userId: '', majorId: '', role: 'MEMBER' }])
  const [creatingCommittee, setCreatingCommittee] = useState(false)
  const [createCommitteeError, setCreateCommitteeError] = useState('')
  const [confirmingCommitteeId, setConfirmingCommitteeId] = useState<number | null>(null)
  const [confirmCommitteeError, setConfirmCommitteeError] = useState('')

  // Schedule defense state
  const [selectedCommitteeId, setSelectedCommitteeId] = useState('')
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')
  const [room, setRoom] = useState('')
  const [scheduling, setScheduling] = useState(false)
  const [scheduleError, setScheduleError] = useState('')
  const [scheduleSuccess, setScheduleSuccess] = useState('')

  useEffect(() => {
    let active = true
    setLoadingCommittees(true)
    getDefenseCommittees(projectId)
      .then((res) => {
        if (active) setCommittees(res.items)
      })
      .catch((err) => {
        if (active) setCommitteeError(mapConflictReason(err, 'Chưa tải được danh sách hội đồng.'))
      })
      .finally(() => {
        if (active) setLoadingCommittees(false)
      })
    return () => { active = false }
  }, [projectId])

  useEffect(() => {
    const controller = new AbortController()
    setCandidateState('loading'); setCandidates([])
    void (async () => {
      const rows: DefenseCommitteeCandidate[] = []
      for (let page = 1; ; page++) {
        const result = await getDefenseCommitteeCandidates(projectId, page, 100, controller.signal)
        rows.push(...result.items)
        if (rows.length >= result.totalCount || result.items.length === 0) break
      }
      if (!controller.signal.aborted) { setCandidates(rows); setCandidateState('ready') }
    })().catch((reason: unknown) => {
      if (!controller.signal.aborted) {
        if (reason instanceof HttpError && reason.status === 403) {
          setCandidates([])
          setCandidateState('ready')
        } else {
          setCandidateState('error')
        }
      }
    })
    return () => controller.abort()
  }, [projectId, candidateRevision])

  function addMemberRow() {
    setMemberRows((curr) => [...curr, { userId: '', majorId: '', role: 'MEMBER' }])
  }
  function updateMemberRow(idx: number, patch: { userId?: string; majorId?: string; role?: 'MEMBER' | 'CHAIR' | 'SECRETARY' }) {
    setMemberRows((curr) => curr.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
  }
  function removeMemberRow(idx: number) {
    setMemberRows((curr) => curr.filter((_, i) => i !== idx))
  }

  async function handleCreateCommittee() {
    if (!committeeName.trim()) return
    const members: CommitteeMember[] = memberRows.map((r) => ({ userId: Number(r.userId), majorId: Number(r.majorId), role: r.role }))

    if (candidateState !== 'ready' || members.some(m => !candidates.some(c => c.userId === m.userId && c.majorId === m.majorId && c.canAssign))
      || new Set(members.map(m => `${m.userId}:${m.majorId}`)).size !== members.length) {
      setCreateCommitteeError('Chọn từng giảng viên đủ điều kiện từ danh sách của máy chủ; không chọn trùng người và ngành.')
      return
    }
    if (members.filter(m => m.role === 'CHAIR').length > 1 || members.filter(m => m.role === 'SECRETARY').length > 1
      || members.some(m => m.role === 'CHAIR' && members.some(s => s.role === 'SECRETARY' && s.userId === m.userId))) {
      setCreateCommitteeError('Hội đồng có tối đa một chủ tịch và một thư ký; hai vai trò phải thuộc hai người khác nhau.')
      return
    }

    setCreatingCommittee(true)
    setCreateCommitteeError('')
    try {
      const created = await createDefenseCommittee(projectId, {
        name: committeeName.trim(),
        members,
      })
      setCommittees((curr) => [...curr, created])
      setCommitteeName('')
      setMemberRows([{ userId: '', majorId: '', role: 'MEMBER' }])
    } catch (err) {
      setCreateCommitteeError(mapConflictReason(err, 'Không thể tạo hội đồng bảo vệ.'))
    } finally {
      setCreatingCommittee(false)
    }
  }

  async function handleConfirmCommittee(committee: DefenseCommittee) {
    setConfirmingCommitteeId(committee.id)
    setConfirmCommitteeError('')
    try {
      const confirmed = await confirmDefenseCommittee(committee.id, committee.concurrencyToken)
      setCommittees(current => current.map(item => item.id === confirmed.id ? confirmed
        : item.status === 'CONFIRMED' ? { ...item, status: 'SUPERSEDED', grantsEvaluatorAuthority: false } : item))
      setSelectedCommitteeId(String(confirmed.id))
    } catch (error) {
      setConfirmCommitteeError(mapConflictReason(error, 'Không thể xác nhận hội đồng.'))
    } finally {
      setConfirmingCommitteeId(null)
    }
  }

  async function handleScheduleDefense() {
    const cId = Number(selectedCommitteeId)
    if (!cId || !startAt || !endAt || !room.trim()) return

    const starts = Date.parse(`${startAt}+07:00`)
    const ends = Date.parse(`${endAt}+07:00`)
    if (!Number.isFinite(starts) || !Number.isFinite(ends) || starts <= Date.now()) {
      setScheduleError('Thời gian bắt đầu phải là thời điểm hợp lệ trong tương lai (giờ Việt Nam).')
      return
    }
    if (ends <= starts) {
      setScheduleError('Thời gian kết thúc phải sau thời gian bắt đầu.')
      return
    }

    setScheduling(true)
    setScheduleError('')
    setScheduleSuccess('')
    try {
      await scheduleDefense(projectId, {
        committeeId: cId,
        startAt: toUtcDateTime(startAt)!,
        endAt: toUtcDateTime(endAt)!,
        room: normalizeDefenseRoom(room),
      })
      setScheduleSuccess('Xếp lịch bảo vệ thành công.')
      onSessionScheduled?.()
    } catch (err) {
      setScheduleError(mapConflictReason(err, 'Không thể xếp lịch bảo vệ.'))
    } finally {
      setScheduling(false)
    }
  }

  return (
    <div className="space-y-5 border-t border-hairline pt-5">
      <h2 className="text-base font-bold text-ink">Quản lý hội đồng &amp; Lịch bảo vệ (Khoa / Quản trị)</h2>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      {/* Danh sách hội đồng */}
      <section className="space-y-3 rounded-xl border border-hairline bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">Danh sách hội đồng bảo vệ</h3>
          <span className="text-xs text-ink-muted">{committees.length} hội đồng</span>
        </div>
        {loadingCommittees && <p className="text-xs text-ink-muted">Đang tải danh sách hội đồng…</p>}
        {committeeError && <p role="alert" className="text-xs text-status-error-text">{committeeError}</p>}
        {!loadingCommittees && committees.length === 0 && (
          <p className="text-xs text-ink-muted">Chưa có hội đồng nào được tạo cho đồ án này.</p>
        )}
        {confirmCommitteeError && <p role="alert" className="text-xs text-status-error-text">{confirmCommitteeError}</p>}
        {committees.length > 0 && (
          <ul className="space-y-2">
            {committees.map((c) => (
              <li key={c.id} className="rounded-lg border border-hairline p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{c.name} · v{c.version ?? 1}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-ink-muted">{c.members.length} thành viên</span>
                    <StatusBadge
                      tone={c.status === 'CONFIRMED' ? 'success' : c.status === 'SUPERSEDED' ? 'neutral' : 'warning'}
                      label={c.status === 'CONFIRMED' ? 'Đang có hiệu lực' : c.status === 'SUPERSEDED' ? 'Đã thay thế' : 'Bản nháp'}
                    />
                  </div>
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {c.members.map((m, idx) => {
                    const matched = candidates.find(cand => cand.userId === m.userId && cand.majorId === m.majorId)
                      ?? candidates.find(cand => cand.userId === m.userId)
                    const memberName = m.fullName ?? matched?.fullName ?? 'Giảng viên hội đồng'
                    const majorLabel = m.majorName ?? matched?.majorName
                    const roleText = m.role === 'CHAIR' ? 'Chủ tịch' : m.role === 'SECRETARY' ? 'Thư ký' : null
                    return (
                      <span key={idx} className="rounded border border-hairline bg-canvas px-1.5 py-0.5 text-ink-soft">
                        {memberName}{majorLabel ? ` · ${majorLabel}` : ''}{roleText ? ` (${roleText})` : ''}
                      </span>
                    )
                  })}
                </div>
                {c.status === 'DRAFT' && c.concurrencyToken && <button type="button"
                  className="mt-2 min-h-11 rounded-lg border border-primary px-3 text-xs font-semibold text-primary disabled:opacity-50"
                  disabled={confirmingCommitteeId !== null || hasScheduledSession}
                  onClick={() => void handleConfirmCommittee(c)}>
                  {confirmingCommitteeId === c.id ? 'Đang xác nhận…' : 'Xác nhận hội đồng để phân công chấm nguội'}
                </button>}
              </li>
            ))}
          </ul>
        )}

        {/* Tạo hội đồng mới */}
        <div className="mt-4 space-y-3 border-t border-hairline pt-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink">Tạo hội đồng mới</h4>
          <label className="block text-xs text-ink-soft">
            Tên hội đồng
            <input
              className="mt-1 block min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm text-ink"
              value={committeeName}
              placeholder="vd: Hội đồng bảo vệ Kỹ thuật phần mềm 01"
              disabled={creatingCommittee}
              onChange={(e) => setCommitteeName(e.target.value)}
            />
          </label>
          <div className="space-y-2">
            <span className="text-xs font-semibold text-ink-soft">Danh sách thành viên hội đồng</span>
            {candidateState === 'loading' && <p role="status" className="text-xs text-ink-muted">Đang kiểm tra giảng viên đủ điều kiện…</p>}
            {candidateState === 'error' && <p role="alert" className="text-xs text-status-error-text">Chưa tải được ứng viên từ máy chủ. <button type="button" className="min-h-11 underline" onClick={() => setCandidateRevision(v => v + 1)}>Thử lại</button></p>}
            {candidateState === 'ready' && candidates.length === 0 && <p role="status" className="text-xs text-ink-muted">Chưa có giảng viên đủ chuyên môn trong phạm vi bộ môn phụ trách.</p>}
            {candidateState === 'ready' && candidates.some(c => c.blockReason === 'SUPERVISOR_CONFLICT') && <p className="text-xs text-status-warning-text">Giảng viên đang hướng dẫn đồ án này được hiển thị để đối chiếu nhưng bị khóa chọn.</p>}
            {memberRows.map((row, idx) => (
              <div key={idx} className="flex flex-wrap items-end gap-2">
                <label className="min-w-64 flex-1 text-xs text-ink-soft">Giảng viên và chuyên ngành {idx + 1}
                  <select className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-sm text-ink" value={row.userId && row.majorId ? `${row.userId}:${row.majorId}` : ''}
                    disabled={creatingCommittee || candidateState !== 'ready'}
                    onChange={event => { const [userId = '', majorId = ''] = event.target.value.split(':'); updateMemberRow(idx, { userId, majorId }) }}>
                    <option value="">Chọn người chấm đủ điều kiện</option>
                    {candidates.map(candidate => <option key={`${candidate.userId}:${candidate.majorId}`} value={`${candidate.userId}:${candidate.majorId}`} disabled={!candidate.canAssign}>
                      {candidate.fullName} · {candidate.majorName}{candidate.blockReason === 'SUPERVISOR_CONFLICT' ? ' · Đang hướng dẫn nhóm, không được chấm' : candidate.blockReason ? ' · Hồ sơ chưa khả dụng' : ''}
                    </option>)}
                  </select>
                </label>
                <label className="text-xs text-ink-soft">Vai trò trong hội đồng
                  <select className="mt-1 min-h-11 rounded-lg border border-hairline bg-card px-3 font-normal text-sm text-ink" value={row.role} disabled={creatingCommittee}
                    onChange={event => updateMemberRow(idx, { role: event.target.value as 'MEMBER' | 'CHAIR' | 'SECRETARY' })}>
                    <option value="MEMBER">Thành viên</option><option value="CHAIR">Chủ tịch</option><option value="SECRETARY">Thư ký</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="min-h-11 px-2 text-xs text-status-error-text hover:underline"
                  disabled={creatingCommittee || memberRows.length === 1}
                  onClick={() => removeMemberRow(idx)}
                >
                  Xóa
                </button>
              </div>
            ))}
            <button
              type="button"
              className="min-h-11 text-xs font-semibold text-primary hover:underline"
              disabled={creatingCommittee}
              onClick={addMemberRow}
            >
              + Thêm giảng viên
            </button>
          </div>
          {createCommitteeError && <p role="alert" className="text-xs text-status-error-text">{createCommitteeError}</p>}
          <button
            type="button"
            className="min-h-11 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
            disabled={creatingCommittee || candidateState !== 'ready' || !committeeName.trim()}
            onClick={() => void handleCreateCommittee()}
          >
            {creatingCommittee ? 'Đang tạo…' : 'Tạo hội đồng'}
          </button>
          <p className="text-xs text-ink-muted">Sau khi khóa hồ sơ nộp cuối, xác nhận hội đồng rồi phân công thành viên chấm nguội theo ngành. Hội đồng chỉ chấm điểm khi có phân công bộ tiêu chí tương ứng.</p>
          {committees.some(c => c.status === 'CONFIRMED') && (
            <div className="pt-1">
              <Link
                to={`/department/projects/${projectId}/evaluators`}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-primary bg-primary-subtle px-3 text-xs font-semibold text-primary hover:bg-primary/15"
              >
                <span>Chuyển sang Phân công người chấm</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Xếp lịch bảo vệ (Tùy chọn theo POL-06) */}
      {(env.roomPlannerEnabled || env.defenseScheduleEnabled || hasScheduledSession) ? (
      <section className="space-y-3 rounded-xl border border-hairline bg-card p-5 shadow-xs">
        <h3 className="text-sm font-bold text-ink">Xếp lịch phòng bảo vệ (Tùy chọn)</h3>
        {hasScheduledSession ? (
          <p className="text-xs text-ink-muted">
            Đồ án hiện đã có lịch bảo vệ được xếp. Hãy hủy lịch hiện tại nếu cần xếp lại lịch mới.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs text-ink-soft">
                Chọn hội đồng bảo vệ
                <select
                  className="mt-1 block min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-sm text-ink"
                  value={selectedCommitteeId}
                  disabled={scheduling || !committees.some(c => c.status === 'CONFIRMED')}
                  onChange={(e) => setSelectedCommitteeId(e.target.value)}
                >
                  <option value="">-- Chọn hội đồng --</option>
                  {committees.filter(c => c.status === 'CONFIRMED').map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · v{c.version ?? 1}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-ink-soft">
                Phòng bảo vệ
                <input
                  className="mt-1 block min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm text-ink"
                  value={room}
                  placeholder="vd: A1.01 hoặc Online Meet"
                  disabled={scheduling}
                  onChange={(e) => setRoom(e.target.value)}
                />
              </label>
              <label className="text-xs text-ink-soft">
                Thời gian bắt đầu
                <input
                  type="datetime-local"
                  min={localDateTime(new Date().toISOString())}
                  className="mt-1 block min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm text-ink"
                  value={startAt}
                  disabled={scheduling}
                  onChange={(e) => setStartAt(e.target.value)}
                />
              </label>
              <label className="text-xs text-ink-soft">
                Thời gian kết thúc
                <input
                  type="datetime-local"
                  min={startAt || localDateTime(new Date().toISOString())}
                  className="mt-1 block min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm text-ink"
                  value={endAt}
                  disabled={scheduling}
                  onChange={(e) => setEndAt(e.target.value)}
                />
              </label>
            </div>
            {scheduleError && <p role="alert" className="text-xs text-status-error-text">{scheduleError}</p>}
            {scheduleSuccess && <p role="status" className="text-xs text-status-success-text">{scheduleSuccess}</p>}
            <button
              type="button"
              className="min-h-11 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
              disabled={scheduling || !selectedCommitteeId || !startAt || !endAt || !room.trim()}
              onClick={() => void handleScheduleDefense()}
            >
              {scheduling ? 'Đang xếp lịch…' : 'Xác nhận xếp lịch bảo vệ'}
            </button>
          </div>
        )}
      </section>
      ) : (
      <section className="space-y-2 rounded-xl border border-hairline bg-canvas p-5 text-sm text-ink-soft">
        <h3 className="text-sm font-bold text-ink">Chia phòng bảo vệ đang tắt (Tùy chọn)</h3>
        <p className="text-xs leading-5 text-ink-muted">
          Chia phòng bảo vệ đang tắt (tùy chọn). Sau khi xác nhận Hội đồng, Khoa chuyển thẳng sang Phân công chấm nguội &amp; bảo vệ, Chốt điểm và Công bố kết quả mà không bị chặn bởi lịch phòng.
        </p>
      </section>
      )}
      </div>
    </div>
  )
}

export function ProjectDefensePage() {
  const journey = useStudentJourney()
  const projectId = journey.project?.id
  const [sessions, setSessions] = useState<DefenseSession[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()
    setLoading(true); setError(null)
    getProjectDefenseSessions(projectId, 1, 10, controller.signal).then((result) => {
      if (controller.signal.aborted) return
      setSessions(result.items)
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return
      setError(reason instanceof HttpError && reason.status === 403
        ? 'Bạn chưa có quyền xem lịch bảo vệ của đồ án này.'
        : 'Chưa tải được lịch bảo vệ. Hãy thử lại.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [projectId, revision])

  const retry = () => { setLoading(true); setError(null); setSessions(null); setRevision((value) => value + 1) }
  return (
    <WorkspacePage
      size="wide"
      className="space-y-5"
      title="Lịch bảo vệ"
      eyebrow="Hội đồng đánh giá"
      description="Thời gian và phòng bảo vệ của đồ án. Thành phần hội đồng không hiển thị ở đây."
      action={projectId ? (
        <Button variant="secondary" size="sm" icon="refresh" aria-label="Làm mới" disabled={loading} onClick={retry} />
      ) : undefined}
    >
      {projectId && <EntityIdentityStrip chips={[
        { icon: 'folder', label: 'Đồ án', value: (journey.project as { title?: string } | undefined)?.title || sessions?.[0]?.projectTitle || 'Đồ án hiện tại' },
        ...((journey.project as { code?: string } | undefined)?.code || sessions?.[0]?.projectCode ? [{ icon: 'tag', label: 'Mã đồ án', value: (journey.project as { code?: string } | undefined)?.code || sessions?.[0]?.projectCode || '' }] : []),
      ]} />}
      {!projectId && <p className="rounded-lg border border-hairline bg-card p-5 text-sm text-ink-muted">Không tìm thấy đồ án đang hoạt động để xem lịch bảo vệ.</p>}
      {projectId && loading && <p role="status" className="rounded-lg border border-hairline bg-card p-5 text-sm text-ink-muted">Đang tải lịch bảo vệ…</p>}
      {projectId && !loading && error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text"><span>{error}</span><button type="button" className="min-h-11 font-semibold underline" onClick={retry}>Tải lại</button></div>}

      {projectId && !loading && !error && (
        <>
          <DefenseScheduleView
            projectId={projectId}
            sessions={sessions}
            onCancelled={() => setRevision((v) => v + 1)}
          />
          <DefenseMockPanel projectId={projectId} />
        </>
      )}

    </WorkspacePage>
  )
}

/** Management is exposed only from lecturer/department routes, never from the student page. */
export function ProjectDefenseManagementPage() {
  const routeProjectId = useParams().projectId
  const pathname = useLocation().pathname
  const isDepartmentRoute = pathname.startsWith('/department/')
  const projectId = Number(routeProjectId ?? pathname.match(/projects\/(\d+)\/(?:defense|committee)/)?.[1])
  const [sessions, setSessions] = useState<DefenseSession[] | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!Number.isSafeInteger(projectId) || projectId < 1) return
    const controller = new AbortController()
    setError('')
    getProjectDefenseSessions(projectId, 1, 10, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setSessions(result.items) })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof HttpError && reason.status === 403 ? 'Bạn không có quyền quản lý lịch bảo vệ của đồ án này.' : 'Chưa tải được lịch bảo vệ.')
      })
    return () => controller.abort()
  }, [projectId, revision])

  if (!Number.isSafeInteger(projectId) || projectId < 1) return <WorkspacePage title="Quản lý bảo vệ" backTo={isDepartmentRoute ? '/department/portfolio' : '/supervisor/workspace'} backLabel={isDepartmentRoute ? 'Danh mục đồ án' : 'Không gian hướng dẫn'}><p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">Mã đồ án không hợp lệ.</p></WorkspacePage>
  const sessionMeta = sessions?.[0]
  const displayProjectTitle = sessionMeta?.projectTitle || 'Đồ án được quản lý'
  const displayProjectCode = sessionMeta?.projectCode || null
  return (
    <WorkspacePage size="wide" title={isDepartmentRoute ? 'Quản lý hội đồng & lịch bảo vệ' : 'Lịch bảo vệ đồ án'} eyebrow={displayProjectCode ?? 'Hội đồng & bảo vệ'} backTo={isDepartmentRoute ? '/department/portfolio' : '/supervisor/workspace'} backLabel={isDepartmentRoute ? 'Danh mục đồ án' : 'Không gian hướng dẫn'} description={isDepartmentRoute ? 'Bộ môn phụ trách thành lập hội đồng và xếp lịch trong phạm vi quản lý.' : 'Giảng viên hướng dẫn theo dõi lịch bảo vệ; bộ môn phụ trách phân hội đồng.'}>
      <EntityIdentityStrip chips={[
        { icon: 'folder', label: 'Đồ án', value: displayProjectTitle },
        ...(displayProjectCode ? [{ icon: 'tag', label: 'Mã đồ án', value: displayProjectCode }] : []),
      ]} />

      {error && <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{error}</p>}
      {!error && sessions && (isDepartmentRoute
        ? <>
            <DefenseScheduleView projectId={projectId} sessions={sessions} showManageVerdict onCancelled={() => setRevision((value) => value + 1)} />
            <DefenseManagementPanel projectId={projectId} hasScheduledSession={sessions.some((session) => session.status === 'SCHEDULED')} onSessionScheduled={() => setRevision((value) => value + 1)} />
          </>
        : <><DefenseScheduleView projectId={projectId} sessions={sessions} /><div className="mt-5"><DefenseMockPanel projectId={projectId} /></div></>)}
      {!error && !sessions && <p role="status" className="workspace-surface p-5 text-sm text-ink-muted">Đang tải lịch bảo vệ…</p>}
    </WorkspacePage>
  )
}

