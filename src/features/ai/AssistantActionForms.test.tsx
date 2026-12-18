import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ReportEditor } from '../reports/ReportEditor'
import { MeetingNotesForm } from '../meetings/MeetingNotesForm'
import { AssistantDraftCard } from './components/AssistantDraftCard'
import { readActionDraft } from './assistant-action-draft'
import type { AssistantDraft } from './academic-ai-api'

const quickMocks = vi.hoisted(() => ({
  createTask: vi.fn(),
  getProjectMilestones: vi.fn(),
  getProject: vi.fn(),
  getTeam: vi.fn(),
}))

vi.mock('../../services/api/tasks.api', () => ({ createTask: quickMocks.createTask }))
vi.mock('../../services/api/milestones.api', () => ({ getProjectMilestones: quickMocks.getProjectMilestones }))
vi.mock('../../services/service-gateway', () => ({
  services: {
    project: { getProject: quickMocks.getProject },
    team: { getTeam: quickMocks.getTeam },
  },
}))

afterEach(() => { cleanup(); vi.clearAllMocks() })
const report: AssistantDraft = { kind: 'WEEKLY_REPORT', title: 'Week', description: 'Summary', report: { periodStart: '2026-11-02', periodEnd: '2026-11-08', completedWork: 'API done', inProgressWork: 'Tests', blockers: 'Review', risks: 'Delay', nextActions: 'Fix tests', plannedWork: 'Deploy' } }
const cycles = [{ id: 7, reportType: 'WEEKLY', periodStart: '2026-11-02', periodEnd: '2026-11-08', deadline: '2026-11-09T00:00:00Z', latePolicy: 'FLAG' }] as never

it('prefills report sections and an exact unused cycle, but does not save or submit', () => {
  const save = vi.fn()
  render(<ReportEditor projectId={9} initialDraft={report} cycles={cycles} busy={false} onSave={save} onDirtyChange={vi.fn()} />)
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('7')
  expect(screen.getByDisplayValue('Summary')).toBeTruthy()
  for (const value of ['API done', 'Tests', 'Review', 'Delay', 'Fix tests', 'Deploy']) expect(screen.getByDisplayValue(value)).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.submit(screen.getByDisplayValue('Summary').closest('form')!)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Summary', completedWork: 'API done', progressReportPeriodId: 7, periodStart: '2026-11-02' }))
})

it('does not select a period that already has a report', () => {
  render(<ReportEditor projectId={9} initialDraft={report} cycles={cycles} existingReports={[{ progressReportPeriodId: 7 }] as never} busy={false} onSave={vi.fn()} onDirtyChange={vi.fn()} />)
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('')
})

it('prefills minutes but never changes attendance automatically', () => {
  const save = vi.fn()
  render(<MeetingNotesForm initialNotes="Draft decisions" meeting={{ meetingNotes: 'Original', participants: [{ userId: 4, fullName: 'Hung', attendanceStatus: 'INVITED' }] } as never} busy={false} onSave={save} onDirty={vi.fn()} onCancel={vi.fn()} />)
  expect(screen.getByDisplayValue('Draft decisions')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Lưu biên bản & điểm danh' }))
  expect(save).toHaveBeenCalledWith({ meetingNotes: 'Draft decisions', attendances: [] })
})

it('opens each plan task as its own editable draft rather than creating tasks in bulk', () => {
  const use = vi.fn()
  render(<AssistantDraftCard draft={{ kind: 'WORK_PLAN', title: 'Plan', description: 'Steps', tasks: [{ kind: 'TASK', title: 'Test API', description: 'Check scope' }, { kind: 'TASK', title: 'Document API', description: 'Write docs' }] }} onUse={use} />)
  expect(use).not.toHaveBeenCalled()
  fireEvent.click(screen.getAllByRole('button', { name: 'Dùng bản nháp · mở biểu mẫu' })[1])
  expect(use).toHaveBeenCalledWith(expect.objectContaining({ kind: 'TASK', title: 'Document API' }))
})

it('discards cross-project, malformed and forged entity IDs from draft navigation', () => {
  expect(readActionDraft({ ...report, projectId: 9 }, 10, 'WEEKLY_REPORT')).toBeUndefined()
  const parsed = readActionDraft({ kind: 'TASK', title: 'Task', description: '', projectId: 9, task: { assigneeUserIds: [999], milestoneId: 999, dueAt: 'tomorrow', priority: 'FAKE' } }, 9, 'TASK')!
  expect(parsed.task).toMatchObject({ dueAt: null, priority: null, assigneeNames: [] })
  expect(parsed.task).not.toHaveProperty('milestoneId')
})

it('quick-creates interdisciplinary AI draft tasks with matched discipline, milestone, and assignees', async () => {
  quickMocks.getProjectMilestones.mockResolvedValue([
    { id: 20, title: 'Mốc 2: Triển khai tính năng cốt lõi', status: 'IN_PROGRESS', startDate: '2026-12-01', dueDate: '2026-12-20' },
  ])
  quickMocks.getProject.mockResolvedValue({
    id: 11,
    teamId: 88,
    academicScope: { projectMode: 'INTERDISCIPLINARY' },
    majors: [
      { majorId: 3, majorCode: 'TEST-SE', majorName: '[TEST] Kỹ thuật phần mềm' },
      { majorId: 12, majorCode: 'TEST-MKT', majorName: '[TEST] Marketing' },
    ],
  })
  quickMocks.getTeam.mockResolvedValue({
    id: 88,
    members: [
      { userId: 42, fullName: 'Trần Thảo Vy' },
      { userId: 43, fullName: 'Nguyễn Minh Khang' },
    ],
  })
  quickMocks.createTask.mockResolvedValue({ id: 901 })

  render(
    <AssistantDraftCard
      projectId={11}
      onUse={vi.fn()}
      draft={{
        kind: 'TASK',
        title: 'Xây dựng nội dung truyền thông sản phẩm cho MVP',
        description: 'Hoàn thành 3 nội dung truyền thông.',
        task: {
          dueAt: null,
          priority: 'HIGH',
          milestoneTitle: 'Mốc 2: Triển khai tính năng cốt lõi',
          primaryMajorName: '【TEST】Marketing',
          assigneeNames: ['Trần Thảo Vy'],
        },
      }}
    />,
  )

  fireEvent.click(screen.getByRole('button', { name: 'Tạo nhanh tại đây' }))
  await waitFor(() => expect((screen.getByLabelText('Ngành chính công việc') as HTMLSelectElement).value).toBe('12'))
  expect((screen.getByLabelText('Mốc tiến độ tạo công việc') as HTMLSelectElement).value).toBe('20')
  expect(screen.getByRole('button', { name: /Trần Thảo Vy/ }).getAttribute('aria-pressed')).toBe('true')

  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận tạo công việc' }))
  await waitFor(() => expect(quickMocks.createTask).toHaveBeenCalledWith({
    milestoneId: 20,
    title: 'Xây dựng nội dung truyền thông sản phẩm cho MVP',
    description: 'Hoàn thành 3 nội dung truyền thông.',
    priority: 'HIGH',
    dueAt: null,
    assigneeUserIds: [42],
    disciplines: [{ majorId: 12, role: 'PRIMARY' }],
  }))
  expect(await screen.findByText('Đã tạo công việc mới vào đồ án!')).toBeTruthy()
})

it('preserves and submits 5-axis taxonomy, labels, storyPoints, supporting majors, and criteria from AI task drafts', async () => {
  const parsed = readActionDraft({
    kind: 'TASK',
    title: 'Nghiên cứu thị trường',
    description: 'Khảo sát đối tượng mục tiêu',
    projectId: 11,
    task: {
      priority: 'HIGH',
      taskCategory: 'market research',
      disciplineSubStatus: 'drafting',
      handoffFlag: 'waiting_for_mkt',
      labels: ['Documentation', 'invalid label!!!', 'pilot_data'],
      storyPoints: 5,
      supportingMajorNames: ['[TEST] Kỹ thuật phần mềm'],
      acceptanceCriteria: ['Khảo sát tối thiểu 50 người dùng'],
    },
  }, 11, 'TASK')!

  expect(parsed.task).toMatchObject({
    taskCategory: 'Market Research',
    disciplineSubStatus: 'DRAFTING',
    handoffFlag: 'WAITING_FOR_MKT',
    labels: ['documentation', 'pilot-data'],
    storyPoints: 5,
    supportingMajorNames: ['[TEST] Kỹ thuật phần mềm'],
    acceptanceCriteria: ['Khảo sát tối thiểu 50 người dùng'],
  })

  quickMocks.getProjectMilestones.mockResolvedValue([
    { id: 20, title: 'Mốc 1: Khởi động', status: 'IN_PROGRESS', startDate: '2026-12-01', dueDate: '2026-12-20' },
  ])
  quickMocks.getProject.mockResolvedValue({
    id: 11,
    teamId: 88,
    academicScope: { projectMode: 'INTERDISCIPLINARY' },
    majors: [
      { majorId: 3, majorCode: 'TEST-SE', majorName: '[TEST] Kỹ thuật phần mềm' },
      { majorId: 12, majorCode: 'TEST-MKT', majorName: '[TEST] Marketing' },
    ],
  })
  quickMocks.getTeam.mockResolvedValue({ id: 88, members: [{ userId: 42, fullName: 'Trần Thảo Vy' }] })
  quickMocks.createTask.mockResolvedValue({ id: 902 })

  render(
    <AssistantDraftCard
      projectId={11}
      onUse={vi.fn()}
      draft={{
        kind: 'TASK',
        title: 'Nghiên cứu thị trường',
        description: 'Khảo sát đối tượng mục tiêu',
        task: {
          priority: 'HIGH',
          milestoneTitle: 'Mốc 1: Khởi động',
          primaryMajorName: '[TEST] Marketing',
          supportingMajorNames: ['[TEST] Kỹ thuật phần mềm'],
          assigneeNames: ['Trần Thảo Vy'],
          taskCategory: 'Market Research',
          disciplineSubStatus: 'DRAFTING',
          handoffFlag: 'WAITING_FOR_MKT',
          labels: ['documentation'],
          storyPoints: 5,
          acceptanceCriteria: ['Khảo sát tối thiểu 50 người dùng'],
        },
      }}
    />,
  )

  fireEvent.click(screen.getByRole('button', { name: 'Tạo nhanh tại đây' }))
  await waitFor(() => expect((screen.getByLabelText('Nhóm hạng mục công việc') as HTMLSelectElement).value).toBe('Market Research'))
  expect((screen.getByLabelText('Trạng thái chuyên môn công việc') as HTMLSelectElement).value).toBe('DRAFTING')
  expect((screen.getByLabelText('Cờ chuyển giao công việc') as HTMLSelectElement).value).toBe('WAITING_FOR_MKT')
  expect((screen.getByLabelText('Điểm khối lượng công việc') as HTMLSelectElement).value).toBe('5')

  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận tạo công việc' }))
  await waitFor(() => expect(quickMocks.createTask).toHaveBeenCalledWith({
    milestoneId: 20,
    title: 'Nghiên cứu thị trường',
    description: 'Khảo sát đối tượng mục tiêu',
    priority: 'HIGH',
    dueAt: null,
    assigneeUserIds: [42],
    disciplines: [
      { majorId: 12, role: 'PRIMARY' },
      { majorId: 3, role: 'SUPPORTING' },
    ],
    storyPoints: 5,
    taskCategory: 'Market Research',
    disciplineSubStatus: 'DRAFTING',
    handoffFlag: 'WAITING_FOR_MKT',
    labels: ['documentation'],
    initialCriteria: ['Khảo sát tối thiểu 50 người dùng'],
  }))
})

it('renders meeting draft details including external link and location and forwards edited draft to form without auto-saving', () => {
  const onUse = vi.fn()
  render(
    <AssistantDraftCard
      projectId={11}
      onUse={onUse}
      draft={{
        kind: 'MEETING',
        title: 'Họp báo cáo tuần',
        description: 'Trao đổi tiến độ tuần 5',
        meeting: {
          startAt: '2026-12-08T07:30:00Z',
          endAt: '2026-12-08T09:00:00Z',
          meetingDeliveryMode: 'HYBRID',
          videoChannel: 'EXTERNAL_LINK',
          location: 'Phòng 302',
          onlineUrl: 'https://meet.google.com/abc-defg-hij',
          inviteAll: true,
        },
      }}
    />,
  )

  expect(screen.getByText(/Liên kết ngoài \(https:\/\/meet\.google\.com\/abc-defg-hij\)/)).toBeTruthy()
  expect(screen.getByText(/Địa điểm: Phòng 302/)).toBeTruthy()
  expect(screen.getByText(/Chọn sẵn tất cả thành viên và giảng viên/)).toBeTruthy()
  expect(onUse).not.toHaveBeenCalled()

  fireEvent.change(screen.getByDisplayValue('Họp báo cáo tuần'), { target: { value: 'Họp nhóm tuần 5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Dùng bản nháp · mở biểu mẫu' }))

  expect(onUse).toHaveBeenCalledWith(expect.objectContaining({
    kind: 'MEETING',
    title: 'Họp nhóm tuần 5',
    meeting: expect.objectContaining({
      meetingDeliveryMode: 'HYBRID',
      videoChannel: 'EXTERNAL_LINK',
      location: 'Phòng 302',
      onlineUrl: 'https://meet.google.com/abc-defg-hij',
      inviteAll: true,
    }),
  }))
})
