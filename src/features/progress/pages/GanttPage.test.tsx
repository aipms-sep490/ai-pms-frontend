import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ExecutionAccessProvider } from '../../execution/context/ExecutionAccessProvider'
import { GanttPage } from './GanttPage'
const api = vi.hoisted(() => ({
  getProjectTimeline: vi.fn(),
  getProjectProgressSummary: vi.fn(),
  getMilestone: vi.fn(),
  updateMilestone: vi.fn(),
}))
vi.mock('../../../services/service-gateway', () => ({
  services: {
    task: { getProjectTimeline: api.getProjectTimeline, getProjectProgressSummary: api.getProjectProgressSummary },
    milestone: { getMilestone: api.getMilestone, updateMilestone: api.updateMilestone },
  },
}))
const m = {id:3,title:'Khởi động',status:'IN_PROGRESS',sortOrder:0,progressPercentage:50,startDate:'2026-09-01',dueDate:'2026-09-30',tasks:[{id:8,title:'Phân tích yêu cầu',status:'TODO',startAt:null,dueAt:'2026-09-10T17:30:00',assignees:[],dependencies:[]}]}
function renderPage(canManageStructure = false, actor: 'student' | 'supervisor' = 'student') {
  const supervisor = actor === 'supervisor' ? ({ isPrimary: true, assignmentType: 'PRIMARY', endedAt: null } as never) : undefined
  const routeBase = actor === 'supervisor' ? '/supervisor/projects/9' : '/project'
  const executionCapabilities = {
    status: 'ready' as const,
    get: (code: string) => ({
      state: (code === 'create_task' || actor === 'supervisor') ? 'allowed' as const : 'denied' as const,
      allowed: code === 'create_task' || (actor === 'supervisor' && canManageStructure),
      reasons: [],
    }),
  }
  return render(
    <MemoryRouter>
      <ExecutionAccessProvider value={{ project: { id: 9 } as never, actor, supervisor, currentUserId: 2, canManageStructure, executionCapabilities, routeBase }}>
        <GanttPage />
      </ExecutionAccessProvider>
    </MemoryRouter>,
  )
}
beforeEach(() => {api.getProjectTimeline.mockResolvedValue({projectId:9,milestones:[m]});api.getProjectProgressSummary.mockResolvedValue({projectId:9,progressPercentage:50,doneTasks:2,totalTasks:4,overdueTasks:1,blockedTasks:1})})
afterEach(() => {cleanup();vi.resetAllMocks()})
describe('GanttPage', () => {
  it('shows milestones by default and actual tasks on demand', async () => {
    renderPage(); await screen.findByRole('link', {name:'Khởi động'}); expect(screen.queryByText('Phân tích yêu cầu')).toBeNull()
    fireEvent.click(screen.getByRole('button', {name:'Cả công việc'}))
    expect(screen.getByRole('link', {name:'Phân tích yêu cầu'}).getAttribute('href')).toBe('/project/tasks/8')
    expect(screen.getByRole('img', {name:'Phân tích yêu cầu: Hạn: 11/09/2026'})).toBeTruthy()
    expect(screen.getByRole('img', {name:/Khởi động:.*50% hoàn thành/})).toBeTruthy()
  })
  it('keeps undated tasks accessible without inventing dates', async () => {
    api.getProjectTimeline.mockResolvedValue({projectId:9,milestones:[{...m,startDate:null,dueDate:null,tasks:[{...m.tasks[0],dueAt:null}]}]})
    renderPage(); await screen.findByRole('link', {name:'Khởi động'}); fireEvent.click(screen.getByRole('button', {name:'Cả công việc'}))
    expect(screen.getByText('Phân tích yêu cầu')).toBeTruthy(); expect(screen.queryByRole('img')).toBeNull()
  })
  it('keeps timeline when summary fails instead of manufacturing zero statistics', async () => {
    api.getProjectProgressSummary.mockRejectedValue(new Error('offline')); renderPage()
    await screen.findByRole('link', {name:'Khởi động'}); expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByText('tiến độ chung')).toBeNull()
  })
  it('supports day zoom, expand-all toggle, and interactive milestone quick-schedule drawer for primary supervisor', async () => {
    api.getMilestone.mockResolvedValue({ ...m, description: null, concurrencyToken: 'tok-1' })
    api.updateMilestone.mockResolvedValue({ ...m, dueDate: '2026-10-03', concurrencyToken: 'tok-2' })
    renderPage(true, 'supervisor')
    await screen.findByRole('link', { name: 'Khởi động' })
    fireEvent.click(screen.getByRole('button', { name: 'Theo ngày' }))
    expect(screen.getByRole('button', { name: 'Theo ngày' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng tất cả' }))
    expect(screen.getByRole('link', { name: 'Phân tích yêu cầu' })).toBeTruthy()
    fireEvent.click(screen.getByRole('img', { name: /Khởi động:.*50% hoàn thành/ }))
    expect(await screen.findByRole('heading', { name: 'Điều chỉnh lịch mốc nhanh' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '+3 ngày hạn' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu lịch mốc' }))
    expect(await screen.findByText('Đã cập nhật lịch trình mốc đồ án.')).toBeTruthy()
    expect(api.updateMilestone).toHaveBeenCalledWith(3, expect.objectContaining({ dueDate: '2026-10-03', concurrencyToken: 'tok-1' }))
  })

  it('keeps milestone schedule and status read-only for student leader while allowing task creation inside the milestone', async () => {
    renderPage(true, 'student')
    await screen.findByRole('link', { name: 'Khởi động' })
    fireEvent.click(screen.getByRole('img', { name: /Khởi động:.*50% hoàn thành/ }))
    expect(await screen.findByText(/Thời gian và trạng thái mốc do Bộ môn \/ GVHD quản lý/)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Điều chỉnh lịch mốc nhanh' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Lưu lịch mốc' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Thêm việc' })).toBeTruthy()
  })

  it('shows execution window in the milestone schedule drawer and blocks out-of-window dates', async () => {
    const milestoneSvc = (await import('../../../services/service-gateway')).services.milestone as unknown as Record<string, ReturnType<typeof vi.fn>>
    milestoneSvc.getProjectExecutionWindow = vi.fn().mockResolvedValue({
      projectPeriodId: 10, code: 'DST-EXEC-20261024', name: 'Đợt thực hiện', startDate: '2026-10-23', endDate: '2026-11-30',
    })
    api.getMilestone.mockResolvedValue({ ...m, startDate: '2026-10-25', dueDate: '2026-11-10', description: null, concurrencyToken: 'tok-1' })
    renderPage(true, 'supervisor')
    await screen.findByRole('link', { name: 'Khởi động' })
    fireEvent.click(screen.getByRole('img', { name: /Khởi động:.*50% hoàn thành/ }))
    expect(await screen.findByText(/23\/10\/2026 – 30\/11\/2026/)).toBeTruthy()
    const dueInput = screen.getByLabelText('Hạn hoàn thành')
    fireEvent.change(dueInput, { target: { value: '2026-12-17' } })
    fireEvent.submit(dueInput.closest('form')!)
    expect((await screen.findByRole('alert')).textContent).toContain('23/10/2026 – 30/11/2026')
    expect(api.updateMilestone).not.toHaveBeenCalled()
    delete milestoneSvc.getProjectExecutionWindow
  })
})
