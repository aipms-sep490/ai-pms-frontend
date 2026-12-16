import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { SupervisorDashboardPage } from './SupervisorDashboardPage'

const api = vi.hoisted(() => ({ getSupervisorDashboard: vi.fn(), getActorDashboard: vi.fn() }))
vi.mock('../api/dashboard-api', () => ({ getSupervisorDashboard: api.getSupervisorDashboard, getActorDashboard: api.getActorDashboard }))

const dashboard = {
  asOfUtc: '2026-09-28T00:00:00Z',
  workload: { hasProfile: true, isAvailable: true, assignedProjects: 2, profileMaxActiveProjects: 4 },
  projectStates: [{ status: 'ACTIVE', count: 2 }], pendingProgressReviews: 1, overdueTasks: 1,
  projects: { items: [{ id: 7, code: 'PRJ-7', title: 'Dashboard contract', status: 'ACTIVE', teamId: 2, semesterId: 1, pendingProgressReviews: 1, departmentId: 1, departmentName: 'SE', majors: [], supervisor: { userId: 4, name: 'GV A' }, analysis: { dataStatus: 'READY', riskLevel: 'HIGH', trendStatus: 'UP', progressSummary: { progressPercentage: 50, overdueTasks: 1, blockedTasks: 0 } } }], page: 1, pageSize: 10, totalCount: 22, totalPages: 3 },
}

beforeEach(() => { vi.clearAllMocks(); api.getSupervisorDashboard.mockResolvedValue(dashboard); api.getActorDashboard.mockRejectedValue(new Error('not under test')) })
afterEach(cleanup)

describe('SupervisorDashboardPage', () => {
  it('shows a single unified KPI strip from supervisor workload without duplicate ActorDashboardCard (T06)', async () => {
    render(<MemoryRouter><SupervisorDashboardPage /></MemoryRouter>)
    await screen.findByText('Đồ án được phân công')
    const tiles = screen.getByRole('list', { name: 'Chỉ số tổng quan' })
    expect(tiles.querySelectorAll('[data-hero="true"]')).toHaveLength(1)
    expect(tiles.querySelector('[data-hero="true"]')?.textContent).toContain('2')
    expect(screen.getByText(/2\/4/)).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Tổng quan nhanh' })).toBeNull()
    expect(api.getActorDashboard).not.toHaveBeenCalled()
  })
  it('uses the backend filter contract for status and pagination', async () => {
    let finish!: (value: typeof dashboard) => void
    api.getSupervisorDashboard.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    render(<MemoryRouter><SupervisorDashboardPage /></MemoryRouter>)
    await waitFor(() => expect(api.getSupervisorDashboard).toHaveBeenCalledWith({ page: 1, pageSize: 10 }))
    expect(screen.queryByRole('link', { name: 'Mở không gian đồ án' })).toBeNull()
    await act(async () => finish(dashboard))
    expect(await screen.findByRole('link', { name: 'Mở không gian đồ án' })).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'ACTIVE' } })
    await waitFor(() => expect(api.getSupervisorDashboard).toHaveBeenLastCalledWith({ page: 1, pageSize: 10, status: 'ACTIVE' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Trang sau' }))
    await waitFor(() => expect(api.getSupervisorDashboard).toHaveBeenLastCalledWith({ page: 2, pageSize: 10, status: 'ACTIVE' }))
  })
  it('hides outdated project data when refresh fails', async () => {
    render(<MemoryRouter><SupervisorDashboardPage /></MemoryRouter>)
    await screen.findByText('PRJ-7 · Dashboard contract')
    api.getSupervisorDashboard.mockRejectedValueOnce(new Error('network'))
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    await screen.findByRole('alert')
    expect(screen.queryByText('PRJ-7 · Dashboard contract')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Mở không gian đồ án' })).toBeNull()
  })

  it('renders Action Inbox when projects have pending reviews or overdue tasks', async () => {
    render(<MemoryRouter><SupervisorDashboardPage /></MemoryRouter>)
    const inboxRegion = await screen.findByRole('region', { name: 'Hộp thư duyệt nhanh' })
    expect(inboxRegion).toBeTruthy()
    expect(within(inboxRegion).getByText(/Hộp thư duyệt nhanh & Việc khẩn cấp/)).toBeTruthy()
    expect(within(inboxRegion).getByText('1 báo cáo chờ duyệt')).toBeTruthy()
    expect(within(inboxRegion).getByRole('link', { name: /Xem & Duyệt báo cáo/ })).toBeTruthy()
  })

  it('restores a read-only workspace link for COMPLETED and ARCHIVED projects', async () => {
    api.getSupervisorDashboard.mockResolvedValueOnce({
      ...dashboard,
      projects: {
        ...dashboard.projects,
        items: [{ ...dashboard.projects.items[0], id: 9, code: 'PRJ-9', status: 'COMPLETED', pendingProgressReviews: 0 }],
      },
    })
    render(<MemoryRouter><SupervisorDashboardPage /></MemoryRouter>)
    const link = await screen.findByRole('link', { name: /Xem hồ sơ \(Chỉ xem\)/ })
    expect(link.getAttribute('href')).toBe('/supervisor/projects/9/workspace')
  })
})
