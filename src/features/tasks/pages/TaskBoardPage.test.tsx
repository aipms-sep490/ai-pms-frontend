import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { ExecutionAccessProvider } from '../../execution/context/ExecutionAccessProvider'
import { env } from '../../../app/config/env'
import { TaskBoardPage } from './TaskBoardPage'

const api = vi.hoisted(() => ({
  getProjectTasks: vi.fn(),
  getTaskBoardSummary: vi.fn(),
  getProjectMilestones: vi.fn(),
  createTask: vi.fn(),
  updateTaskStatus: vi.fn(),
  getTask: vi.fn(),
  getTaskHistory: vi.fn(),
  getProjectTimeline: vi.fn(),
  setTaskAssignees: vi.fn(),
  addTaskDependency: vi.fn(),
  removeTaskDependency: vi.fn(),
  deleteTask: vi.fn(),
  updateTask: vi.fn(),
}))

const workflow = vi.hoisted(() => ({ getTaskExecutionActions: vi.fn() }))

vi.mock('../../../services/service-gateway', () => ({ services: { task: api, milestone: api } }))
vi.mock('../../../services/api/workflow.api', () => workflow)

const empty = { items: [], totalCount: 0, totalPages: 0, page: 1, pageSize: 12 }
const item = { id: 1, milestoneId: 3, title: 'Phân tích yêu cầu', status: 'TODO', priority: 'MEDIUM', assignees: [], concurrencyToken: 'task-token', dependencies: [] }
const capabilities = (allowed: boolean) => ({ status: 'ready' as const, get: () => ({ state: allowed ? 'allowed' as const : 'denied' as const, allowed, reasons: [] }) })

function renderBoard(
  manage: boolean,
  url = '/project/tasks',
  allowed = manage,
  hasTeam = true,
  retryTeam = vi.fn(),
  readOnly = false,
  projectStatus = 'ACTIVE',
) {
  const router = createMemoryRouter([{ path: '*', element:
      <ExecutionAccessProvider
        value={{
          project: { id: 9, status: projectStatus, majors: [] } as never,
          team: hasTeam ? { members: [{ userId: 2, fullName: 'Khang' }, { userId: 5, fullName: 'Duy' }] } as never : undefined,
          teamLoadError: hasTeam ? undefined : 'Chưa tải được danh sách thành viên nhóm.',
          retryTeam,
          actor: 'student',
          currentUserId: 2,
          canManageStructure: manage,
          readOnly,
          executionCapabilities: capabilities(allowed),
          routeBase: '/project',
        }}
      >
        <TaskBoardPage />
      </ExecutionAccessProvider>,
  }], { initialEntries: [url] })
  return { ...render(<RouterProvider router={router} />), router }
}

beforeEach(() => {
  window.localStorage.clear()
  api.getProjectTasks.mockResolvedValue(empty)
  api.getTaskBoardSummary.mockResolvedValue([])
  api.getProjectMilestones.mockResolvedValue([{ id: 3, title: 'Khởi động', status: 'PLANNED' }])
  api.getTask.mockResolvedValue(item)
  api.getTaskHistory.mockResolvedValue([])
  api.getProjectTimeline.mockResolvedValue({ projectId: 9, milestones: [{ id: 3, title: 'Khởi động', tasks: [item] }] })
  workflow.getTaskExecutionActions.mockResolvedValue({ taskId: 1, projectId: 9, status: 'TODO', concurrencyToken: 'task-token', actions: [] })
})

afterEach(() => { cleanup(); window.localStorage.clear(); vi.resetAllMocks() })

describe('TaskBoardPage', () => {
  it('defaults to the Kanban board view with full pageSize=100 and keeps cancelled column toggleable', async () => {
    api.getProjectTasks.mockResolvedValue({
      ...empty,
      pageSize: 100,
      items: [
        item,
        { ...item, id: 2, title: 'Đang bị chặn', status: 'BLOCKED' },
        { ...item, id: 3, title: 'Đã hủy công việc', status: 'CANCELLED' },
      ],
      totalCount: 3,
      totalPages: 1,
    })
    renderBoard(true)
    await screen.findByText('Phân tích yêu cầu')
    expect(screen.getByRole('button', { name: 'Bảng Kanban' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('region', { name: 'Bảng Kanban công việc' })).toBeTruthy()
    expect(api.getProjectTasks).toHaveBeenLastCalledWith(9, expect.objectContaining({ page: 1, pageSize: 100 }), expect.any(AbortSignal))
    expect(screen.getByRole('link', { name: /Đang bị chặn/ })).toBeTruthy()
    // Cancelled column is hidden by default so all 5 main workflow columns fit cleanly
    expect(screen.queryByRole('link', { name: /Đã hủy công việc/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }))
    fireEvent.click(screen.getByRole('button', { name: /Hiện việc đã hủy/ }))
    expect(screen.getByRole('link', { name: /Đã hủy công việc/ })).toBeTruthy()
    // Card title links explicitly disable native anchor dragging so Chrome drags the card cleanly
    expect(screen.getByRole('link', { name: /Phân tích yêu cầu/ }).getAttribute('draggable')).toBe('false')
  })

  it('optimistically moves cards without unmounting the board, prevents duplicate drops, and updates concurrency tokens inline', async () => {
    let current = { ...item, concurrencyToken: 'first-token' }
    api.getProjectTasks.mockImplementation(async () => ({ ...empty, pageSize: 100, items: [current], totalCount: 1, totalPages: 1 }))
    let finish!: () => void
    api.updateTaskStatus
      .mockImplementationOnce(() => new Promise(resolve => {
        finish = () => {
          current = { ...current, status: 'IN_PROGRESS', concurrencyToken: 'next-token' }
          resolve(current)
        }
      }))
      .mockImplementationOnce(async () => {
        current = { ...current, status: 'IN_REVIEW', concurrencyToken: 'final-token' }
        return current
      })
    renderBoard(true)
    await screen.findByText(item.title)
    const drag = (destination: string) => {
      fireEvent.dragStart(screen.getByRole('link', { name: new RegExp(item.title) }).closest('li')!, { dataTransfer: { setData: vi.fn() } })
      fireEvent.drop(screen.getByRole('region', { name: destination }), { dataTransfer: { getData: () => String(item.id) } })
    }
    drag('Đang làm')
    // Optimistically moved right away without unmounting the board
    expect(screen.getByRole('region', { name: 'Bảng Kanban công việc' })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Đang làm' })).getByText(item.title)).toBeTruthy()
    // Duplicate drop while in-flight is ignored
    drag('Chờ kiểm tra')
    expect(api.updateTaskStatus).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Đang cập nhật trạng thái công việc…')).toBeTruthy()
    finish()
    await waitFor(() => expect(screen.getByText(/Đã chuyển "Phân tích yêu cầu" sang "Đang làm"/)).toBeTruthy())
    // Board did not reload full list from scratch; token updated inline from response
    expect(api.getProjectTasks).toHaveBeenCalledTimes(1)
    drag('Chờ kiểm tra')
    await waitFor(() => expect(api.updateTaskStatus).toHaveBeenLastCalledWith(1, expect.objectContaining({ newStatus: 'IN_REVIEW', concurrencyToken: 'next-token' })))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Chờ kiểm tra' })).getByText(item.title)).toBeTruthy())
  })

  it('rolls back the card to its original column when a drop fails', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    api.updateTaskStatus.mockRejectedValue(new Error('Network unavailable'))
    renderBoard(true)
    await screen.findByText(item.title)
    fireEvent.dragStart(screen.getByRole('link', { name: new RegExp(item.title) }).closest('li')!, { dataTransfer: { setData: vi.fn() } })
    fireEvent.drop(screen.getByRole('region', { name: 'Đang làm' }), { dataTransfer: { getData: () => String(item.id) } })
    await screen.findByText('Chưa thể cập nhật trạng thái. Hãy thử lại.')
    expect(within(screen.getByRole('region', { name: 'Chưa bắt đầu' })).getByText(item.title)).toBeTruthy()
    expect(screen.queryByText(/Đã chuyển "Phân tích yêu cầu"/)).toBeNull()
  })

  it('opens the blocker reason modal with preset chips when dropping onto Đang vướng mắc', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    api.updateTaskStatus.mockResolvedValue({ ...item, status: 'BLOCKED', concurrencyToken: 'blocked-token' })
    renderBoard(true)
    await screen.findByText(item.title)
    fireEvent.dragStart(screen.getByRole('link', { name: new RegExp(item.title) }).closest('li')!, { dataTransfer: { setData: vi.fn() } })
    fireEvent.drop(screen.getByRole('region', { name: 'Đang vướng mắc' }), { dataTransfer: { getData: () => String(item.id) } })
    const dialog = await screen.findByRole('dialog')
    const submitBtn = within(dialog).getByRole('button', { name: 'Xác nhận chuyển' }) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)
    // Click a 1-tap blocker preset chip
    fireEvent.click(within(dialog).getByRole('button', { name: /Đang chờ đầu ra từ thành viên/ }))
    expect(submitBtn.disabled).toBe(false)
    fireEvent.click(submitBtn)
    await waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledWith(1, expect.objectContaining({
      newStatus: 'BLOCKED',
      reason: 'Đang chờ đầu ra từ thành viên hoặc ngành liên quan để tiếp tục.',
      concurrencyToken: 'task-token',
    })))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Đang vướng mắc' })).getByText(item.title)).toBeTruthy())
  })

  it('guides the user with a one-click action when dropping TODO directly onto Chờ kiểm tra', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    api.updateTaskStatus.mockResolvedValue({ ...item, status: 'IN_PROGRESS', concurrencyToken: 'ip-token' })
    renderBoard(true)
    await screen.findByText(item.title)
    fireEvent.dragStart(screen.getByRole('link', { name: new RegExp(item.title) }).closest('li')!, { dataTransfer: { setData: vi.fn() } })
    fireEvent.drop(screen.getByRole('region', { name: 'Chờ kiểm tra' }), { dataTransfer: { getData: () => String(item.id) } })
    expect(api.updateTaskStatus).not.toHaveBeenCalled()
    expect(await screen.findByText(/cần chuyển sang "Đang làm" trước khi sang "Chờ kiểm tra"/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang Đang làm' }))
    await waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledWith(1, expect.objectContaining({ newStatus: 'IN_PROGRESS' })))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Đang làm' })).getByText(item.title)).toBeTruthy())
  })

  it('allows quick status transition from the card menu without dragging', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    api.updateTaskStatus.mockResolvedValue({ ...item, status: 'IN_PROGRESS', concurrencyToken: 'menu-token' })
    renderBoard(true)
    await screen.findByText(item.title)
    fireEvent.click(screen.getByRole('button', { name: `Chuyển trạng thái ${item.title}` }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Đang làm' }))
    await waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledWith(1, expect.objectContaining({ newStatus: 'IN_PROGRESS', concurrencyToken: 'task-token' })))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Đang làm' })).getByText(item.title)).toBeTruthy())
  })

  it('offers the full roster as an assignee filter inside the filter popover', async () => {
    renderBoard(false); await screen.findByText('Không có công việc phù hợp')
    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }))
    const filter = screen.getByRole('combobox', { name: 'Người phụ trách' })
    expect(filter.querySelectorAll('option')).toHaveLength(3)
    expect(screen.getByRole('option', { name: 'Duy' })).toBeTruthy()
  })
  it('explains a missing roster and lets the user retry without hiding tasks', async () => {
    const retry = vi.fn()
    renderBoard(false, '/project/tasks', false, false, retry)
    await screen.findByText('Không có công việc phù hợp')
    expect(screen.getByText(/Chưa tải được danh sách thành viên nhóm/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(retry).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }))
    expect(screen.queryByRole('combobox', { name: 'Người phụ trách' })).toBeNull()
  })
  it('keeps task cards draggable for local within-column reorder in read-only mode while blocking cross-column status changes with a clear toast', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    renderBoard(true, '/project/tasks', true, true, vi.fn(), true, 'FINAL_SUBMISSION')
    await screen.findByText('Phân tích yêu cầu')
    expect(screen.getByText('Chỉ xem')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Phân tích yêu cầu/ }).closest('li')?.draggable).toBe(true)
    expect(screen.queryByRole('button', { name: `Chuyển trạng thái ${item.title}` })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tạo công việc' })).toBeNull()
    // Dropping a card onto another column in FINAL_SUBMISSION explains the lock via toast and never calls backend
    const cardLi = screen.getByRole('link', { name: /Phân tích yêu cầu/ }).closest('li')!
    fireEvent.dragStart(cardLi, { dataTransfer: { setData: vi.fn() } })
    fireEvent.drop(screen.getByRole('region', { name: 'Đang làm' }), {
      dataTransfer: {
        types: ['application/x-aipms-task', 'text/plain'],
        getData: (mime: string) => (mime === 'application/x-aipms-task' ? String(item.id) : ''),
      },
    })
    expect(api.updateTaskStatus).not.toHaveBeenCalled()
    expect(await screen.findByText(/Đồ án đang ở giai đoạn Bàn giao cuối kỳ \(Chỉ xem\) nên khóa chuyển trạng thái sang cột khác/)).toBeTruthy()
  })
  it('hides creation for ordinary members', async () => {
    renderBoard(false); await screen.findByText('Không có công việc phù hợp')
    expect(screen.queryByRole('button', { name: 'Tạo công việc' })).toBeNull()
  })
  it('opens creation on demand with named people and milestones', async () => {
    renderBoard(true); await screen.findByText('Không có công việc phù hợp')
    expect(screen.queryByRole('textbox', { name: 'Tên công việc' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tạo công việc' }))
    const createDialog = await screen.findByRole('dialog')
    expect(within(createDialog).getByRole('textbox', { name: 'Tên công việc' })).toBeTruthy()
    expect(within(createDialog).getByRole('checkbox', { name: 'Duy' })).toBeTruthy()
    expect(within(createDialog).getByRole('option', { name: 'Khởi động' })).toBeTruthy()
    expect(api.createTask).not.toHaveBeenCalled()
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Hủy' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tạo công việc' }))
  })
  it('does not let an advisory leader flag override a denied backend action', async () => {
    renderBoard(true, '/project/tasks', false); await screen.findByText('Không có công việc phù hợp')
    expect(screen.queryByRole('button', { name: 'Tạo công việc' })).toBeNull()
  })
  it('allows a regular team member to create tasks when backend grants create_task capability (E2E-29)', async () => {
    renderBoard(false, '/project/tasks', true); await screen.findByText('Không có công việc phù hợp')
    expect(screen.getByRole('button', { name: 'Tạo công việc' })).toBeTruthy()
  })
  it('applies status immediately from the filter popover and debounces inline search to BE without manual Apply button', async () => {
    renderBoard(false, '/project/tasks?view=list'); await screen.findByText('Không có công việc phù hợp')
    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Trạng thái' }), { target: { value: 'BLOCKED' } })
    await vi.waitFor(() => expect(api.getProjectTasks).toHaveBeenLastCalledWith(9, expect.objectContaining({ status: 'BLOCKED', page: 1, pageSize: 12 }), expect.any(AbortSignal)))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm công việc' }), { target: { value: 'architecture' } })
    await vi.waitFor(
      () => expect(api.getProjectTasks).toHaveBeenLastCalledWith(9, expect.objectContaining({ search: 'architecture', status: 'BLOCKED', page: 1, pageSize: 12 }), expect.any(AbortSignal)),
      { timeout: 3000 },
    )
  })
  it('preserves member and milestone filters through actual server pagination in list view', async () => {
    api.getProjectTasks.mockResolvedValueOnce({ ...empty, items: [item], totalCount: 21, totalPages: 2 })
      .mockResolvedValueOnce({ ...empty, page: 2, items: [{ ...item, id: 21, title: 'Công việc trang hai' }], totalCount: 21, totalPages: 2 })
    renderBoard(false, '/project/tasks?view=list&assignee=5&milestone=3')
    await screen.findByText('Phân tích yêu cầu'); expect(api.getProjectTasks).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Sau' }))
    await screen.findByText('Công việc trang hai')
    expect(screen.queryByText('Phân tích yêu cầu')).toBeNull()
    expect(api.getProjectTasks).toHaveBeenLastCalledWith(9, expect.objectContaining({ assigneeUserId: 5, milestoneId: 3, page: 2, pageSize: 12 }), expect.any(AbortSignal))
  })
  it('resets page when selecting the signed in member scope', async () => {
    renderBoard(false, '/project/tasks?page=3'); await screen.findByText('Không có công việc phù hợp')
    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Việc của tôi' }))
    await vi.waitFor(() => expect(api.getProjectTasks).toHaveBeenLastCalledWith(9, expect.objectContaining({ page: 1, assigneeUserId: 2 }), expect.any(AbortSignal)))
  })

  // Phase C tests (FE2-C1, C2, C3)
  it('clears the previous modal task when navigation selects another task', async () => {
    api.getTask.mockImplementation((id: number) => id === 1 ? Promise.resolve(item) : new Promise(() => {}))
    const { router } = renderBoard(true, '/project/tasks?taskDetail=1')
    expect(await screen.findByRole('heading', { name: /Phân tích yêu cầu/ })).toBeTruthy()
    await act(async () => { await router.navigate('/project/tasks?taskDetail=2') })
    expect(screen.queryByRole('heading', { name: /Phân tích yêu cầu/ })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Chi tiết công việc' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Mở trang chi tiết đầy đủ/ }).getAttribute('href')).toBe('/project/tasks/2')
    expect(api.updateTask).not.toHaveBeenCalled()
    expect(api.updateTaskStatus).not.toHaveBeenCalled()
  })

  it('opens task detail modal on card click while keeping the board rendered underneath', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    renderBoard(true)
    await screen.findByText('Phân tích yêu cầu')

    // Click on the task card on the default Kanban board
    const cardLink = screen.getByRole('link', { name: new RegExp(item.title) })
    fireEvent.click(cardLink)

    // Modal opens centered over the board
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect(screen.getByRole('heading', { name: /Phân tích yêu cầu/ })).toBeDefined()

    // Board context is still fully present in the DOM
    expect(screen.getByRole('region', { name: 'Bảng Kanban công việc' })).toBeDefined()

    // Close the modal
    const closeButton = screen.getByRole('button', { name: 'Đóng hộp thoại' })
    fireEvent.click(closeButton)

    // Modal closes
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('displays concise numeric counts on Kanban column headers', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    renderBoard(false)
    await screen.findByText('Phân tích yêu cầu')

    const todoColumn = screen.getByRole('region', { name: 'Chưa bắt đầu' })
    expect(within(todoColumn).getByLabelText('1 công việc').textContent).toBe('1')
  })

  it('renders a single command header with view switcher, progress pill, and on-demand filter popover without active chips on default load (V6)', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 25, totalPages: 1 })
    api.getTaskBoardSummary.mockResolvedValue([{ status: 'DONE', count: 19 }, { status: 'TODO', count: 6 }])
    renderBoard(false)
    await screen.findByText('Phân tích yêu cầu')

    // View switcher and single progress pill sit cleanly in the command bar
    expect(screen.getByRole('group', { name: 'Cách hiển thị' })).toBeDefined()
    expect(screen.getByText('19/25 hoàn thành')).toBeDefined()
    // Active filter chips strip stays hidden on default load
    expect(screen.queryByRole('region', { name: 'Bộ lọc đang áp dụng' })).toBeNull()

    // Opening the Filter Popover exposes member scope and shows active chips once selected
    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }))
    const scopeGroup = screen.getByRole('group', { name: 'Phạm vi công việc' })
    expect(within(scopeGroup).getByRole('button', { name: 'Việc của tôi' })).toBeTruthy()
    fireEvent.click(within(scopeGroup).getByRole('button', { name: 'Việc của tôi' }))

    const chipsRegion = await screen.findByRole('region', { name: 'Bộ lọc đang áp dụng' })
    expect(within(chipsRegion).getByRole('button', { name: /Phụ trách: Việc của tôi/ })).toBeTruthy()
    fireEvent.click(within(chipsRegion).getByRole('button', { name: 'Xóa lọc' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Bộ lọc đang áp dụng' })).toBeNull())
  })

  it('separates governance controls cleanly from member scope inside the popover (CL-16)', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    const { unmount } = renderBoard(true)
    await screen.findByText('Phân tích yêu cầu')

    const leaderBar = screen.getByRole('region', { name: 'Điều phối công việc' })
    expect(within(leaderBar).getByRole('button', { name: 'Tạo công việc' })).toBeTruthy()
    expect(within(leaderBar).getByRole('button', { name: 'Lọc việc bị chặn' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }))
    const scopeGroup = screen.getByRole('group', { name: 'Phạm vi công việc' })
    expect(leaderBar.contains(scopeGroup)).toBe(false)
    expect(within(scopeGroup).getByRole('button', { name: 'Việc của tôi' })).toBeTruthy()
    expect(within(scopeGroup).getByRole('button', { name: 'Cả nhóm' })).toBeTruthy()

    // Leader triage toggle filters BLOCKED tasks
    fireEvent.click(within(leaderBar).getByRole('button', { name: 'Lọc việc bị chặn' }))
    await waitFor(() => expect(api.getProjectTasks).toHaveBeenLastCalledWith(9, expect.objectContaining({ status: 'BLOCKED' }), expect.any(AbortSignal)))
    unmount()

    // Ordinary member does NOT see governance bar, but still accesses member scope inside filter popover
    renderBoard(false)
    await screen.findByText('Phân tích yêu cầu')
    expect(screen.queryByRole('region', { name: 'Điều phối công việc' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/ }))
    expect(screen.getByRole('button', { name: 'Việc của tôi' })).toBeTruthy()
  })

  it('strips bracketed task codes cleanly, renders 1 primary tag + overflow tooltip, dedicated points slot, and hides milestone clutter (V8)', async () => {
    api.getProjectTasks.mockResolvedValue({
      ...empty,
      pageSize: 100,
      items: [
        {
          ...item,
          id: 30,
          title: '[GB-M3-30] Nghiệm thu chiến dịch đa kênh',
          priority: 'HIGH',
          taskCategory: 'INTEGRATION',
          labels: ['SE', 'MKT'],
          storyPoints: 5,
        },
        {
          ...item,
          id: 32,
          title: 'Rà soát tài liệu định kỳ',
          priority: 'MEDIUM',
          storyPoints: 3,
        },
      ],
      totalCount: 2,
      totalPages: 1,
    })
    renderBoard(false)
    await screen.findByText('Nghiệm thu chiến dịch đa kênh')
    expect(screen.getByRole('heading', { level: 1, name: 'Bảng công việc' })).toBeTruthy()
    expect(screen.getByText('GB-M3-30')).toBeTruthy()
    expect(screen.queryByText(/\[GB-M3-30\]/)).toBeNull()
    expect(screen.getByText('Liên ngành')).toBeTruthy()
    // At most 1 primary chip shown; extra discipline labels collapse cleanly into +N with full hover tooltip
    const overflowBadge = screen.getByText('+2')
    expect(overflowBadge.getAttribute('title')).toContain('CNTT')
    expect(overflowBadge.getAttribute('title')).toContain('Marketing')
    expect(screen.queryByText('INTEGRATION')).toBeNull()
    // High-signal priority & dedicated points slot render cleanly; MEDIUM and milestone stay off Kanban cards
    expect(screen.getByText('Cao')).toBeTruthy()
    expect(screen.queryByText('Bình thường')).toBeNull()
    expect(screen.getByText('5đ')).toBeTruthy()
    expect(screen.getByText('3đ')).toBeTruthy()
    expect(screen.queryByText('Khởi động')).toBeNull()
  })

  it('handles custom labels matching Object.prototype names safely without crashing', async () => {
    api.getProjectTasks.mockResolvedValue({
      ...empty,
      pageSize: 100,
      items: [
        {
          ...item,
          id: 31,
          taskCode: 'TASK-42',
          title: '[FE] Build login',
          taskCategory: 'constructor',
          labels: ['toString', 'INTEGRATION'],
        },
      ],
      totalCount: 1,
      totalPages: 1,
    })
    renderBoard(false)
    await screen.findByText('[FE] Build login')
    expect(screen.getByText('TASK-42')).toBeTruthy()
    expect(screen.getByText('constructor')).toBeTruthy()
    const overflow = screen.getByText('+2')
    expect(overflow.getAttribute('title')).toBe('toString, Liên ngành')
  })

  it('manages keyboard focus inside the filter dialog and restores focus to trigger on close and Escape', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    renderBoard(false)
    await screen.findByText('Phân tích yêu cầu')

    const trigger = screen.getByRole('button', { name: /Bộ lọc/ })
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Bộ lọc công việc' })
    expect(dialog.contains(document.activeElement)).toBe(true)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng bộ lọc' }))
    expect(screen.queryByRole('dialog', { name: 'Bộ lọc công việc' })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(trigger))

    fireEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Bộ lọc công việc' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Bộ lọc công việc' })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('caps long Kanban columns at 12 cards by default and expands/collapses on demand (V6)', async () => {
    const manyDoneTasks = Array.from({ length: 15 }, (_, idx) => ({
      ...item,
      id: 100 + idx,
      title: `Công việc đã xong ${idx + 1}`,
      status: 'DONE',
    }))
    api.getProjectTasks.mockResolvedValue({
      ...empty,
      pageSize: 100,
      items: manyDoneTasks,
      totalCount: 15,
      totalPages: 1,
    })
    renderBoard(false)
    await screen.findByText('Công việc đã xong 1')

    const doneCol = screen.getByRole('region', { name: 'Hoàn thành' })
    expect(within(doneCol).getByLabelText('15 công việc').textContent).toBe('15')
    expect(within(doneCol).queryByText('Công việc đã xong 13')).toBeNull()

    fireEvent.click(within(doneCol).getByRole('button', { name: /Xem thêm 3 công việc/ }))
    expect(within(doneCol).getByText('Công việc đã xong 15')).toBeTruthy()

    fireEvent.click(within(doneCol).getByRole('button', { name: /Thu gọn cột/ }))
    expect(within(doneCol).queryByText('Công việc đã xong 13')).toBeNull()
  })

  it('prevents non-leader student from moving task to DONE via Kanban drop or quick menu and guides to IN_REVIEW', async () => {
    const inProgressTask = {
      ...item,
      status: 'IN_PROGRESS',
      assignees: [{ id: 1, taskId: 1, userId: 2, userFullName: 'Khang', assignedBy: 1, assignedAt: '' }],
    }
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [inProgressTask], totalCount: 1, totalPages: 1 })
    api.updateTaskStatus.mockResolvedValue({ ...inProgressTask, status: 'IN_REVIEW', concurrencyToken: 'rev-token' })
    renderBoard(false)
    await screen.findByText(inProgressTask.title)

    // Quick-move menu for regular member must NOT offer DONE ("Hoàn thành")
    fireEvent.click(screen.getByRole('button', { name: `Chuyển trạng thái ${inProgressTask.title}` }))
    expect(screen.queryByRole('menuitem', { name: 'Hoàn thành' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Chờ kiểm tra' })).toBeTruthy()

    // Drag-drop onto DONE column shows warning toast with 1-click IN_REVIEW action and does NOT call DONE
    fireEvent.dragStart(screen.getByRole('link', { name: new RegExp(inProgressTask.title) }).closest('li')!, { dataTransfer: { setData: vi.fn() } })
    fireEvent.drop(screen.getByRole('region', { name: 'Hoàn thành' }), { dataTransfer: { getData: () => String(inProgressTask.id) } })
    expect(api.updateTaskStatus).not.toHaveBeenCalled()
    expect(await screen.findByText(/Chỉ Trưởng nhóm hoặc GVHD Chính mới được xác nhận hoàn thành/i)).toBeTruthy()

    // Clicking the guided 1-click CTA transitions cleanly to IN_REVIEW
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang Chờ nghiệm thu' }))
    await waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledWith(1, expect.objectContaining({
      newStatus: 'IN_REVIEW',
      concurrencyToken: 'task-token',
    })))
  })

  it('allows clicking a Kanban task card right after dragging it to another column without page reload', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    api.updateTaskStatus.mockResolvedValue({ ...item, status: 'IN_PROGRESS', concurrencyToken: 'next-token' })
    api.getTask.mockResolvedValue({ ...item, status: 'IN_PROGRESS', concurrencyToken: 'next-token', assignees: [], dependencies: [] })
    api.getTaskHistory.mockResolvedValue([])
    api.getProjectTimeline.mockResolvedValue({ projectId: 9, milestones: [{ id: 3, title: 'Khởi động', tasks: [{ ...item, status: 'IN_PROGRESS' }] }] })
    renderBoard(true)
    await screen.findByText(item.title)

    // Drag from TODO to IN_PROGRESS without firing dragEnd (optimistic column move unmounts the source <li>)
    fireEvent.dragStart(screen.getByRole('link', { name: new RegExp(item.title) }).closest('li')!, { dataTransfer: { setData: vi.fn() } })
    fireEvent.drop(screen.getByRole('region', { name: 'Đang làm' }), { dataTransfer: { getData: () => String(item.id) } })
    await waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledWith(1, expect.objectContaining({ newStatus: 'IN_PROGRESS' })))

    // Wait a tick for dragActive reset, then click the moved card in its new column
    await new Promise(resolve => window.setTimeout(resolve, 10))
    fireEvent.click(screen.getByRole('link', { name: new RegExp(item.title) }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })

  it('removes column header drag-and-drop, locks 5 workflow columns, and supports within-column card reordering with localStorage persistence even in read-only FINAL_SUBMISSION', async () => {
    const tasks = [
      { ...item, id: 10, title: 'Việc A' },
      { ...item, id: 11, title: 'Việc B' },
      { ...item, id: 12, title: 'Việc C' },
    ]
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: tasks, totalCount: 3, totalPages: 1 })
    const { unmount } = renderBoard(true, '/project/tasks', true, true, vi.fn(), true, 'FINAL_SUBMISSION')
    await screen.findByText('Việc A')

    const board = screen.getByRole('region', { name: 'Bảng Kanban công việc' })
    const getColumnStatuses = () =>
      Array.from(board.querySelectorAll(':scope > section[data-status]')).map(el => el.getAttribute('data-status'))

    // Fixed natural workflow order and ZERO column drag grips or draggable column headers
    expect(getColumnStatuses()).toEqual(['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'DONE'])
    expect(board.querySelectorAll('.tb-col-drag-grip')).toHaveLength(0)
    board.querySelectorAll('header.task-board-column-head').forEach(head => {
      expect(head.getAttribute('draggable')).toBeNull()
    })

    const getTodoCardIds = () =>
      Array.from(screen.getByRole('region', { name: 'Chưa bắt đầu' }).querySelectorAll('li[data-task-id]'))
        .map(el => Number(el.getAttribute('data-task-id')))

    expect(getTodoCardIds()).toEqual([10, 11, 12])

    // Drag Việc C above Việc A inside the SAME column -> shows 2px insertion cue and reorders locally
    const cardA = screen.getByRole('link', { name: /Việc A/ }).closest('li')!
    const cardC = screen.getByRole('link', { name: /Việc C/ }).closest('li')!
    const setData = vi.fn()
    fireEvent.dragStart(cardC, { dataTransfer: { setData } })
    expect(setData).toHaveBeenCalledWith('application/x-aipms-task', '12')
    fireEvent.dragOver(cardA, { dataTransfer: { types: ['application/x-aipms-task'] }, clientY: 0 })
    expect(cardA.className).toContain('is-drop-before')
    fireEvent.drop(cardA, {
      dataTransfer: {
        types: ['application/x-aipms-task', 'text/plain'],
        getData: (mime: string) => (mime === 'application/x-aipms-task' ? '12' : ''),
      },
      clientY: 0,
    })

    expect(api.updateTaskStatus).not.toHaveBeenCalled()
    expect(getTodoCardIds()).toEqual([12, 10, 11])
    expect(JSON.parse(window.localStorage.getItem('aipms.taskboard.cardOrder.9') ?? '{}')).toEqual({ TODO: [12, 10, 11] })

    // Remount restores persisted per-project card order
    unmount()
    renderBoard(true, '/project/tasks', true, true, vi.fn(), true, 'FINAL_SUBMISSION')
    await screen.findByText('Việc A')
    const restoredIds = Array.from(screen.getByRole('region', { name: 'Chưa bắt đầu' }).querySelectorAll('li[data-task-id]'))
      .map(el => Number(el.getAttribute('data-task-id')))
    expect(restoredIds).toEqual([12, 10, 11])
  })

  it('recovers cleanly from corrupted cardOrder storage and supports cross-column targeted card drops in active projects', async () => {
    window.localStorage.setItem('aipms.taskboard.cardOrder.9', '{not-valid-json')
    const tasks = [
      { ...item, id: 1, title: 'Việc cần bắt đầu', status: 'TODO', concurrencyToken: 'tok-1' },
      { ...item, id: 2, title: 'Đang triển khai A', status: 'IN_PROGRESS', concurrencyToken: 'tok-2' },
      { ...item, id: 3, title: 'Đang triển khai B', status: 'IN_PROGRESS', concurrencyToken: 'tok-3' },
    ]
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: tasks, totalCount: 3, totalPages: 1 })
    api.updateTaskStatus.mockResolvedValue({ ...tasks[0], status: 'IN_PROGRESS', concurrencyToken: 'tok-1-next' })
    renderBoard(true)
    await screen.findByText('Việc cần bắt đầu')

    const todoCard = screen.getByRole('link', { name: /Việc cần bắt đầu/ }).closest('li')!
    const targetCardA = screen.getByRole('link', { name: /Đang triển khai A/ }).closest('li')!

    // Drag TODO task #1 directly before IN_PROGRESS task #2
    fireEvent.dragStart(todoCard, { dataTransfer: { setData: vi.fn() } })
    fireEvent.dragOver(targetCardA, { dataTransfer: { types: ['application/x-aipms-task'] }, clientY: 0 })
    expect(targetCardA.className).toContain('is-drop-before')
    fireEvent.drop(targetCardA, {
      dataTransfer: {
        types: ['application/x-aipms-task', 'text/plain'],
        getData: (mime: string) => (mime === 'application/x-aipms-task' ? '1' : ''),
      },
      clientY: 0,
    })

    await waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledWith(1, expect.objectContaining({
      newStatus: 'IN_PROGRESS',
      concurrencyToken: 'tok-1',
    })))
    const inProgressIds = Array.from(screen.getByRole('region', { name: 'Đang làm' }).querySelectorAll('li[data-task-id]'))
      .map(el => Number(el.getAttribute('data-task-id')))
    expect(inProgressIds).toEqual([1, 2, 3])
  })

  it('renders fixed-slot Kanban card footer prioritizing handoff warning, keyboard-accessible +N overflow, points (3đ), and due date cleanly', async () => {
    api.getProjectTasks.mockResolvedValue({
      ...empty,
      pageSize: 100,
      items: [
        {
          ...item,
          id: 27,
          title: '[GB-M3-27] Tổng hợp số liệu nghiệm thu chiến dịch',
          priority: 'CRITICAL',
          taskCategory: 'Phân tích & Báo cáo số liệu',
          labels: ['MKT', 'SE'],
          handoffFlag: 'WAITING_FOR_MKT',
          storyPoints: 3,
          dueAt: '2026-12-07T10:00:00Z',
        },
        {
          ...item,
          id: 28,
          title: 'Công việc không điểm',
          priority: 'LOW',
          storyPoints: 0,
          dueAt: null,
        },
      ],
      totalCount: 2,
      totalPages: 1,
    })
    renderBoard(false)
    await screen.findByText('Tổng hợp số liệu nghiệm thu chiến dịch')

    const card27 = screen.getByRole('link', { name: /Tổng hợp số liệu nghiệm thu chiến dịch/ }).closest('.task-board-card') as HTMLElement
    const tagStrip = card27.querySelector('.tb-card-tag-strip') as HTMLElement
    const footer = card27.querySelector('.tb-card-footer-fixed') as HTMLElement
    expect(tagStrip).toBeTruthy()
    expect(footer).toBeTruthy()

    const prioritySlot = footer.querySelector('.tb-card-slot-priority') as HTMLElement
    const metricsSlot = footer.querySelector('.tb-card-slot-metrics') as HTMLElement
    expect(prioritySlot).toBeTruthy()
    expect(metricsSlot).toBeTruthy()

    // Dedicated tag strip: handoff warning prioritized in primary chip, and focusable +N button
    const primaryChips = tagStrip.querySelectorAll('.tb-chip--primary')
    expect(primaryChips).toHaveLength(1)
    expect(primaryChips[0].textContent).toBe('Chờ MKT')
    expect(primaryChips[0].className).toContain('tb-chip--warning')

    const overflowBtn = within(tagStrip).getByRole('button', { name: /Xem thêm 3 nhãn/ })
    expect(overflowBtn.textContent).toBe('+3')
    expect(overflowBtn.getAttribute('title')).toContain('Phân tích & Báo cáo số liệu')
    expect(overflowBtn.getAttribute('title')).toContain('Marketing')
    expect(overflowBtn.getAttribute('title')).toContain('CNTT')

    // Activating +3 button surfaces all tags without opening the task detail modal
    fireEvent.click(overflowBtn)
    expect(await screen.findByText(/Nhãn công việc: Chờ MKT · Phân tích & Báo cáo số liệu/)).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()

    // Bottom metrics footer: short CRITICAL pill ("Khẩn") left, dedicated Points ("3đ") + Due Date ("07/12") locked right
    expect(within(prioritySlot).getByText('Khẩn')).toBeTruthy()
    const pointsEl = metricsSlot.querySelector('.tb-card-points') as HTMLElement
    const dueEl = metricsSlot.querySelector('.task-board-card-due') as HTMLElement
    expect(pointsEl.textContent).toBe('3đ')
    expect(dueEl.textContent).toContain('07/12')

    // Task with storyPoints = 0 and no due date renders neither 0đ nor empty footer row
    const card28 = screen.getByRole('link', { name: /Công việc không điểm/ }).closest('.task-board-card') as HTMLElement
    expect(within(card28).queryByText('0đ')).toBeNull()
    expect(card28.querySelector('.tb-card-footer-fixed')).toBeNull()
  })

  it('clears task card drag state when an interrupted search unmounts the board so cards stay clickable', async () => {
    const full = { ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 }
    let resolveEmpty!: (value: typeof empty) => void
    const pendingEmpty = new Promise<typeof empty>(resolve => { resolveEmpty = resolve })
    api.getProjectTasks
      .mockResolvedValueOnce(full)
      .mockReturnValueOnce(pendingEmpty)
      .mockResolvedValue(full)

    renderBoard(true)
    await screen.findByText(item.title)

    const searchInput = screen.getByRole('searchbox', { name: 'Tìm công việc' })
    fireEvent.change(searchInput, { target: { value: 'khong-ton-tai' } })
    await waitFor(() => expect(api.getProjectTasks).toHaveBeenCalledTimes(2))

    // Start dragging a task card right before search resolves empty and unmounts the board
    const cardLi = screen.getByRole('link', { name: new RegExp(item.title) }).closest('li')!
    fireEvent.dragStart(cardLi, { dataTransfer: { setData: vi.fn() } })
    expect(screen.getByRole('region', { name: 'Bảng Kanban công việc' }).className).toContain('is-board-dragging')

    await act(async () => {
      resolveEmpty(empty)
      await pendingEmpty
    })
    await screen.findByText('Không có công việc phù hợp')

    // Clear search to remount the board — drag state must be cleanly cleared and cards clickable
    fireEvent.change(searchInput, { target: { value: '' } })
    await screen.findByText(item.title)
    expect(screen.getByRole('region', { name: 'Bảng Kanban công việc' }).className).not.toContain('is-board-dragging')

    fireEvent.click(screen.getByRole('link', { name: new RegExp(item.title) }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })

  it('portals the quick-move status menu into document.body so bottom cards are never clipped and pins Reload flush-right', async () => {
    api.getProjectTasks.mockResolvedValue({ ...empty, pageSize: 100, items: [item], totalCount: 1, totalPages: 1 })
    renderBoard(true)
    await screen.findByText(item.title)

    // Reload button is the rightmost action in the command bar
    const leaderBar = screen.getByRole('region', { name: 'Điều phối công việc' })
    const buttons = Array.from(leaderBar.querySelectorAll('a, button'))
    const lastAction = buttons[buttons.length - 1]
    expect(lastAction.getAttribute('aria-label')).toBe('Làm mới')

    // Quick-move menu portals directly under document.body (outside overflow-hidden column)
    fireEvent.click(screen.getByRole('button', { name: `Chuyển trạng thái ${item.title}` }))
    const menu = screen.getByRole('menu', { name: `Chuyển trạng thái cho ${item.title}` })
    expect(menu.parentElement).toBe(document.body)
    expect(menu.className).toContain('task-quick-move-menu--portal')

    // Escape closes the portaled menu cleanly
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: `Chuyển trạng thái cho ${item.title}` })).toBeNull()
  })

  it('renames the Sprint tab to Đợt thực hiện, prevents completed tasks from showing Quá hạn in list view, and loads full status groups in status view (V10)', async () => {
    const pastIso = '2020-01-01T10:00:00Z'
    api.getProjectTasks.mockResolvedValue({
      ...empty,
      pageSize: 12,
      items: [
        {
          ...item,
          id: 51,
          title: '[GB-M3-51] Việc đã hoàn thành quá ngày cũ',
          status: 'DONE',
          dueAt: pastIso,
          labels: ['pilot-data', 'g3-ready'],
          storyPoints: 5,
        },
        {
          ...item,
          id: 52,
          title: '[GB-M3-52] Việc đang làm bị trễ hạn',
          status: 'IN_PROGRESS',
          dueAt: pastIso,
          priority: 'HIGH',
          storyPoints: 3,
        },
      ],
      totalCount: 2,
      totalPages: 1,
    })

    const prevSprintFlag = env.jiraSprintEnabled
    ;(env as { jiraSprintEnabled: boolean }).jiraSprintEnabled = true
    try {
      renderBoard(false, '/project/tasks?view=list')
      await screen.findByText('Việc đã hoàn thành quá ngày cũ')

      // Sprint tab is now localized to Đợt thực hiện
      expect(screen.getByRole('button', { name: 'Đợt thực hiện' })).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Kế hoạch Sprint' })).toBeNull()

      // Completed task with past dueAt MUST NOT show red Quá hạn; active overdue task MUST show Quá hạn
      const doneRow = screen.getByRole('link', { name: /Việc đã hoàn thành quá ngày cũ/ })
      expect(within(doneRow).queryByText('Quá hạn')).toBeNull()
      expect(within(doneRow).getByText('Dữ liệu thử nghiệm')).toBeTruthy()
      expect(within(doneRow).getByText('Sẵn sàng Chặng 3')).toBeTruthy()

      const activeRow = screen.getByRole('link', { name: /Việc đang làm bị trễ hạn/ })
      expect(within(activeRow).getByText('Quá hạn')).toBeTruthy()

      // Switching to Trạng thái view fetches full pageSize=100 and groups into collapsible status sections
      fireEvent.click(screen.getByRole('button', { name: 'Theo trạng thái' }))
      await waitFor(() =>
        expect(api.getProjectTasks).toHaveBeenLastCalledWith(
          9,
          expect.objectContaining({ page: 1, pageSize: 100 }),
          expect.any(AbortSignal),
        ),
      )
      const doneGroup = await screen.findByRole('region', { name: 'Hoàn thành' })
      expect(within(doneGroup).getByText('1 việc')).toBeTruthy()
      expect(within(doneGroup).getByText('Việc đã hoàn thành quá ngày cũ')).toBeTruthy()
      fireEvent.click(within(doneGroup).getByRole('button', { name: /Hoàn thành/ }))
      expect(within(doneGroup).queryByText('Việc đã hoàn thành quá ngày cũ')).toBeNull()
    } finally {
      ;(env as { jiraSprintEnabled: boolean }).jiraSprintEnabled = prevSprintFlag
    }
  })
})
