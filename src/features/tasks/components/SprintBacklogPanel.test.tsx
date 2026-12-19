import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SprintBacklogPanel } from './SprintBacklogPanel'
import type { SprintDto, TaskDto } from '../../../types/backend'

const api = vi.hoisted(() => ({
  getProjectSprints: vi.fn(),
  getTaskBoard: vi.fn(),
  createSprint: vi.fn(),
  startSprint: vi.fn(),
  completeSprint: vi.fn(),
  saveTaskBoard: vi.fn(),
  getSprintBurndown: vi.fn(),
}))
vi.mock('../../../services/api/tasks.api', () => api)

const task = (id: number, over: Partial<TaskDto>): TaskDto => ({
  id,
  milestoneId: 1,
  title: `T${id}`,
  status: 'TODO',
  createdBy: 1,
  createdByFullName: 'x',
  createdAt: '',
  updatedAt: '',
  assignees: [],
  dependencies: [],
  ...over,
})

const sprint = (over: Partial<SprintDto>): SprintDto => ({
  id: 1,
  projectId: 9,
  name: 'Sprint 1',
  status: 'PLANNED',
  startAt: '2026-10-01',
  endAt: '2026-10-14',
  concurrencyToken: 'sprint-ct',
  canEdit: true,
  canStart: true,
  canComplete: false,
  ...over,
})

const render_ = (canManage = true) =>
  render(
    <MemoryRouter>
      <SprintBacklogPanel projectId={9} routeBase="/project" canManage={canManage} />
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  api.getProjectSprints.mockResolvedValue({ items: [sprint({})], page: 1, pageSize: 50, totalCount: 1 })
  api.getTaskBoard.mockResolvedValue({
    items: [
      task(10, { sprintId: 1, storyPoints: 5, status: 'IN_PROGRESS', concurrencyToken: 'task-10-ct' }),
      task(11, { sprintId: null, concurrencyToken: 'task-11-ct' }),
    ],
    page: 1,
    pageSize: 100,
    totalCount: 2,
  })
  api.getSprintBurndown.mockResolvedValue({ sprintId: 1, points: [], complete: false })
})
afterEach(cleanup)

describe('SprintBacklogPanel', () => {
  it('hides management controls completely in read-only mode instead of rendering disabled dropdowns and buttons', async () => {
    render_(false)
    const backlog = await screen.findByRole('region', { name: 'Kho việc chưa xếp đợt' })
    expect(screen.queryByRole('button', { name: /Tạo đợt mới/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Bắt đầu đợt' })).toBeNull()
    expect(within(backlog).queryByRole('combobox')).toBeNull()
    expect(within(backlog).queryByRole('button', { name: 'Điểm & nhãn' })).toBeNull()
    expect(within(backlog).getByRole('link', { name: 'T11' })).toBeTruthy()
  })

  it('keeps unsaved labels visible after the server rejects a planning update', async () => {
    api.saveTaskBoard.mockRejectedValue(new Error('offline'))
    render_()
    const backlog = await screen.findByRole('region', { name: 'Kho việc chưa xếp đợt' })
    fireEvent.click(within(backlog).getByRole('button', { name: 'Điểm & nhãn' }))
    fireEvent.change(within(backlog).getByLabelText('Nhãn (phân tách bằng dấu phẩy)'), { target: { value: 'review-needed' } })
    fireEvent.click(within(backlog).getByRole('button', { name: 'Lưu' }))
    await screen.findByRole('alert')
    expect(within(backlog).getByDisplayValue('review-needed')).toBeTruthy()
    expect(api.getTaskBoard).toHaveBeenCalledTimes(1)
  })

  it('renders unified KPI summary strip, daily SVG burndown chart, and Vietnamese backlog card', async () => {
    api.getProjectSprints.mockResolvedValue({
      items: [sprint({ name: 'Sprint 9: Hoàn thiện sản phẩm và G3', status: 'ACTIVE', canStart: false, canComplete: true })],
      page: 1,
      pageSize: 50,
      totalCount: 1,
    })
    api.getSprintBurndown.mockResolvedValue({
      sprintId: 1,
      complete: false,
      points: [
        { at: '2026-11-29T00:00:00Z', scopePoints: 51, remainingPoints: 51, unestimatedTasks: 0 },
        { at: '2026-12-07T00:00:00Z', scopePoints: 51, remainingPoints: 27, unestimatedTasks: 0 },
      ],
    })
    render_()
    expect(await screen.findByRole('heading', { name: 'Đợt 9: Hoàn thiện sản phẩm và Chặng 3' })).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Chỉ số tổng quan' })).toBeTruthy()
    expect(screen.getByText('Biểu đồ tiến độ hoàn thành theo ngày')).toBeTruthy()
    expect(await screen.findByRole('img', { name: /Biểu đồ tiến độ hoàn thành theo ngày/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'T10' })).toBeTruthy()
    expect(screen.getByText('5đ')).toBeTruthy()
    const backlog = screen.getByRole('region', { name: 'Kho việc chưa xếp đợt' })
    expect(within(backlog).getByText('Các công việc đã tạo nhưng chưa phân vào đợt thực hiện nào.')).toBeTruthy()
    expect(within(backlog).getByRole('link', { name: 'T11' })).toBeTruthy()
  })

  it('disables Start/Complete per the server-issued canStart/canComplete flags', async () => {
    api.getProjectSprints.mockResolvedValue({
      items: [sprint({ status: 'ACTIVE', canStart: false, canComplete: false })],
      page: 1,
      pageSize: 50,
      totalCount: 1,
    })
    render_()
    const complete = await screen.findByRole('button', { name: 'Hoàn tất đợt' })
    expect((complete as HTMLButtonElement).disabled).toBe(true)
  })

  it('starts a planning cycle through the start endpoint', async () => {
    api.startSprint.mockResolvedValue(sprint({ status: 'ACTIVE' }))
    render_()
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu đợt' }))
    await waitFor(() => expect(api.startSprint).toHaveBeenCalledWith(9, 1, 'sprint-ct'))
  })

  it('moves a backlog task into a cycle through the unified board endpoint', async () => {
    api.saveTaskBoard.mockResolvedValue(task(11, { sprintId: 1 }))
    render_()
    const backlog = await screen.findByRole('region', { name: 'Kho việc chưa xếp đợt' })
    fireEvent.change(within(backlog).getByRole('combobox'), { target: { value: '1' } })
    await waitFor(() =>
      expect(api.saveTaskBoard).toHaveBeenCalledWith(
        11,
        expect.objectContaining({ sprintId: 1, concurrencyToken: 'task-11-ct' }),
      ),
    )
  })

  it('creates a cycle via the project-scoped endpoint without a goal field', async () => {
    api.createSprint.mockResolvedValue(sprint({ id: 2, name: 'Đợt 2' }))
    render_()
    fireEvent.click(await screen.findByRole('button', { name: /Tạo đợt mới/ }))
    fireEvent.change(await screen.findByLabelText('Tên đợt thực hiện'), { target: { value: 'Đợt 2' } })
    fireEvent.change(screen.getByLabelText('Bắt đầu'), { target: { value: '2026-11-01' } })
    fireEvent.change(screen.getByLabelText('Kết thúc'), { target: { value: '2026-11-14' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Tạo đợt' }))
    await waitFor(() =>
      expect(api.createSprint).toHaveBeenCalledWith(9, { name: 'Đợt 2', startAt: '2026-11-01', endAt: '2026-11-14' }),
    )
  })

  it('sets points through the unified board endpoint', async () => {
    api.saveTaskBoard.mockResolvedValue(task(11, { storyPoints: 3 }))
    render_()
    const backlog = await screen.findByRole('region', { name: 'Kho việc chưa xếp đợt' })
    fireEvent.click(within(backlog).getByRole('button', { name: 'Điểm & nhãn' }))
    fireEvent.click(within(backlog).getByRole('button', { name: '3', pressed: false }))
    fireEvent.click(within(backlog).getByRole('button', { name: 'Lưu' }))
    await waitFor(() =>
      expect(api.saveTaskBoard).toHaveBeenCalledWith(11, expect.objectContaining({ storyPoints: 3, labels: [] })),
    )
  })

  it('opens a carryover picker before completing an active cycle with open tasks', async () => {
    api.getProjectSprints.mockResolvedValue({
      items: [sprint({ status: 'ACTIVE', canStart: false, canComplete: true })],
      page: 1,
      pageSize: 50,
      totalCount: 1,
    })
    api.completeSprint.mockResolvedValue(sprint({ status: 'COMPLETED' }))
    render_()
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tất đợt' }))
    expect(await screen.findByRole('dialog', { name: 'Hoàn tất Đợt 1' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hoàn tất' }))
    await waitFor(() =>
      expect(api.completeSprint).toHaveBeenCalledWith(9, 1, 'sprint-ct', [
        { taskId: 10, targetSprintId: null, taskConcurrencyToken: 'task-10-ct' },
      ]),
    )
  })

  it('strips noisy #TASK- codes when clean structured bracket codes exist, humanizes English tags, and handles prototype names safely', async () => {
    api.getTaskBoard.mockResolvedValue({
      items: [
        task(10, {
          sprintId: 1,
          taskCode: 'TASK-60169',
          title: '[GB-M3-27] Tổng hợp số liệu nghiệm thu',
          labels: ['pilot-data', 'g3-ready'],
          concurrencyToken: 'task-10-ct',
        }),
        task(11, {
          sprintId: 1,
          taskCode: 'TASK-42',
          title: '[FE] Build login',
          labels: ['constructor', 'INTEGRATION'],
          concurrencyToken: 'task-11-ct',
        }),
      ],
      page: 1,
      pageSize: 100,
      totalCount: 2,
    })
    render_()
    expect(await screen.findByRole('link', { name: 'Tổng hợp số liệu nghiệm thu' })).toBeTruthy()
    expect(screen.getByText('GB-M3-27')).toBeTruthy()
    expect(screen.queryByText(/#TASK-60169/)).toBeNull()
    expect(screen.getByText('Dữ liệu thử nghiệm')).toBeTruthy()
    expect(screen.getByText('Sẵn sàng Chặng 3')).toBeTruthy()
    expect(screen.getByRole('link', { name: '[FE] Build login' })).toBeTruthy()
    expect(screen.getByText('TASK-42')).toBeTruthy()
    expect(screen.getByText('constructor')).toBeTruthy()
    expect(screen.getByText('Liên ngành')).toBeTruthy()
  })

  it('paginates active cycle tasks, backlog tasks, and completed cycle history cleanly', async () => {
    const completedSprints = Array.from({ length: 7 }, (_, i) =>
      sprint({
        id: 100 + i,
        name: `Sprint ${i + 1}`,
        status: 'COMPLETED',
        startAt: `2026-0${i + 1}-01`,
        endAt: `2026-0${i + 1}-14`,
        canStart: false,
        canComplete: false,
      }),
    )
    const activeSprintTasks = Array.from({ length: 8 }, (_, i) =>
      task(200 + i, { sprintId: 1, title: `Việc trong đợt ${i + 1}`, storyPoints: 3 }),
    )
    const manyBacklog = Array.from({ length: 7 }, (_, i) =>
      task(300 + i, { sprintId: null, title: `Việc chưa xếp ${i + 1}` }),
    )
    api.getProjectSprints.mockResolvedValue({
      items: [sprint({ status: 'ACTIVE', canStart: false, canComplete: true }), ...completedSprints],
      page: 1,
      pageSize: 50,
      totalCount: 8,
    })
    api.getTaskBoard.mockResolvedValue({
      items: [...activeSprintTasks, ...manyBacklog],
      page: 1,
      pageSize: 100,
      totalCount: 15,
    })

    render_(false)
    const activeSection = await screen.findByRole('region', { name: 'Đợt 1' })
    expect(within(activeSection).getByText('Việc trong đợt 1')).toBeTruthy()
    expect(within(activeSection).queryByText('Việc trong đợt 7')).toBeNull()
    fireEvent.click(within(activeSection).getByRole('button', { name: 'Trang sau' }))
    expect(within(activeSection).getByText('Việc trong đợt 7')).toBeTruthy()

    const backlogSection = screen.getByRole('region', { name: 'Kho việc chưa xếp đợt' })
    expect(within(backlogSection).getByText('Việc chưa xếp 1')).toBeTruthy()
    expect(within(backlogSection).queryByText('Việc chưa xếp 6')).toBeNull()

    const historySection = screen.getByRole('region', { name: 'Lịch sử các đợt đã hoàn tất' })
    expect(historySection.querySelectorAll('.sp-history-row')).toHaveLength(5)
    fireEvent.click(within(historySection).getByRole('button', { name: 'Trang sau' }))
    expect(historySection.querySelectorAll('.sp-history-row')).toHaveLength(2)
  })
})
