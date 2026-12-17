import { describe, it, expect } from 'vitest'
import { mvpRoutes, getStudentNavItems, getBreadcrumbForPath } from './routes.config'
import { env } from '../config/env'

describe('routes.config (V5.2)', () => {
  it('defines unique route paths and unique IDs', () => {
    const paths = mvpRoutes.map((r) => r.path)
    const ids = mvpRoutes.map((r) => r.id)
    expect(new Set(paths).size).toBe(mvpRoutes.length)
    expect(new Set(ids).size).toBe(mvpRoutes.length)
  })

  it('returns student workspace items and 2 management overview entries', () => {
    const { workspaceItems, managementItems } = getStudentNavItems()
    expect(workspaceItems).toHaveLength(env.aiAdvisoryEnabled || env.aiProgressRiskEnabled ? 10 : 9)
    expect(managementItems.map((m) => m.path)).toEqual(['/lecturer/projects', '/department/control-tower'])
  })

  describe('getBreadcrumbForPath', () => {
    it.each([
      ['/', 'Tổng quan lộ trình'],
      ['/project/home', 'Tổng quan lộ trình'],
      ['/project/profile-team', 'Nhóm, Hồ sơ & Cam kết'],
      ['/project/stages', 'Tiến trình Chặng 1–3'],
      ['/project/tasks', 'Công việc'],
      ['/project/meetings', 'Lịch họp & Biên bản'],
      ['/project/reports', 'Báo cáo tiến độ tuần'],
      ['/project/rubrics', 'Tiêu chí & Gợi ý Khoa'],
      ['/project/peer-contribution', 'Đánh giá chéo Mốc 4'],
      ['/project/final-handover', 'Bàn giao cuối & FAP'],
      ['/project/result', 'Kết quả — FAP'],
      ['/lecturer/inbox', 'Việc cần xử lý'],
      ['/lecturer/projects', 'Đồ án phụ trách'],
      ['/lecturer/stage-reviews', 'Phản biện Chặng'],
      ['/lecturer/availability', 'Lịch bận & Lịch .ics'],
      ['/department/control-tower', 'Tổng quan & Danh mục'],
      ['/department/students', 'Sinh viên & Nhóm'],
      ['/department/student-operations', 'Nhập sinh viên & Ghép nhóm'],
      ['/department/supervisors', 'Điều phối Giảng viên'],
      ['/department/academic-setup', 'Cấu hình Học vụ (6 Tab)'],
      ['/department/stage-reviews', 'Điều phối Chặng 1–3'],
      ['/department/council-proposals', 'Đề xuất Hội đồng (.xlsx)'],
      ['/admin/users', 'Quản trị tài khoản'],
      ['/admin/organization', 'Tổ chức & Bộ môn'],
      ['/admin/semesters', 'Học kỳ & Cổng FPTU'],
      ['/admin/audit-security', 'Kiểm toán & Quyền'],
      ['/admin/ai-telemetry', 'Giám sát & Cờ AI'],
    ])('resolves %s to clean Option A Vietnamese breadcrumb %s', (path, expected) => {
      expect(getBreadcrumbForPath(path)).toBe(expected)
    })

    it('returns fallback title for unknown or removed V4 routes', () => {
      expect(getBreadcrumbForPath('/unknown/route')).toBe('Trang không tồn tại')
      expect(getBreadcrumbForPath('/campus-map')).toBe('Trang không tồn tại')
      expect(getBreadcrumbForPath('/evaluator/workspace')).toBe('Trang không tồn tại')
      expect(getBreadcrumbForPath('/project/cold-reports')).toBe('Trang không tồn tại')
    })
  })
})
