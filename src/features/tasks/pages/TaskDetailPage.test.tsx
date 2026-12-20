import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ExecutionAccessProvider } from '../../execution/context/ExecutionAccessProvider'
import { TaskDetailPage } from './TaskDetailPage'
import { HttpError } from '../../../services/http/http-client'
const api = vi.hoisted(() => ({ getTask: vi.fn(), getTaskHistory: vi.fn(), getProjectTimeline: vi.fn(), updateTask: vi.fn(), updateTaskStatus: vi.fn(), setTaskAssignees: vi.fn(), addTaskDependency: vi.fn(), removeTaskDependency: vi.fn(), deleteTask: vi.fn() }))
const workflow = vi.hoisted(() => ({ getTaskExecutionActions: vi.fn() }))
vi.mock('../../../services/service-gateway', () => ({ services: { task: api } }))
vi.mock('../../../services/api/workflow.api', () => workflow)
const task = { id: 8, milestoneId: 3, title: 'Phân tích yêu cầu', status: 'TODO', priority: 'MEDIUM', concurrencyToken: 'task-token', assignees: [{ id: 1, taskId: 8, userId: 2, userFullName: 'Khang', assignedBy: 1, assignedAt: '' }], dependencies: [] }
const timeline = { projectId: 9, milestones: [{ id: 3, title: 'Khởi động', tasks: [{ ...task, assignees: [{ userId: 2, fullName: 'Khang' }] }, { ...task, id: 10, title: 'Thiết kế dữ liệu', assignees: [] }] }] }
function renderPage(manage: boolean, currentUserId = 2) {
  const allow = (code: string, allowed: boolean) => ({ code, allowed, reasons: allowed ? [] : ['TEST_DENIED'] })
  workflow.getTaskExecutionActions.mockResolvedValue({ taskId: 8, projectId: 9, status: 'TODO', concurrencyToken: 'task-token', actions: [
    allow('update_task', manage), allow('delete_task', manage), allow('assign_task', manage), allow('manage_task_dependencies', manage),
    allow('change_task_status', manage || currentUserId === 2), allow('approve_task', manage), allow('manage_task_disciplines', manage || currentUserId === 2), allow('add_task_evidence', manage || currentUserId === 2),
  ] })
  return render(<MemoryRouter initialEntries={['/project/tasks/8']}><ExecutionAccessProvider value={{ project: { id: 9 } as never, team: { members: [{ userId: 2, fullName: 'Khang' }, { userId: 5, fullName: 'Duy' }] } as never, actor: 'student', currentUserId, canManageStructure: manage, routeBase: '/project' }}><Routes><Route path="/project/tasks/:taskId" element={<TaskDetailPage />} /></Routes></ExecutionAccessProvider></MemoryRouter>)
}
beforeEach(() => { api.getTask.mockResolvedValue(task); api.getTaskHistory.mockResolvedValue([]); api.getProjectTimeline.mockResolvedValue(timeline) })
afterEach(() => { cleanup(); vi.resetAllMocks() })
describe('TaskDetailPage', () => {
  it('offers an assigned member only the state transitions supported by BE', async () => {
    renderPage(false)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    const select = await screen.findByRole('combobox', { name: 'Trạng thái tiếp theo' })
    expect(within(select).getAllByRole('option').map(option => (option as HTMLOptionElement).value)).toEqual(['IN_PROGRESS','BLOCKED','CANCELLED'])
    for (const name of ['Chỉnh sửa','Phân công','Thêm liên kết','Xóa công việc']) expect(screen.queryByRole('button', { name })).toBeNull()
  })
  it('hides status controls for unrelated members', async () => {
    renderPage(false,5); await screen.findByRole('heading', { name: 'Phân tích yêu cầu' })
    expect(screen.queryByText('Đổi trạng thái')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cập nhật trạng thái' })).toBeNull()
  })
  it('shows contextual Vietnamese history and Vietnam time', async () => {
    api.getTaskHistory.mockResolvedValue([{ id: 1, taskId: 8, oldStatus: 'TODO', newStatus: 'IN_PROGRESS', changedBy: 2, changedByFullName: 'Khang', changedAt: '2026-09-20T00:00:00', reason: 'Đã nhận việc' }])
    renderPage(false)
    expect(await screen.findByText('Chưa bắt đầu → Đang làm')).toBeTruthy()
    expect(screen.getByText('Đã nhận việc')).toBeTruthy()
    expect(screen.getByText(/07:00.*20\/09\/2026.*Khang/)).toBeTruthy()
  })
  it('sends named assignee selection as real user IDs', async () => {
    api.setTaskAssignees.mockResolvedValue(undefined); renderPage(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Phân công' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu phân công' }))
    await vi.waitFor(() => expect(api.setTaskAssignees).toHaveBeenCalledWith(8,[2,5], 'task-token'))
  })
  it.each(['IN_REVIEW', 'DONE'])('locks assignment for %s even when an older capability response allows it', async status => {
    api.getTask.mockResolvedValue({ ...task, status })
    renderPage(true)
    await screen.findByRole('button', { name: 'Chỉnh sửa' })
    expect(screen.queryByRole('button', { name: 'Phân công' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Lưu phân công' })).toBeNull()
    expect(screen.getByText(/Phân công đã khóa khi chờ nghiệm thu hoặc hoàn thành/)).toBeTruthy()
    expect(api.setTaskAssignees).not.toHaveBeenCalled()
  })
  it('requires a reason before reopening a completed task and keeps that reason after rejection', async () => {
    api.getTask.mockResolvedValue({ ...task, status: 'DONE' })
    api.updateTaskStatus.mockRejectedValue(new HttpError('stale', 409))
    renderPage(true)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    const reason = await screen.findByRole('textbox', { name: 'Ghi chú thay đổi' }) as HTMLTextAreaElement
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật trạng thái' }))
    expect(screen.getByText(/Cần ghi lý do thay đổi công việc đã hoàn thành/)).toBeTruthy()
    expect(document.activeElement).toBe(reason)
    expect(api.updateTaskStatus).not.toHaveBeenCalled()
    fireEvent.change(reason, { target: { value: 'Bổ sung bảng giao dịch' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật trạng thái' }))
    await vi.waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledExactlyOnceWith(8, { newStatus: 'IN_PROGRESS', reason: 'Bổ sung bảng giao dịch', concurrencyToken: 'task-token' }))
    expect(reason.value).toBe('Bổ sung bảng giao dịch')
  })
  it('requires a restoration reason for a cancelled task before sending the change', async () => {
    api.getTask.mockResolvedValue({ ...task, status: 'CANCELLED' })
    api.updateTaskStatus.mockRejectedValue(new HttpError('stale', 409))
    renderPage(true)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    const reason = await screen.findByRole('textbox', { name: 'Ghi chú thay đổi' }) as HTMLTextAreaElement
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật trạng thái' }))
    expect(screen.getByText(/Cần ghi lý do khôi phục công việc đã hủy/)).toBeTruthy()
    expect(document.activeElement).toBe(reason)
    expect(api.updateTaskStatus).not.toHaveBeenCalled()
    fireEvent.change(reason, { target: { value: 'Khôi phục để sửa kết quả nghiệm thu' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật trạng thái' }))
    await vi.waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledExactlyOnceWith(8, { newStatus: 'TODO', reason: 'Khôi phục để sửa kết quả nghiệm thu', concurrencyToken: 'task-token' }))
    expect(reason.value).toBe('Khôi phục để sửa kết quả nghiệm thu')
  })
  it('selects dependencies from actual project tasks', async () => {
    api.addTaskDependency.mockResolvedValue(undefined); renderPage(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm liên kết' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Công việc liên quan' }), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu liên kết' }))
    await vi.waitFor(() => expect(api.addTaskDependency).toHaveBeenCalledWith({ taskId:8, dependsOnTaskId:10, dependencyType:'FINISH_TO_START', concurrencyToken: 'task-token' }))
  })
  it('keeps current details usable when history fails without claiming an empty history', async () => {
    api.getTaskHistory.mockRejectedValue(new Error('network')); renderPage(false)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    expect(await screen.findByRole('button', { name: 'Cập nhật trạng thái' })).toBeTruthy()
    expect(await screen.findByText('Chưa thể tải lịch sử. Hãy thử lại.')).toBeTruthy()
    expect(screen.queryByText('Chưa có thay đổi trạng thái.')).toBeNull()
  })
  it('blocks changes to a task outside the selected project', async () => {
    api.getProjectTimeline.mockResolvedValue({projectId:9,milestones:[]}); renderPage(true)
    expect(await screen.findByText(/Công việc này không thuộc đồ án/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).toBeNull()
    expect(screen.queryByText('Đổi trạng thái')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cập nhật trạng thái' })).toBeNull()
  })
  it('retains the reason when BE rejects a state update', async () => {
    api.updateTaskStatus.mockRejectedValue(new Error('offline')); renderPage(false)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    const reason = await screen.findByRole('textbox', { name:'Ghi chú thay đổi' })
    fireEvent.change(reason, {target:{value:'Chờ bộ dữ liệu'}})
    fireEvent.click(screen.getByRole('button', {name:'Cập nhật trạng thái'}))
    await screen.findByText('Chưa thể lưu thay đổi. Hãy thử lại.')
    expect(api.updateTaskStatus).toHaveBeenCalledWith(8,{newStatus:'IN_PROGRESS',reason:'Chờ bộ dữ liệu',concurrencyToken:'task-token'})
    expect((reason as HTMLTextAreaElement).value).toBe('Chờ bộ dữ liệu')
  })
  it('focuses the reason and retains the selected BLOCKED status when its required reason is blank', async () => {
    renderPage(false)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    const status = await screen.findByRole('combobox', { name: 'Trạng thái tiếp theo' })
    const reason = screen.getByRole('textbox', { name: 'Ghi chú thay đổi' }) as HTMLTextAreaElement
    expect(reason.maxLength).toBe(1000)
    fireEvent.change(status, { target: { value: 'BLOCKED' } })
    fireEvent.change(reason, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật trạng thái' }))
    expect(screen.getByText(/Cần nhập lý do vướng mắc/).getAttribute('role')).toBe('alert')
    expect(document.activeElement).toBe(reason)
    expect(reason.value).toBe('   ')
    expect((status as HTMLSelectElement).value).toBe('BLOCKED')
    expect(api.updateTaskStatus).not.toHaveBeenCalled()
    fireEvent.change(reason, { target: { value: 'Chờ dữ liệu tích hợp từ nhóm API' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật trạng thái' }))
    await vi.waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledWith(8, { newStatus: 'BLOCKED', reason: 'Chờ dữ liệu tích hợp từ nhóm API', concurrencyToken: 'task-token' }))
  })
  it('refreshes task and capability observations after a 403 without replaying the mutation', async () => {
    api.updateTaskStatus.mockRejectedValue(new HttpError('denied', 403)); renderPage(false)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    await screen.findByRole('button', { name: 'Cập nhật trạng thái' })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật trạng thái' }))
    expect(await screen.findByText(/Quyền thao tác đã thay đổi/)).toBeTruthy()
    await vi.waitFor(() => expect(workflow.getTaskExecutionActions.mock.calls.length).toBeGreaterThan(1))
    expect(api.updateTaskStatus).toHaveBeenCalledTimes(1)
  })
  it('requires confirmation and keeps details when deletion fails', async () => {
    api.getTask.mockResolvedValue({...task,assignees:[]}); api.deleteTask.mockRejectedValue(new Error('conflict'))
    renderPage(true); fireEvent.click(await screen.findByRole('button', {name:'Xóa công việc'}))
    expect(api.deleteTask).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name:'Xác nhận xóa'}))
    await screen.findByText('Chưa thể lưu thay đổi. Hãy thử lại.'); expect(api.deleteTask).toHaveBeenCalledWith(8, 'task-token')
    expect(screen.getByRole('heading', {name:'Phân tích yêu cầu'})).toBeTruthy()
  })

  it('hides DONE option and review approval buttons for a non-leader assignee on IN_REVIEW tasks', async () => {
    api.getTask.mockResolvedValue({ ...task, status: 'IN_REVIEW' })
    renderPage(false)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    const select = await screen.findByRole('combobox', { name: 'Trạng thái tiếp theo' })
    expect(within(select).getAllByRole('option').map(o => (o as HTMLOptionElement).value)).not.toContain('DONE')
    expect(screen.queryByRole('button', { name: /Nghiệm thu đạt/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Yêu cầu chỉnh sửa/i })).toBeNull()
    expect(screen.getByText(/Thành viên thực hiện chuyển công việc sang Chờ nghiệm thu để Trưởng nhóm hoặc GVHD duyệt hoàn thành/)).toBeTruthy()
  })

  it('shows review approval controls and DONE option for the Team Leader on IN_REVIEW tasks', async () => {
    api.getTask.mockResolvedValue({ ...task, status: 'IN_REVIEW' })
    api.updateTaskStatus.mockResolvedValue({ ...task, status: 'DONE', concurrencyToken: 'done-token' })
    renderPage(true)
    fireEvent.click(await screen.findByText('Đổi trạng thái'))
    const select = await screen.findByRole('combobox', { name: 'Trạng thái tiếp theo' })
    expect(within(select).getAllByRole('option').map(o => (o as HTMLOptionElement).value)).toContain('DONE')
    const acceptButton = screen.getByRole('button', { name: /Nghiệm thu đạt|Duyệt hoàn thành/i })
    fireEvent.click(acceptButton)
    await vi.waitFor(() => expect(api.updateTaskStatus).toHaveBeenCalledWith(8, expect.objectContaining({ newStatus: 'DONE', concurrencyToken: 'task-token' })))
  })
})
