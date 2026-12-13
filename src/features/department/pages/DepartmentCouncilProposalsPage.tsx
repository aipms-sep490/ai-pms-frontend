import { useContext, useEffect, useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Modal } from '../../../components/ui/Modal'
import { AcademicWorkflowContext } from '../../../app/context'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  assignCouncilProject,
  autoSolveCouncilProposals,
  createCouncilProposal,
  exportCouncilProposalsExcel,
  listCouncilProposals,
  nominateCouncilMember,
  removeCouncilMember,
  removeCouncilProject,
  updateCouncilProposal,
  type AutoSolveCouncilsResultDto,
  type CouncilProposalDto,
} from '../../../services/api/council-proposals.api'
import { batchCompletePeriodDefense, completeProjectDefense } from '../../../services/api/external-portals.api'

const councilStatusLabel: Record<string, string> = {
  DRAFT: 'Bản nháp',
  CONFLICT_FREE: 'Không xung đột',
  HAS_CONFLICTS: 'Có xung đột',
  EXPORTED: 'Đã xuất gửi Khảo thí',
}

const defenseRoundLabel: Record<string, string> = {
  MAIN: 'Đợt bảo vệ chính',
  SECOND_DEFENSE: 'Đợt bảo vệ 2',
}

const roleCodeLabel: Record<string, string> = {
  CHAIR: 'Chủ tịch',
  SECRETARY: 'Thư ký',
  REVIEWER: 'Phản biện',
  MEMBER: 'Ủy viên',
}

function toIsoWithVnOffset(localValue: string): string | null {
  if (!localValue) return null
  return localValue.includes('Z') || /[+-]\d{2}:\d{2}$/.test(localValue) ? localValue : `${localValue}:00+07:00`
}

export function DepartmentCouncilProposalsPage() {
  const workflow = useContext(AcademicWorkflowContext)
  const semesters = workflow?.academic?.currentSemesters ?? []
  const periods = workflow?.academic?.periods ?? []
  const selectedSemesterId = workflow?.academic?.selectedSemester?.id ?? semesters[0]?.id ?? null

  const [tab, setTab] = useState<'councils' | 'archive'>('councils')
  const [semesterId, setSemesterId] = useState(selectedSemesterId ? String(selectedSemesterId) : '')
  const [defenseRound, setDefenseRound] = useState<'MAIN' | 'SECOND_DEFENSE'>('MAIN')
  const [proposals, setProposals] = useState<CouncilProposalDto[]>([])
  const [solveResult, setSolveResult] = useState<AutoSolveCouncilsResultDto | null>(null)

  // Create council proposal form
  const [councilCode, setCouncilCode] = useState('')
  const [councilName, setCouncilName] = useState('')
  const [roomCode, setRoomCode] = useState('')
  const [scheduledStartAt, setScheduledStartAt] = useState('')
  const [scheduledEndAt, setScheduledEndAt] = useState('')

  // Inline nominate / assign inputs per council ID
  const [memberInputByProposal, setMemberInputByProposal] = useState<Record<number, { lecturerUserId: string; roleCode: string }>>({})
  const [projectInputByProposal, setProjectInputByProposal] = useState<Record<number, { projectId: string; slotOrder: string }>>({})

  // Complete defense (single & batch)
  const [completeProjectId, setCompleteProjectId] = useState('')
  const [completeReason, setCompleteReason] = useState('')
  const [batchPeriodId, setBatchPeriodId] = useState(periods[0]?.id ? String(periods[0].id) : '')
  const [batchReason, setBatchReason] = useState('')

  // Edit council proposal modal (PUT /api/v1/council-proposals/{proposalId})
  const [editingProposal, setEditingProposal] = useState<CouncilProposalDto | null>(null)
  const [editName, setEditName] = useState('')
  const [editRoomCode, setEditRoomCode] = useState('')
  const [editStartAt, setEditStartAt] = useState('')
  const [editEndAt, setEditEndAt] = useState('')

  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)

  useEffect(() => {
    if (!semesterId && selectedSemesterId) {
      setSemesterId(String(selectedSemesterId))
    }
  }, [semesterId, selectedSemesterId])

  useEffect(() => {
    if (!batchPeriodId && periods[0]?.id) {
      setBatchPeriodId(String(periods[0].id))
    }
  }, [batchPeriodId, periods])

  async function loadProposals() {
    if (!semesterId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const data = await listCouncilProposals(Number(semesterId), defenseRound)
      setProposals(data)
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể tải danh sách đề xuất Hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleCreateProposal(e: React.FormEvent) {
    e.preventDefault()
    if (!semesterId.trim() || !councilCode.trim() || !councilName.trim()) {
      setFeedback({ tone: 'error', text: 'Vui lòng nhập Học kỳ, Mã hội đồng và Tên hội đồng.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      await createCouncilProposal({
        academicSemesterId: Number(semesterId),
        councilCode: councilCode.trim(),
        name: councilName.trim(),
        defenseRound,
        scheduledStartAt: toIsoWithVnOffset(scheduledStartAt),
        scheduledEndAt: toIsoWithVnOffset(scheduledEndAt),
        roomCode: roomCode.trim() || null,
      })
      setCouncilCode('')
      setCouncilName('')
      setRoomCode('')
      setScheduledStartAt('')
      setScheduledEndAt('')
      setFeedback({ tone: 'success', text: 'Đã tạo đề xuất Hội đồng mới thành công.' })
      await loadProposals()
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể tạo đề xuất Hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  function toLocalInputValue(iso?: string | null): string {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  function openEditProposal(proposal: CouncilProposalDto) {
    setEditingProposal(proposal)
    setEditName(proposal.name)
    setEditRoomCode(proposal.roomCode ?? '')
    setEditStartAt(toLocalInputValue(proposal.scheduledStartAt))
    setEditEndAt(toLocalInputValue(proposal.scheduledEndAt))
  }

  async function handleUpdateProposal(e: React.FormEvent) {
    e.preventDefault()
    if (!editingProposal || !editName.trim()) {
      setFeedback({ tone: 'error', text: 'Vui lòng nhập Tên hội đồng trước khi lưu.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await updateCouncilProposal(editingProposal.id, {
        name: editName.trim(),
        roomCode: editRoomCode.trim() || null,
        scheduledStartAt: toIsoWithVnOffset(editStartAt),
        scheduledEndAt: toIsoWithVnOffset(editEndAt),
        concurrencyToken: editingProposal.concurrencyToken,
      })
      setProposals((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setEditingProposal(null)
      setFeedback({ tone: 'success', text: `Đã cập nhật thông tin hội đồng ${updated.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể cập nhật thông tin Hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleNominateMember(proposal: CouncilProposalDto) {
    const entry = memberInputByProposal[proposal.id]
    const lecturerUserId = Number(entry?.lecturerUserId || 0)
    if (!lecturerUserId) {
      setFeedback({ tone: 'error', text: 'Vui lòng nhập mã giảng viên cần đề cử vào hội đồng.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await nominateCouncilMember(proposal.id, {
        lecturerUserId,
        roleCode: entry?.roleCode || 'MEMBER',
        concurrencyToken: proposal.concurrencyToken,
      })
      setProposals((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setMemberInputByProposal((prev) => ({ ...prev, [proposal.id]: { lecturerUserId: '', roleCode: 'MEMBER' } }))
      setFeedback({ tone: 'success', text: `Đã đề cử giảng viên vào hội đồng ${proposal.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể đề cử giảng viên vào hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleRemoveMember(proposal: CouncilProposalDto, lecturerUserId: number) {
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await removeCouncilMember(proposal.id, lecturerUserId, proposal.concurrencyToken)
      setProposals((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setFeedback({ tone: 'info', text: `Đã gỡ giảng viên khỏi hội đồng ${proposal.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể gỡ thành viên hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleAssignProject(proposal: CouncilProposalDto) {
    const entry = projectInputByProposal[proposal.id]
    const projectId = Number(entry?.projectId || 0)
    if (!projectId) {
      setFeedback({ tone: 'error', text: 'Vui lòng nhập mã đồ án cần gán vào hội đồng.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await assignCouncilProject(proposal.id, {
        projectId,
        slotOrder: Number(entry?.slotOrder) || proposal.projects.length + 1,
        concurrencyToken: proposal.concurrencyToken,
      })
      setProposals((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setProjectInputByProposal((prev) => ({ ...prev, [proposal.id]: { projectId: '', slotOrder: '' } }))
      setFeedback({ tone: 'success', text: `Đã gán đồ án vào hội đồng ${proposal.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể gán đồ án vào hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleRemoveProject(proposal: CouncilProposalDto, projectId: number) {
    setBusy(true)
    setFeedback(null)
    try {
      const updated = await removeCouncilProject(proposal.id, projectId, proposal.concurrencyToken)
      setProposals((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setFeedback({ tone: 'info', text: `Đã gỡ đồ án khỏi hội đồng ${proposal.councilCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể gỡ đồ án khỏi hội đồng.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleAutoSolve() {
    if (!semesterId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await autoSolveCouncilProposals({
        academicSemesterId: Number(semesterId),
        defenseRound,
      })
      setSolveResult(res)
      setFeedback({
        tone: res.overallStatus === 'CONFLICT_FREE' ? 'success' : 'error',
        text:
          res.overallStatus === 'CONFLICT_FREE'
            ? `Bộ giải chống trùng lịch hoàn tất: 0 xung đột (${res.proposalsEvaluated} hội đồng, ${res.projectsScheduled} đồ án).`
            : `Phát hiện ${res.conflicts.length} xung đột cần xử lý trước khi xuất gửi Phòng Khảo thí.`,
      })
      await loadProposals()
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Lỗi khi chạy bộ giải chống trùng lịch.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleExportExcel() {
    if (!semesterId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const blob = await exportCouncilProposalsExcel(Number(semesterId))
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `de-xuat-da-hoi-dong-hk-${semesterId}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
      setFeedback({ tone: 'success', text: 'Đã xuất file Excel 3 sheet gửi Phòng Khảo thí.' })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể xuất file Excel 3 sheet.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleCompleteDefense(e: React.FormEvent) {
    e.preventDefault()
    if (!completeProjectId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await completeProjectDefense(Number(completeProjectId), completeReason.trim() || null)
      setFeedback({
        tone: 'success',
        text: `Đã xác nhận hoàn tất bảo vệ cho đồ án #${res.projectId}. Khoa Chủ trì có thể tiến hành Đóng Lưu trữ cuối kỳ ngay.`,
      })
      setCompleteProjectId('')
      setCompleteReason('')
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể hoàn tất bảo vệ đồ án.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleBatchCompleteDefense(e: React.FormEvent) {
    e.preventDefault()
    if (!batchPeriodId.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await batchCompletePeriodDefense(Number(batchPeriodId), batchReason.trim() || null)
      setFeedback({
        tone: 'success',
        text: `Đã hoàn tất bảo vệ hàng loạt: ${res.completedCount} đồ án chuyển sang Hoàn thành, bỏ qua ${res.skippedCount} đồ án.`,
      })
      setBatchReason('')
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể hoàn tất bảo vệ hàng loạt cho đợt này.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Đề xuất Đa Hội đồng & Đóng Lưu trữ Cuối kỳ"
      eyebrow="AI-PMS V5.2 · Gửi Phòng Khảo thí"
      description="Lập Đề xuất Đa Hội đồng chống trùng lịch (kiểm tra ràng buộc cứng, đệm đổi phòng tối thiểu 15 phút), xuất Excel 3 sheet gửi Phòng Khảo thí và xác nhận hoàn tất/lưu trữ đồ án cuối kỳ."
    >
      <div className="flex flex-wrap gap-2 border-b border-hairline pb-3">
        <button
          type="button"
          onClick={() => setTab('councils')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'councils' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Tab 1 · Đề xuất Đa Hội đồng &amp; Xuất Excel 3 Sheet
        </button>
        <button
          type="button"
          onClick={() => setTab('archive')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'archive' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Tab 2 · Hoàn tất Bảo vệ &amp; Đóng Lưu trữ
        </button>
      </div>

      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}

      {tab === 'councils' && (
        <div className="space-y-5">
          <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-sm font-medium text-ink">
                Học kỳ
                {semesters.length > 0 ? (
                  <select
                    value={semesterId}
                    onChange={(e) => setSemesterId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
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
                    placeholder="VD: 60004"
                  />
                )}
              </label>

              <label className="grid gap-1 text-sm font-medium text-ink">
                Đợt bảo vệ
                <select
                  value={defenseRound}
                  onChange={(e) => setDefenseRound(e.target.value as 'MAIN' | 'SECOND_DEFENSE')}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                >
                  <option value="MAIN">Đợt bảo vệ chính</option>
                  <option value="SECOND_DEFENSE">Đợt bảo vệ 2</option>
                </select>
              </label>

              <button
                type="button"
                disabled={busy || !semesterId.trim()}
                onClick={() => void loadProposals()}
                className="min-h-10 rounded-lg border border-hairline px-4 text-sm font-semibold text-ink disabled:opacity-50"
              >
                Tải danh sách
              </button>
              <button
                type="button"
                disabled={busy || !semesterId.trim()}
                onClick={() => void handleAutoSolve()}
                className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Chạy Bộ giải chống trùng lịch
              </button>
              <button
                type="button"
                disabled={busy || !semesterId.trim()}
                onClick={() => void handleExportExcel()}
                className="min-h-10 rounded-lg border border-hairline px-4 text-sm font-semibold text-primary disabled:opacity-50"
              >
                Xuất Excel 3 Sheet (.xlsx)
              </button>
            </div>

            {solveResult && solveResult.conflicts.length > 0 && (
              <div className="rounded-lg border border-status-error-border bg-status-error-bg p-4 space-y-2.5 text-sm text-status-error-text">
                <p className="font-bold">Giải thích xung đột lịch ({solveResult.conflicts.length} mục cần xử lý):</p>
                {solveResult.conflicts.map((c, idx) => (
                  <div key={idx} className="rounded-md border border-status-error-border/60 bg-card/80 px-3 py-2 space-y-1">
                    <p className="font-medium text-status-error-text">• [{c.constraintCode}] {c.councilCode}: {c.message}</p>
                    {c.suggestion && (
                      <p className="pl-3 text-xs font-medium text-ink-soft">
                        <strong>Gợi ý xử lý:</strong> {c.suggestion}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {proposals.length > 0 ? (
              <div className="space-y-4">
                {proposals.map((p) => {
                  const memberInput = memberInputByProposal[p.id] ?? { lecturerUserId: '', roleCode: 'MEMBER' }
                  const projectInput = projectInputByProposal[p.id] ?? { projectId: '', slotOrder: '' }
                  return (
                    <div key={p.id} className="rounded-lg border border-hairline p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-ink">
                            {p.councilCode} — {p.name} ({defenseRoundLabel[p.defenseRound] ?? p.defenseRound})
                          </h3>
                          {(p.roomCode || p.scheduledStartAt) && (
                            <p className="text-xs text-ink-muted">
                              {p.roomCode ? `Phòng ${p.roomCode}` : 'Chưa xếp phòng'}
                              {p.scheduledStartAt ? ` · ${new Date(p.scheduledStartAt).toLocaleString('vi-VN')}` : ''}
                              {p.scheduledEndAt ? ` → ${new Date(p.scheduledEndAt).toLocaleString('vi-VN')}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditProposal(p)}
                            className="min-h-9 rounded-lg border border-hairline bg-canvas px-3 text-xs font-semibold text-ink hover:border-primary/40 hover:text-primary disabled:opacity-50"
                          >
                            Sửa hội đồng
                          </button>
                          <StatusBadge
                            tone={p.status === 'CONFLICT_FREE' ? 'success' : p.status === 'HAS_CONFLICTS' ? 'danger' : 'neutral'}
                            label={councilStatusLabel[p.status] ?? p.status}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-ink">Thành viên hội đồng ({p.members.length}):</p>
                        {p.members.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {p.members.map((m) => (
                              <span key={m.id} className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-2.5 py-1 text-xs text-ink-soft">
                                {m.fullName} ({roleCodeLabel[m.roleCode] ?? m.roleCode})
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRemoveMember(p, m.lecturerUserId)}
                                  className="text-status-error-text hover:underline"
                                  aria-label={`Gỡ ${m.fullName}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-ink-muted">Chưa đề cử giảng viên.</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="number"
                            min={1}
                            value={memberInput.lecturerUserId}
                            onChange={(e) =>
                              setMemberInputByProposal((prev) => ({
                                ...prev,
                                [p.id]: { ...memberInput, lecturerUserId: e.target.value },
                              }))
                            }
                            placeholder="Mã GV đề cử"
                            className="min-h-9 w-36 rounded-lg border border-hairline bg-canvas px-2.5 text-xs"
                          />
                          <select
                            value={memberInput.roleCode}
                            onChange={(e) =>
                              setMemberInputByProposal((prev) => ({
                                ...prev,
                                [p.id]: { ...memberInput, roleCode: e.target.value },
                              }))
                            }
                            className="min-h-9 rounded-lg border border-hairline bg-canvas px-2.5 text-xs"
                          >
                            <option value="CHAIR">Chủ tịch</option>
                            <option value="SECRETARY">Thư ký</option>
                            <option value="REVIEWER">Phản biện</option>
                            <option value="MEMBER">Ủy viên</option>
                          </select>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleNominateMember(p)}
                            className="min-h-9 rounded-lg border border-hairline px-3 text-xs font-semibold text-primary disabled:opacity-50"
                          >
                            Đề cử GV
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-ink">Đồ án trong hội đồng ({p.projects.length}):</p>
                        {p.projects.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {p.projects.map((pr) => (
                              <span key={pr.id} className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-2.5 py-1 text-xs text-ink-soft">
                                #{pr.slotOrder} · {pr.projectCode}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRemoveProject(p, pr.projectId)}
                                  className="text-status-error-text hover:underline"
                                  aria-label={`Gỡ đồ án ${pr.projectCode}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-ink-muted">Chưa gán đồ án.</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="number"
                            min={1}
                            value={projectInput.projectId}
                            onChange={(e) =>
                              setProjectInputByProposal((prev) => ({
                                ...prev,
                                [p.id]: { ...projectInput, projectId: e.target.value },
                              }))
                            }
                            placeholder="Mã đồ án"
                            className="min-h-9 w-36 rounded-lg border border-hairline bg-canvas px-2.5 text-xs"
                          />
                          <input
                            type="number"
                            min={1}
                            value={projectInput.slotOrder}
                            onChange={(e) =>
                              setProjectInputByProposal((prev) => ({
                                ...prev,
                                [p.id]: { ...projectInput, slotOrder: e.target.value },
                              }))
                            }
                            placeholder="Thứ tự ca"
                            className="min-h-9 w-28 rounded-lg border border-hairline bg-canvas px-2.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAssignProject(p)}
                            className="min-h-9 rounded-lg border border-hairline px-3 text-xs font-semibold text-primary disabled:opacity-50"
                          >
                            Gán đồ án
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">Chưa có đề xuất Hội đồng nào cho học kỳ này.</p>
            )}
          </section>

          <section className="rounded-xl border border-hairline bg-card p-6 space-y-4 max-w-2xl">
            <h2 className="text-base font-bold text-ink">Tạo Đề xuất Hội đồng mới</h2>
            <form onSubmit={handleCreateProposal} className="grid gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Mã hội đồng
                  <input
                    type="text"
                    value={councilCode}
                    onChange={(e) => setCouncilCode(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="VD: HD-SE-01"
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Tên hội đồng
                  <input
                    type="text"
                    value={councilName}
                    onChange={(e) => setCouncilName(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="VD: Hội đồng CNTT 01"
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Phòng dự kiến (tùy chọn)
                  <input
                    type="text"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="VD: AL-401"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Bắt đầu dự kiến (tùy chọn)
                  <input
                    type="datetime-local"
                    value={scheduledStartAt}
                    onChange={(e) => setScheduledStartAt(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-ink">
                  Kết thúc dự kiến (tùy chọn)
                  <input
                    type="datetime-local"
                    value={scheduledEndAt}
                    onChange={(e) => setScheduledEndAt(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  />
                </label>
              </div>
              <div>
                <button
                  type="submit"
                  disabled={busy || !semesterId.trim()}
                  className="min-h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Tạo đề xuất Hội đồng
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {tab === 'archive' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
            <h2 className="text-base font-bold text-ink">Hoàn tất Bảo vệ cho từng đồ án</h2>
            <p className="text-sm text-ink-muted">
              Chuyển đồ án từ trạng thái Bàn giao cuối kỳ sang Hoàn thành (không cần bảng điểm nội bộ) để Khoa Chủ trì tiến hành Đóng Lưu trữ cuối kỳ.
            </p>
            <form onSubmit={handleCompleteDefense} className="grid gap-4">
              <label className="grid gap-1 text-sm font-medium text-ink">
                Mã số đồ án
                <input
                  type="number"
                  min={1}
                  value={completeProjectId}
                  onChange={(e) => setCompleteProjectId(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="VD: 110020"
                  required
                />
              </label>
              <label className="grid gap-1 text-sm font-medium text-ink">
                Ghi chú / Lý do (bắt buộc nếu đồ án không đủ điều kiện bảo vệ)
                <input
                  type="text"
                  value={completeReason}
                  onChange={(e) => setCompleteReason(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="Hoàn tất bảo vệ đợt chính..."
                />
              </label>
              <div>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Xác nhận hoàn tất bảo vệ
                </button>
              </div>
            </form>
          </section>

          <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
            <h2 className="text-base font-bold text-ink">Hoàn tất Bảo vệ hàng loạt theo Đợt</h2>
            <p className="text-sm text-ink-muted">
              Chuyển hàng loạt toàn bộ đồ án đủ điều kiện đã hoàn tất Bàn giao cuối kỳ trong đợt sang Hoàn thành.
            </p>
            <form onSubmit={handleBatchCompleteDefense} className="grid gap-4">
              <label className="grid gap-1 text-sm font-medium text-ink">
                Đợt đồ án
                {periods.length > 0 ? (
                  <select
                    value={batchPeriodId}
                    onChange={(e) => setBatchPeriodId(e.target.value)}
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
                    value={batchPeriodId}
                    onChange={(e) => setBatchPeriodId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="Nhập mã đợt đồ án"
                    required
                  />
                )}
              </label>
              <label className="grid gap-1 text-sm font-medium text-ink">
                Ghi chú kiểm toán (tùy chọn)
                <input
                  type="text"
                  value={batchReason}
                  onChange={(e) => setBatchReason(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="Chốt hoàn tất đợt bảo vệ chính..."
                />
              </label>
              <div>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-11 rounded-lg border border-primary px-5 text-sm font-semibold text-primary disabled:opacity-50"
                >
                  Hoàn tất hàng loạt theo đợt
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      <Modal
        open={Boolean(editingProposal)}
        title={editingProposal ? `Sửa Hội đồng ${editingProposal.councilCode}` : 'Sửa Hội đồng'}
        description="Cập nhật tên, phòng dự kiến hoặc khung giờ tổ chức hội đồng."
        busy={busy}
        onClose={() => setEditingProposal(null)}
      >
        <form onSubmit={(e) => void handleUpdateProposal(e)} className="grid gap-3">
          <label className="grid gap-1 text-xs font-semibold text-ink">
            Tên hội đồng
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal"
              required
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink">
            Phòng dự kiến
            <input
              type="text"
              value={editRoomCode}
              onChange={(e) => setEditRoomCode(e.target.value)}
              placeholder="VD: AL-401"
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="grid gap-1 text-xs font-semibold text-ink">
              Bắt đầu dự kiến
              <input
                type="datetime-local"
                value={editStartAt}
                onChange={(e) => setEditStartAt(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              Kết thúc dự kiến
              <input
                type="datetime-local"
                value={editEndAt}
                onChange={(e) => setEditEndAt(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm font-normal"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditingProposal(null)}
              className="min-h-10 rounded-lg border border-hairline bg-card px-4 text-sm font-semibold text-ink"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </Modal>
    </WorkspacePage>
  )
}
