import React, { useEffect, useState } from 'react'
import { CheckCheck, CheckCircle2, ClipboardCheck, Clock, Loader2, ShieldCheck } from 'lucide-react'
import { campusMapApi } from '../api/campus-map.api'
import { useCampusMapStore } from '../store/useCampusMapStore'
import type { CampusAttendanceRosterDto } from '../types/campus-map.types'
import { getCouncilRoleLabel } from '../utils/role-permissions'

function formatCheckInTime(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (/^\d{2}:\d{2}$/.test(trimmed)) return trimmed
  if (trimmed.length >= 16 && trimmed.includes('T')) return trimmed.slice(11, 16)
  return trimmed
}

const STATUS_META: Record<string, { label: string; badge: string }> = {
  PRESENT: { label: 'Có mặt', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  LATE: { label: 'Đi muộn', badge: 'bg-amber-100 text-amber-900 border-amber-300' },
  ABSENT: { label: 'Vắng mặt', badge: 'bg-rose-100 text-rose-800 border-rose-200' },
  EXCUSED: { label: 'Có phép', badge: 'bg-sky-100 text-sky-800 border-sky-200' },
  PENDING: { label: 'Chưa điểm danh', badge: 'bg-slate-100 text-slate-500 border-slate-200' },
}

interface CampusAttendancePanelProps {
  sessionKind: string
  sessionId: number
}

export const CampusAttendancePanel: React.FC<CampusAttendancePanelProps> = ({ sessionKind, sessionId }) => {
  const [roster, setRoster] = useState<CampusAttendanceRosterDto | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const showToast = useCampusMapStore((s) => s.showToast)

  useEffect(() => {
    let mounted = true
    setLoading(true)
    campusMapApi
      .getSessionAttendance(sessionKind, sessionId)
      .then((data) => {
        if (mounted) {
          setRoster(data)
          if (data.canMarkAttendance) setExpanded(true)
        }
      })
      .catch(() => {
        if (mounted) setRoster(null)
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [sessionKind, sessionId])

  if (loading && !roster) {
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-500">
        <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />
        Đang tải danh sách điểm danh...
      </div>
    )
  }

  if (!roster) return null

  const handleMarkSingle = async (userId: number, attendeeType: string, status: string) => {
    setBusy(true)
    try {
      const updated = await campusMapApi.markSessionAttendance(sessionKind, sessionId, [
        { userId, attendeeType, status },
      ])
      setRoster(updated)
      showToast('success', 'Đã cập nhật điểm danh tại phòng.')
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể cập nhật điểm danh.')
    } finally {
      setBusy(false)
    }
  }

  const handleMarkAllStudentsPresent = async () => {
    if (roster.studentAttendees.length === 0) return
    setBusy(true)
    try {
      const entries = roster.studentAttendees.map((s) => ({
        userId: s.userId,
        attendeeType: 'STUDENT',
        status: 'PRESENT',
      }))
      const updated = await campusMapApi.markSessionAttendance(sessionKind, sessionId, entries)
      setRoster(updated)
      showToast('success', `Đã điểm danh có mặt đủ ${entries.length} sinh viên trong nhóm.`)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể điểm danh hàng loạt.')
    } finally {
      setBusy(false)
    }
  }

  const { summary } = roster

  return (
    <div className="rounded-xl border border-emerald-200/90 bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between gap-2 bg-emerald-50/70 px-3 py-2 text-left hover:bg-emerald-50 transition cursor-pointer"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span className="text-xs font-extrabold text-slate-900">Điểm danh tại phòng</span>
          <span className="text-xs font-semibold text-slate-600">
            (HĐ {summary.presentCouncil}/{summary.totalCouncil} • SV {summary.presentStudents + summary.lateStudents}/
            {summary.totalStudents})
          </span>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
            summary.quorumMet ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-900 border border-amber-300'
          }`}
        >
          {summary.quorumMet ? '✓ Đủ Hội đồng' : 'Chờ Hội đồng'}
        </span>
      </button>

      {expanded && (
        <div className="p-2.5 space-y-2.5 border-t border-emerald-100">
          <div
            className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
              summary.quorumMet
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-amber-50 text-amber-900 border border-amber-200'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              {summary.quorumMet ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              )}
              {summary.quorumMet
                ? `Đủ túc số Hội đồng (${summary.presentCouncil}/${summary.totalCouncil}) — Sẵn sàng bảo vệ`
                : `Cần tối thiểu ${summary.quorumRequired}/${summary.totalCouncil} thành viên Hội đồng điểm danh`}
            </span>
          </div>

          {roster.councilAttendees.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-extrabold uppercase tracking-wide text-purple-800">
                Hội đồng / Thẩm định tại phòng
              </div>
              {roster.councilAttendees.map((c) => {
                const st = STATUS_META[c.status] ?? STATUS_META.PENDING
                const timeShort = formatCheckInTime(c.checkedInAt)
                return (
                  <div
                    key={c.userId}
                    className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-slate-100 bg-slate-50/70 px-2 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{c.fullName}</div>
                      <div className="text-xs text-slate-500">
                        {getCouncilRoleLabel(c.councilRole)}
                        {timeShort && <span className="ml-1 text-emerald-700 font-semibold">• {timeShort}</span>}
                      </div>
                    </div>
                    {roster.canMarkAttendance ? (
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { code: 'PRESENT', label: 'Có mặt', active: 'bg-emerald-600 text-white' },
                            { code: 'LATE', label: 'Muộn', active: 'bg-amber-500 text-white' },
                            { code: 'ABSENT', label: 'Vắng', active: 'bg-rose-600 text-white' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.code}
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              void handleMarkSingle(c.userId, c.attendeeType, opt.code)
                            }}
                            className={`rounded px-1.5 py-0.5 text-xs font-bold transition cursor-pointer ${
                              c.status === opt.code
                                ? opt.active
                                : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className={`rounded border px-1.5 py-0.5 text-xs font-bold ${st.badge}`}>
                        {st.label}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {roster.studentAttendees.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wide text-blue-800">
                  Sinh viên báo cáo
                </span>
                {roster.canMarkAttendance && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void handleMarkAllStudentsPresent()
                    }}
                    className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                  >
                    <CheckCheck className="h-3 w-3" />
                    Điểm danh đủ nhóm
                  </button>
                )}
              </div>

              {roster.studentAttendees.map((s) => {
                const st = STATUS_META[s.status] ?? STATUS_META.PENDING
                const timeShort = formatCheckInTime(s.checkedInAt)
                return (
                  <div
                    key={s.userId}
                    className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-slate-100 bg-slate-50/70 px-2 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-bold text-slate-900 truncate">{s.fullName}</span>
                        {s.isLeader && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900">
                            Trưởng nhóm
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {s.studentCode}
                        {timeShort && <span className="ml-1 text-emerald-700 font-semibold">• {timeShort}</span>}
                      </div>
                      {s.note && (
                        <div className="mt-0.5 text-xs font-medium text-rose-700 leading-snug">{s.note}</div>
                      )}
                    </div>

                    {roster.canMarkAttendance ? (
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { code: 'PRESENT', label: 'Có mặt', active: 'bg-emerald-600 text-white' },
                            { code: 'LATE', label: 'Muộn', active: 'bg-amber-500 text-white' },
                            { code: 'ABSENT', label: 'Vắng', active: 'bg-rose-600 text-white' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.code}
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              void handleMarkSingle(s.userId, 'STUDENT', opt.code)
                            }}
                            className={`rounded px-1.5 py-0.5 text-xs font-bold transition cursor-pointer ${
                              s.status === opt.code
                                ? opt.active
                                : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-xs font-bold ${st.badge}`}
                      >
                        {s.status === 'PRESENT' && <CheckCircle2 className="h-2.5 w-2.5" />}
                        {st.label}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
