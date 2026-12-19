import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ExecutionAccessProvider } from '../../execution/context/ExecutionAccessProvider'
import { MilestoneDetailPage } from './MilestoneDetailPage'
const api = vi.hoisted(() => ({ getProjectMilestones: vi.fn(), getProjectMilestoneProgress: vi.fn(), createMilestone: vi.fn(), updateMilestone: vi.fn(), deleteMilestone: vi.fn(), reorderMilestones: vi.fn() }))
vi.mock('../../../services/service-gateway', () => ({ services: { milestone: api } }))
const m = { id:3,projectId:9,title:'Khởi động',description:'Thống nhất phạm vi đề tài, phân công WBS và bàn giao SRS sơ bộ.',status:'IN_PROGRESS',sortOrder:0,concurrencyToken:'milestone-token' }
const capabilities = (allowed: boolean) => ({ status: 'ready' as const, get: () => ({ state: allowed ? 'allowed' as const : 'denied' as const, allowed, reasons: [] }) })
function renderPage(
  manage: boolean,
  path = '/project/milestones/3',
  allowed = manage,
  actor: 'student' | 'supervisor' = manage ? 'supervisor' : 'student',
) {
  const supervisor = actor === 'supervisor' ? ({ isPrimary: true, assignmentType: 'PRIMARY', endedAt: null } as never) : undefined
  const routeBase = actor === 'supervisor' ? '/supervisor/projects/9' : '/project'
  const routePath = actor === 'supervisor' ? '/supervisor/projects/9/milestones/:milestoneId?' : '/project/milestones/:milestoneId?'
  const actualPath = actor === 'supervisor' ? path.replace('/project', '/supervisor/projects/9') : path
  return render(
    <MemoryRouter initialEntries={[actualPath]}>
      <ExecutionAccessProvider value={{ project: { id: 9 } as never, actor, supervisor, currentUserId: 2, canManageStructure: manage, executionCapabilities: capabilities(allowed), routeBase }}>
        <Routes><Route path={routePath} element={<MilestoneDetailPage />} /></Routes>
      </ExecutionAccessProvider>
    </MemoryRouter>,
  )
}
beforeEach(() => { api.getProjectMilestones.mockResolvedValue([m]); api.getProjectMilestoneProgress.mockResolvedValue([{milestoneId:3,totalTasks:4,doneTasks:2,progressPercentage:50}]) })
afterEach(() => { cleanup(); vi.resetAllMocks() })
describe('MilestoneDetailPage', () => {
  it('shows real progress without structural controls for ordinary members', async () => {
    renderPage(false); expect(await screen.findByText('2/4 việc hoàn thành · 50%')).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50')
    expect(screen.queryByRole('button', {name:'Chỉnh sửa'})).toBeNull()
  })
  it('does not turn unknown progress into zero', async () => {
    api.getProjectMilestoneProgress.mockRejectedValue(new Error('offline')); renderPage(true)
    expect(await screen.findByText('Chưa có số liệu tiến độ')).toBeTruthy()
    expect(screen.queryByRole('progressbar')).toBeNull(); expect(screen.queryByRole('button', {name:'Xóa mốc'})).toBeNull()
  })
  it('does not fall back to the first milestone for an invalid ID', async () => {
    renderPage(false,'/project/milestones/999'); expect(await screen.findByText('Không tìm thấy mốc đồ án')).toBeTruthy()
    expect(screen.queryByRole('heading', {name:'Khởi động'})).toBeNull()
  })
  it('retains the draft after failed creation', async () => {
    api.createMilestone.mockRejectedValue(new Error('offline')); renderPage(true,'/project/milestones')
    await screen.findByText('Khởi động'); fireEvent.click(screen.getByRole('button', {name:'Tạo mốc'}))
    fireEvent.change(screen.getByRole('textbox', {name:'Tên mốc'}), {target:{value:'Kiểm thử nghiệm thu'}})
    fireEvent.submit(screen.getByRole('textbox', {name:'Tên mốc'}).closest('form')!)
    await screen.findByRole('alert'); expect((screen.getByRole('textbox', {name:'Tên mốc'}) as HTMLInputElement).value).toBe('Kiểm thử nghiệm thu')
    expect(api.createMilestone).toHaveBeenCalledWith(expect.objectContaining({projectId:9,title:'Kiểm thử nghiệm thu',sortOrder:1}))
  })
  it('keeps the create CTA fail-closed when the backend denies a leader', async () => {
    renderPage(true, '/project/milestones', false); await screen.findByText('Khởi động')
    expect(screen.queryByRole('button', { name: 'Tạo mốc' })).toBeNull()
  })
  it('sends the complete changed ordering after moving a named milestone', async () => {
    api.getProjectMilestones.mockResolvedValue([m,{...m,id:4,title:'Nghiệm thu',sortOrder:1}]); api.reorderMilestones.mockResolvedValue(undefined)
    renderPage(true,'/project/milestones'); fireEvent.click(await screen.findByRole('button', {name:'Đổi thứ tự'}))
    fireEvent.click(screen.getByRole('button', {name:'Đưa Nghiệm thu lên'})); fireEvent.click(screen.getByRole('button', {name:'Lưu thứ tự'}))
    await vi.waitFor(() => expect(api.reorderMilestones).toHaveBeenCalledWith(9,[{milestoneId:4,sortOrder:0,concurrencyToken:'milestone-token'},{milestoneId:3,sortOrder:1,concurrencyToken:'milestone-token'}]))
  })
  it('does not manufacture milestones for an empty project', async () => {
    api.getProjectMilestones.mockResolvedValue([]); renderPage(false,'/project/milestones')
    await screen.findByText('Nhóm chưa có mốc đồ án'); expect(api.createMilestone).not.toHaveBeenCalled()
  })
  it('hides all milestone create, edit, delete, reorder, and quick-complete controls for a student leader', async () => {
    api.getProjectMilestones.mockResolvedValue([m, { ...m, id: 4, title: 'Nghiệm thu', sortOrder: 1 }])
    api.getProjectMilestoneProgress.mockResolvedValue([
      { milestoneId: 3, totalTasks: 2, doneTasks: 2, progressPercentage: 100 },
      { milestoneId: 4, totalTasks: 0, doneTasks: 0, progressPercentage: 0 },
    ])
    renderPage(true, '/project/milestones', true, 'student')
    await screen.findByText('Khởi động')
    expect(screen.queryByRole('button', { name: 'Tạo mốc' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Đổi thứ tự' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Chốt hoàn thành' })).toBeNull()
    cleanup()

    renderPage(true, '/project/milestones/3', true, 'student')
    await screen.findByText('2/2 việc hoàn thành · 100%')
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Chốt hoàn thành' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Xóa mốc' })).toBeNull()
    expect(screen.getByRole('link', { name: /Xem công việc của mốc/ })).toBeTruthy()
  })
  it('displays execution window bounds and blocks out-of-window milestone dates before submission', async () => {
    const apiWithWindow = api as Record<string, ReturnType<typeof vi.fn>>
    apiWithWindow.getProjectExecutionWindow = vi.fn().mockResolvedValue({
      projectPeriodId: 10, code: 'DST-EXEC-20261024', name: 'Đợt thực hiện', startDate: '2026-10-23', endDate: '2026-11-30',
    })
    renderPage(true, '/project/milestones')
    await screen.findByText('Khởi động')
    fireEvent.click(screen.getByRole('button', { name: 'Tạo mốc' }))
    expect(await screen.findByText(/23\/10\/2026 – 30\/11\/2026/)).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Tên mốc' }), { target: { value: 'Mốc sai ngày' } })
    fireEvent.change(screen.getByLabelText('Bắt đầu dự kiến'), { target: { value: '2025-02-10' } })
    fireEvent.change(screen.getByLabelText('Hạn hoàn thành'), { target: { value: '2025-02-28' } })
    fireEvent.submit(screen.getByRole('textbox', { name: 'Tên mốc' }).closest('form')!)
    expect(await screen.findByText(/Ngày bắt đầu mốc phải nằm trong khung đợt thực hiện \(23\/10\/2026 – 30\/11\/2026\)/)).toBeTruthy()
    expect(api.createMilestone).not.toHaveBeenCalled()
    delete apiWithWindow.getProjectExecutionWindow
  })
  it('shows milestone descriptions on both the list view and the detail view for students', async () => {
    renderPage(false, '/project/milestones', false, 'student')
    expect(await screen.findByText('Thống nhất phạm vi đề tài, phân công WBS và bàn giao SRS sơ bộ.')).toBeTruthy()
    cleanup()
    renderPage(false, '/project/milestones/3', false, 'student')
    expect(await screen.findByText('Mô tả & mục tiêu mốc')).toBeTruthy()
    expect(screen.getByText('Thống nhất phạm vi đề tài, phân công WBS và bàn giao SRS sơ bộ.')).toBeTruthy()
  })

  it('keeps READY_TO_CLOSE and IN_PROGRESS tab counts mutually exclusive (4/4) and displays Box Voting badge on Milestone 4', async () => {
    api.getProjectMilestones.mockResolvedValue([
      { ...m, id: 1, title: 'Mốc 1', status: 'IN_PROGRESS', sortOrder: 0 },
      { ...m, id: 2, title: 'Mốc 2', status: 'IN_PROGRESS', sortOrder: 1 },
      { ...m, id: 3, title: 'Mốc 3', status: 'IN_PROGRESS', sortOrder: 2 },
      { ...m, id: 4, title: 'Mốc 4 — Hoàn thiện & Đánh giá chéo', status: 'IN_PROGRESS', sortOrder: 3 },
    ])
    api.getProjectMilestoneProgress.mockResolvedValue([
      { milestoneId: 1, totalTasks: 2, doneTasks: 2, progressPercentage: 100 },
      { milestoneId: 2, totalTasks: 2, doneTasks: 1, progressPercentage: 50 },
      { milestoneId: 3, totalTasks: 2, doneTasks: 0, progressPercentage: 0 },
      { milestoneId: 4, totalTasks: 2, doneTasks: 0, progressPercentage: 0 },
    ])
    renderPage(false, '/project/milestones', false, 'student')
    await screen.findByText('Mốc 1')
    expect(screen.getByRole('tab', { name: /Tất cả.*4/ })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Đã xong 100% việc.*1/ })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Đang thực hiện.*3/ })).toBeTruthy()
    expect(screen.getByText('Đánh giá chéo')).toBeTruthy()
  })

  it('uses unified StatTileRow, removes redundant panel heading when not reordering, and hosts reorder in FilterToolbar', async () => {
    api.getProjectMilestones.mockResolvedValue([m, { ...m, id: 4, title: 'Nghiệm thu', sortOrder: 1 }])
    const { container } = renderPage(true, '/project/milestones')
    await screen.findByText('Nghiệm thu')
    expect(container.querySelector('.ws-metric-strip--unified')).not.toBeNull()
    expect(container.querySelector('.ex-panel-heading')).toBeNull()
    const reorderBtn = screen.getByRole('button', { name: 'Đổi thứ tự' })
    expect(reorderBtn.closest('.ft-bar')).not.toBeNull()
    fireEvent.click(reorderBtn)
    expect(container.querySelector('.ex-panel-heading')).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'Sắp xếp thứ tự mốc đồ án' })).toBeTruthy()
  })
})
