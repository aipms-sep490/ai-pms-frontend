import React, { useEffect, useState } from 'react'
import {
  Accessibility,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUp,
  ArrowUpCircle,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  ExternalLink,
  Flag,
  Footprints,
  LocateFixed,
  MapPin,
  Navigation,
  Play,
  QrCode,
  Search,
  Umbrella,
  Waypoints,
  X,
  Zap,
} from 'lucide-react'
import { campusMapApi } from '../api/campus-map.api'
import { useCampusMapStore } from '../store/useCampusMapStore'
import type { CampusSearchRoomHitDto, RouteProfile } from '../types/campus-map.types'
import { FPT_DANANG_GEO_CENTER, formatDistanceVi, projectGpsToCampus3D } from '../utils/campus-geo'
import { getCampusRolePermissions } from '../utils/role-permissions'
import { QrScannerModal } from './QrScannerModal'

const QUICK_START_PILLS = [
  { id: 'nav-gate-main', label: '🚪 Cổng chính', short: 'Cổng chính' },
  { id: 'nav-alpha-entry', label: '🏢 Sảnh Alpha', short: 'Sảnh Alpha' },
  { id: 'nav-gamma-entry', label: '🏢 Sảnh Gamma', short: 'Sảnh Gamma' },
  { id: 'nav-alpha-f3-bridge', label: '🌉 Cầu nối cam', short: 'Cầu nối cam T3' },
]

const ROUTE_PROFILES: Array<{
  id: RouteProfile
  label: string
  icon: React.ComponentType<{ className?: string }>
  hint: string
}> = [
  { id: 'fastest', label: 'Nhanh nhất', icon: Zap, hint: 'Tối ưu thời gian di chuyển thực tế' },
  { id: 'accessible', label: 'Thang máy', icon: Accessibility, hint: 'Không leo cầu thang bộ' },
  { id: 'covered', label: 'Mái che', icon: Umbrella, hint: 'Ưu tiên Cầu nối cam tránh nắng/mưa' },
]

function ManeuverIcon({ maneuver, isStart }: { maneuver?: string; isStart: boolean }) {
  if (isStart || maneuver === 'START') return <LocateFixed className="h-3.5 w-3.5" />
  switch (maneuver) {
    case 'LEFT':
      return <CornerUpLeft className="h-3.5 w-3.5" />
    case 'RIGHT':
      return <CornerUpRight className="h-3.5 w-3.5" />
    case 'ELEVATOR_UP':
      return <ArrowUpCircle className="h-3.5 w-3.5" />
    case 'ELEVATOR_DOWN':
      return <ArrowDownCircle className="h-3.5 w-3.5" />
    case 'STAIRS_UP':
    case 'STAIRS_DOWN':
      return <Footprints className="h-3.5 w-3.5" />
    case 'SKYBRIDGE':
      return <Waypoints className="h-3.5 w-3.5" />
    case 'ARRIVE':
      return <Flag className="h-3.5 w-3.5" />
    default:
      return <ArrowUp className="h-3.5 w-3.5" />
  }
}

export const CampusNavigationPanel: React.FC = () => {
  const [qrModalOpen, setQrModalOpen] = useState(false)
  const [gpsStatus, setGpsStatus] = useState<
    | { state: 'idle' }
    | { state: 'locating' }
    | { state: 'inside'; label: string; accuracyM?: number }
    | { state: 'outside'; distanceM: number }
    | { state: 'error'; message: string }
  >({ state: 'idle' })

  const [roomSearchQuery, setRoomSearchQuery] = useState('')
  const [roomSuggestions, setRoomSuggestions] = useState<CampusSearchRoomHitDto[]>([])

  const overview = useCampusMapStore((s) => s.overview)
  const navigationOpen = useCampusMapStore((s) => s.navigationOpen)
  const navStartNodeId = useCampusMapStore((s) => s.navStartNodeId)
  const navStartRoomId = useCampusMapStore((s) => s.navStartRoomId)
  const navStartQrCode = useCampusMapStore((s) => s.navStartQrCode)
  const navStartLabel = useCampusMapStore((s) => s.navStartLabel)
  const navStartPoints = useCampusMapStore((s) => s.navStartPoints)
  const navRouteProfile = useCampusMapStore((s) => s.navRouteProfile)
  const navigationRoute = useCampusMapStore((s) => s.navigationRoute)
  const selectedRoomDetail = useCampusMapStore((s) => s.selectedRoomDetail)
  const liveUserPosition = useCampusMapStore((s) => s.liveUserPosition)
  const walkthroughActive = useCampusMapStore((s) => s.walkthroughActive)
  const walkthroughStepIndex = useCampusMapStore((s) => s.walkthroughStepIndex)

  const setNavigationOpen = useCampusMapStore((s) => s.setNavigationOpen)
  const setNavConfig = useCampusMapStore((s) => s.setNavConfig)
  const setLiveUserPosition = useCampusMapStore((s) => s.setLiveUserPosition)
  const computeNavigationToRoom = useCampusMapStore((s) => s.computeNavigationToRoom)
  const navigateToMyRoom = useCampusMapStore((s) => s.navigateToMyRoom)
  const clearNavigationRoute = useCampusMapStore((s) => s.clearNavigationRoute)
  const startWalkthrough = useCampusMapStore((s) => s.startWalkthrough)
  const goToWalkthroughStep = useCampusMapStore((s) => s.goToWalkthroughStep)
  const setViewMode = useCampusMapStore((s) => s.setViewMode)
  const showToast = useCampusMapStore((s) => s.showToast)

  const perms = getCampusRolePermissions(overview?.actorRoles)
  const targetRoomId = selectedRoomDetail?.summary.id

  useEffect(() => {
    if (navigationOpen && targetRoomId) {
      void computeNavigationToRoom(targetRoomId, navStartQrCode ?? undefined)
    }
  }, [
    navigationOpen,
    targetRoomId,
    navStartNodeId,
    navStartRoomId,
    navStartQrCode,
    navRouteProfile,
    liveUserPosition?.x,
    liveUserPosition?.z,
    computeNavigationToRoom,
  ])

  useEffect(() => {
    const q = roomSearchQuery.trim()
    if (q.length < 2) {
      setRoomSuggestions([])
      return
    }
    const timer = setTimeout(() => {
      campusMapApi
        .searchRooms({ q })
        .then((hits) => setRoomSuggestions(hits.slice(0, 5)))
        .catch(() => setRoomSuggestions([]))
    }, 200)
    return () => clearTimeout(timer)
  }, [roomSearchQuery])

  if (!navigationOpen || walkthroughActive) return null

  const handleLocateGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus({ state: 'error', message: 'Trình duyệt không hỗ trợ GPS. Hãy chọn vị trí hoặc giả lập bên dưới.' })
      return
    }
    setGpsStatus({ state: 'locating' })
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy, heading } = pos.coords
        const proj = projectGpsToCampus3D(latitude, longitude)
        if (proj.insideCampus) {
          setGpsStatus({ state: 'inside', label: proj.nearestAnchorLabel, accuracyM: Math.round(accuracy) })
          setNavConfig({
            navStartNodeId: proj.nearestAnchorId,
            navStartRoomId: null,
            navStartQrCode: null,
            navStartLabel: `GPS gần ${proj.nearestAnchorLabel}`,
          })
          setLiveUserPosition({
            x: proj.x,
            y: 0.2,
            z: proj.z,
            floorId: null,
            buildingId: null,
            headingDeg: typeof heading === 'number' && !Number.isNaN(heading) ? heading : null,
            accuracyM: Math.round(accuracy),
            source: 'gps',
            label: proj.nearestAnchorLabel,
          })
          showToast('success', `Đã định vị GPS trong khuôn viên FPT — gần ${proj.nearestAnchorLabel}`)
        } else {
          setGpsStatus({ state: 'outside', distanceM: proj.distanceToCampusM })
          setLiveUserPosition(null)
          setNavConfig({
            navStartNodeId: 'nav-gate-main',
            navStartRoomId: null,
            navStartQrCode: null,
            navStartLabel: 'Cổng chính',
          })
        }
      },
      () => {
        setGpsStatus({
          state: 'error',
          message: 'Chưa cấp quyền định vị GPS hoặc tín hiệu yếu. Bạn có thể chọn nhanh vị trí hoặc giả lập ở Sân FPT.',
        })
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 10000 },
    )
  }

  const handleSimulateCampusGps = () => {
    setGpsStatus({ state: 'inside', label: 'Quảng trường chữ FPT University (Mô phỏng GPS)', accuracyM: 4 })
    setNavConfig({
      navStartNodeId: 'nav-plaza-center',
      navStartRoomId: null,
      navStartQrCode: null,
      navStartLabel: 'Quảng trường FPT (GPS)',
    })
    setLiveUserPosition({
      x: 4,
      y: 0.2,
      z: 24,
      floorId: null,
      buildingId: null,
      headingDeg: 35,
      accuracyM: 4,
      source: 'simulated',
      label: 'Quảng trường chữ FPT University',
    })
    showToast('success', 'Đã đặt chấm xanh định vị tại Quảng trường FPT Đà Nẵng.')
  }

  const handleQrDetected = (code: string) => {
    const matched = navStartPoints.find((p) => p.qrCode?.toLowerCase() === code.toLowerCase())
    setGpsStatus({ state: 'idle' })
    setNavConfig({
      navStartQrCode: code,
      navStartRoomId: null,
      navStartLabel: matched ? matched.label : `Mã QR ${code}`,
    })
    if (matched?.position) {
      setLiveUserPosition({
        x: matched.position[0],
        y: matched.position[1],
        z: matched.position[2],
        floorId: matched.floorId,
        buildingId: matched.buildingId,
        headingDeg: null,
        source: 'qr',
        label: matched.label,
      })
    } else {
      setLiveUserPosition(null)
    }
    showToast('success', `Đã khóa vị trí theo QR: ${matched?.label ?? code}`)
  }

  const handleSelectQuickPill = (pill: (typeof QUICK_START_PILLS)[number]) => {
    setGpsStatus({ state: 'idle' })
    setRoomSearchQuery('')
    setRoomSuggestions([])
    setLiveUserPosition(null)
    setNavConfig({
      navStartNodeId: pill.id,
      navStartRoomId: null,
      navStartQrCode: null,
      navStartLabel: pill.short,
    })
  }

  const handleSelectStartRoom = (rm: CampusSearchRoomHitDto) => {
    setGpsStatus({ state: 'idle' })
    setRoomSearchQuery('')
    setRoomSuggestions([])
    const doorPt = navStartPoints.find((p) => p.roomId === rm.id || p.roomCode === rm.code)
    setNavConfig({
      navStartRoomId: rm.id,
      navStartQrCode: null,
      navStartLabel: `Phòng ${rm.code} (${rm.buildingCode} T${rm.floorNumber})`,
    })
    if (doorPt?.position) {
      setLiveUserPosition({
        x: doorPt.position[0],
        y: doorPt.position[1],
        z: doorPt.position[2],
        floorId: rm.floorId,
        buildingId: rm.buildingId,
        headingDeg: null,
        source: 'room',
        label: `Cửa phòng ${rm.code}`,
      })
    }
    showToast('success', `Đặt điểm xuất phát từ phòng ${rm.code}`)
  }

  const formatDuration = (sec?: number, mins?: number) => {
    if (typeof sec === 'number' && sec > 0) {
      if (sec < 60) return `~${sec} giây`
      const m = Math.floor(sec / 60)
      const s = sec % 60
      return s >= 10 ? `${m} phút ${s} giây` : `khoảng ${m} phút`
    }
    return `khoảng ${mins ?? 1} phút`
  }

  const activeStartDisplay = navigationRoute?.startNodeLabel ?? navStartLabel ?? 'Cổng chính'

  return (
    <>
      <div className="absolute left-3 top-3 z-30 w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white/97 shadow-2xl backdrop-blur">
        <div className="flex items-center justify-between border-b border-slate-200 bg-sky-50/80 px-3.5 py-2.5 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <Navigation className="h-4 w-4 text-sky-600" />
            <h3 className="text-xs font-extrabold text-slate-900">Định vị & Chỉ đường 3D</h3>
          </div>
          <button
            type="button"
            onClick={() => setNavigationOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 cursor-pointer"
            aria-label="Đóng chỉ đường"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[72vh] overflow-y-auto p-3.5 space-y-3 text-xs">
          {/* 1. Start Position */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">1. Vị trí xuất phát của bạn:</span>
              {liveUserPosition && (
                <button
                  type="button"
                  onClick={() => {
                    setLiveUserPosition(null)
                    setGpsStatus({ state: 'idle' })
                  }}
                  className="text-xs font-bold text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  Tắt chấm xanh
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleLocateGps}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  liveUserPosition?.source === 'gps' || liveUserPosition?.source === 'simulated'
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                    : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                }`}
              >
                <LocateFixed className="h-3.5 w-3.5" />
                {gpsStatus.state === 'locating' ? 'Đang tìm...' : 'Định vị GPS'}
              </button>
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  navStartQrCode
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                Quét QR tầng
              </button>
            </div>

            {gpsStatus.state === 'inside' && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs text-blue-900">
                ● Đã định vị tại <strong>{gpsStatus.label}</strong>
                {gpsStatus.accuracyM ? ` (±${gpsStatus.accuracyM}m)` : ''}
              </div>
            )}
            {gpsStatus.state === 'outside' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 space-y-1.5">
                <p>
                  Bạn đang ở ngoài khuôn viên FPT Đà Nẵng (cách <strong>{formatDistanceVi(gpsStatus.distanceM)}</strong>
                  ). Bản đồ 3D mặc định xuất phát từ <strong>Cổng chính</strong>.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <a
                    href={FPT_DANANG_GEO_CENTER.googleMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2 py-0.5 text-xs font-bold text-white hover:bg-amber-700"
                  >
                    <ExternalLink className="h-3 w-3" /> Google Maps tới trường
                  </a>
                  <button
                    type="button"
                    onClick={handleSimulateCampusGps}
                    className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    Giả lập đang ở Sân FPT
                  </button>
                </div>
              </div>
            )}
            {gpsStatus.state === 'error' && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700 space-y-1.5">
                <p>{gpsStatus.message}</p>
                <button
                  type="button"
                  onClick={handleSimulateCampusGps}
                  className="rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
                >
                  📍 Giả lập đang ở Sân FPT để xem thử
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_START_PILLS.map((pill) => {
                const active = !navStartRoomId && !navStartQrCode && !liveUserPosition && navStartNodeId === pill.id
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => handleSelectQuickPill(pill)}
                    className={`rounded-xl border px-2 py-1.5 text-left text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-300 hover:bg-white'
                    }`}
                  >
                    {pill.label}
                  </button>
                )
              })}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={roomSearchQuery}
                onChange={(e) => setRoomSearchQuery(e.target.value)}
                placeholder="Hoặc gõ phòng đang đứng gần (VD: AL-204, GM-101)..."
                aria-label="Chọn phòng xuất phát"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs focus:border-sky-500 focus:bg-white focus:outline-none"
              />
              {roomSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                  {roomSuggestions.map((rm) => (
                    <button
                      key={rm.id}
                      type="button"
                      onClick={() => handleSelectStartRoom(rm)}
                      className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs hover:bg-sky-50 border-b border-slate-100 last:border-0 cursor-pointer"
                    >
                      <span className="font-extrabold text-slate-900">{rm.code}</span>
                      <span className="text-xs text-slate-500 truncate ml-2">
                        {rm.buildingCode} T{rm.floorNumber}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 2. Target Room */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">2. Phòng cần đến:</span>
              {perms.hasPersonalRooms && (
                <button
                  type="button"
                  onClick={() => {
                    void navigateToMyRoom()
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-xs font-bold text-orange-700 hover:bg-orange-100 cursor-pointer"
                >
                  <Crosshair className="h-3 w-3" />
                  Phòng của tôi
                </button>
              )}
            </div>

            {selectedRoomDetail ? (
              <div className="flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50/70 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="h-4 w-4 text-orange-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      Phòng {selectedRoomDetail.summary.code}
                    </div>
                    <div className="text-xs text-slate-600">
                      Tòa {selectedRoomDetail.summary.buildingCode} • Tầng {selectedRoomDetail.summary.floorNumber}
                    </div>
                  </div>
                </div>
                {navigationRoute && (
                  <button
                    type="button"
                    onClick={clearNavigationRoute}
                    className="text-xs font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    Xóa tuyến
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-center text-xs text-slate-600 space-y-2">
                <p>Hãy chọn 1 phòng trên bản đồ (hoặc tìm mã phòng ở ô tìm kiếm phía trên).</p>
                {perms.hasPersonalRooms && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigateToMyRoom()
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-extrabold text-white shadow hover:bg-orange-600 cursor-pointer"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Chỉ đường đến phòng của tôi ngay
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 3. Route Profiles */}
          <div className="space-y-1">
            <span className="text-xs font-extrabold text-slate-800">3. Chọn tuyến đường tối ưu:</span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {ROUTE_PROFILES.map((prof) => {
                const Icon = prof.icon
                const active = navRouteProfile === prof.id
                return (
                  <button
                    key={prof.id}
                    type="button"
                    title={prof.hint}
                    onClick={() => setNavConfig({ navRouteProfile: prof.id })}
                    className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-xs font-extrabold transition cursor-pointer ${
                      active ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{prof.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 4. Route Steps & Guided 3D Walkthrough */}
          {navigationRoute && (
            <div className="border-t border-slate-200 pt-2.5 space-y-2.5">
              {!navigationRoute.found ? (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
                  <span>{navigationRoute.reason ?? 'Không tìm thấy tuyến đường.'}</span>
                </div>
              ) : (
                <>
                  <div className="rounded-xl bg-sky-50 border border-sky-200 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold text-sky-950">
                        <Footprints className="h-3.5 w-3.5 text-sky-600" />
                        {navigationRoute.totalDistanceM} m •{' '}
                        {formatDuration(navigationRoute.estimatedSeconds, navigationRoute.estimatedMinutes)}
                      </span>
                      <div className="flex gap-1">
                        {navigationRoute.usedElevator && (
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-xs font-bold text-blue-800">
                            Thang máy
                          </span>
                        )}
                        {navigationRoute.usedSkybridge && (
                          <span className="rounded bg-orange-100 px-1.5 py-0.5 text-xs font-bold text-orange-800">
                            Cầu nối cam
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-xs text-sky-800 leading-snug">
                      Từ <strong>{activeStartDisplay}</strong> → <strong>{selectedRoomDetail?.summary.code}</strong>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        void startWalkthrough(0)
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-sky-700 transition cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Xem mô phỏng đường đi 3D
                    </button>
                  </div>

                  {navigationRoute.alternatives.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-slate-500">Tuyến thay thế khác:</div>
                      {navigationRoute.alternatives.slice(0, 2).map((alt) => (
                        <button
                          key={alt.profile}
                          type="button"
                          onClick={() => setNavConfig({ navRouteProfile: alt.profile })}
                          className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs hover:border-sky-400 hover:bg-sky-50/40 transition cursor-pointer"
                        >
                          <span className="font-bold text-slate-800">{alt.badge}</span>
                          <span className="font-semibold text-slate-600">
                            {alt.totalDistanceM} m • {formatDuration(alt.estimatedSeconds, alt.estimatedMinutes)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <ol className="space-y-1">
                    {navigationRoute.steps.map((step, idx) => {
                      const isActive = walkthroughActive && walkthroughStepIndex === idx
                      const isFirst = idx === 0
                      const isLast = idx === navigationRoute.steps.length - 1
                      return (
                        <li key={`${step.nodeId}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => {
                              void goToWalkthroughStep(idx)
                            }}
                            className={`flex w-full items-start gap-2 rounded-lg p-1.5 text-left text-xs transition cursor-pointer ${
                              isActive ? 'bg-sky-100 ring-1 ring-sky-400' : 'hover:bg-slate-100'
                            }`}
                          >
                            <span
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                                isFirst
                                  ? 'bg-emerald-600 text-white'
                                  : isLast
                                    ? 'bg-orange-500 text-white'
                                    : isActive
                                      ? 'bg-sky-600 text-white'
                                      : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              <ManeuverIcon maneuver={step.maneuver} isStart={isFirst} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-slate-800 font-medium leading-snug">{step.instruction}</p>
                            </div>
                          </button>
                        </li>
                      )
                    })}
                  </ol>

                  {selectedRoomDetail && (
                    <button
                      type="button"
                      onClick={() => setViewMode('2d')}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 text-xs font-bold text-slate-700 hover:border-sky-300 hover:text-sky-700 cursor-pointer"
                    >
                      Xem tuyến gọn trên sơ đồ 2D Tầng {selectedRoomDetail.summary.floorNumber}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <QrScannerModal open={qrModalOpen} onClose={() => setQrModalOpen(false)} onDetected={handleQrDetected} />
    </>
  )
}
