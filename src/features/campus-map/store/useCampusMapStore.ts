import { create } from 'zustand'
import { campusMapApi } from '../api/campus-map.api'
import type {
  CampusBuildingDto,
  CampusConflictItemDto,
  CampusFloorDto,
  CampusMyAssignmentsDto,
  CampusNavStartPointDto,
  CampusOverviewDto,
  CampusRoomDetailDto,
  CampusRoomSummaryDto,
  CampusRouteResultDto,
  LiveUserPosition,
  RouteProfile,
} from '../types/campus-map.types'
import { getCampusRolePermissions } from '../utils/role-permissions'
import { prefersReducedMotion } from '../utils/webgl'

export type CameraPreset = 'perspective' | 'isometric' | 'top'
export type ViewMode = '3d' | '2d'

export interface CameraCommand {
  id: number
  type: 'reset' | 'preset' | 'focus' | 'zoomIn' | 'zoomOut' | 'rotateStep'
  preset?: CameraPreset
  target?: [number, number, number]
  position?: [number, number, number]
}

interface CampusMapState {
  // Data inherited from AI-PMS backend
  overview: CampusOverviewDto | null
  buildings: CampusBuildingDto[]
  floorsByBuilding: Record<string, CampusFloorDto[]>
  roomsByFloor: Record<string, CampusRoomSummaryDto[]>
  myAssignments: CampusMyAssignmentsDto | null
  conflicts: CampusConflictItemDto[]

  // Scope filters (Semester / Period / Date)
  semesterId: number | null
  periodId: number | null
  date: string

  // Selection & Exploration
  selectedBuildingId: string | null
  selectedFloorId: string | null
  selectedRoomId: string | null
  selectedRoomDetail: CampusRoomDetailDto | null
  hoveredBuildingId: string | null
  hoveredRoomId: string | null
  interiorViewerRoomId: string | null
  previousFloorBeforeInterior: string | null

  // 3D Controls & Visuals
  viewMode: ViewMode
  cameraPreset: CameraPreset
  autoRotate: boolean
  explodedView: boolean
  buildingInteriorMode: boolean
  hideUpperFloors: boolean
  transparentUpperFloors: boolean
  compassAngleDeg: number
  cameraCommand: CameraCommand | null
  reducedMotion: boolean
  lowPowerMode: boolean

  // Navigation & Live Positioning
  navStartPoints: CampusNavStartPointDto[]
  navStartNodeId: string
  navStartRoomId: string | null
  navStartQrCode: string | null
  navStartLabel: string
  navAlgorithm: 'astar' | 'dijkstra'
  navRouteProfile: RouteProfile
  navigationRoute: CampusRouteResultDto | null
  navigationOpen: boolean
  liveUserPosition: LiveUserPosition | null
  walkthroughActive: boolean
  walkthroughPlaying: boolean
  walkthroughStepIndex: number

  // Modals & Admin / Staff UI
  adminMode: boolean
  resolvingConflict: CampusConflictItemDto | null
  referenceGalleryOpen: boolean
  mobileSheetOpen: boolean
  mobileSidebarOpen: boolean

  // Status & Telemetry
  loading: boolean
  loadingProgress: number
  errorMessage: string | null
  toastMessage: { type: 'success' | 'error' | 'info'; text: string } | null

  // Actions
  bootstrap: (options?: { roomCode?: string | null; navigate?: boolean; startQr?: string | null }) => Promise<void>
  refreshScopeData: () => Promise<void>
  loadFloorsForBuilding: (buildingId: string) => Promise<CampusFloorDto[]>
  loadRoomsForFloor: (floorId: string, force?: boolean) => Promise<CampusRoomSummaryDto[]>
  selectBuilding: (buildingId: string | null) => Promise<void>
  selectFloor: (floorId: string | null) => Promise<void>
  selectRoom: (roomIdOrCode: string | null) => Promise<void>
  focusRoomHierarchy: (buildingId: string, floorId: string, roomId: string) => Promise<void>
  focusMyAssignedRoom: () => Promise<string | null>
  navigateToMyRoom: () => Promise<void>
  openInteriorViewer: (roomId: string) => void
  closeInteriorViewer: () => void

  setHoveredBuilding: (id: string | null) => void
  setHoveredRoom: (id: string | null) => void
  setScopeFilters: (partial: Partial<Pick<CampusMapState, 'semesterId' | 'periodId' | 'date'>>) => Promise<void>
  setViewMode: (mode: ViewMode) => void
  setCameraPreset: (preset: CameraPreset) => void
  triggerCameraCommand: (cmd: Omit<CameraCommand, 'id'>) => void
  setAutoRotate: (v: boolean) => void
  setExplodedView: (v: boolean) => void
  setBuildingInteriorMode: (v: boolean) => void
  setHideUpperFloors: (v: boolean) => void
  setTransparentUpperFloors: (v: boolean) => void
  setCompassAngleDeg: (deg: number) => void
  setReducedMotion: (v: boolean) => void
  setLowPowerMode: (v: boolean) => void
  setAdminMode: (v: boolean) => void
  setResolvingConflict: (conflict: CampusConflictItemDto | null) => void
  setReferenceGalleryOpen: (v: boolean) => void
  setMobileSheetOpen: (v: boolean) => void
  setMobileSidebarOpen: (v: boolean) => void
  setNavigationOpen: (v: boolean) => void
  setNavConfig: (
    partial: Partial<
      Pick<
        CampusMapState,
        'navStartNodeId' | 'navStartRoomId' | 'navStartQrCode' | 'navStartLabel' | 'navAlgorithm' | 'navRouteProfile'
      >
    >,
  ) => void
  setLiveUserPosition: (pos: LiveUserPosition | null) => void
  startWalkthrough: (stepIndex?: number) => Promise<void>
  setWalkthroughPlaying: (playing: boolean) => void
  goToWalkthroughStep: (stepIndex: number) => Promise<void>
  stopWalkthrough: () => void
  computeNavigationToRoom: (targetRoomId: string, startQr?: string) => Promise<void>
  clearNavigationRoute: () => void
  showToast: (type: 'success' | 'error' | 'info', text: string) => void
  clearToast: () => void
}

let cameraCmdSeq = 1

export const useCampusMapStore = create<CampusMapState>((set, get) => ({
  overview: null,
  buildings: [],
  floorsByBuilding: {},
  roomsByFloor: {},
  myAssignments: null,
  conflicts: [],

  semesterId: null,
  periodId: null,
  date: new Date().toISOString().slice(0, 10),

  selectedBuildingId: null,
  selectedFloorId: null,
  selectedRoomId: null,
  selectedRoomDetail: null,
  hoveredBuildingId: null,
  hoveredRoomId: null,
  interiorViewerRoomId: null,
  previousFloorBeforeInterior: null,

  viewMode: '3d',
  cameraPreset: 'perspective',
  autoRotate: false,
  explodedView: false,
  buildingInteriorMode: false,
  hideUpperFloors: true,
  transparentUpperFloors: false,
  compassAngleDeg: 0,
  cameraCommand: null,
  reducedMotion: prefersReducedMotion(),
  lowPowerMode: false,

  navStartPoints: [],
  navStartNodeId: 'nav-gate-main',
  navStartRoomId: null,
  navStartQrCode: null,
  navStartLabel: 'Cổng chính',
  navAlgorithm: 'astar',
  navRouteProfile: 'fastest',
  navigationRoute: null,
  navigationOpen: false,
  liveUserPosition: null,
  walkthroughActive: false,
  walkthroughPlaying: false,
  walkthroughStepIndex: 0,

  adminMode: false,
  resolvingConflict: null,
  referenceGalleryOpen: false,
  mobileSheetOpen: false,
  mobileSidebarOpen: false,

  loading: true,
  loadingProgress: 10,
  errorMessage: null,
  toastMessage: null,

  bootstrap: async (options) => {
    set({ loading: true, loadingProgress: 15, errorMessage: null })
    try {
      const [overview, navRes] = await Promise.all([
        campusMapApi.getOverview(),
        campusMapApi.getNavigation({}),
      ])

      const activeSemester = overview.semesters.find((s) => s.isActive) ?? overview.semesters[0] ?? null
      const defaultPeriod = activeSemester
        ? overview.periods.find((p) => p.semesterId === activeSemester.id) ?? overview.periods[0] ?? null
        : overview.periods[0] ?? null

      let defaultStartNode = navRes.startPoints[0]?.id ?? 'nav-gate-main'
      let defaultStartLabel = navRes.startPoints[0]?.label ?? 'Cổng chính'
      if (options?.startQr) {
        const matched = navRes.startPoints.find(
          (p) => p.qrCode?.toLowerCase() === options.startQr?.trim().toLowerCase(),
        )
        if (matched) {
          defaultStartNode = matched.id
          defaultStartLabel = matched.label
        }
      }

      set({
        overview,
        semesterId: activeSemester?.id ?? null,
        periodId: defaultPeriod?.id ?? null,
        date: overview.todayHoChiMinh,
        navStartPoints: navRes.startPoints,
        navStartNodeId: defaultStartNode,
        navStartQrCode: options?.startQr ?? null,
        navStartLabel: defaultStartLabel,
        loadingProgress: 55,
      })

      await get().refreshScopeData()

      const bldgs = get().buildings
      await Promise.all(bldgs.map((b) => get().loadFloorsForBuilding(b.id)))

      set({ loading: false, loadingProgress: 100 })

      // Deep-link handling (?roomCode=AL-401&navigate=true)
      if (options?.roomCode && options.roomCode.trim() !== '') {
        await get().selectRoom(options.roomCode.trim())
        const detail = get().selectedRoomDetail
        if (detail && options.navigate) {
          await get().computeNavigationToRoom(detail.summary.id, options.startQr ?? undefined)
        }
      }
    } catch (err) {
      set({
        loading: false,
        errorMessage:
          err instanceof Error ? err.message : 'Không thể tải dữ liệu Bản đồ Campus 3D từ hệ thống AI-PMS.',
      })
    }
  },

  refreshScopeData: async () => {
    const st = get()
    const perms = getCampusRolePermissions(st.overview?.actorRoles)
    const params = { semesterId: st.semesterId, periodId: st.periodId, date: st.date }

    const [buildings, myAssignments, conflicts] = await Promise.all([
      campusMapApi.getBuildings(params),
      campusMapApi.getMyAssignments({ semesterId: st.semesterId, periodId: st.periodId }),
      perms.canManageConflicts
        ? campusMapApi.getConflicts({ date: st.date, periodId: st.periodId }).catch(() => [])
        : Promise.resolve<CampusConflictItemDto[]>([]),
    ])

    set({ buildings, myAssignments, conflicts })

    if (st.selectedBuildingId) {
      await get().loadFloorsForBuilding(st.selectedBuildingId)
    }
    if (st.selectedFloorId) {
      await get().loadRoomsForFloor(st.selectedFloorId, true)
    }
    if (st.selectedRoomId) {
      try {
        const det = await campusMapApi.getRoomDetail(st.selectedRoomId, params)
        set({ selectedRoomDetail: det })
      } catch {
        set({ selectedRoomId: null, selectedRoomDetail: null })
      }
    }
  },

  loadFloorsForBuilding: async (buildingId) => {
    const st = get()
    const floors = await campusMapApi.getFloors(buildingId, {
      semesterId: st.semesterId,
      periodId: st.periodId,
      date: st.date,
    })
    set((prev) => ({
      floorsByBuilding: { ...prev.floorsByBuilding, [buildingId]: floors },
    }))
    return floors
  },

  loadRoomsForFloor: async (floorId, force = false) => {
    const st = get()
    if (!force && st.roomsByFloor[floorId]) return st.roomsByFloor[floorId]
    const rooms = await campusMapApi.getFloorRooms(floorId, {
      semesterId: st.semesterId,
      periodId: st.periodId,
      date: st.date,
    })
    set((prev) => ({
      roomsByFloor: { ...prev.roomsByFloor, [floorId]: rooms },
    }))
    return rooms
  },

  selectBuilding: async (buildingId) => {
    if (!buildingId) {
      set({
        selectedBuildingId: null,
        selectedFloorId: null,
        selectedRoomId: null,
        selectedRoomDetail: null,
        explodedView: false,
        buildingInteriorMode: false,
        mobileSheetOpen: false,
      })
      get().triggerCameraCommand({ type: 'reset' })
      return
    }

    const bldg = get().buildings.find((b) => b.id === buildingId)
    set({
      selectedBuildingId: buildingId,
      selectedFloorId: null,
      selectedRoomId: null,
      selectedRoomDetail: null,
      buildingInteriorMode: false,
    })

    await get().loadFloorsForBuilding(buildingId)

    if (bldg) {
      const [bx, , bz] = bldg.position
      const midY = bldg.height * 0.42
      get().triggerCameraCommand({
        type: 'focus',
        target: [bx, midY, bz],
        position: [bx + (bx > 0 ? 34 : -34), midY + 26, bz + 44],
      })
    }
  },

  selectFloor: async (floorId) => {
    if (!floorId) {
      set({ selectedFloorId: null, selectedRoomId: null, selectedRoomDetail: null, mobileSheetOpen: false })
      return
    }

    let parentBuilding: CampusBuildingDto | undefined
    let floorObj: CampusFloorDto | undefined
    for (const b of get().buildings) {
      const fls = get().floorsByBuilding[b.id] ?? []
      const found = fls.find((f) => f.id === floorId)
      if (found) {
        parentBuilding = b
        floorObj = found
        break
      }
    }

    set({
      selectedBuildingId: parentBuilding?.id ?? get().selectedBuildingId,
      selectedFloorId: floorId,
      selectedRoomId: null,
      selectedRoomDetail: null,
      buildingInteriorMode: true,
      hideUpperFloors: true,
    })

    await get().loadRoomsForFloor(floorId, true)

    if (parentBuilding && floorObj) {
      const [bx, , bz] = parentBuilding.position
      const explodeGap = get().explodedView ? (floorObj.floorNumber - 1) * 3.8 : 0
      const fy = floorObj.elevationM + explodeGap + 1.5
      get().triggerCameraCommand({
        type: 'focus',
        target: [bx + floorObj.slabOffsetX, fy, bz + floorObj.slabOffsetZ],
        position: [bx + floorObj.slabOffsetX + 20, fy + 24, bz + floorObj.slabOffsetZ + 26],
      })
    }
  },

  selectRoom: async (roomIdOrCode) => {
    if (!roomIdOrCode) {
      set({ selectedRoomId: null, selectedRoomDetail: null, mobileSheetOpen: false })
      return
    }
    const st = get()
    set({ mobileSheetOpen: true, hideUpperFloors: true })
    try {
      const detail = await campusMapApi.getRoomDetail(roomIdOrCode, {
        semesterId: st.semesterId,
        periodId: st.periodId,
        date: st.date,
      })
      const summary = detail.summary
      set({
        selectedRoomId: summary.id,
        selectedRoomDetail: detail,
        selectedBuildingId: summary.buildingId,
        selectedFloorId: summary.floorId,
        buildingInteriorMode: true,
        hideUpperFloors: true,
      })

      const bldg = get().buildings.find((b) => b.id === summary.buildingId)
      const floors =
        get().floorsByBuilding[summary.buildingId] ?? (await get().loadFloorsForBuilding(summary.buildingId))
      const floor = floors.find((f) => f.id === summary.floorId)
      await get().loadRoomsForFloor(summary.floorId, true)

      if (bldg && floor) {
        const explodeGap = get().explodedView ? (floor.floorNumber - 1) * 3.8 : 0
        const wx = bldg.position[0] + floor.slabOffsetX + summary.position[0]
        const wy = floor.elevationM + explodeGap + 1.5
        const wz = bldg.position[2] + floor.slabOffsetZ + summary.position[2]
        const sideSign = summary.position[0] < 0 ? -1 : 1
        get().triggerCameraCommand({
          type: 'focus',
          target: [wx, wy, wz],
          position: [wx + sideSign * 20, wy + 23, wz + 25],
        })
      }
    } catch (err) {
      get().showToast('error', err instanceof Error ? err.message : 'Không tìm thấy phòng yêu cầu trên bản đồ.')
    }
  },

  focusRoomHierarchy: async (buildingId, floorId, roomId) => {
    await get().loadFloorsForBuilding(buildingId)
    set({
      selectedBuildingId: buildingId,
      selectedFloorId: floorId,
      buildingInteriorMode: true,
      hideUpperFloors: true,
      explodedView: false,
    })
    await get().loadRoomsForFloor(floorId, true)
    await get().selectRoom(roomId)
  },

  focusMyAssignedRoom: async () => {
    const st = get()
    const my = await campusMapApi.getMyAssignments({ semesterId: st.semesterId, periodId: st.periodId })
    set({ myAssignments: my })

    if (!my.primaryAssignment) {
      const msg =
        my.userState === 'NO_GROUP'
          ? 'Bạn chưa thuộc nhóm đồ án nào trong học kỳ này. Bạn vẫn có thể tự do khám phá và tìm đường tới bất kỳ phòng nào.'
          : my.userState === 'NO_ASSIGNED_ROOM'
            ? `Nhóm ${my.teamCode ?? ''} hiện chưa được Bộ môn xếp phòng bảo vệ. Bạn vẫn có thể xem bản đồ và tra cứu phòng tự do.`
            : 'Hiện chưa có phòng bảo vệ / thẩm định nào được phân công cho tài khoản của bạn.'
      get().showToast('info', msg)
      return null
    }

    const p = my.primaryAssignment
    await get().focusRoomHierarchy(p.buildingId, p.floorId, p.roomId)
    get().showToast('success', `Đã trỏ đến phòng ${p.roomCode} — ${p.buildingName}, Tầng ${p.floorNumber}`)
    return p.roomId
  },

  navigateToMyRoom: async () => {
    const roomId = await get().focusMyAssignedRoom()
    if (!roomId) return
    await get().computeNavigationToRoom(roomId)
  },

  openInteriorViewer: (roomId) => {
    set({
      interiorViewerRoomId: roomId,
      previousFloorBeforeInterior: get().selectedFloorId,
    })
  },

  closeInteriorViewer: () => {
    const prevFloor = get().previousFloorBeforeInterior
    const detail = get().selectedRoomDetail
    set({ interiorViewerRoomId: null })
    if (prevFloor && detail) {
      const bldg = get().buildings.find((b) => b.id === detail.summary.buildingId)
      const floor = (get().floorsByBuilding[detail.summary.buildingId] ?? []).find((f) => f.id === prevFloor)
      if (bldg && floor) {
        const explodeGap = get().explodedView ? (floor.floorNumber - 1) * 3.8 : 0
        const fy = floor.elevationM + explodeGap + 1.5
        get().triggerCameraCommand({
          type: 'focus',
          target: [bldg.position[0] + floor.slabOffsetX, fy, bldg.position[2] + floor.slabOffsetZ],
          position: [bldg.position[0] + floor.slabOffsetX + 20, fy + 22, bldg.position[2] + floor.slabOffsetZ + 24],
        })
      }
    }
  },

  setHoveredBuilding: (id) => set({ hoveredBuildingId: id }),
  setHoveredRoom: (id) => set({ hoveredRoomId: id }),

  setScopeFilters: async (partial) => {
    set(partial)
    await get().refreshScopeData()
  },

  setViewMode: (mode) => set({ viewMode: mode }),

  setCameraPreset: (preset) => {
    set({ cameraPreset: preset })
    get().triggerCameraCommand({ type: 'preset', preset })
  },

  triggerCameraCommand: (cmd) => {
    set({ cameraCommand: { ...cmd, id: ++cameraCmdSeq } })
  },

  setAutoRotate: (v) => set({ autoRotate: v }),
  setExplodedView: (v) => set({ explodedView: v }),
  setBuildingInteriorMode: (v) => set({ buildingInteriorMode: v }),
  setHideUpperFloors: (v) => set({ hideUpperFloors: v }),
  setTransparentUpperFloors: (v) => set({ transparentUpperFloors: v }),
  setCompassAngleDeg: (deg) => set({ compassAngleDeg: deg }),
  setReducedMotion: (v) => set({ reducedMotion: v }),
  setLowPowerMode: (v) => set({ lowPowerMode: v }),
  setAdminMode: (v) => set({ adminMode: v }),
  setResolvingConflict: (conflict) => set({ resolvingConflict: conflict }),
  setReferenceGalleryOpen: (v) => set({ referenceGalleryOpen: v }),
  setMobileSheetOpen: (v) =>
    set({
      mobileSheetOpen: v,
      ...(v ? { navigationOpen: false, mobileSidebarOpen: false } : {}),
    }),
  setMobileSidebarOpen: (v) =>
    set({
      mobileSidebarOpen: v,
      ...(v ? { mobileSheetOpen: false, navigationOpen: false } : {}),
    }),
  setNavigationOpen: (v) =>
    set({
      navigationOpen: v,
      ...(v
        ? { mobileSheetOpen: false, mobileSidebarOpen: false }
        : { walkthroughActive: false, walkthroughPlaying: false }),
    }),
  setNavConfig: (partial) => set(partial),
  setLiveUserPosition: (pos) => set({ liveUserPosition: pos }),

  goToWalkthroughStep: async (stepIndex) => {
    const st = get()
    const route = st.navigationRoute
    if (!route || !route.found || route.steps.length === 0) return

    const clamped = Math.max(0, Math.min(route.steps.length - 1, stepIndex))
    const step = route.steps[clamped]
    const nextStep = route.steps[Math.min(route.steps.length - 1, clamped + 1)]

    if (st.viewMode !== '3d') {
      set({ viewMode: '3d' })
    }

    if (step.floorId && step.buildingId) {
      await get().loadFloorsForBuilding(step.buildingId)
      set({
        selectedBuildingId: step.buildingId,
        selectedFloorId: step.floorId,
        buildingInteriorMode: true,
        hideUpperFloors: true,
        explodedView: false,
        walkthroughActive: true,
        walkthroughStepIndex: clamped,
      })
      await get().loadRoomsForFloor(step.floorId, false)
    } else {
      set({
        selectedFloorId: null,
        walkthroughActive: true,
        walkthroughStepIndex: clamped,
      })
    }

    const [sx, sy, sz] = step.position
    let dx = nextStep.position[0] - sx
    let dz = nextStep.position[2] - sz
    const hLen = Math.hypot(dx, dz)
    if (hLen < 0.5) {
      dx = 0
      dz = -1
    } else {
      dx /= hLen
      dz /= hLen
    }

    const isOutdoor = !step.floorId
    const backDist = isOutdoor ? 26 : 16
    const heightOffset = isOutdoor ? 22 : 16
    const sideOffset = isOutdoor ? 10 : 7
    const camX = sx - dx * backDist + -dz * sideOffset
    const camY = sy + heightOffset
    const camZ = sz - dz * backDist + dx * sideOffset

    get().triggerCameraCommand({
      type: 'focus',
      target: [sx + dx * 2.5, sy + 1.1, sz + dz * 2.5],
      position: [camX, camY, camZ],
    })
  },

  startWalkthrough: async (stepIndex = 0) => {
    const route = get().navigationRoute
    if (!route || !route.found || route.steps.length === 0) return
    set({ walkthroughActive: true, walkthroughPlaying: true, walkthroughStepIndex: stepIndex })
    await get().goToWalkthroughStep(stepIndex)
  },

  setWalkthroughPlaying: (playing) => set({ walkthroughPlaying: playing }),
  stopWalkthrough: () => set({ walkthroughActive: false, walkthroughPlaying: false }),

  computeNavigationToRoom: async (targetRoomId, startQr) => {
    const st = get()
    const effectiveQr = startQr ?? st.navStartQrCode ?? undefined
    const useGpsCoords =
      !effectiveQr &&
      !st.navStartRoomId &&
      st.liveUserPosition !== null &&
      (st.liveUserPosition.source === 'gps' || st.liveUserPosition.source === 'simulated') &&
      !st.liveUserPosition.floorId

    try {
      const res = await campusMapApi.getNavigation({
        startNodeId: effectiveQr || st.navStartRoomId || useGpsCoords ? undefined : st.navStartNodeId,
        startRoomId: effectiveQr ? undefined : st.navStartRoomId ?? undefined,
        startQr: effectiveQr,
        startX: useGpsCoords && st.liveUserPosition ? st.liveUserPosition.x : undefined,
        startZ: useGpsCoords && st.liveUserPosition ? st.liveUserPosition.z : undefined,
        targetRoomId,
        algorithm: st.navAlgorithm,
        routeProfile: st.navRouteProfile,
      })
      set({
        navStartPoints: res.startPoints,
        navigationRoute: res.route,
        navigationOpen: true,
        mobileSheetOpen: false,
        mobileSidebarOpen: false,
        walkthroughActive: false,
        walkthroughPlaying: false,
        walkthroughStepIndex: 0,
      })
      if (res.route && !res.route.found && res.route.reason) {
        get().showToast('info', res.route.reason)
      }
    } catch (err) {
      get().showToast('error', err instanceof Error ? err.message : 'Lỗi tính toán tuyến đường 3D.')
    }
  },

  clearNavigationRoute: () =>
    set({
      navigationRoute: null,
      walkthroughActive: false,
      walkthroughPlaying: false,
      walkthroughStepIndex: 0,
    }),

  showToast: (type, text) => set({ toastMessage: { type, text } }),
  clearToast: () => set({ toastMessage: null }),
}))
