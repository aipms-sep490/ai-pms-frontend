import { useId, useState } from 'react'
import { HttpError } from '../../services/http/http-client'
import { hasMappedHttpErrorCode, humanizeHttpError } from '../../services/http/humanize-http-error'
import { createRoom, deactivateRoom, getRooms, updateRoom } from './defense-api'
import type { RoomDto, SaveRoomRequest } from './defense-api'

type Draft = {
  code: string
  building: string
  floor: string
  capacity: string
  status: string
  roomClusterType: string
  equipmentTags: string[]
}
const EQUIPMENT_PRESETS = ['Máy chiếu', 'HDMI', 'Loa/Mic', 'Wi-Fi ổn định', 'Màn hình phụ'] as const
const blank: Draft = { code: '', building: '', floor: '2', capacity: '30', status: 'ACTIVE', roomClusterType: '', equipmentTags: [] }
const statusLabel: Record<string, string> = { ACTIVE: 'Hoạt động', MAINTENANCE: 'Bảo trì', INACTIVE: 'Ngừng dùng' }
const clusterLabel: Record<string, string> = { IT: 'Cụm IT', MKT: 'Cụm MKT', INTERDISCIPLINARY: 'Liên ngành', GENERAL: 'Chung' }

function parseEquipmentTags(raw?: string | null): string[] {
  if (!raw?.trim()) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map(x => x.trim())
      : []
  } catch {
    return []
  }
}

function normalizeEquipmentTags(tags?: string[] | null, rawJson?: string | null): string[] {
  const source = Array.isArray(tags) ? tags : parseEquipmentTags(rawJson)
  const unique: string[] = []
  const seen = new Set<string>()
  for (const item of source) {
    const clean = item.trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(clean)
  }
  return unique
}

function serializeEquipmentTags(tags: string[]): string | null {
  const normalized = normalizeEquipmentTags(tags)
  return normalized.length > 0 ? JSON.stringify(normalized) : null
}

function sameEquipmentTags(a: RoomDto, b: RoomDto): boolean {
  const left = normalizeEquipmentTags(a.equipmentTags, a.equipmentTagsJson)
  const right = normalizeEquipmentTags(b.equipmentTags, b.equipmentTagsJson)
  return left.length === right.length && left.every((tag, idx) => tag === right[idx])
}

const fromRoom = (room: RoomDto): Draft => ({
  code: room.code,
  building: room.building,
  floor: String(room.floor),
  capacity: String(room.capacity),
  status: room.status,
  roomClusterType: room.roomClusterType ?? '',
  equipmentTags: normalizeEquipmentTags(room.equipmentTags, room.equipmentTagsJson),
})

function errorText(reason: unknown): string {
  if (reason instanceof HttpError) {
    const code = reason.problem?.code ?? reason.problem?.errorCode
    if (hasMappedHttpErrorCode(code)) return humanizeHttpError(reason)
    if (reason.status === 403) return 'Bạn không có quyền quản lý danh mục phòng.'
    if (reason.status === 409) return 'Phòng hoặc lịch đã thay đổi. Tải lại danh mục trước khi sửa.'
    if (reason.status === 400 || reason.status === 422) return 'Kiểm tra mã, tòa nhà, tầng, sức chứa và trạng thái phòng.'
  }
  return 'Chưa lưu được phòng. Hãy kiểm tra kết nối và thử lại.'
}

export function RoomCatalogPanel({ rooms, onChanged }: { rooms: RoomDto[]; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<RoomDto | null>(null)
  const [draft, setDraft] = useState<Draft>(blank)
  const [customTagInput, setCustomTagInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const customTagInputId = useId()

  const choose = (room: RoomDto | null) => {
    setEditing(room); setDraft(room ? fromRoom(room) : blank); setCustomTagInput('')
    setError(''); setSuccess(''); setUncertain(false); setConfirmId(null)
  }

  const toggleEquipmentTag = (tag: string) => {
    setDraft(current => {
      const exists = current.equipmentTags.some(item => item.toLowerCase() === tag.toLowerCase())
      return {
        ...current,
        equipmentTags: exists
          ? current.equipmentTags.filter(item => item.toLowerCase() !== tag.toLowerCase())
          : [...current.equipmentTags, tag],
      }
    })
  }

  const addCustomEquipmentTag = () => {
    const clean = customTagInput.trim()
    if (!clean) return
    setDraft(current => ({
      ...current,
      equipmentTags: normalizeEquipmentTags([...current.equipmentTags, clean]),
    }))
    setCustomTagInput('')
  }

  const removeEquipmentTag = (tag: string) => {
    setDraft(current => ({
      ...current,
      equipmentTags: current.equipmentTags.filter(item => item !== tag),
    }))
  }

  const valid = draft.code.trim().length > 0 && draft.code.trim().length <= 50
    && draft.building.trim().length > 0 && draft.building.trim().length <= 50
    && Number.isInteger(Number(draft.floor)) && Number(draft.floor) >= 0 && Number(draft.floor) <= 100
    && Number.isInteger(Number(draft.capacity)) && Number(draft.capacity) >= 1 && Number(draft.capacity) <= 10000
  const save = async () => {
    if (!valid || uncertain) return
    setBusy(true); setError(''); setSuccess('')
    let sent = false
    try {
      const normalizedTags = normalizeEquipmentTags(draft.equipmentTags)
      const input: SaveRoomRequest = {
        code: draft.code.trim(),
        building: draft.building.trim(),
        floor: Number(draft.floor),
        capacity: Number(draft.capacity),
        status: draft.status,
        concurrencyToken: editing?.concurrencyToken,
        roomClusterType: draft.roomClusterType || null,
        equipmentTags: normalizedTags,
        equipmentTagsJson: serializeEquipmentTags(normalizedTags),
      }
      const result = editing ? await updateRoom(editing.id, input) : await createRoom(input)
      sent = true
      const persisted = (await getRooms()).find(room => room.id === result.id)
      if (!persisted || persisted.code !== result.code || persisted.building !== result.building
        || persisted.floor !== result.floor || persisted.capacity !== result.capacity
        || persisted.status !== result.status
        || (persisted.roomClusterType ?? null) !== (result.roomClusterType ?? null)
        || !sameEquipmentTags(persisted, result)) throw new Error('Room readback mismatch')
      choose(null); onChanged(); setSuccess(`Đã xác minh phòng ${persisted.code} trong danh mục.`)
    } catch (reason) {
      if (sent) { setUncertain(true); setError('Đã gửi thay đổi nhưng chưa xác minh được danh mục. Tải lại trước khi thao tác tiếp.') }
      else setError(errorText(reason))
    } finally { setBusy(false) }
  }
  const deactivate = async (room: RoomDto) => {
    setBusy(true); setError(''); setSuccess('')
    let sent = false
    try {
      await deactivateRoom(room.id, room.concurrencyToken)
      sent = true
      const persisted = (await getRooms()).find(row => row.id === room.id)
      if (!persisted || persisted.status !== 'INACTIVE') throw new Error('Room readback mismatch')
      setConfirmId(null); onChanged(); setSuccess(`Đã xác minh phòng ${room.code} ngừng dùng.`)
    } catch (reason) {
      if (sent) { setUncertain(true); setError('Đã gửi lệnh ngừng dùng nhưng chưa xác minh được. Tải lại danh mục.') }
      else setError(errorText(reason))
    } finally { setBusy(false) }
  }

  return <section aria-label="Quản lý danh mục phòng" className="rounded-2xl border border-hairline bg-card p-4 shadow-xs">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">Danh mục phòng</h2>
      <button type="button" onClick={() => setOpen(value => !value)} className="min-h-11 rounded-lg border border-hairline px-3 text-sm font-semibold text-primary">
        {open ? 'Thu gọn' : 'Quản lý phòng'}
      </button>
    </div>
    <p className="mt-1 text-sm text-ink-muted">Các phòng ở trạng thái Hoạt động được dùng cho xếp phòng bảo vệ tùy chọn (không chặn quy trình chấm điểm và công bố kết quả).</p>
    {success && <p role="status" className="mt-3 text-sm text-status-success-text">{success}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-status-error-text">{error}</p>}
    {uncertain && <button type="button" onClick={() => { onChanged(); setUncertain(false); setConfirmId(null); choose(null) }} className="mt-2 min-h-11 font-semibold text-primary underline">Tải lại danh mục</button>}
    {open && <div className="mt-4 space-y-4">
      <div className="max-h-56 overflow-auto rounded-xl border border-hairline">
        {rooms.length === 0 ? <p className="p-3 text-sm text-ink-muted">Chưa có phòng.</p> : rooms.map(room => {
          const tags = normalizeEquipmentTags(room.equipmentTags, room.equipmentTagsJson)
          return <div key={room.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline p-3 text-sm last:border-b-0">
            <span className="flex flex-wrap items-center gap-1.5">
              <span><strong>{room.code}</strong> · {room.building} · tầng {room.floor} · {room.capacity} chỗ · {statusLabel[room.status] ?? room.status}</span>
              {room.roomClusterType && (
                <span className="rounded-full border border-primary/25 bg-primary-subtle px-2 py-0.5 text-xs font-semibold text-primary">
                  {clusterLabel[room.roomClusterType] ?? room.roomClusterType}
                </span>
              )}
              {tags.map(tag => (
                <span key={tag} className="rounded-full border border-hairline bg-canvas px-2 py-0.5 text-xs text-ink-soft">
                  {tag}
                </span>
              ))}
            </span>
            <span className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || uncertain} onClick={() => choose(room)} className="min-h-11 font-semibold text-primary underline">Sửa</button>
              {room.status !== 'INACTIVE' && (confirmId === room.id
                ? <><button type="button" disabled={busy || uncertain} onClick={() => void deactivate(room)} className="min-h-11 font-semibold text-status-error-text underline">Xác nhận ngừng dùng</button>
                  <button type="button" onClick={() => setConfirmId(null)} className="min-h-11 underline">Hủy</button></>
                : <button type="button" disabled={busy || uncertain} onClick={() => setConfirmId(room.id)} className="min-h-11 font-semibold text-status-error-text underline">Ngừng dùng</button>)}
            </span>
          </div>
        })}
      </div>
      <div className="rounded-xl border border-hairline bg-canvas p-3">
        <div className="flex items-center justify-between"><h3 className="font-semibold">{editing ? `Sửa phòng ${editing.code}` : 'Tạo phòng'}</h3>
          {editing && <button type="button" onClick={() => choose(null)} className="min-h-11 text-sm font-semibold text-primary underline">Tạo phòng mới</button>}</div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {([['code', 'Mã phòng'], ['building', 'Tòa nhà'], ['floor', 'Tầng'], ['capacity', 'Sức chứa']] as const).map(([key, label]) =>
            <label key={key} className="text-sm font-semibold">{label}
              <input type={key === 'floor' || key === 'capacity' ? 'number' : 'text'} value={draft[key]} disabled={busy || uncertain}
                onChange={event => setDraft(current => ({ ...current, [key]: event.target.value }))}
                className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink" />
            </label>)}
          <label className="text-sm font-semibold">Trạng thái
            <select value={draft.status} disabled={busy || uncertain} onChange={event => setDraft(current => ({ ...current, status: event.target.value }))}
              className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink">
              <option value="ACTIVE">Hoạt động</option><option value="MAINTENANCE">Bảo trì</option><option value="INACTIVE">Ngừng dùng</option>
            </select>
          </label>
          <label className="text-sm font-semibold sm:col-span-2">Cụm chuyên môn phòng (V4)
            <select value={draft.roomClusterType} disabled={busy || uncertain} onChange={event => setDraft(current => ({ ...current, roomClusterType: event.target.value }))}
              className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 font-normal text-ink">
              <option value="">— Không giới hạn cụm —</option>
              <option value="GENERAL">Chung (GENERAL)</option>
              <option value="IT">Cụm IT (Lab / Demo kỹ thuật)</option>
              <option value="MKT">Cụm MKT (Trình chiếu / Truyền thông)</option>
              <option value="INTERDISCIPLINARY">Liên ngành IT–MKT</option>
            </select>
          </label>
          <div className="space-y-2 text-sm font-semibold sm:col-span-3">
            <span className="block">Thiết bị phòng</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn nhanh thiết bị phòng">
              {EQUIPMENT_PRESETS.map(preset => {
                const selected = draft.equipmentTags.some(tag => tag.toLowerCase() === preset.toLowerCase())
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    disabled={busy || uncertain}
                    onClick={() => toggleEquipmentTag(preset)}
                    className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-50 ${
                      selected
                        ? 'border-primary bg-primary-subtle text-primary'
                        : 'border-hairline bg-card text-ink-soft hover:border-primary'
                    }`}
                  >
                    {selected ? `✓ ${preset}` : `+ ${preset}`}
                  </button>
                )
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={customTagInputId} className="sr-only">Thêm thiết bị tùy chỉnh</label>
              <input
                id={customTagInputId}
                type="text"
                value={customTagInput}
                disabled={busy || uncertain}
                placeholder="Thêm thiết bị khác (VD: Bảng trắng, Camera)…"
                onChange={event => setCustomTagInput(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    addCustomEquipmentTag()
                  }
                }}
                className="min-h-11 flex-1 rounded-lg border border-hairline bg-card px-3 font-normal text-ink"
              />
              <button
                type="button"
                disabled={busy || uncertain || !customTagInput.trim()}
                onClick={addCustomEquipmentTag}
                className="min-h-11 rounded-lg border border-hairline bg-card px-3 text-xs font-semibold text-primary hover:border-primary disabled:opacity-50"
              >
                Thêm thiết bị
              </button>
            </div>
            {draft.equipmentTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5" aria-label="Thiết bị đã chọn">
                {draft.equipmentTags.map(tag => (
                  <span key={tag} className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary-subtle px-2.5 py-1 text-xs font-medium text-primary">
                    <span>{tag}</span>
                    <button
                      type="button"
                      disabled={busy || uncertain}
                      aria-label={`Xóa thiết bị ${tag}`}
                      onClick={() => removeEquipmentTag(tag)}
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold text-primary hover:bg-card"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        <button type="button" onClick={() => void save()} disabled={busy || uncertain || !valid}
          className="mt-3 min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">{editing ? 'Lưu phòng' : 'Tạo phòng'}</button>
      </div>
    </div>}
  </section>
}
