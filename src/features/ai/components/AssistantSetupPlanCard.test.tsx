import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AssistantProjectSetupCard, AssistantRubricSetupCard } from './AssistantSetupPlanCard'
import type { AssistantProjectSetupPlan, AssistantRubricSetupPlan } from '../academic-ai-api'
import { HttpError } from '../../../services/http/http-client'

const mocks = vi.hoisted(() => ({
  applyProjectAiSetup: vi.fn(),
  applyRubricAiSetup: vi.fn(),
  getProject: vi.fn(),
  getTeam: vi.fn(),
}))

vi.mock('../academic-ai-api', () => ({
  applyProjectAiSetup: mocks.applyProjectAiSetup,
  applyRubricAiSetup: mocks.applyRubricAiSetup,
}))

vi.mock('../../../services/service-gateway', () => ({
  services: {
    project: { getProject: mocks.getProject },
    team: { getTeam: mocks.getTeam },
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getProject.mockResolvedValue(null)
  mocks.getTeam.mockResolvedValue(null)
})
afterEach(cleanup)

const projectPlan: AssistantProjectSetupPlan = {
  summary: 'Kế hoạch giai đoạn SRS và API cho đồ án AI-PMS.',
  milestones: [{ tempKey: 'M1', existingMilestoneId: null, title: 'Mốc 1: SRS & Thiết kế', description: 'Hoàn thiện tài liệu và schema', startDate: '2026-11-23', dueDate: '2026-12-05' }],
  deliverables: [{ tempKey: 'D1', title: 'Tài liệu SRS v1', description: 'Bản hoàn chỉnh', deliverableType: 'DOCUMENT', milestoneRef: 'M1', evidenceScope: 'COMMON', acceptanceCriteria: ['Có đủ 6 chương', 'Có sơ đồ ERD'] }],
  tasks: [
    { tempKey: 'T1', title: 'Thiết kế schema DB', description: 'Tạo migration', priority: 'HIGH', milestoneRef: 'M1', assigneeNames: ['Nguyễn Quang Khải'], primaryMajorName: 'Software Engineering', acceptanceCriteria: ['Script idempotent'], dependsOnRefs: [] },
    { tempKey: 'T2', title: 'Viết API', description: 'REST endpoints', priority: 'MEDIUM', milestoneRef: 'M1', assigneeNames: ['Võ Văn Tín'], primaryMajorName: 'Software Engineering', acceptanceCriteria: ['Test pass 100%'], dependsOnRefs: ['T1'] },
  ],
  warnings: [],
}

it('lets leader preview, edit criteria, toggle items and apply project setup in one click', async () => {
  mocks.applyProjectAiSetup.mockResolvedValue({
    projectId: 9, replay: false, milestonesCreated: 1, deliverablesCreated: 1, tasksCreated: 1,
    taskCriteriaCreated: 2, dependenciesCreated: 0, items: [], warnings: [],
  })
  const onNav = vi.fn()
  render(<AssistantProjectSetupCard projectId={9} runId={55} plan={projectPlan} canApply onNavigateTarget={onNav} />)

  // Uncheck second task, edit first task's acceptance criteria
  fireEvent.click(screen.getByLabelText(/T2 · M1/))
  fireEvent.change(screen.getAllByLabelText(/Checklist tiêu chí nghiệm thu/)[0], { target: { value: 'Script idempotent\nCó ràng buộc khóa ngoại' } })

  fireEvent.click(screen.getByRole('button', { name: 'Tự động áp dụng vào đồ án' }))
  expect(await screen.findByText('Đã thiết lập tự động vào đồ án')).toBeTruthy()
  expect(mocks.applyProjectAiSetup).toHaveBeenCalledWith(9, expect.objectContaining({
    runId: 55,
    deliverables: [],
    tasks: [expect.objectContaining({ tempKey: 'T1', acceptanceCriteria: ['Script idempotent', 'Có ràng buộc khóa ngoại'] })],
  }))

  fireEvent.click(screen.getByRole('button', { name: 'Mở bảng công việc' }))
  expect(onNav).toHaveBeenCalledWith('tasks')
})

it('preserves user edits on API error and hides apply button when user lacks authority', async () => {
  mocks.applyProjectAiSetup.mockRejectedValueOnce(new HttpError('Trạng thái đồ án đã thay đổi.', 409))
  const view = render(<AssistantProjectSetupCard projectId={9} plan={projectPlan} canApply />)
  fireEvent.change(screen.getByLabelText('Tên công việc 1'), { target: { value: 'Tên đã chỉnh tay' } })
  fireEvent.click(screen.getByRole('button', { name: 'Tự động áp dụng vào đồ án' }))
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Trạng thái đồ án đã thay đổi.')
  expect((screen.getByLabelText('Tên công việc 1') as HTMLInputElement).value).toBe('Tên đã chỉnh tay')

  view.unmount()
  render(<AssistantProjectSetupCard projectId={9} plan={projectPlan} canApply={false} />)
  expect(screen.queryByRole('button', { name: 'Tự động áp dụng vào đồ án' })).toBeNull()
  expect(screen.getByText(/Chỉ Trưởng nhóm hoặc GVHD/)).toBeTruthy()
})

it('validates 100% root weight sum and applies draft rubric setup for department staff', async () => {
  const rubricPlan: AssistantRubricSetupPlan = {
    code: 'RUBRIC_SE_2026', name: 'Rubric Bảo vệ SE', description: 'Đánh giá bảo vệ cuối kỳ',
    projectMode: 'SINGLE_MAJOR', evaluationStage: 'DEFENSE', evaluationScope: 'COMMON',
    criteria: [
      { tempKey: 'C1', name: 'Thiết kế & Kiến trúc', weightPercent: 40, isRequired: true, levels: [] },
      { tempKey: 'C2', name: 'Triển khai & Kiểm thử', weightPercent: 60, isRequired: true, levels: [] },
    ],
    warnings: [],
  }
  mocks.applyRubricAiSetup.mockResolvedValue({ rubricId: 7, code: 'RUBRIC_SE_2026', name: 'Rubric Bảo vệ SE', status: 'DRAFT', criteriaCount: 2, replay: false })
  const onOpenRubrics = vi.fn()
  render(<AssistantRubricSetupCard runId={88} plan={rubricPlan} canApply academicSemesterId={3} onOpenRubrics={onOpenRubrics} />)

  // Change weight so total != 100% -> button disabled
  const weightInputs = screen.getAllByRole('spinbutton')
  fireEvent.change(weightInputs[0], { target: { value: '50' } })
  expect((screen.getByRole('button', { name: 'Tạo bộ tiêu chí bản nháp' }) as HTMLButtonElement).disabled).toBe(true)

  // Restore to 40% -> total 100% -> apply succeeds
  fireEvent.change(weightInputs[0], { target: { value: '40' } })
  fireEvent.click(screen.getByRole('button', { name: 'Tạo bộ tiêu chí bản nháp' }))
  await waitFor(() => expect(screen.getByText('Đã tạo bộ tiêu chí bản nháp')).toBeTruthy())
  expect(mocks.applyRubricAiSetup).toHaveBeenCalledWith(expect.objectContaining({ code: 'RUBRIC_SE_2026', academicSemesterId: 3 }))
  fireEvent.click(screen.getByRole('button', { name: 'Mở quản lý Bộ tiêu chí' }))
  expect(onOpenRubrics).toHaveBeenCalled()
})

it('displays and edits 5-axis taxonomy, labels, and storyPoints on setup tasks before applying', async () => {
  const taxonomyPlan: AssistantProjectSetupPlan = {
    ...projectPlan,
    tasks: [
      {
        tempKey: 'T1',
        title: 'Khảo sát thị trường',
        description: 'Thu thập insight',
        priority: 'HIGH',
        milestoneRef: 'M1',
        assigneeNames: ['Trần Thảo Vy'],
        primaryMajorName: 'Marketing',
        supportingMajorNames: ['Software Engineering'],
        taskCategory: 'Market Research',
        disciplineSubStatus: 'DRAFTING',
        handoffFlag: 'WAITING_FOR_MKT',
        labels: ['documentation'],
        storyPoints: 5,
        acceptanceCriteria: ['Khảo sát >= 50 người'],
        dependsOnRefs: [],
      },
    ],
  }
  mocks.applyProjectAiSetup.mockResolvedValue({
    projectId: 9, replay: false, milestonesCreated: 1, deliverablesCreated: 1, tasksCreated: 1,
    taskCriteriaCreated: 1, dependenciesCreated: 0, items: [], warnings: [],
  })

  render(<AssistantProjectSetupCard projectId={9} runId={77} plan={taxonomyPlan} canApply />)

  expect((screen.getByLabelText('Nhóm hạng mục công việc 1') as HTMLSelectElement).value).toBe('Market Research')
  expect((screen.getByLabelText('Trạng thái chuyên môn công việc 1') as HTMLSelectElement).value).toBe('DRAFTING')
  expect((screen.getByLabelText('Cờ chuyển giao công việc 1') as HTMLSelectElement).value).toBe('WAITING_FOR_MKT')
  expect((screen.getByLabelText('Điểm khối lượng công việc 1') as HTMLSelectElement).value).toBe('5')

  // Toggle an extra label chip ("Tích hợp liên ngành")
  fireEvent.click(screen.getByRole('button', { name: 'Tích hợp liên ngành' }))

  fireEvent.click(screen.getByRole('button', { name: 'Tự động áp dụng vào đồ án' }))
  expect(await screen.findByText('Đã thiết lập tự động vào đồ án')).toBeTruthy()
  expect(mocks.applyProjectAiSetup).toHaveBeenCalledWith(9, expect.objectContaining({
    tasks: [expect.objectContaining({
      tempKey: 'T1',
      taskCategory: 'Market Research',
      disciplineSubStatus: 'DRAFTING',
      handoffFlag: 'WAITING_FOR_MKT',
      labels: ['documentation', 'integration'],
      storyPoints: 5,
      supportingMajorNames: ['Software Engineering'],
    })],
  }))
})

it('auto-assigns on load, hides cross-major members on single-major tasks, and assigns 2 different-major members on dual-major tasks', async () => {
  mocks.getProject.mockResolvedValue({
    id: 9,
    teamId: 42,
    majors: [
      { id: 1, majorId: 10, majorCode: 'TEST-SE', majorName: '[TEST] Kỹ thuật phần mềm' },
      { id: 2, majorId: 20, majorCode: 'TEST-MKT', majorName: '[TEST] Marketing' },
    ],
  })
  mocks.getTeam.mockResolvedValue({
    id: 42,
    members: [
      { userId: 101, fullName: 'Nguyễn Quang Khải', majorId: 10, isEligibleStudent: true, isLeader: true },
      { userId: 102, fullName: 'Võ Văn Tín', majorId: 10, isEligibleStudent: true, isLeader: false },
      { userId: 103, fullName: 'Trần Thảo Vy', majorId: 20, isEligibleStudent: true, isLeader: false },
      { userId: 104, fullName: 'Vũ Hà My', majorId: 20, isEligibleStudent: true, isLeader: false },
    ],
  })
  mocks.applyProjectAiSetup.mockResolvedValue({
    projectId: 9, replay: false, milestonesCreated: 1, deliverablesCreated: 0, tasksCreated: 3,
    taskCriteriaCreated: 3, dependenciesCreated: 0, items: [], warnings: [],
  })

  const mixedPlan: AssistantProjectSetupPlan = {
    summary: 'Kế hoạch liên ngành cần tự phân công chuẩn theo ngành',
    milestones: projectPlan.milestones,
    deliverables: [],
    tasks: [
      { tempKey: 'T1', title: 'Xây dựng API', description: 'REST API', priority: 'HIGH', milestoneRef: 'M1', assigneeNames: [], primaryMajorName: '[TEST] Kỹ thuật phần mềm', acceptanceCriteria: ['Pass test'], dependsOnRefs: [] },
      { tempKey: 'T2', title: 'Chiến dịch Marketing', description: 'Kế hoạch kênh', priority: 'MEDIUM', milestoneRef: 'M1', assigneeNames: [], primaryMajorName: '[TEST] Marketing', acceptanceCriteria: ['Có KPI'], dependsOnRefs: [] },
      { tempKey: 'T3', title: 'Gắn tracking landing page', description: 'Phối hợp IT + MKT', priority: 'HIGH', milestoneRef: 'M1', assigneeNames: ['Nguyễn Quang Khải', 'Võ Văn Tín'], primaryMajorName: '[TEST] Kỹ thuật phần mềm', supportingMajorNames: ['[TEST] Marketing'], acceptanceCriteria: ['Bắn GA4'], dependsOnRefs: [] },
    ],
    warnings: [],
  }

  render(<AssistantProjectSetupCard projectId={9} runId={88} plan={mixedPlan} canApply />)

  // Wait for team members load + automatic assignment (no manual click needed!)
  expect(await screen.findByLabelText('Phân bổ công việc theo thành viên')).toBeTruthy()
  expect(screen.queryByText('Chưa phân công')).toBeNull()

  // Pure IT task (T1): ONLY SE members shown; MKT members hidden!
  const task1Group = screen.getByRole('group', { name: 'Phân công công việc 1' })
  const task1Labels = Array.from(task1Group.querySelectorAll('button')).map(b => b.textContent ?? '')
  expect(task1Labels.some(t => t.includes('Nguyễn Quang Khải'))).toBe(true)
  expect(task1Labels.some(t => t.includes('Võ Văn Tín'))).toBe(true)
  expect(task1Labels.some(t => t.includes('Trần Thảo Vy'))).toBe(false)
  expect(task1Labels.some(t => t.includes('Vũ Hà My'))).toBe(false)

  // Pure MKT task (T2): ONLY MKT members shown; SE members hidden!
  const task2Group = screen.getByRole('group', { name: 'Phân công công việc 2' })
  const task2Labels = Array.from(task2Group.querySelectorAll('button')).map(b => b.textContent ?? '')
  expect(task2Labels.some(t => t.includes('Trần Thảo Vy'))).toBe(true)
  expect(task2Labels.some(t => t.includes('Vũ Hà My'))).toBe(true)
  expect(task2Labels.some(t => t.includes('Nguyễn Quang Khải'))).toBe(false)
  expect(task2Labels.some(t => t.includes('Võ Văn Tín'))).toBe(false)

  // Dual-major task (T3): BOTH SE and MKT members shown, auto-normalized from 2 SE -> 1 SE + 1 MKT!
  const task3Group = screen.getByRole('group', { name: 'Phân công công việc 3' })
  const task3Buttons = Array.from(task3Group.querySelectorAll('button'))
  expect(task3Buttons.length).toBe(4)

  fireEvent.click(screen.getByRole('button', { name: 'Tự động áp dụng vào đồ án' }))
  expect(await screen.findByText('Đã thiết lập tự động vào đồ án')).toBeTruthy()

  const submittedTasks = mocks.applyProjectAiSetup.mock.calls[0][1].tasks as Array<{ tempKey: string; assigneeUserIds: number[] }>
  const t1 = submittedTasks.find(t => t.tempKey === 'T1')!
  const t2 = submittedTasks.find(t => t.tempKey === 'T2')!
  const t3 = submittedTasks.find(t => t.tempKey === 'T3')!
  expect(t1.assigneeUserIds.every(id => [101, 102].includes(id))).toBe(true)
  expect(t2.assigneeUserIds.every(id => [103, 104].includes(id))).toBe(true)
  expect(t3.assigneeUserIds).toHaveLength(2)
  expect(t3.assigneeUserIds.some(id => [101, 102].includes(id))).toBe(true)
  expect(t3.assigneeUserIds.some(id => [103, 104].includes(id))).toBe(true)
})
