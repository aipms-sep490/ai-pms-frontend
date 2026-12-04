import React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  Crosshair,
  Menu,
  Navigation,
  RotateCcw,
  Settings,
  UserCircle2,
} from 'lucide-react'
import { useCampusMapStore } from '../store/useCampusMapStore'
import { getAipmsRoleLabel, getCampusRolePermissions } from '../utils/role-permissions'
import { CampusRoomSearch } from './CampusRoomSearch'

export const CampusToolbar: React.FC = () => {
  const navigate = useNavigate()

  const overview = useCampusMapStore((s) => s.overview)
  const semesterId = useCampusMapStore((s) => s.semesterId)
  const periodId = useCampusMapStore((s) => s.periodId)
  const date = useCampusMapStore((s) => s.date)
  const adminMode = useCampusMapStore((s) => s.adminMode)

  const setScopeFilters = useCampusMapStore((s) => s.setScopeFilters)
  const focusMyAssignedRoom = useCampusMapStore((s) => s.focusMyAssignedRoom)
  const navigateToMyRoom = useCampusMapStore((s) => s.navigateToMyRoom)
  const selectBuilding = useCampusMapStore((s) => s.selectBuilding)
  const setAdminMode = useCampusMapStore((s) => s.setAdminMode)
  const setMobileSidebarOpen = useCampusMapStore((s) => s.setMobileSidebarOpen)

  const perms = getCampusRolePermissions(overview?.actorRoles)
  const semesters = overview?.semesters ?? []
  const periods = (overview?.periods ?? []).filter((p) => !semesterId || p.semesterId === semesterId)

  const handleBackToAipms = () => {
    if (window.history.length > 2) {
      navigate(-1)
    } else {
      navigate('/')
    }
  }

  return (
    <header className="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 shadow-sm">
      {/* Left: Back to AI-PMS + Brand */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          aria-label="Mở danh sách tòa nhà & tầng"
          className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50 lg:hidden cursor-pointer"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={handleBackToAipms}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700 transition cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Quay lại AI-PMS</span>
        </button>

        <div className="h-5 w-px bg-slate-200 hidden sm:block" />

        <button
          type="button"
          onClick={() => {
            void selectBuilding(null)
          }}
          className="flex items-center gap-2 text-left cursor-pointer"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-sm">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="text-xs font-extrabold tracking-tight text-slate-900">
              ĐẠI HỌC FPT <span className="text-orange-600">ĐÀ NẴNG</span>
            </div>
            <div className="text-xs font-medium text-slate-500">Bản đồ Trường 3D • AI-PMS</div>
          </div>
        </button>
      </div>

      {/* Center: Room Search + Academic Filters */}
      <div className="flex flex-1 flex-wrap items-center justify-center gap-1.5 min-w-[200px]">
        <CampusRoomSearch />

        {perms.showAcademicPeriodFilters && semesters.length > 0 && (
          <select
            value={semesterId ?? ''}
            onChange={(e) => {
              const nextSem = e.target.value ? Number(e.target.value) : null
              const firstPeriod = (overview?.periods ?? []).find((p) => !nextSem || p.semesterId === nextSem)
              void setScopeFilters({ semesterId: nextSem, periodId: firstPeriod?.id ?? null })
            }}
            aria-label="Chọn học kỳ"
            className="hidden md:block shrink-0 min-w-[100px] whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-orange-500 focus:bg-white focus:outline-none"
          >
            <option value="">Tất cả học kỳ</option>
            {semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code}
              </option>
            ))}
          </select>
        )}

        {perms.showAcademicPeriodFilters && periods.length > 0 && (
          <select
            value={periodId ?? ''}
            onChange={(e) => {
              void setScopeFilters({ periodId: e.target.value ? Number(e.target.value) : null })
            }}
            aria-label="Chọn đợt đồ án"
            className="hidden xl:block shrink-0 max-w-[190px] whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-orange-500 focus:bg-white focus:outline-none"
          >
            <option value="">Tất cả đợt đồ án</option>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        )}

        <input
          type="date"
          value={date}
          onChange={(e) => {
            void setScopeFilters({ date: e.target.value })
          }}
          aria-label="Chọn ngày xem lịch"
          className="hidden sm:block rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 focus:border-orange-500 focus:bg-white focus:outline-none"
        />
      </div>

      {/* Right: Role-Scoped Actions & Real AI-PMS User Identity */}
      <div className="flex items-center gap-1.5">
        {perms.hasPersonalRooms && (
          <>
            <button
              type="button"
              onClick={() => {
                void focusMyAssignedRoom()
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-orange-600 transition cursor-pointer whitespace-nowrap"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Phòng của tôi</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void navigateToMyRoom()
              }}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-100 transition cursor-pointer whitespace-nowrap"
            >
              <Navigation className="h-3.5 w-3.5" />
              <span>Chỉ đường phòng tôi</span>
            </button>
          </>
        )}

        {perms.canAccessAdminStudio && (
          <button
            type="button"
            onClick={() => setAdminMode(!adminMode)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              adminMode
                ? 'bg-slate-900 text-orange-400 shadow'
                : 'border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Quản trị 3D</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            void selectBuilding(null)
          }}
          title="Đặt lại góc nhìn toàn trường (Phím R)"
          className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        {overview && (
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
            <UserCircle2 className="h-4 w-4 text-orange-500 shrink-0" />
            <div className="hidden md:block leading-tight">
              <div className="text-xs font-bold text-slate-900 max-w-[140px] truncate">
                {overview.actorFullName}
              </div>
              <div className="flex gap-1">
                {overview.actorRoles.slice(0, 2).map((r) => (
                  <span key={r} className="text-xs font-bold text-orange-600">
                    {getAipmsRoleLabel(r).short}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  )
}
