import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Info,
  Layers,
  Loader2,
  Map as MapIcon,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCampusMapStore } from './store/useCampusMapStore'
import { detectWebGLCapability } from './utils/webgl'
import { CampusToolbar } from './components/CampusToolbar'
import { CampusSidebar } from './components/CampusSidebar'
import { CampusRoomDetailPanel } from './components/CampusRoomDetailPanel'
import { CampusFloorSelector } from './components/CampusFloorSelector'
import { CampusRoomLegend } from './components/CampusRoomLegend'
import { CampusFloorPlan2D } from './components/CampusFloorPlan2D'
import { CampusNavigationPanel } from './components/CampusNavigationPanel'
import { CampusRoomInteriorViewer } from './components/CampusRoomInteriorViewer'
import { CampusConflictResolverModal } from './components/CampusConflictResolverModal'
import { CampusAdminSpatialPanel } from './components/CampusAdminSpatialPanel'
import { CampusScene } from './components/scene/CampusScene'

export const CampusMapPage: React.FC = () => {
  const [searchParams] = useSearchParams()
  const [legendOpen, setLegendOpen] = useState(false)

  const webglCap = useMemo(() => detectWebGLCapability(), [])

  const loading = useCampusMapStore((s) => s.loading)
  const loadingProgress = useCampusMapStore((s) => s.loadingProgress)
  const errorMessage = useCampusMapStore((s) => s.errorMessage)
  const overview = useCampusMapStore((s) => s.overview)
  const buildings = useCampusMapStore((s) => s.buildings)
  const floorsByBuilding = useCampusMapStore((s) => s.floorsByBuilding)
  const roomsByFloor = useCampusMapStore((s) => s.roomsByFloor)
  const selectedBuildingId = useCampusMapStore((s) => s.selectedBuildingId)
  const selectedFloorId = useCampusMapStore((s) => s.selectedFloorId)
  const selectedRoomId = useCampusMapStore((s) => s.selectedRoomId)
  const selectedRoomDetail = useCampusMapStore((s) => s.selectedRoomDetail)
  const interiorViewerRoomId = useCampusMapStore((s) => s.interiorViewerRoomId)
  const viewMode = useCampusMapStore((s) => s.viewMode)
  const explodedView = useCampusMapStore((s) => s.explodedView)
  const compassAngleDeg = useCampusMapStore((s) => s.compassAngleDeg)
  const navigationRoute = useCampusMapStore((s) => s.navigationRoute)
  const navigationOpen = useCampusMapStore((s) => s.navigationOpen)
  const walkthroughActive = useCampusMapStore((s) => s.walkthroughActive)
  const walkthroughPlaying = useCampusMapStore((s) => s.walkthroughPlaying)
  const walkthroughStepIndex = useCampusMapStore((s) => s.walkthroughStepIndex)
  const referenceGalleryOpen = useCampusMapStore((s) => s.referenceGalleryOpen)
  const mobileSheetOpen = useCampusMapStore((s) => s.mobileSheetOpen)
  const mobileSidebarOpen = useCampusMapStore((s) => s.mobileSidebarOpen)
  const toastMessage = useCampusMapStore((s) => s.toastMessage)

  const bootstrap = useCampusMapStore((s) => s.bootstrap)
  const selectBuilding = useCampusMapStore((s) => s.selectBuilding)
  const selectFloor = useCampusMapStore((s) => s.selectFloor)
  const selectRoom = useCampusMapStore((s) => s.selectRoom)
  const focusRoomHierarchy = useCampusMapStore((s) => s.focusRoomHierarchy)
  const openInteriorViewer = useCampusMapStore((s) => s.openInteriorViewer)
  const setViewMode = useCampusMapStore((s) => s.setViewMode)
  const triggerCameraCommand = useCampusMapStore((s) => s.triggerCameraCommand)
  const setExplodedView = useCampusMapStore((s) => s.setExplodedView)
  const setLowPowerMode = useCampusMapStore((s) => s.setLowPowerMode)
  const setNavigationOpen = useCampusMapStore((s) => s.setNavigationOpen)
  const setLiveUserPosition = useCampusMapStore((s) => s.setLiveUserPosition)
  const startWalkthrough = useCampusMapStore((s) => s.startWalkthrough)
  const setWalkthroughPlaying = useCampusMapStore((s) => s.setWalkthroughPlaying)
  const goToWalkthroughStep = useCampusMapStore((s) => s.goToWalkthroughStep)
  const stopWalkthrough = useCampusMapStore((s) => s.stopWalkthrough)
  const closeInteriorViewer = useCampusMapStore((s) => s.closeInteriorViewer)
  const setReferenceGalleryOpen = useCampusMapStore((s) => s.setReferenceGalleryOpen)
  const setMobileSheetOpen = useCampusMapStore((s) => s.setMobileSheetOpen)
  const setMobileSidebarOpen = useCampusMapStore((s) => s.setMobileSidebarOpen)
  const clearToast = useCampusMapStore((s) => s.clearToast)

  const initialRoomCode = searchParams.get('roomCode')
  const initialNavigate = searchParams.get('navigate') === 'true'
  const initialStartQr = searchParams.get('startQr')

  useEffect(() => {
    void bootstrap({
      roomCode: initialRoomCode,
      navigate: initialNavigate,
      startQr: initialStartQr,
    })
    if (!webglCap.supported) {
      setViewMode('2d')
    } else if (webglCap.isLowEnd) {
      setLowPowerMode(true)
    }
  }, [bootstrap, initialRoomCode, initialNavigate, initialStartQr, webglCap, setViewMode, setLowPowerMode])

  // Expose Flutter Mobile WebView JS Bridge (window.FPTCampusBridge) for ai-pms-mobile synchronization
  useEffect(() => {
    const bridge = {
      focusRoom: (buildingId: string, floorId: string, roomId: string) =>
        focusRoomHierarchy(buildingId, floorId, roomId),
      selectRoomByCode: (roomCode: string) => selectRoom(roomCode),
      setViewMode: (mode: '3d' | '2d') => setViewMode(mode),
      openInterior: (roomId: string) => openInteriorViewer(roomId),
      setLiveUserPosition: (pos: Parameters<typeof setLiveUserPosition>[0]) => setLiveUserPosition(pos),
      startWalkthrough: (stepIndex?: number) => startWalkthrough(stepIndex),
      getStateSnapshot: () => {
        const s = useCampusMapStore.getState()
        return {
          viewMode: s.viewMode,
          selectedBuildingId: s.selectedBuildingId,
          selectedFloorId: s.selectedFloorId,
          selectedRoomId: s.selectedRoomId,
          liveUserPosition: s.liveUserPosition,
          actorRoles: s.overview?.actorRoles ?? [],
        }
      },
    }
    ;(window as unknown as Record<string, unknown>).FPTCampusBridge = bridge
    return () => {
      delete (window as unknown as Record<string, unknown>).FPTCampusBridge
    }
  }, [focusRoomHierarchy, selectRoom, setViewMode, openInteriorViewer, setLiveUserPosition, startWalkthrough])

  // Auto-advance Guided 3D Walkthrough
  useEffect(() => {
    if (!walkthroughActive || !walkthroughPlaying || !navigationRoute?.found) return
    const total = navigationRoute.steps.length
    if (walkthroughStepIndex >= total - 1) {
      setWalkthroughPlaying(false)
      return
    }
    const timer = setTimeout(() => {
      void goToWalkthroughStep(walkthroughStepIndex + 1)
    }, 2800)
    return () => clearTimeout(timer)
  }, [
    walkthroughActive,
    walkthroughPlaying,
    walkthroughStepIndex,
    navigationRoute,
    goToWalkthroughStep,
    setWalkthroughPlaying,
  ])

  useEffect(() => {
    if (!toastMessage) return
    const t = setTimeout(() => clearToast(), 4500)
    return () => clearTimeout(t)
  }, [toastMessage, clearToast])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'Escape') {
        if (interiorViewerRoomId) closeInteriorViewer()
        else if (selectedRoomId) void selectRoom(null)
        else if (selectedFloorId) void selectFloor(null)
        else if (selectedBuildingId) void selectBuilding(null)
      } else if (e.key.toLowerCase() === 'r') {
        triggerCameraCommand({ type: 'reset' })
      } else if (e.key === '2') {
        setViewMode('2d')
      } else if (e.key === '3' && webglCap.supported) {
        setViewMode('3d')
      } else if (e.key.toLowerCase() === 'e' && selectedBuildingId) {
        setExplodedView(!explodedView)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    interiorViewerRoomId,
    selectedRoomId,
    selectedFloorId,
    selectedBuildingId,
    explodedView,
    webglCap.supported,
    closeInteriorViewer,
    selectRoom,
    selectFloor,
    selectBuilding,
    triggerCameraCommand,
    setViewMode,
    setExplodedView,
  ])

  if (loading || errorMessage) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 p-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900/90 p-6 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 shadow-lg">
            <Building2 className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-base font-extrabold tracking-tight">Bản đồ Campus 3D — Đại học FPT Đà Nẵng</h1>
          <p className="mt-1 text-xs text-slate-400">Tích hợp trực tiếp với dữ liệu phòng & lịch bảo vệ AI-PMS</p>

          {errorMessage ? (
            <div className="mt-5 rounded-xl border border-rose-500/40 bg-rose-950/50 p-4 text-left text-xs text-rose-200 space-y-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void bootstrap()
                }}
                className="w-full rounded-lg bg-orange-500 py-2 font-bold text-white hover:bg-orange-600 cursor-pointer"
              >
                Thử tải lại
              </button>
            </div>
          ) : (
            <div className="mt-6 space-y-2.5">
              <div className="flex items-center justify-center gap-2 text-xs text-orange-300 font-semibold">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang dựng không gian 3D & đồng bộ dữ liệu AI-PMS... ({loadingProgress}%)</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
                  style={{ width: `${loadingProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  const selectedBuilding = buildings.find((b) => b.id === selectedBuildingId) ?? null
  const selectedFloor =
    selectedBuildingId && selectedFloorId
      ? (floorsByBuilding[selectedBuildingId] ?? []).find((f) => f.id === selectedFloorId) ?? null
      : null
  const activeFloorRooms = selectedFloorId ? roomsByFloor[selectedFloorId] ?? [] : []

  return (
    <div className="fixed inset-0 flex h-screen w-screen flex-col overflow-hidden bg-slate-100 text-slate-900">
      <CampusToolbar />

      <div className="relative flex flex-1 overflow-hidden">
        {/* Desktop Left Sidebar */}
        <aside className="hidden lg:block w-72 xl:w-80 shrink-0 border-r border-slate-200 bg-white overflow-hidden">
          <CampusSidebar />
        </aside>

        {/* Mobile Left Drawer */}
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={() => setMobileSidebarOpen(false)} />
            <div className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
                <span className="text-xs font-extrabold text-slate-900">Khám phá Campus & Lịch AI-PMS</span>
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <CampusSidebar />
              </div>
            </div>
          </div>
        )}

        {/* Center 3D / 2D Viewport */}
        <main className="relative flex flex-1 flex-col overflow-hidden">
          <div className="z-20 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 py-1.5 backdrop-blur">
            <nav aria-label="Điều hướng vị trí Campus" className="flex min-w-0 flex-wrap items-center gap-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  void selectBuilding(null)
                }}
                className={`hover:text-orange-600 cursor-pointer ${!selectedBuilding ? 'text-orange-600' : 'text-slate-600'}`}
              >
                FPT Đà Nẵng
              </button>
              {selectedBuilding && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => {
                      void selectBuilding(selectedBuilding.id)
                    }}
                    className={`hover:text-orange-600 cursor-pointer ${!selectedFloor ? 'text-orange-600' : 'text-slate-600'}`}
                  >
                    {selectedBuilding.code}
                  </button>
                </>
              )}
              {selectedFloor && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => {
                      void selectFloor(selectedFloor.id)
                    }}
                    className={`hover:text-orange-600 cursor-pointer ${!selectedRoomDetail ? 'text-orange-600' : 'text-slate-600'}`}
                  >
                    Tầng {selectedFloor.floorNumber}
                  </button>
                </>
              )}
              {selectedRoomDetail && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="text-orange-600">{selectedRoomDetail.summary.code}</span>
                </>
              )}
            </nav>

            <button
              type="button"
              onClick={() => triggerCameraCommand({ type: 'reset' })}
              title="La bàn định hướng Bắc — Nhấn để đặt lại góc nhìn"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white shadow-xs hover:border-orange-400 cursor-pointer"
            >
              <Compass
                className="h-3.5 w-3.5 text-orange-600 transition-transform"
                style={{ transform: `rotate(${-compassAngleDeg}deg)` }}
              />
            </button>
          </div>

          <div className="relative flex-1 overflow-hidden">
            {!webglCap.supported && (
              <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 shadow">
                Thiết bị không hỗ trợ WebGL 3D — đang tự động dùng chế độ Sơ đồ 2D SVG nhẹ.
              </div>
            )}

            {webglCap.supported && (
              <div className={viewMode === '3d' ? 'h-full w-full' : 'hidden'}>
                <CampusScene paused={viewMode !== '3d' || Boolean(interiorViewerRoomId)} />
              </div>
            )}

            {(viewMode === '2d' || !webglCap.supported) && (
              <div className="relative z-10 h-full w-full">
                <CampusFloorPlan2D
                  buildings={buildings}
                  selectedBuilding={selectedBuilding}
                  selectedFloor={selectedFloor}
                  rooms={activeFloorRooms}
                  selectedRoomId={selectedRoomId}
                  navigationRoute={navigationRoute}
                  onSelectBuilding={(id) => {
                    void selectBuilding(id)
                  }}
                  onSelectRoom={(id) => {
                    void selectRoom(id)
                  }}
                />
              </div>
            )}

            <CampusFloorSelector />

            {/* Guided 3D Walkthrough HUD Banner */}
            {walkthroughActive && navigationRoute?.found && navigationRoute.steps[walkthroughStepIndex] && (
              <div
                className="absolute left-3 right-16 top-3 z-30 mx-auto flex max-w-lg items-center gap-2.5 rounded-2xl border border-sky-400/60 bg-slate-900/95 px-3.5 py-2.5 text-white shadow-2xl backdrop-blur"
                role="region"
                aria-label="Mô phỏng chỉ đường 3D từng bước"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-500 text-xs font-extrabold">
                  {walkthroughStepIndex + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-sky-300">
                    Bước {walkthroughStepIndex + 1} / {navigationRoute.steps.length} • Mô phỏng đường đi 3D
                  </div>
                  <div className="text-xs font-extrabold leading-snug">
                    {navigationRoute.steps[walkthroughStepIndex].instruction}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={walkthroughStepIndex <= 0}
                    onClick={() => {
                      setWalkthroughPlaying(false)
                      void goToWalkthroughStep(walkthroughStepIndex - 1)
                    }}
                    title="Bước trước"
                    className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setWalkthroughPlaying(!walkthroughPlaying)}
                    title={walkthroughPlaying ? 'Tạm dừng' : 'Phát tự động'}
                    className="rounded-lg bg-sky-500 p-1.5 hover:bg-sky-400 cursor-pointer"
                  >
                    {walkthroughPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={walkthroughStepIndex >= navigationRoute.steps.length - 1}
                    onClick={() => {
                      setWalkthroughPlaying(false)
                      void goToWalkthroughStep(walkthroughStepIndex + 1)
                    }}
                    title="Bước tiếp theo"
                    className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={stopWalkthrough}
                    title="Quay lại bảng chỉ đường"
                    className="ml-0.5 rounded-lg border border-white/20 bg-white/10 px-2 py-1 text-xs font-bold text-white hover:bg-white/20 cursor-pointer whitespace-nowrap"
                  >
                    Bảng bước
                  </button>
                </div>
              </div>
            )}

            <CampusNavigationPanel />

            {legendOpen && (
              <div className="absolute bottom-14 left-1/2 z-30 w-80 max-w-[calc(100vw-24px)] -translate-x-1/2">
                <CampusRoomLegend />
              </div>
            )}

            {/* Essential Bottom Control Bar */}
            <div className="absolute bottom-2.5 left-1/2 z-20 flex max-w-[calc(100%-16px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-200/90 bg-white/95 px-2 py-1 shadow-xl backdrop-blur">
              <div className="flex shrink-0 rounded-xl bg-slate-100 p-0.5 text-xs font-extrabold">
                <button
                  type="button"
                  disabled={!webglCap.supported}
                  onClick={() => setViewMode('3d')}
                  className={`rounded-lg px-2 py-0.5 transition cursor-pointer disabled:opacity-40 ${
                    viewMode === '3d' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  3D
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('2d')}
                  className={`rounded-lg px-2 py-0.5 transition cursor-pointer ${
                    viewMode === '2d' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  2D
                </button>
              </div>

              {viewMode === '3d' && webglCap.supported && (
                <>
                  <div className="h-4 w-px shrink-0 bg-slate-200" />
                  <button
                    type="button"
                    onClick={() => triggerCameraCommand({ type: 'zoomIn' })}
                    title="Phóng to"
                    className="shrink-0 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerCameraCommand({ type: 'zoomOut' })}
                    title="Thu nhỏ"
                    className="shrink-0 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerCameraCommand({ type: 'reset' })}
                    title="Đặt lại góc nhìn (Phím R)"
                    className="shrink-0 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>

                  {selectedBuildingId && (
                    <button
                      type="button"
                      onClick={() => setExplodedView(!explodedView)}
                      title="Tách tầng xem cấu trúc bên trong (Phím E)"
                      className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        explodedView ? 'bg-orange-500 text-white' : 'bg-slate-100 text-slate-700 hover:bg-orange-100'
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>Tách tầng</span>
                    </button>
                  )}
                </>
              )}

              <div className="h-4 w-px shrink-0 bg-slate-200" />

              <button
                type="button"
                onClick={() => setNavigationOpen(!navigationOpen)}
                className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  navigationOpen ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>Chỉ đường</span>
              </button>

              <button
                type="button"
                onClick={() => setLegendOpen(!legendOpen)}
                className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  legendOpen ? 'bg-orange-100 text-orange-700' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Chú giải</span>
              </button>
            </div>
          </div>
        </main>

        {/* Desktop Right Room Detail Panel */}
        <aside className="hidden md:block w-80 xl:w-96 shrink-0 border-l border-slate-200 bg-white overflow-hidden">
          <CampusRoomDetailPanel />
        </aside>

        {/* Mobile Bottom Sheet */}
        {mobileSheetOpen && selectedRoomDetail && (
          <div className="fixed inset-x-0 bottom-0 z-40 h-[72vh] rounded-t-3xl border-t border-slate-200 bg-white shadow-2xl md:hidden overflow-hidden flex flex-col">
            <div className="flex justify-center py-2 bg-slate-50 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="h-1.5 w-12 rounded-full bg-slate-300"
                aria-label="Thu gọn bảng chi tiết"
              />
            </div>
            <div className="flex-1 overflow-hidden">
              <CampusRoomDetailPanel />
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen 3D GLB Interior Viewer */}
      {interiorViewerRoomId && selectedRoomDetail && selectedRoomDetail.summary.id === interiorViewerRoomId && (
        <CampusRoomInteriorViewer
          detail={selectedRoomDetail}
          onClose={closeInteriorViewer}
          onSwitchTo2D={() => setViewMode('2d')}
        />
      )}

      {/* Department Staff Conflict Resolver */}
      <CampusConflictResolverModal />

      {/* Platform Admin 3D Spatial Studio */}
      <CampusAdminSpatialPanel />

      {/* Reference Photos Modal */}
      {referenceGalleryOpen && overview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => setReferenceGalleryOpen(false)}
        >
          <div
            className="max-h-[86vh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Hồ sơ kiến trúc & Ảnh tham khảo FPT University Đà Nẵng
                </h3>
                <p className="text-xs text-slate-500">{overview.dataDisclaimer}</p>
              </div>
              <button
                type="button"
                onClick={() => setReferenceGalleryOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {overview.referencePhotos.map((photo) => (
                <div key={photo.id} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <img src={photo.url} alt={photo.title} className="h-44 w-full object-cover bg-slate-200" />
                  <div className="p-3">
                    <div className="text-xs font-extrabold text-slate-900">{photo.title}</div>
                    <div className="mt-1 text-xs text-slate-600">Nguồn: {photo.source}</div>
                    <div className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                      <Info className="h-3 w-3" /> {photo.note}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className={`fixed bottom-16 right-4 z-50 flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-xl border ${
            toastMessage.type === 'error'
              ? 'border-rose-300 bg-rose-600 text-white'
              : toastMessage.type === 'success'
                ? 'border-emerald-300 bg-emerald-600 text-white'
                : 'border-slate-700 bg-slate-900 text-white'
          }`}
        >
          <span>{toastMessage.text}</span>
          <button type="button" onClick={clearToast} className="opacity-80 hover:opacity-100 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
