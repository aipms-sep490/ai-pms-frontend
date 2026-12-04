import { describe, expect, it } from 'vitest'
import { getAipmsRoleLabel, getCampusRolePermissions } from '../utils/role-permissions'
import { resolveRoomVisualStyle } from '../utils/room-colors'
import { formatDistanceVi, FPT_DANANG_GEO_CENTER, projectGpsToCampus3D } from '../utils/campus-geo'

describe('Campus Map AI-PMS RBAC Permissions', () => {
  it('grants personal room navigation only to STUDENT and LECTURER', () => {
    const student = getCampusRolePermissions(['STUDENT'])
    expect(student.hasPersonalRooms).toBe(true)
    expect(student.canManageConflicts).toBe(false)
    expect(student.canAccessAdminStudio).toBe(false)
    expect(student.canReportEquipment).toBe(false)

    const lecturer = getCampusRolePermissions(['LECTURER'])
    expect(lecturer.hasPersonalRooms).toBe(true)
    expect(lecturer.canReportEquipment).toBe(true)
    expect(lecturer.canManageConflicts).toBe(false)
    expect(lecturer.canAccessAdminStudio).toBe(false)
  })

  it('keeps DEPARTMENT_STAFF academic scheduling distinct from Platform ADMIN 3D studio', () => {
    const staff = getCampusRolePermissions(['DEPARTMENT_STAFF'])
    expect(staff.canManageConflicts).toBe(true)
    expect(staff.canAccessAdminStudio).toBe(false)
    expect(staff.showAcademicPeriodFilters).toBe(true)

    const admin = getCampusRolePermissions(['ADMIN'])
    expect(admin.canAccessAdminStudio).toBe(true)
    expect(admin.canManageConflicts).toBe(false)
    expect(admin.hasPersonalRooms).toBe(false)
  })

  it('formats Vietnamese labels for AI-PMS roles', () => {
    expect(getAipmsRoleLabel('STUDENT').label).toBe('Sinh viên')
    expect(getAipmsRoleLabel('DEPARTMENT_STAFF').label).toBe('Cán bộ Bộ môn')
    expect(getAipmsRoleLabel('ADMIN').label).toBe('Quản trị nền tảng')
  })
})

describe('Campus Room Visual Status Precedence', () => {
  it('prioritizes CONFLICT > MAINTENANCE > MY_ASSIGNED > IN_USE > UPCOMING > AVAILABLE', () => {
    expect(
      resolveRoomVisualStyle({
        operationalState: 'ACTIVE',
        scheduleState: 'IN_USE_SCHEDULED',
        assignmentState: 'ASSIGNED_TO_ME',
        hasConflict: true,
        conflictCount: 1,
        userRolesInRoom: ['STUDENT'],
        activeScheduleCount: 2,
      }).key,
    ).toBe('CONFLICT')

    expect(
      resolveRoomVisualStyle({
        operationalState: 'MAINTENANCE',
        scheduleState: 'FREE',
        assignmentState: 'ASSIGNED_TO_ME',
        hasConflict: false,
        conflictCount: 0,
        userRolesInRoom: [],
        activeScheduleCount: 0,
      }).key,
    ).toBe('UNAVAILABLE')

    expect(
      resolveRoomVisualStyle({
        operationalState: 'ACTIVE',
        scheduleState: 'UPCOMING',
        assignmentState: 'ASSIGNED_TO_ME',
        hasConflict: false,
        conflictCount: 0,
        userRolesInRoom: ['STUDENT'],
        activeScheduleCount: 1,
      }).key,
    ).toBe('MY_ASSIGNED')

    expect(
      resolveRoomVisualStyle({
        operationalState: 'ACTIVE',
        scheduleState: 'FREE',
        assignmentState: 'NONE',
        hasConflict: false,
        conflictCount: 0,
        userRolesInRoom: [],
        activeScheduleCount: 0,
      }).key,
    ).toBe('AVAILABLE')
  })
})

describe('Campus GPS Geo Projection', () => {
  it('detects inside-campus coordinates and maps to nearest FPT anchor', () => {
    const inside = projectGpsToCampus3D(FPT_DANANG_GEO_CENTER.lat, FPT_DANANG_GEO_CENTER.lng)
    expect(inside.insideCampus).toBe(true)
    expect(inside.distanceToCampusM).toBe(0)
    expect(inside.nearestAnchorId).toBeTruthy()
  })

  it('gracefully falls back to main gate when user is far outside campus', () => {
    const outside = projectGpsToCampus3D(16.0544, 108.2022) // Da Nang city center
    expect(outside.insideCampus).toBe(false)
    expect(outside.distanceToCampusM).toBeGreaterThan(5000)
    expect(outside.nearestAnchorId).toBe('nav-gate-main')
    expect(formatDistanceVi(outside.distanceToCampusM)).toContain('km')
    expect(formatDistanceVi(145)).toBe('145 m')
  })
})
