import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { WorkspaceTaskForm } from './WorkspaceTaskForm'
import { HttpError } from '../../../services/http/http-client'
import type { ProjectDto } from '../../../types/backend'
const api = vi.hoisted(() => ({ createTask: vi.fn(), getProjectMajorRequirements: vi.fn() }))
vi.mock('../../../services/service-gateway', () => ({ services: { task: { createTask: api.createTask } } }))
vi.mock('../api/project-review-api', () => ({ getProjectMajorRequirements: api.getProjectMajorRequirements }))
const project = { id: 9, academicScopeProvenance: 'FROZEN_REGISTRATION_SNAPSHOT', academicScope: { projectMode: 'INTERDISCIPLINARY', requirements: [{ majorId: 3 }, { majorId: 12 }] }, majors: [{ majorId: 3, majorName: 'Phần mềm' }, { majorId: 12, majorName: 'Thiết kế' }] } as ProjectDto
afterEach(() => { cleanup(); vi.resetAllMocks() })
it('prefills an assistant draft but still requires a valid milestone and discipline before creating', async () => {
  api.getProjectMajorRequirements.mockResolvedValue({ requirements: [{ majorId: 3 }, { majorId: 12 }] })
  render(<WorkspaceTaskForm project={project} initialDraft={{ title: 'Kiểm thử đăng nhập', description: 'Kiểm tra mật khẩu sai' }} milestones={[{ id: 2, title: 'Mốc 1' }]} members={[]} onCancel={vi.fn()} onCreated={vi.fn()} />)
  await screen.findByRole('combobox', { name: 'Ngành chính' })
  expect((screen.getByLabelText('Tên công việc') as HTMLInputElement).value).toBe('Kiểm thử đăng nhập')
  expect(api.createTask).not.toHaveBeenCalled()
  fireEvent.submit(screen.getByRole('button', { name: 'Tạo công việc' }).closest('form')!)
  expect(api.createTask).not.toHaveBeenCalled()
})
it('requires one primary and submits supporting disciplines in the same create request', async () => {
  api.getProjectMajorRequirements.mockResolvedValue({ requirements: [{ majorId: 3 }, { majorId: 12 }] })
  api.createTask.mockResolvedValue({ id: 1 })
  render(<WorkspaceTaskForm project={project} milestones={[{ id: 2, title: 'Mốc 1' }]} members={[]} onCancel={vi.fn()} onCreated={vi.fn()} />)
  await screen.findByRole('combobox', { name: 'Ngành chính' })
  fireEvent.change(screen.getByLabelText('Tên công việc'), { target: { value: 'Thiết kế ứng dụng' } })
  fireEvent.change(screen.getByLabelText('Mốc đồ án'), { target: { value: '2' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Tạo công việc' }).closest('form')!)
  expect(api.createTask).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Ngành chính'), { target: { value: '3' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Thiết kế' }))
  fireEvent.click(screen.getByRole('button', { name: 'Tạo công việc' }))
  await vi.waitFor(() => expect(api.createTask).toHaveBeenCalledWith(expect.objectContaining({ disciplines: [{ majorId: 3, role: 'PRIMARY' }, { majorId: 12, role: 'SUPPORTING' }] })))
  expect(api.createTask).toHaveBeenCalledTimes(1)
})
it('blocks creation when the frozen scope is unknown', async () => {
  render(<WorkspaceTaskForm project={{ ...project, academicScopeProvenance: 'UNKNOWN' }} milestones={[{ id: 2, title: 'Mốc 1' }]} members={[]} onCancel={vi.fn()} onCreated={vi.fn()} />)
  expect((screen.getByRole('button', { name: 'Tạo công việc' }) as HTMLButtonElement).disabled).toBe(true)
  expect(api.createTask).not.toHaveBeenCalled()
})

it('prefills only uniquely matched project options and sends nothing until save', async () => {
  api.getProjectMajorRequirements.mockResolvedValue({ requirements: [{ majorId: 3 }, { majorId: 12 }] })
  api.createTask.mockResolvedValue({ id: 1 })
  render(<WorkspaceTaskForm project={project} initialDraft={{ title: 'Test API', description: 'Check scope', task: { dueAt: '2026-11-06T05:00:00Z', priority: 'HIGH', milestoneTitle: 'Mốc 1', primaryMajorName: 'Phần mềm', assigneeNames: ['Hung', 'Duplicate', 'Outsider'] } }} milestones={[{ id: 2, title: 'Mốc 1' }]} members={[{ userId: 1, fullName: 'Hung' }, { userId: 2, fullName: 'Duplicate' }, { userId: 3, fullName: 'Duplicate' }] as never} onCancel={vi.fn()} onCreated={vi.fn()} />)
  await screen.findByRole('combobox', { name: 'Ngành chính' })
  expect((screen.getByLabelText('Mốc đồ án') as HTMLSelectElement).value).toBe('2')
  expect((screen.getByLabelText('Ngành chính') as HTMLSelectElement).value).toBe('3')
  expect((screen.getByLabelText(/Hạn hoàn thành/) as HTMLInputElement).value).toBe('2026-11-06T12:00')
  expect((screen.getByRole('checkbox', { name: 'Hung' }) as HTMLInputElement).checked).toBe(true)
  expect(screen.getAllByRole('checkbox', { name: 'Duplicate' }).every(box => !(box as HTMLInputElement).checked)).toBe(true)
  expect(api.createTask).not.toHaveBeenCalled()
  fireEvent.submit(screen.getByRole('button', { name: 'Tạo công việc' }).closest('form')!)
  await vi.waitFor(() => expect(api.createTask).toHaveBeenCalledWith(expect.objectContaining({ milestoneId: 2, priority: 'HIGH', dueAt: '2026-11-06T05:00:00.000Z', assigneeUserIds: [1], disciplines: [{ majorId: 3, role: 'PRIMARY' }] })))
})

it('shows milestone date bounds and surfaces exact Vietnamese execution window errors on 409', async () => {
  api.getProjectMajorRequirements.mockResolvedValue({ requirements: [{ majorId: 3 }, { majorId: 12 }] })
  api.createTask.mockRejectedValue(new HttpError('Conflict', 409, {
    code: 'TASK_OUTSIDE_EXECUTION_WINDOW',
    detail: 'Hạn hoàn thành công việc (17/12/2026) phải nằm trong đợt thực hiện (23/10/2026 – 30/11/2026).',
  }))
  render(<WorkspaceTaskForm
    project={project}
    milestones={[{ id: 2, title: 'Mốc 1', startDate: '2026-10-24', dueDate: '2026-11-15' }]}
    members={[]}
    onCancel={vi.fn()}
    onCreated={vi.fn()}
  />)
  await screen.findByRole('combobox', { name: 'Ngành chính' })
  fireEvent.change(screen.getByLabelText('Tên công việc'), { target: { value: 'Triển khai API' } })
  fireEvent.change(screen.getByLabelText('Mốc đồ án'), { target: { value: '2' } })
  expect(screen.getByText(/Khung thời gian mốc: 24\/10\/2026 – 15\/11\/2026/)).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Ngành chính'), { target: { value: '3' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Tạo công việc' }).closest('form')!)
  expect((await screen.findByRole('alert')).textContent).toContain('23/10/2026 – 30/11/2026')
})

it('matches fullwidth-bracket major names, normalized milestones, and async-loaded assignees from AI draft', async () => {
  const interdisciplinaryProject = {
    id: 9,
    academicScopeProvenance: 'FROZEN_REGISTRATION_SNAPSHOT',
    academicScope: { projectMode: 'INTERDISCIPLINARY', requirements: [{ majorId: 3 }, { majorId: 12 }] },
    majors: [
      { majorId: 3, majorCode: 'TEST-SE', majorName: '[TEST] Kỹ thuật phần mềm' },
      { majorId: 12, majorCode: 'TEST-MKT', majorName: '[TEST] Marketing' },
    ],
  } as ProjectDto
  api.getProjectMajorRequirements.mockResolvedValue({ requirements: [{ majorId: 3 }, { majorId: 12 }] })
  api.createTask.mockResolvedValue({ id: 55 })
  const draft = {
    title: 'Xây dựng nội dung truyền thông sản phẩm cho MVP',
    description: 'Hoàn thành 3 nội dung truyền thông cho landing page.',
    task: {
      dueAt: '2026-12-10T16:59:00Z',
      priority: 'HIGH',
      milestoneTitle: 'Mốc 2: Triển khai tính năng cốt lõi',
      primaryMajorName: '【TEST】Marketing',
      assigneeNames: ['Trần Thảo Vy'],
    },
  }
  const view = render(
    <WorkspaceTaskForm
      project={interdisciplinaryProject}
      initialDraft={draft}
      milestones={[{ id: 20, title: 'Mốc 2: Triển khai tính năng cốt lõi' }]}
      members={[]}
      onCancel={vi.fn()}
      onCreated={vi.fn()}
    />,
  )
  await screen.findByRole('combobox', { name: 'Ngành chính' })
  expect((screen.getByLabelText('Ngành chính') as HTMLSelectElement).value).toBe('12')
  expect((screen.getByLabelText('Mốc đồ án') as HTMLSelectElement).value).toBe('20')
  expect((screen.getByLabelText('Mức ưu tiên') as HTMLSelectElement).value).toBe('HIGH')

  // Even when team members arrive after mount, the AI-drafted assignee becomes checked.
  view.rerender(
    <WorkspaceTaskForm
      project={interdisciplinaryProject}
      initialDraft={draft}
      milestones={[{ id: 20, title: 'Mốc 2: Triển khai tính năng cốt lõi' }]}
      members={[{ userId: 42, fullName: 'Trần Thảo Vy' }, { userId: 43, fullName: 'Nguyễn Minh Khang' }] as never}
      onCancel={vi.fn()}
      onCreated={vi.fn()}
    />,
  )
  expect((screen.getByRole('checkbox', { name: 'Trần Thảo Vy' }) as HTMLInputElement).checked).toBe(true)
  expect((screen.getByRole('checkbox', { name: 'Nguyễn Minh Khang' }) as HTMLInputElement).checked).toBe(false)
})

it('prefills 5-axis taxonomy, labels, storyPoints, supporting major, and acceptance criteria from AI draft', async () => {
  api.getProjectMajorRequirements.mockResolvedValue({ requirements: [{ majorId: 3 }, { majorId: 12 }] })
  api.createTask.mockResolvedValue({ id: 77 })

  render(
    <WorkspaceTaskForm
      project={project}
      initialDraft={{
        title: 'Khảo sát thị trường',
        description: 'Nghiên cứu chân dung khách hàng',
        task: {
          priority: 'HIGH',
          milestoneTitle: 'Mốc 1',
          primaryMajorName: 'Thiết kế',
          supportingMajorNames: ['Phần mềm'],
          taskCategory: 'Market Research',
          disciplineSubStatus: 'DRAFTING',
          handoffFlag: 'WAITING_FOR_MKT',
          labels: ['documentation'],
          storyPoints: 5,
          acceptanceCriteria: ['Khảo sát ít nhất 50 mẫu', 'Báo cáo tổng hợp insight'],
        },
      }}
      milestones={[{ id: 2, title: 'Mốc 1' }]}
      members={[]}
      onCancel={vi.fn()}
      onCreated={vi.fn()}
    />,
  )

  await screen.findByRole('combobox', { name: 'Ngành chính' })
  expect((screen.getByLabelText(/Nhóm hạng mục/) as HTMLSelectElement).value).toBe('Market Research')
  expect((screen.getByLabelText(/Trạng thái chuyên môn/) as HTMLSelectElement).value).toBe('DRAFTING')
  expect((screen.getByLabelText(/Cờ chuyển giao/) as HTMLSelectElement).value).toBe('WAITING_FOR_MKT')
  expect((screen.getByLabelText(/Story Points/) as HTMLSelectElement).value).toBe('5')
  expect((screen.getByRole('checkbox', { name: 'documentation' }) as HTMLInputElement).checked).toBe(true)
  expect((screen.getByRole('checkbox', { name: 'Phần mềm' }) as HTMLInputElement).checked).toBe(true)

  fireEvent.submit(screen.getByRole('button', { name: 'Tạo công việc' }).closest('form')!)
  await vi.waitFor(() => expect(api.createTask).toHaveBeenCalledWith(expect.objectContaining({
    milestoneId: 2,
    taskCategory: 'Market Research',
    disciplineSubStatus: 'DRAFTING',
    handoffFlag: 'WAITING_FOR_MKT',
    labels: ['documentation'],
    storyPoints: 5,
    initialCriteria: ['Khảo sát ít nhất 50 mẫu', 'Báo cáo tổng hợp insight'],
    disciplines: [
      { majorId: 12, role: 'PRIMARY' },
      { majorId: 3, role: 'SUPPORTING' },
    ],
  })))
})
