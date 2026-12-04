import React, { useEffect, useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { displayLabel } from '../../../components/ui/display-label'
import { formatVnDate, formatVnDateTime, todayVnIso } from '../../../components/ui/format'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { GateScriptAiPanel } from '../../ai-suite/DefenseMockPanel'
import { getPlannerRooms, type RoomDto } from '../../defense/room-planner-api'
import { localDateTime, toUtcDateTime } from '../../execution/execution-utils'
import type {
  GateSessionScript,
  ScriptQaEntry,
  ScriptRemediationItem,
} from '../types/gate-session-script.types'

function formatSessionTime(value?: string | null): string {
  if (!value) return '—'
  if (/^\d{2}:\d{2}/.test(value)) return value
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(parsed)
}

function CampusMapRoomLink({ roomCode, label }: { roomCode: string; label: string }) {
  const inRouter = useInRouterContext()
  const href = `/campus-map?roomCode=${encodeURIComponent(roomCode)}&navigate=true`
  const cls = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-subtle px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 transition-colors'
  return inRouter ? (
    <Link to={href} className={cls}>
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">explore</span>
      <span>{label}</span>
    </Link>
  ) : (
    <a href={href} className={cls}>
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">explore</span>
      <span>{label}</span>
    </a>
  )
}

export interface GateSessionScriptModalProps {
  isOpen: boolean
  script: GateSessionScript
  gateInstanceId?: number
  onClose: () => void
  onSaveScript: (updatedScript: GateSessionScript) => Promise<void> | void
  onViewRoomCanvas?: (roomCode: string) => void
  onJoinLiveKit?: (roomName: string) => void
}

export const GateSessionScriptModal: React.FC<GateSessionScriptModalProps> = ({
  isOpen,
  script: initialScript,
  gateInstanceId,
  onClose,
  onSaveScript,
  onViewRoomCanvas,
  onJoinLiveKit,
}) => {
  const [script, setScript] = useState<GateSessionScript>(initialScript)
  const [activeTab, setActiveTab] = useState<'AGENDA' | 'ATTENDANCE' | 'QA_LOG' | 'REMEDIATION' | 'VERDICT'>('AGENDA')
  const [newQuestion, setNewQuestion] = useState('')
  const [newAsker, setNewAsker] = useState('')
  const [newAnswerer, setNewAnswerer] = useState('')
  const [newEval, setNewEval] = useState<'SATISFACTORY' | 'ACCEPTABLE' | 'NEEDS_REVISION'>('SATISFACTORY')
  const [newRemediationTitle, setNewRemediationTitle] = useState('')
  const [newRemediationAssignee, setNewRemediationAssignee] = useState('')
  const [newAgendaStage, setNewAgendaStage] = useState('')
  const [newAgendaMinutes, setNewAgendaMinutes] = useState(15)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isSaved, setIsSaved] = useState(false)
  const [rooms, setRooms] = useState<RoomDto[]>([])

  useEffect(() => {
    setScript(initialScript)
    setSaveError(null)
  }, [initialScript])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, saving, onClose])

  useEffect(() => {
    if (!isOpen || script.mode !== 'OFFLINE' || rooms.length > 0) return
    const controller = new AbortController()
    void getPlannerRooms(controller.signal)
      .then((items) => { if (!controller.signal.aborted) setRooms(items.filter(r => r.status === 'ACTIVE' || !r.status)) })
      .catch(() => { /* Keep manual fallback if room catalog is unavailable. */ })
    return () => controller.abort()
  }, [isOpen, script.mode, rooms.length])

  if (!isOpen) return null

  const isOnline = script.mode === 'ONLINE'

  const handleAddQa = () => {
    if (!newQuestion.trim()) return
    const newEntry: ScriptQaEntry = {
      id: `qa-${Date.now()}`,
      askerName: newAsker,
      askerRole: 'REVIEWER',
      question: newQuestion.trim(),
      answeredBy: newAnswerer,
      evaluation: newEval,
    }
    setScript((prev) => ({
      ...prev,
      qaLog: [...prev.qaLog, newEntry],
    }))
    setNewQuestion('')
  }

  const handleRemoveQa = (id: string) => {
    setScript((prev) => ({
      ...prev,
      qaLog: prev.qaLog.filter((q) => q.id !== id),
    }))
  }

  const handleAddRemediation = () => {
    if (!newRemediationTitle.trim()) return
    const newItem: ScriptRemediationItem = {
      id: `rem-${Date.now()}`,
      title: newRemediationTitle.trim(),
      assignee: newRemediationAssignee,
      dueDate: todayVnIso(5), // 5 business days (GMT+7)
      required: true,
    }
    setScript((prev) => ({
      ...prev,
      remediationItems: [...prev.remediationItems, newItem],
    }))
    setNewRemediationTitle('')
  }

  const handleRemoveRemediation = (id: string) => {
    setScript((prev) => ({
      ...prev,
      remediationItems: prev.remediationItems.filter((item) => item.id !== id),
    }))
  }

  const handleToggleAttendance = (userId: number | string) => {
    setScript((prev) => ({
      ...prev,
      presences: prev.presences.map((p) =>
        p.userId === userId ? { ...p, isPresent: !p.isPresent } : p
      ),
    }))
  }

  const handleAddAgendaStage = () => {
    if (!newAgendaStage.trim()) return
    const minutes = Number.isFinite(newAgendaMinutes) && newAgendaMinutes > 0 ? Math.min(180, Math.round(newAgendaMinutes)) : 15
    setScript((prev) => ({
      ...prev,
      agendaStages: [...prev.agendaStages, { stage: newAgendaStage.trim(), durationMinutes: minutes, status: 'PENDING' }],
    }))
    setNewAgendaStage('')
    setNewAgendaMinutes(15)
  }

  const handleUpdateAgendaStatus = (index: number, status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED') => {
    setScript((prev) => ({
      ...prev,
      agendaStages: prev.agendaStages.map((stage, i) => (i === index ? { ...stage, status } : stage)),
    }))
  }

  const handleRemoveAgendaStage = (index: number) => {
    setScript((prev) => ({
      ...prev,
      agendaStages: prev.agendaStages.filter((_, i) => i !== index),
    }))
  }

  const handleSave = async () => {
    const updated: GateSessionScript = {
      ...script,
      roomId: script.mode === 'OFFLINE' ? (script.roomId ?? null) : null,
      roomCode: script.mode === 'OFFLINE' ? (script.roomCode ?? null) : null,
      liveKitRoomName: script.mode === 'ONLINE' ? (script.liveKitRoomName?.trim() || null) : null,
      signedBySecretary: script.signedBySecretary?.trim() || null,
      signedByChair: script.signedByChair?.trim() || null,
      savedAt: new Date().toISOString(),
    }
    setSaving(true)
    setSaveError(null)
    setIsSaved(false)
    try {
      await onSaveScript(updated)
      setIsSaved(true)
      setTimeout(() => setIsSaved(false), 2500)
    } catch (err) {
      setSaveError(humanizeHttpError(err, 'Không thể lưu biên bản phiên. Kiểm tra hình thức, phòng họp, khung giờ và chữ ký xác nhận.'))
    } finally {
      setSaving(false)
    }
  }

  const handleExportText = () => {
    const lines = [
      `BIÊN BẢN VÀ KỊCH BẢN PHIÊN BẢO VỆ / THẨM ĐỊNH - ${script.gateCode}`,
      `Đồ án: [${script.projectCode}] ${script.projectTitle}`,
      `Hình thức: ${isOnline ? 'ONLINE (LiveKit)' : `OFFLINE (Phòng ${script.roomCode || 'A-201'})`}`,
      `Thời gian: ${formatVnDateTime(script.scheduledStartAt)} - ${formatVnDateTime(script.scheduledEndAt)}`,
      `Kết luận: ${displayLabel(script.verdict)}`,
      `-----------------------------------------`,
      `DANH SÁCH CÂU HỎI VẤN ĐÁP (Q&A):`,
      ...script.qaLog.map((q, i) => `${i + 1}. Người hỏi: ${q.askerName} -> Câu hỏi: ${q.question} | Trả lời: ${q.answeredBy} (${displayLabel(q.evaluation)})`),
      `-----------------------------------------`,
      `DANH MỤC YÊU CẦU SỬA ĐỔI:`,
      ...script.remediationItems.map((r, i) => `${i + 1}. ${r.title} (Giao cho: ${r.assignee}, Hạn: ${formatVnDate(r.dueDate)})`),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `BienBan_${script.gateCode}_${script.projectCode}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl border border-hairline bg-card shadow-2xl flex flex-col max-h-[90vh] overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-canvas/60 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className={`flex h-12 w-12 items-center justify-center rounded-xl text-lg font-bold shadow-xs ${
              isOnline ? 'bg-tag-se text-white' : 'bg-primary text-white'
            }`}>
              {script.gateCode}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-ink">
                  Kịch bản & Biên bản thẩm định {script.gateCode} — {script.gateTitle}
                </h3>
                {isOnline ? (
                  <span className="rounded-full bg-tag-se-bg text-tag-se border border-tag-se/25 px-2.5 py-0.5 text-xs font-bold flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">public</span>
                    <span>ONLINE (LiveKit)</span>
                  </span>
                ) : (
                  <span className="rounded-full bg-status-success-bg text-status-success-text border border-status-success-border px-2.5 py-0.5 text-xs font-bold flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">apartment</span>
                    <span>OFFLINE (Tại trường)</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted">
                [{script.projectCode}] {script.projectTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isOnline && onJoinLiveKit && script.liveKitRoomName?.trim() && (
              <button
                type="button"
                onClick={() => onJoinLiveKit(script.liveKitRoomName!.trim())}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-primary-hover transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">videocam</span>
                <span>Vào phòng LiveKit</span>
              </button>
            )}

            {!isOnline && onViewRoomCanvas && script.roomCode && (
              <button
                type="button"
                onClick={() => onViewRoomCanvas(script.roomCode!)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs font-bold text-ink hover:bg-canvas transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">map</span>
                <span>Sơ đồ phòng {script.roomCode}</span>
              </button>
            )}
            {!isOnline && env.campusMapEnabled && script.roomCode && (
              <CampusMapRoomLink roomCode={script.roomCode} label="Bản đồ 3D & Chỉ đường" />
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng kịch bản phiên"
              className="rounded-lg p-1.5 text-ink-muted hover:bg-canvas hover:text-ink text-sm ml-2"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Mode & Timing Sub-bar */}
        <div className="space-y-2 border-b border-hairline bg-card px-6 py-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-ink-soft">
              <label className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <span>Hình thức:</span>
                <select
                  aria-label="Hình thức tổ chức phiên"
                  value={script.mode}
                  onChange={(e) => {
                    const nextMode = e.target.value as 'ONLINE' | 'OFFLINE'
                    setScript((prev) => ({
                      ...prev,
                      mode: nextMode,
                      ...(nextMode === 'ONLINE'
                        ? { roomId: null, roomCode: null, building: null, floor: null }
                        : { liveKitRoomName: null, liveKitSessionId: null }),
                    }))
                  }}
                  className="rounded-md border border-hairline bg-canvas px-2 py-1 text-xs font-semibold text-ink"
                >
                  <option value="ONLINE">Trực tuyến (LiveKit)</option>
                  <option value="OFFLINE">Trực tiếp (Tại trường)</option>
                </select>
              </label>
              {isOnline ? (
                <>
                  <label className="inline-flex items-center gap-1.5">
                    <span>Phòng LiveKit:</span>
                    <input
                      aria-label="Tên phòng LiveKit"
                      value={script.liveKitRoomName ?? ''}
                      onChange={(e) => setScript((prev) => ({ ...prev, liveKitRoomName: e.target.value }))}
                      placeholder="Nhập tên phòng LiveKit…"
                      className="rounded-md border border-hairline bg-canvas px-2 py-1 font-mono text-xs text-primary"
                    />
                  </label>
                  {(script.totalDurationMinutes ?? script.totalElapsedMinutes) != null && (
                    <span>Thời lượng ghi nhận: <strong className="text-ink">{script.totalDurationMinutes ?? script.totalElapsedMinutes} phút</strong></span>
                  )}
                </>
              ) : (
                <>
                  <label className="inline-flex items-center gap-1.5">
                    <span>Phòng họp:</span>
                    {rooms.length > 0 ? (
                      <select
                        aria-label="Chọn phòng họp"
                        value={script.roomId ?? ''}
                        onChange={(e) => {
                          const nextId = e.target.value ? Number(e.target.value) : null
                          const matched = rooms.find(r => r.id === nextId)
                          setScript((prev) => ({
                            ...prev,
                            roomId: nextId,
                            roomCode: matched?.code ?? null,
                            building: matched?.building ?? null,
                            floor: matched?.floor ?? null,
                          }))
                        }}
                        className="rounded-md border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink"
                      >
                        <option value="">Chọn phòng họp…</option>
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.code} ({r.building} · Tầng {r.floor} · {r.capacity} chỗ)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        aria-label="Mã ID phòng họp"
                        type="number"
                        min={1}
                        value={script.roomId ?? ''}
                        onChange={(e) => setScript((prev) => ({ ...prev, roomId: e.target.value ? Number(e.target.value) : null }))}
                        placeholder="VD: 101"
                        className="w-24 rounded-md border border-hairline bg-canvas px-2 py-1 font-mono text-xs text-ink"
                      />
                    )}
                  </label>
                  {script.roomCode && (
                    <span>Phòng: <strong className="text-primary font-bold">{script.roomCode}</strong>{script.building ? ` (${script.building}${script.floor ? ` · Tầng ${script.floor}` : ''})` : ''}</span>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <label className="inline-flex items-center gap-1">
                <span>Bắt đầu:</span>
                <input
                  aria-label="Giờ bắt đầu phiên"
                  type="datetime-local"
                  value={localDateTime(script.scheduledStartAt)}
                  onChange={(e) => setScript((prev) => ({ ...prev, scheduledStartAt: toUtcDateTime(e.target.value) ?? prev.scheduledStartAt }))}
                  className="rounded-md border border-hairline bg-canvas px-2 py-1 text-xs text-ink"
                />
              </label>
              <label className="inline-flex items-center gap-1">
                <span>Kết thúc:</span>
                <input
                  aria-label="Giờ kết thúc phiên"
                  type="datetime-local"
                  value={localDateTime(script.scheduledEndAt)}
                  onChange={(e) => setScript((prev) => ({ ...prev, scheduledEndAt: toUtcDateTime(e.target.value) ?? prev.scheduledEndAt }))}
                  className="rounded-md border border-hairline bg-canvas px-2 py-1 text-xs text-ink"
                />
              </label>
            </div>
          </div>
        </div>

        {gateInstanceId && gateInstanceId > 0 && (
          <div className="border-b border-hairline bg-canvas/40 px-6 py-3">
            <GateScriptAiPanel
              gateInstanceId={gateInstanceId}
              onApplyToScript={(draft) => {
                setScript((prev) => ({
                  ...prev,
                  agendaStages: draft.agendaStages.length > 0
                    ? draft.agendaStages.map((s) => ({ stage: s.stage, durationMinutes: s.durationMinutes, status: 'PENDING' }))
                    : prev.agendaStages,
                  qaLog: [
                    ...prev.qaLog,
                    ...draft.suggestedQuestions.map((q, idx) => ({
                      id: `ai-qa-${Date.now()}-${idx}`,
                      askerName: q.askerRole === 'CHAIR' ? 'Chủ tịch Hội đồng' : q.askerRole === 'SECRETARY' ? 'Thư ký' : 'Phản biện',
                      askerRole: (q.askerRole === 'CHAIR' ? 'CHAIR' : 'REVIEWER') as 'CHAIR' | 'REVIEWER' | 'MEMBER',
                      question: q.question,
                      answeredBy: q.targetMemberName || newAnswerer,
                      evaluation: 'ACCEPTABLE' as const,
                      notes: q.verificationGoal,
                    })),
                  ],
                  remediationItems: [
                    ...prev.remediationItems,
                    ...draft.remediationWatchlist.map((title, idx) => ({
                      id: `ai-rem-${Date.now()}-${idx}`,
                      title,
                      assignee: newRemediationAssignee,
                      dueDate: todayVnIso(5),
                      required: true,
                    })),
                  ],
                  generalNotes: draft.generalNotesDraft || prev.generalNotes,
                }))
              }}
            />
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex overflow-x-auto border-b border-hairline px-6 bg-card text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('AGENDA')}
            className={`py-3 px-3 border-b-2 whitespace-nowrap transition-colors ${
              activeTab === 'AGENDA' ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            1. Kịch bản phiên làm việc ({script.agendaStages.length} bước)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ATTENDANCE')}
            className={`py-3 px-3 border-b-2 whitespace-nowrap transition-colors ${
              activeTab === 'ATTENDANCE' ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            2. Thành phần & Điểm danh ({script.presences.filter((p) => p.isPresent).length}/{script.presences.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('QA_LOG')}
            className={`py-3 px-3 border-b-2 whitespace-nowrap transition-colors ${
              activeTab === 'QA_LOG' ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            3. Sổ ghi chép Vấn đáp Q&A ({script.qaLog.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('REMEDIATION')}
            className={`py-3 px-3 border-b-2 whitespace-nowrap transition-colors ${
              activeTab === 'REMEDIATION' ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            4. Yêu cầu chỉnh sửa ({script.remediationItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('VERDICT')}
            className={`py-3 px-3 border-b-2 whitespace-nowrap transition-colors ${
              activeTab === 'VERDICT' ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            5. Kết luận & Chữ ký ({displayLabel(script.verdict)})
          </button>
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-6 text-xs space-y-4">
          {/* TAB 1: AGENDA */}
          {activeTab === 'AGENDA' && (
            <div className="space-y-3">
              <p className="text-xs text-ink-muted">
                Tiến trình kịch bản chuẩn cho phiên thẩm định {script.gateCode} ({isOnline ? 'Trực tuyến trên LiveKit' : 'Trực tiếp tại phòng bảo vệ'}):
              </p>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-canvas/50 p-3">
                <input
                  type="text"
                  aria-label="Tên bước kịch bản mới"
                  value={newAgendaStage}
                  onChange={(e) => setNewAgendaStage(e.target.value)}
                  placeholder="Thêm bước kịch bản (VD: Demo sản phẩm & kiểm thử)…"
                  className="min-h-9 min-w-[200px] flex-1 rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                  <span>Phút:</span>
                  <input
                    type="number"
                    aria-label="Thời lượng bước kịch bản"
                    min={1}
                    max={180}
                    value={newAgendaMinutes}
                    onChange={(e) => setNewAgendaMinutes(Number(e.target.value))}
                    className="min-h-9 w-16 rounded-lg border border-hairline bg-card px-2 text-xs text-ink"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleAddAgendaStage}
                  className="min-h-9 rounded-lg bg-primary px-3 text-xs font-bold text-white hover:bg-primary-hover"
                >
                  + Thêm bước
                </button>
              </div>
              <div className="space-y-2.5">
                {script.agendaStages.map((stage, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl border transition-all ${
                      stage.status === 'COMPLETED'
                        ? 'border-hairline border-l-4 border-l-status-success-text bg-card'
                        : stage.status === 'IN_PROGRESS'
                        ? 'border-hairline border-l-4 border-l-primary bg-card shadow-xs ring-1 ring-primary/30'
                        : 'border-hairline bg-canvas/40'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`h-6 w-6 rounded-full flex items-center justify-center font-bold text-xs ${
                        stage.status === 'COMPLETED'
                          ? 'bg-status-success-text text-white'
                          : stage.status === 'IN_PROGRESS'
                          ? 'bg-primary text-white motion-safe:animate-pulse'
                          : 'border border-hairline bg-canvas text-ink-soft'
                      }`}>
                        {idx + 1}
                      </span>
                      <div>
                        <div className="font-bold text-ink text-xs">{stage.stage}</div>
                        <div className="text-xs text-ink-muted mt-0.5">Thời lượng quy định: {stage.durationMinutes} phút</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Trạng thái bước ${idx + 1}`}
                        value={stage.status}
                        onChange={(e) => handleUpdateAgendaStatus(idx, e.target.value as 'PENDING' | 'IN_PROGRESS' | 'COMPLETED')}
                        className="rounded-md border border-hairline bg-card px-2 py-1 text-xs font-semibold text-ink"
                      >
                        <option value="PENDING">Chưa bắt đầu</option>
                        <option value="IN_PROGRESS">Đang diễn ra</option>
                        <option value="COMPLETED">Đã hoàn thành</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Xóa bước ${idx + 1}`}
                        onClick={() => handleRemoveAgendaStage(idx)}
                        className="rounded-md p-1 text-ink-muted hover:text-status-error-text"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: ATTENDANCE & PRESENCE */}
          {activeTab === 'ATTENDANCE' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-ink text-xs">
                    {isOnline ? 'Nhật ký kết nối LiveKit (Presence Recording)' : 'Điểm danh trực tiếp tại phòng họp'}
                  </h4>
                  <p className="text-xs text-ink-muted">
                    {isOnline
                      ? 'Hệ thống tự động ghi nhận thời gian vào/ra từ máy chủ LiveKit'
                      : 'Thư ký hội đồng xác nhận sự hiện diện thực tế của sinh viên và giảng viên'}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-hairline rounded-xl border border-hairline bg-card overflow-hidden">
                {script.presences.map((p) => (
                  <div key={p.userId} className="flex items-center justify-between p-3 text-xs">
                    <div className="flex items-center gap-3">
                      {!isOnline ? (
                        <input
                          type="checkbox"
                          checked={p.isPresent}
                          onChange={() => handleToggleAttendance(p.userId)}
                          className="rounded border-hairline text-primary focus:ring-primary h-4 w-4"
                        />
                      ) : (
                        <span className={`h-2.5 w-2.5 rounded-full ${p.isPresent ? 'bg-status-success-text' : 'bg-hairline'}`} />
                      )}
                      <div>
                        <span className="font-bold text-ink mr-2">{p.name}</span>
                        <span className="rounded bg-canvas border border-hairline px-1.5 py-0.5 text-xs font-semibold text-ink-muted">
                          {displayLabel(p.role)}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-ink-muted">
                      {isOnline ? (
                        p.isPresent ? (
                          <span className="text-status-success-text font-medium">
                            Đã tham gia{p.durationMinutes ? `: ${p.durationMinutes} phút` : ''}
                            {p.joinedAt || p.leftAt ? ` (${formatSessionTime(p.joinedAt)} – ${formatSessionTime(p.leftAt)})` : ''}
                          </span>
                        ) : (
                          <span className="text-ink-muted">Chưa vào phòng</span>
                        )
                      ) : (
                        <span className={p.isPresent ? 'text-status-success-text font-bold' : 'text-ink-muted'}>
                          {p.isPresent ? 'Có mặt tại phòng' : 'Vắng mặt'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: QA LOG */}
          {activeTab === 'QA_LOG' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-hairline bg-canvas/50 p-3.5 space-y-3">
                <span className="font-bold text-ink text-xs uppercase tracking-wider">+ Ghi nhận câu hỏi phản biện mới</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newAsker}
                    onChange={(e) => setNewAsker(e.target.value)}
                    placeholder="Giảng viên đặt câu hỏi"
                    className="min-h-10 rounded-lg border border-hairline bg-card p-2 text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={newAnswerer}
                    onChange={(e) => setNewAnswerer(e.target.value)}
                    placeholder="Sinh viên trả lời"
                    className="min-h-10 rounded-lg border border-hairline bg-card p-2 text-xs text-ink"
                  />
                  <select
                    value={newEval}
                    onChange={(e) => setNewEval(e.target.value as 'SATISFACTORY' | 'ACCEPTABLE' | 'NEEDS_REVISION')}
                    className="min-h-10 rounded-lg border border-hairline bg-card p-2 text-xs text-ink"
                  >
                    <option value="SATISFACTORY">Đạt (Thỏa đáng)</option>
                    <option value="ACCEPTABLE">Chấp nhận được</option>
                    <option value="NEEDS_REVISION">Cần bổ sung / Sửa lại</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="Nội dung câu hỏi và ghi chú câu trả lời..."
                  className="w-full rounded-lg border border-hairline bg-card p-2.5 text-xs text-ink"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddQa}
                    className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-bold text-white hover:bg-primary-hover"
                  >
                    Lưu câu hỏi vào biên bản
                  </button>
                </div>
              </div>

              {/* QA List */}
              <div className="space-y-2.5">
                {script.qaLog.length === 0 ? (
                  <p className="text-center text-ink-muted py-4">Chưa có câu hỏi vấn đáp nào được ghi nhận.</p>
                ) : (
                  script.qaLog.map((qa, i) => (
                    <div key={qa.id} className="rounded-xl border border-hairline bg-card p-3.5 shadow-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-primary">#{i + 1}</span>
                          <span className="font-bold text-ink">{qa.askerName}</span>
                          <span className="text-ink-muted">hỏi sinh viên:</span>
                          <span className="font-semibold text-ink">{qa.answeredBy}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            qa.evaluation === 'SATISFACTORY'
                              ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                              : qa.evaluation === 'ACCEPTABLE'
                              ? 'border-primary/20 bg-primary-subtle text-primary'
                              : 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                          }`}>
                            {qa.evaluation === 'SATISFACTORY' ? 'Thỏa đáng' : qa.evaluation === 'ACCEPTABLE' ? 'Chấp nhận được' : 'Cần sửa đổi'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveQa(qa.id)}
                            className="text-ink-muted hover:text-status-error-text text-xs"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-ink-soft bg-canvas/50 p-2 rounded-lg font-medium">
                        "{qa.question}"
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 4: REMEDIATION ITEMS */}
          {activeTab === 'REMEDIATION' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-hairline bg-canvas/50 p-3.5 space-y-3">
                <span className="font-bold text-ink text-xs uppercase tracking-wider">+ Thêm yêu cầu chỉnh sửa bắt buộc</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newRemediationTitle}
                    onChange={(e) => setNewRemediationTitle(e.target.value)}
                    placeholder="Tên đầu việc cần sửa (ví dụ: Bổ sung sơ đồ Database ERD)..."
                    className="min-h-10 rounded-lg border border-hairline bg-card p-2 text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={newRemediationAssignee}
                    onChange={(e) => setNewRemediationAssignee(e.target.value)}
                    placeholder="Sinh viên phụ trách"
                    className="min-h-10 rounded-lg border border-hairline bg-card p-2 text-xs text-ink"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-ink-muted">Hạn chót mặc định: <strong>5 ngày làm việc</strong> theo lịch trường</span>
                  <button
                    type="button"
                    onClick={handleAddRemediation}
                    className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-bold text-white hover:bg-primary-hover"
                  >
                    Thêm yêu cầu sửa đổi
                  </button>
                </div>
              </div>

              {/* Remediation List */}
              <div className="space-y-2">
                {script.remediationItems.length === 0 ? (
                  <p className="text-center text-ink-muted py-4">Không có yêu cầu chỉnh sửa bắt buộc nào.</p>
                ) : (
                  script.remediationItems.map((item, idx) => (
                    <div key={item.id} className="flex items-center justify-between p-3 rounded-xl border border-hairline bg-card shadow-xs text-xs">
                      <div className="flex items-center gap-3">
                        <span className="h-6 w-6 rounded-full border border-status-warning-border bg-status-warning-bg text-status-warning-text flex items-center justify-center font-bold text-xs">
                          {idx + 1}
                        </span>
                        <div>
                          <div className="font-bold text-ink">{item.title}</div>
                          <div className="text-xs text-ink-muted">Giao cho: <strong>{item.assignee}</strong> · Hạn chót: <strong>{formatVnDate(item.dueDate)}</strong></div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveRemediation(item.id)}
                        className="text-ink-muted hover:text-status-error-text text-xs"
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 5: VERDICT & SIGN-OFF */}
          {activeTab === 'VERDICT' && (
            <div className="space-y-5">
              <div>
                <label className="font-bold text-ink text-xs uppercase tracking-wider block mb-2">
                  Phán quyết của Hội đồng thẩm định Cổng {script.gateCode}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => setScript((prev) => ({ ...prev, verdict: 'PENDING' }))}
                    className={`rounded-xl border p-3 text-center transition-all ${
                      script.verdict === 'PENDING'
                        ? 'border-primary/40 bg-primary-subtle text-primary font-bold ring-2 ring-primary/30'
                        : 'border-hairline bg-card text-ink hover:bg-canvas'
                    }`}
                  >
                    <div className="flex justify-center"><span className="material-symbols-outlined text-[20px] text-ink-muted" aria-hidden="true">hourglass_empty</span></div>
                    <div className="mt-1 font-bold text-xs">CHỜ KẾT LUẬN</div>
                    <div className="text-xs text-ink-muted mt-0.5">Lưu nháp chưa ký</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScript((prev) => ({ ...prev, verdict: 'PASSED' }))}
                    className={`rounded-xl border p-3 text-center transition-all ${
                      script.verdict === 'PASSED'
                        ? 'border-status-success-border bg-status-success-bg text-status-success-text font-bold ring-2 ring-status-success-border'
                        : 'border-hairline bg-card text-ink hover:bg-canvas'
                    }`}
                  >
                    <div className="flex justify-center"><span className="material-symbols-outlined text-[20px] text-status-success-text" aria-hidden="true">check_circle</span></div>
                    <div className="mt-1 font-bold text-xs">ĐẠT (PASSED)</div>
                    <div className="text-xs text-ink-muted mt-0.5">Cho phép qua cổng</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScript((prev) => ({ ...prev, verdict: 'REVISION_REQUIRED' }))}
                    className={`rounded-xl border p-3 text-center transition-all ${
                      script.verdict === 'REVISION_REQUIRED'
                        ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text font-bold ring-2 ring-status-warning-border'
                        : 'border-hairline bg-card text-ink hover:bg-canvas'
                    }`}
                  >
                    <div className="flex justify-center"><span className="material-symbols-outlined text-[20px] text-status-warning-text" aria-hidden="true">warning</span></div>
                    <div className="mt-1 font-bold text-xs">SỬA ĐỔI (REVISION)</div>
                    <div className="text-xs text-ink-muted mt-0.5">Hạn sửa 5 ngày làm việc</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScript((prev) => ({ ...prev, verdict: 'FAILED' }))}
                    className={`rounded-xl border p-3 text-center transition-all ${
                      script.verdict === 'FAILED'
                        ? 'border-status-error-border bg-status-error-bg text-status-error-text font-bold ring-2 ring-status-error-border'
                        : 'border-hairline bg-card text-ink hover:bg-canvas'
                    }`}
                  >
                    <div className="flex justify-center"><span className="material-symbols-outlined text-[20px] text-status-error-text" aria-hidden="true">cancel</span></div>
                    <div className="mt-1 font-bold text-xs">KHÔNG ĐẠT (FAILED)</div>
                    <div className="text-xs text-ink-muted mt-0.5">Dừng tiến trình đồ án</div>
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="gate-script-general-notes" className="block font-bold text-ink text-xs uppercase tracking-wider mb-1.5">
                  Ghi chú tổng hợp biên bản
                </label>
                <textarea
                  id="gate-script-general-notes"
                  rows={3}
                  maxLength={4000}
                  value={script.generalNotes ?? ''}
                  onChange={(e) => setScript((prev) => ({ ...prev, generalNotes: e.target.value }))}
                  placeholder="Ghi nhận nhận xét chung của hội đồng trong phiên thẩm định…"
                  className="w-full rounded-lg border border-hairline bg-card p-2.5 text-xs text-ink"
                />
              </div>

              {/* Sign-off Record (required by BE when verdict != PENDING) */}
              <div className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-3">
                <div>
                  <span className="font-bold text-ink text-xs uppercase tracking-wider">Xác nhận chữ ký biên bản (Bắt buộc khi chốt kết luận khác Chờ)</span>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Khi phán quyết là ĐẠT / SỬA ĐỔI / KHÔNG ĐẠT, Thư ký và Chủ tọa nhập đúng họ tên tài khoản đã phân công để ký xác nhận.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-hairline bg-card p-3 space-y-1.5">
                    <label htmlFor="gate-script-secretary" className="block text-xs text-ink-muted">Thư ký hội đồng ghi biên bản:</label>
                    <input
                      id="gate-script-secretary"
                      value={script.signedBySecretary ?? ''}
                      onChange={(e) => setScript((prev) => ({ ...prev, signedBySecretary: e.target.value }))}
                      placeholder="Nhập họ tên Thư ký để ký xác nhận…"
                      className="min-h-9 w-full rounded-md border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink"
                    />
                    <span className={`block text-xs font-medium ${script.signedBySecretary ? 'text-status-success-text' : 'text-ink-muted'}`}>
                      {script.signedBySecretary ? '✓ Đã điền xác nhận Thư ký' : 'Chưa ký'}
                    </span>
                  </div>
                  <div className="rounded-lg border border-hairline bg-card p-3 space-y-1.5">
                    <label htmlFor="gate-script-chair" className="block text-xs text-ink-muted">Chủ tọa hội đồng phê duyệt:</label>
                    <input
                      id="gate-script-chair"
                      value={script.signedByChair ?? ''}
                      onChange={(e) => setScript((prev) => ({ ...prev, signedByChair: e.target.value }))}
                      placeholder="Nhập họ tên Chủ tọa để ký xác nhận…"
                      className="min-h-9 w-full rounded-md border border-hairline bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink"
                    />
                    <span className={`block text-xs font-medium ${script.signedByChair ? 'text-status-success-text' : 'text-ink-muted'}`}>
                      {script.signedByChair ? '✓ Đã điền xác nhận Chủ tọa' : 'Chưa ký'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-canvas/60 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportText}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs font-bold text-ink hover:bg-canvas transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">description</span>
              <span>Xuất biên bản (.TXT / PDF)</span>
            </button>
            {saveError && (
              <span role="alert" className="text-xs font-bold text-status-error-text">{saveError}</span>
            )}
            {isSaved && !saveError && (
              <span className="text-xs font-bold text-status-success-text">✓ Đã lưu biên bản thành công!</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-10 rounded-lg border border-hairline bg-card px-4 py-1.5 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="min-h-10 rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-white hover:bg-primary-hover shadow-xs disabled:opacity-50"
            >
              {saving ? 'Đang lưu…' : 'Lưu biên bản & Phán quyết'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
