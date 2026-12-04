import React, { useEffect, useState } from 'react'
import { CheckCircle2, ImagePlus, Settings, Trash2, X } from 'lucide-react'
import { campusMapApi } from '../api/campus-map.api'
import { useCampusMapStore } from '../store/useCampusMapStore'
import { getCampusRolePermissions } from '../utils/role-permissions'

const GLB_ASSET_OPTIONS = [
  { code: '', label: '-- Không gắn GLB (dùng 2D fallback) --' },
  { code: 'GLB_DEFENSE_ROOM_V1', label: 'Phòng Bảo vệ Đồ án (GLB_DEFENSE_ROOM_V1)' },
  { code: 'GLB_CLASSROOM_V1', label: 'Phòng học Chuẩn (GLB_CLASSROOM_V1)' },
  { code: 'GLB_COMPUTER_LAB_V1', label: 'Phòng Lab Máy tính (GLB_COMPUTER_LAB_V1)' },
  { code: 'GLB_EXAM_ROOM_V1', label: 'Phòng Thi & Thực hành (GLB_EXAM_ROOM_V1)' },
  { code: 'GLB_COLLABORATION_V1', label: 'Phòng Thảo luận & Hội thảo (GLB_COLLABORATION_V1)' },
]

export const CampusAdminSpatialPanel: React.FC = () => {
  const [tab, setTab] = useState<'geometry' | 'images'>('geometry')

  const overview = useCampusMapStore((s) => s.overview)
  const adminMode = useCampusMapStore((s) => s.adminMode)
  const detail = useCampusMapStore((s) => s.selectedRoomDetail)
  const setAdminMode = useCampusMapStore((s) => s.setAdminMode)
  const refreshScopeData = useCampusMapStore((s) => s.refreshScopeData)
  const showToast = useCampusMapStore((s) => s.showToast)

  const perms = getCampusRolePermissions(overview?.actorRoles)
  const room = detail?.summary ?? null

  const [roomType, setRoomType] = useState('classroom')
  const [modelAssetCode, setModelAssetCode] = useState('')
  const [posX, setPosX] = useState(0)
  const [posZ, setPosZ] = useState(0)
  const [width, setWidth] = useState(5.4)
  const [depth, setDepth] = useState(5.8)
  const [doorX, setDoorX] = useState(0)
  const [doorZ, setDoorZ] = useState(0)
  const [verificationStatus, setVerificationStatus] = useState('demo')
  const [sourceReference, setSourceReference] = useState('')

  const [imgUrl, setImgUrl] = useState('')
  const [imgCaption, setImgCaption] = useState('')
  const [imgAngle, setImgAngle] = useState('front')
  const [imgIs360, setImgIs360] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!room) return
    setRoomType(room.roomType)
    setModelAssetCode(room.modelAssetCode ?? '')
    setPosX(room.position[0])
    setPosZ(room.position[2])
    setWidth(room.dimensions[0])
    setDepth(room.dimensions[2])
    setDoorX(room.doorOffset[0])
    setDoorZ(room.doorOffset[1])
    setVerificationStatus(room.verificationStatus)
    setSourceReference(room.sourceReference)
    setImgCaption(`Ảnh thực tế phòng ${room.code}`)
  }, [room])

  if (!adminMode || !perms.canAccessAdminStudio) return null

  const handleSaveSpatial = async () => {
    if (!room) return
    setBusy(true)
    try {
      await campusMapApi.adminSaveRoomSpatial(room.code, {
        roomType,
        modelAssetCode,
        posX: Number(posX),
        posZ: Number(posZ),
        width: Number(width),
        depth: Number(depth),
        doorX: Number(doorX),
        doorZ: Number(doorZ),
        verificationStatus,
        sourceReference,
      })
      await refreshScopeData()
      showToast('success', `Đã lưu tọa độ & mô hình 3D cho phòng ${room.code}.`)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể lưu cấu hình 3D.')
    } finally {
      setBusy(false)
    }
  }

  const handleAddImage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!room || !imgUrl.trim()) return
    setBusy(true)
    try {
      await campusMapApi.adminAddRoomImage(room.code, {
        url: imgUrl.trim(),
        caption: imgCaption.trim() || `Ảnh phòng ${room.code}`,
        cameraAngle: imgAngle,
        sourceReference: 'Quản trị CSVC FPT Đà Nẵng',
        verificationStatus: 'verified',
        is360Equirectangular: imgIs360,
      })
      setImgUrl('')
      await refreshScopeData()
      showToast('success', `Đã gắn ảnh mới cho phòng ${room.code}.`)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể lưu ảnh phòng.')
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteImage = async (imageId: number) => {
    if (!room) return
    setBusy(true)
    try {
      await campusMapApi.adminDeleteRoomImage(room.code, imageId)
      await refreshScopeData()
      showToast('info', 'Đã xóa ảnh khỏi hồ sơ phòng.')
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không thể xóa ảnh.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed bottom-4 right-3 z-40 flex h-[72vh] w-[356px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-4 py-3">
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4 text-orange-400" />
          <div>
            <h3 className="text-xs font-extrabold text-white">Quản trị Không gian 3D (Admin)</h3>
            <p className="text-xs text-slate-400">
              {room ? `Đang hiệu chỉnh: ${room.code} (v${room.version})` : 'Chọn 1 phòng trên bản đồ để hiệu chỉnh'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAdminMode(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex border-b border-slate-800 bg-slate-900 px-2 pt-1.5 gap-1 text-xs font-bold">
        {[
          { id: 'geometry' as const, label: 'Tọa độ & Nội thất GLB' },
          { id: 'images' as const, label: `Ảnh phòng (${detail?.images.length ?? 0})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-t-lg px-3 py-1.5 transition cursor-pointer ${
              tab === t.id ? 'bg-slate-800 text-orange-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
        {!room ? (
          <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-slate-400">
            Hãy chọn một tòa nhà → tầng → phòng trên bản đồ 3D/2D để hiệu chỉnh tọa độ, kích thước, cửa ra vào, nội thất
            GLB hoặc ảnh thực tế. Dữ liệu được lưu riêng tại bảng <code className="text-orange-300">campus_room_spatials</code>{' '}
            mà không ảnh hưởng đến bảng nghiệp vụ AI-PMS.
          </div>
        ) : tab === 'geometry' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Loại phòng 3D</label>
                <select
                  value={roomType}
                  onChange={(e) => setRoomType(e.target.value)}
                  className="w-full rounded-lg border border-slate-600 bg-white px-2 py-1.5 font-medium text-slate-900"
                >
                  <option value="defense_room">Phòng Bảo vệ ĐATN</option>
                  <option value="classroom">Phòng học</option>
                  <option value="computer_lab">Phòng Lab Máy tính</option>
                  <option value="exam_room">Phòng Thi & Thực hành</option>
                  <option value="collaboration">Phòng Thảo luận / Hội thảo</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Xác thực hồ sơ</label>
                <select
                  value={verificationStatus}
                  onChange={(e) => setVerificationStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-600 bg-white px-2 py-1.5 font-medium text-slate-900"
                >
                  <option value="verified">Đã xác thực (Hoàn công)</option>
                  <option value="design_reference">Bản vẽ thiết kế</option>
                  <option value="demo">Mô phỏng</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Mô hình nội thất GLB</label>
              <select
                value={modelAssetCode}
                onChange={(e) => setModelAssetCode(e.target.value)}
                className="w-full rounded-lg border border-slate-600 bg-white px-2 py-1.5 font-medium text-slate-900"
              >
                {GLB_ASSET_OPTIONS.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Pos X (m)', val: posX, set: setPosX },
                { label: 'Pos Z (m)', val: posZ, set: setPosZ },
                { label: 'Width (m)', val: width, set: setWidth },
                { label: 'Depth (m)', val: depth, set: setDepth },
                { label: 'Door X (m)', val: doorX, set: setDoorX },
                { label: 'Door Z (m)', val: doorZ, set: setDoorZ },
              ].map((f) => (
                <div key={f.label}>
                  <label className="block text-xs text-slate-400 mb-0.5">{f.label}</label>
                  <input
                    type="number"
                    step="0.2"
                    value={f.val}
                    onChange={(e) => f.set(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Nguồn / Ghi chú hoàn công</label>
              <input
                value={sourceReference}
                onChange={(e) => setSourceReference(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void handleSaveSpatial()
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 py-2 font-bold text-white hover:bg-orange-600 disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busy ? 'Đang lưu...' : 'Lưu tọa độ & nội thất 3D'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                void handleAddImage(e)
              }}
              className="space-y-2.5"
            >
              <input
                required
                value={imgUrl}
                onChange={(e) => setImgUrl(e.target.value)}
                placeholder="URL ảnh phòng (https://... hoặc /assets/...)"
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={imgCaption}
                  onChange={(e) => setImgCaption(e.target.value)}
                  placeholder="Chú thích ảnh"
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs"
                />
                <input
                  value={imgAngle}
                  onChange={(e) => setImgAngle(e.target.value)}
                  placeholder="Góc chụp (front/rear)"
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs"
                />
              </div>
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={imgIs360}
                  onChange={(e) => setImgIs360(e.target.checked)}
                  className="rounded border-slate-600 text-orange-500"
                />
                Ảnh Panorama 360° Equirectangular
              </label>
              <button
                type="submit"
                disabled={busy || !imgUrl.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 py-2 font-bold text-white hover:bg-orange-600 disabled:opacity-40 cursor-pointer"
              >
                <ImagePlus className="h-4 w-4" />
                Thêm ảnh phòng
              </button>
            </form>

            {detail && detail.images.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
                {detail.images.map((img) => (
                  <div
                    key={img.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/80 px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate">{img.caption}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void handleDeleteImage(img.id)
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
                      aria-label="Xóa ảnh"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
