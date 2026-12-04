export interface CampusRoleUIPermissions {
  isAdmin: boolean
  isDepartmentStaff: boolean
  isLecturer: boolean
  isStudent: boolean
  /** Students & Lecturers get personal assigned rooms & 1-click navigation */
  hasPersonalRooms: boolean
  /** Only DEPARTMENT_STAFF manages academic defense schedules & conflict resolution (AI-PMS rule) */
  canManageConflicts: boolean
  /** Only Platform ADMIN accesses 3D Spatial Studio */
  canAccessAdminStudio: boolean
  /** Lecturer / Department Staff / Admin can report equipment issues */
  canReportEquipment: boolean
  /** Department Staff & Admin get Semester + Period filters */
  showAcademicPeriodFilters: boolean
}

export function getCampusRolePermissions(roles: readonly string[] | undefined): CampusRoleUIPermissions {
  const normalized = (roles ?? []).map((r) => r.trim().toUpperCase())
  const isAdmin = normalized.includes('ADMIN')
  const isDepartmentStaff = normalized.includes('DEPARTMENT_STAFF')
  const isLecturer = normalized.includes('LECTURER')
  const isStudent = normalized.includes('STUDENT')

  return {
    isAdmin,
    isDepartmentStaff,
    isLecturer,
    isStudent,
    hasPersonalRooms: isStudent || isLecturer,
    canManageConflicts: isDepartmentStaff,
    canAccessAdminStudio: isAdmin,
    canReportEquipment: isLecturer || isDepartmentStaff || isAdmin,
    showAcademicPeriodFilters: isDepartmentStaff || isAdmin,
  }
}

export function getAipmsRoleLabel(role: string): { short: string; label: string; className: string } {
  switch (role.toUpperCase()) {
    case 'STUDENT':
      return { short: 'SV', label: 'Sinh viên', className: 'bg-sky-100 text-sky-800 border-sky-300' }
    case 'LECTURER':
      return { short: 'GV', label: 'Giảng viên', className: 'bg-indigo-100 text-indigo-800 border-indigo-300' }
    case 'SUPERVISOR':
      return { short: 'GVHD', label: 'GV Hướng dẫn', className: 'bg-teal-100 text-teal-800 border-teal-300' }
    case 'COUNCIL_MEMBER':
      return { short: 'HĐ', label: 'Thành viên HĐ', className: 'bg-purple-100 text-purple-800 border-purple-300' }
    case 'REVIEWER':
      return { short: 'Review', label: 'Thẩm định R3', className: 'bg-violet-100 text-violet-800 border-violet-300' }
    case 'DEPARTMENT_STAFF':
      return { short: 'Bộ môn', label: 'Cán bộ Bộ môn', className: 'bg-amber-100 text-amber-900 border-amber-300' }
    case 'ADMIN':
      return { short: 'Admin', label: 'Quản trị nền tảng', className: 'bg-slate-800 text-white border-slate-700' }
    default:
      return { short: role, label: role, className: 'bg-slate-100 text-slate-700 border-slate-300' }
  }
}

export function getCouncilRoleLabel(role: string | null | undefined): string {
  switch ((role ?? '').trim().toUpperCase()) {
    case 'CHAIR':
      return 'Chủ tọa'
    case 'CO_CHAIR':
      return 'Phó chủ tọa'
    case 'SECRETARY':
      return 'Thư ký'
    case 'MEMBER':
      return 'Ủy viên'
    case 'REVIEWER':
      return 'Phản biện'
    case 'OBSERVER':
      return 'Dự thính'
    default:
      return role?.trim() ? role : 'Thành viên'
  }
}
