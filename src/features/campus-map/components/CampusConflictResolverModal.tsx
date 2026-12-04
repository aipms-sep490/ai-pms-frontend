import React, { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRightLeft, Ban, CheckCircle2, DoorOpen, X } from 'lucide-react'
import { campusMapApi } from '../api/campus-map.api'
import { useCampusMapStore } from '../store/useCampusMapStore'

export const CampusConflictResolverModal: React.FC = () => {
  const conflict = useCampusMapStore((s) => s.resolvingConflict)
  const setResolvingConflict = useCampusMapStore((s) => s.setResolvingConflict)
  const refreshScopeData = useCampusMapStore((s) => s.refreshScopeData)
  const focusRoomHierarchy = useCampusMapStore((s) => s.focusRoomHierarchy)
  const showToast = useCampusMapStore((s) => s.showToast)

  const [targetSide, setTargetSide] = useState<'B' | 'A'>('B')
  const [actionMode, setActionMode] = useState<'move_room' | 'cancel'>('move_room')
  const [selectedDbRoomId, setSelectedDbRoomId] = useState<number | null>(null)
  const [reasonNote, setReasonNote] = useState('Điều phối xử lý xung đột lịch phòng từ Bản đồ 3D')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (conflict) {
      setTargetSide('B')
      setActionMode('move_room')
      setSelectedDbRoomId(conflict.suggestedFreeRooms[0]?.dbRoomId ?? null)
      setErrorMsg(null)
    }
  }, [conflict])

  if (!conflict) return null

  const targetSession = targetSide === 'A' ? conflict.sessionA : conflict.sessionB

  const handleResolve = async () => {
    setSubmitting(true)
    setErrorMsg(null)
    try {
      if (actionMode === 'move_room' && !selectedDbRoomId) {
        setErrorMsg('Vui lòng chọn một phòng trống để chuyển lịch.')
        setSubmitting(false)
        return
      }

      const res = await campusMapApi.resolveConflict({
        sessionKind: targetSession.sessionKind,
        sessionId: targetSession.sessionId,
        action: actionMode,
        targetDbRoomId: actionMode === 'move_room' ? selectedDbRoomId : null,
        concurrencyToken: targetSession.concurrencyToken,
        reason: reasonNote,
      })

      await refreshScopeData()
      showToast('success', res.message || `Đã xử lý xung đột tại phòng ${conflict.roomCode}.`)
      setResolvingConflict(null)
      await focusRoomHierarchy(conflict.buildingId, conflict.floorId, conflict.roomId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể xử lý xung đột lịch.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-amber-300 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <div>
              <h3 className="text-sm font-extrabold text-amber-950">
                Xử lý Xung đột Phòng {conflict.roomCode} (Tòa {conflict.buildingCode} • Tầng {conflict.floorNumber})
              </h3>
              <p className="text-xs text-amber-800">Ngày {conflict.date} — Hai lịch bị trùng khung giờ</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setResolvingConflict(null)}
            className="rounded-lg p-1.5 text-amber-700 hover:bg-amber-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[76vh] overflow-y-auto p-5 space-y-4 text-xs">
          <div>
            <p className="mb-1.5 font-bold text-slate-700">Bước 1: Chọn lịch cần điều chỉnh</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  { side: 'A', item: conflict.sessionA, tag: 'Lịch A' },
                  { side: 'B', item: conflict.sessionB, tag: 'Lịch B (Khuyến nghị chuyển)' },
                ] as const
              ).map(({ side, item, tag }) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setTargetSide(side)}
                  className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                    targetSide === side
                      ? 'border-orange-500 bg-orange-50/70 ring-1 ring-orange-400'
                      : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span className={targetSide === side ? 'text-orange-700' : 'text-slate-500'}>{tag}</span>
                    <span className="text-slate-800">
                      {item.startTime} – {item.endTime}
                    </span>
                  </div>
                  <p className="mt-1 font-bold text-slate-900 line-clamp-2">{item.title}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 font-bold text-slate-700">Bước 2: Chọn phương án xử lý</p>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActionMode('move_room')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 font-bold transition cursor-pointer ${
                  actionMode === 'move_room' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <DoorOpen className="h-3.5 w-3.5" /> Chuyển sang phòng trống
              </button>
              <button
                type="button"
                onClick={() => setActionMode('cancel')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 font-bold transition cursor-pointer ${
                  actionMode === 'cancel' ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Ban className="h-3.5 w-3.5" /> Hủy lịch trùng
              </button>
            </div>
          </div>

          {actionMode === 'move_room' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600">
                Các phòng trống cùng khung giờ ({targetSession.startTime}–{targetSession.endTime}):
              </div>
              {conflict.suggestedFreeRooms.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  Hiện không còn phòng trống trong danh mục AI-PMS cùng khung giờ này. Bạn có thể hủy lịch trùng hoặc đổi
                  khung giờ trên Room Planner.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {conflict.suggestedFreeRooms.map((r) => (
                    <button
                      key={r.dbRoomId}
                      type="button"
                      onClick={() => setSelectedDbRoomId(r.dbRoomId)}
                      className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        selectedDbRoomId === r.dbRoomId
                          ? 'border-emerald-500 bg-emerald-50 ring-1 ring-emerald-400'
                          : 'border-slate-200 bg-white hover:border-emerald-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-slate-900">{r.code}</span>
                        <span className="rounded bg-emerald-100 px-1.5 py-0.2 text-xs font-bold text-emerald-800">
                          Trống
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600 truncate">{r.name}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        Tòa {r.buildingCode} T{r.floorNumber} • {r.capacity} chỗ
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {actionMode === 'cancel' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900">
              Lịch <strong>&ldquo;{targetSession.title}&rdquo;</strong> sẽ được chuyển sang trạng thái{' '}
              <strong>Đã hủy</strong> (hoặc gỡ phòng trực tiếp) để giải phóng khung giờ tại phòng {conflict.roomCode}.
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">Ghi chú Audit Log</label>
            <input
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-orange-500 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs font-semibold text-rose-800">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setResolvingConflict(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                void handleResolve()
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 font-extrabold text-white shadow hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
            >
              {actionMode === 'move_room' ? (
                <ArrowRightLeft className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {submitting ? 'Đang xử lý...' : 'Xác nhận xử lý'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
