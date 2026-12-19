/**
 * ProjectRegistrationFormPage – targeted behaviour tests
 *
 * Backend rules verified before writing:
 *  - edit_project_draft: allowed ONLY for team leader + status DRAFT|REVISION_REQUIRED
 *  - canEdit in form = isActionAllowed(projectActions?.actions, 'edit_project_draft')
 *  - null projectActions → isActionAllowed returns false → buttons disabled (correct)
 *  - REJECTED: isEditableLifecycle=false → read-only guard shown, no <form>
 *  - Prefill: useEffect fills fields from project.* when project exists
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ProjectRegistrationFormPage } from './ProjectRegistrationFormPage'

const mocks = vi.hoisted(() => ({
  useStudentJourney: vi.fn(),
  navigate: vi.fn(),
  getHistory: vi.fn(),
  getTopicSimilarity: vi.fn(),
  checkTopicSimilarityWithAi: vi.fn(),
}))

vi.mock('../../../app/context', () => ({
  useStudentJourney: mocks.useStudentJourney,
}))

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
    useSearchParams: () => [new URLSearchParams(), vi.fn()],
  }
})

vi.mock('../../../services/service-gateway', () => ({
  services: {
    project: { getHistory: mocks.getHistory, updateDraft: vi.fn(), resubmit: vi.fn() },
    topic: { getTopicById: vi.fn(), getTopicSimilarity: mocks.getTopicSimilarity, checkTopicSimilarityWithAi: mocks.checkTopicSimilarityWithAi },
  },
}))

vi.mock('../../../app/config/env', () => ({
  env: { isMockMode: false, aiSuiteEnabled: true },
}))

const baseTeam = {
  id: 1, academicSemesterId: 1, code: 'SEP490_G01', name: 'Team Alpha', status: 'ACTIVE',
  members: [
    { userId: 10, fullName: 'Le Van A', majorId: 3, isEligibleStudent: true, isLeader: true },
    { userId: 11, fullName: 'Tran Thi B', majorId: 3, isEligibleStudent: true, isLeader: false },
  ],
  eligibility: { canRegister: false, rosterLocked: true, reasons: [] },
  academicScope: null,
}

function makeProject(status: string) {
  return {
    id: 5, teamId: 1, teamName: 'Team Alpha', code: 'SEP490-FA26-ALPHA',
    title: 'Prefilled Project Title', status, concurrencyToken: 'tok',
    createdBy: 10, createdByName: 'Le Van A', createdAt: '2026-09-01', updatedAt: '2026-09-10',
    majors: [{ id: 1, majorId: 3, majorCode: 'SE', majorName: 'Software Engineering' }],
    tags: [], problemStatement: 'Prefilled problem.',
    objectives: 'Prefilled objectives.', expectedOutput: 'Prefilled output.',
  }
}

function makeProjectActions(allowEdit: boolean, allowResubmit: boolean) {
  return {
    asOfUtc: '2026-09-15T00:00:00Z', projectId: 5,
    status: 'REVISION_REQUIRED', concurrencyToken: 'tok',
    actions: [
      { code: 'edit_project_draft', allowed: allowEdit, issues: allowEdit ? [] : ['TEAM_LEADER_REQUIRED'] },
      { code: 'resubmit_project', allowed: allowResubmit, issues: allowResubmit ? [] : ['TEAM_LEADER_REQUIRED'] },
    ],
  }
}

/** Wait for the loading spinner/skeleton to clear */
async function waitForForm() {
  await waitFor(() => {
    expect(document.querySelector('.animate-pulse')).toBeNull()
  })
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('ProjectRegistrationFormPage', () => {
  describe('REVISION_REQUIRED + leader + edit_project_draft granted by backend', () => {
    beforeEach(() => {
      mocks.useStudentJourney.mockReturnValue({
        project: makeProject('REVISION_REQUIRED'), team: baseTeam,
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 },
        teamActions: null, projectActions: makeProjectActions(true, true),
        isLoading: false, error: null, refreshAll: vi.fn(),
      })
      mocks.getHistory.mockResolvedValue([])
    })

    it('renders the edit form — not the read-only guard', async () => {
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      expect(document.querySelector('form')).not.toBeNull()
    })

    it('prefills title from existing project data', async () => {
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      // Wait for useEffect to populate state from project
      const titleInput = await screen.findByDisplayValue('Prefilled Project Title')
      expect(titleInput).toBeDefined()
      expect(mocks.checkTopicSimilarityWithAi).not.toHaveBeenCalled()
    })

    it('sends proposal content, flags stale AI results after edits without unmounting, and clears on actor changes', async () => {
      mocks.checkTopicSimilarityWithAi.mockResolvedValue({ exactMatch: null, similar: [], matches: [], generationStatus: 'COMPLETED', summary: 'Kết quả riêng của người dùng', limitationNote: 'Phạm vi được phép', candidateCount: 1, reviewedCount: 1, generatedAt: '2026-11-19T00:00:00Z', modelVersion: 'test' })
      const view = render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await screen.findByDisplayValue('Prefilled Project Title')
      fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra ý tưởng bằng AI' }))
      expect(await screen.findByText('Kết quả riêng của người dùng')).toBeTruthy()
      expect(mocks.checkTopicSimilarityWithAi).toHaveBeenCalledWith(expect.objectContaining({ teamId: 1, projectId: 5, title: 'Prefilled Project Title', problemStatement: 'Prefilled problem.', objectives: 'Prefilled objectives.', expectedOutput: 'Prefilled output.' }), expect.any(AbortSignal))
      fireEvent.change(screen.getByDisplayValue('Prefilled objectives.'), { target: { value: 'New objectives' } })
      expect(screen.getByText('Kết quả riêng của người dùng')).toBeTruthy()
      expect(screen.getByText(/Nội dung đề cương đã thay đổi sau lần kiểm tra gần nhất/)).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại bằng AI' }))
      expect(await screen.findByText('Kết quả riêng của người dùng')).toBeTruthy()
      const previous = mocks.useStudentJourney.mock.results.at(-1)?.value
      mocks.useStudentJourney.mockReturnValue({ ...previous, profile: { ...previous.profile, id: 99 } })
      view.rerender(<ProjectRegistrationFormPage />)
      expect(screen.queryByText('Kết quả riêng của người dùng')).toBeNull()
      expect(screen.getByDisplayValue('New objectives')).toBeTruthy()
    })

    it('renders student-proposal provenance from the Project record', async () => {
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      expect(screen.getByText('Đề xuất của sinh viên')).toBeTruthy()
      expect(screen.getByText(/Hồ sơ này được khởi tạo từ đề xuất của nhóm/)).toBeTruthy()
    })

    it('renders the Backend-selected Published Topic without copying its content into the draft', async () => {
      mocks.useStudentJourney.mockReturnValue({
        project: { ...makeProject('REVISION_REQUIRED'), proposalSource: 'PUBLISHED_TOPIC', selectedTopic: { id: 5, code: 'TOP-5', title: 'AI topic' } }, team: baseTeam,
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 }, teamActions: null, projectActions: makeProjectActions(true, true), isLoading: false, error: null, refreshAll: vi.fn(),
      })
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      expect(screen.getByText('Đề tài đã công bố')).toBeTruthy()
      expect(screen.getByText(/TOP-5 · AI topic/)).toBeTruthy()
      expect(screen.getByDisplayValue('Prefilled Project Title')).toBeTruthy()
      expect(screen.getByText('Đề tài đã được Bộ môn thẩm định')).toBeTruthy()
      expect(screen.queryByText('Kiểm tra trùng đề tài')).toBeNull()
      expect(screen.queryByText('Kiểm tra ý tưởng bằng AI')).toBeNull()
    })

    it('Save Draft button is ENABLED when edit_project_draft is explicitly granted', async () => {
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      const saveBtn = screen.getAllByRole('button').find(b => b.textContent?.includes('save') || b.textContent?.includes('Lưu'))
      expect(saveBtn).toBeDefined()
      expect((saveBtn as HTMLButtonElement).disabled).toBe(false)
    })

    it('surfaces an exact topic-title match as a blocking warning after the leader checks it', async () => {
      mocks.getTopicSimilarity.mockResolvedValue({ exactMatch: { id: 9, title: 'Prefilled Project Title' }, similar: [] })
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      fireEvent.click(screen.getByText('Kiểm tra trùng đề tài'))
      expect(await screen.findByText(/Tên đề tài trùng với đề tài đã có/)).toBeTruthy()
      expect(mocks.getTopicSimilarity).toHaveBeenCalledWith(expect.objectContaining({ title: 'Prefilled Project Title' }))
    })

    it('lists near-duplicate topics as a non-blocking warning', async () => {
      mocks.getTopicSimilarity.mockResolvedValue({ exactMatch: null, similar: [{ id: 2, title: 'Đề tài gần giống', semesterCode: 'FA25', score: 0.62 }] })
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      fireEvent.click(screen.getByText('Kiểm tra trùng đề tài'))
      expect(await screen.findByText(/Đề tài gần giống · kỳ FA25 · giống 62%/)).toBeTruthy()
    })

    it('clears the previous similarity result once the title changes again', async () => {
      mocks.getTopicSimilarity.mockResolvedValue({ exactMatch: { id: 9, title: 'Prefilled Project Title' }, similar: [] })
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      fireEvent.click(screen.getByText('Kiểm tra trùng đề tài'))
      await screen.findByText(/Tên đề tài trùng với đề tài đã có/)
      fireEvent.change(screen.getByDisplayValue('Prefilled Project Title'), { target: { value: 'Tên khác' } })
      expect(screen.queryByText(/Tên đề tài trùng với đề tài đã có/)).toBeNull()
    })
  })

  describe('REVISION_REQUIRED + projectActions null (backend response not yet received)', () => {
    it('Save Draft button is DISABLED while projectActions is null', async () => {
      mocks.useStudentJourney.mockReturnValue({
        project: makeProject('REVISION_REQUIRED'), team: baseTeam,
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 },
        teamActions: null,
        projectActions: null,  // not yet loaded — backend actions authoritative
        isLoading: false, error: null, refreshAll: vi.fn(),
      })
      mocks.getHistory.mockResolvedValue([])

      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      const saveBtn = screen.getAllByRole('button').find(b => b.textContent?.includes('save') || b.textContent?.includes('Lưu'))
      expect(saveBtn).toBeDefined()
      expect((saveBtn as HTMLButtonElement).disabled).toBe(true)
    })
  })

  describe('REVISION_REQUIRED + non-leader (backend denies edit_project_draft)', () => {
    it('Save Draft button is DISABLED when backend denies edit_project_draft for non-leader', async () => {
      mocks.useStudentJourney.mockReturnValue({
        project: makeProject('REVISION_REQUIRED'),
        team: baseTeam,
        profile: { id: 11, fullName: 'Tran Thi B', majorId: 3 },
        teamActions: null,
        projectActions: makeProjectActions(false, false),
        isLoading: false, error: null, refreshAll: vi.fn(),
      })
      mocks.getHistory.mockResolvedValue([])

      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      const saveBtn = screen.getAllByRole('button').find(b => b.textContent?.includes('save') || b.textContent?.includes('Lưu'))
      expect(saveBtn).toBeDefined()
      expect((saveBtn as HTMLButtonElement).disabled).toBe(true)
    })
  })

  describe('REJECTED — read-only guard (backend blocks edit + resubmit)', () => {
    beforeEach(() => {
      mocks.useStudentJourney.mockReturnValue({
        project: makeProject('REJECTED'), team: baseTeam,
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 },
        teamActions: null, projectActions: null,
        isLoading: false, error: null, refreshAll: vi.fn(),
      })
      mocks.getHistory.mockResolvedValue([])
    })

    it('shows read-only guard section instead of the edit form', async () => {
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      expect(document.querySelector('form')).toBeNull()
      expect(document.querySelector('section')).not.toBeNull()
    })

    it('does NOT render any form input fields for REJECTED project', async () => {
      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      expect(document.querySelector('textarea')).toBeNull()
    })

    it('starts a clean draft on /project/register when Backend grants create_project_draft', async () => {
      mocks.useStudentJourney.mockReturnValue({
        project: makeProject('REJECTED'),
        team: { ...baseTeam, eligibility: { canRegister: true, rosterLocked: true, reasons: [] } },
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 },
        teamActions: { canRegister: true, actions: [{ code: 'create_project_draft', allowed: true, issues: [] }] },
        projectActions: null,
        isLoading: false, error: null, refreshAll: vi.fn(),
      })

      render(<MemoryRouter initialEntries={['/project/register']}><ProjectRegistrationFormPage /></MemoryRouter>)
      await waitForForm()
      expect(document.querySelector('form')).not.toBeNull()
      expect(screen.queryByDisplayValue('Prefilled Project Title')).toBeNull()
      expect(screen.getByText(/Đăng ký đề tài mới sau khi đề tài trước bị từ chối/)).toBeTruthy()
    })
  })

  describe('SUBMITTED — read-only guard', () => {
    it('shows read-only guard for SUBMITTED project', async () => {
      mocks.useStudentJourney.mockReturnValue({
        project: makeProject('SUBMITTED'), team: baseTeam,
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 },
        teamActions: null, projectActions: null,
        isLoading: false, error: null, refreshAll: vi.fn(),
      })
      mocks.getHistory.mockResolvedValue([])

      render(<ProjectRegistrationFormPage />, { wrapper: MemoryRouter })
      await waitForForm()
      expect(document.querySelector('form')).toBeNull()
    })
  })

  describe('new draft validation', () => {
    it('focuses a field-linked summary and preserves the empty form when required data is missing', async () => {
      mocks.useStudentJourney.mockReturnValue({
        project: null,
        team: { ...baseTeam, eligibility: { canRegister: true, rosterLocked: false, reasons: [] } },
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 },
        teamActions: { canRegister: true, actions: [{ code: 'create_project_draft', allowed: true, issues: [] }] },
        projectActions: null,
        isLoading: false, error: null, refreshAll: vi.fn(),
      })
      mocks.getHistory.mockResolvedValue([])

      render(<MemoryRouter initialEntries={['/project/register']}><ProjectRegistrationFormPage /></MemoryRouter>)
      await waitForForm()
      fireEvent.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
      const summary = await screen.findByRole('alert')
      expect(summary.textContent).toContain('Tên đề tài: Nhập tên đề tài.')
      expect(summary.textContent).toContain('Lĩnh vực: Nhập lĩnh vực của đề tài.')
      expect(screen.getByRole('textbox', { name: /Tên đề tài/ }).getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(summary)
    })
  })

  describe('POL-04 & POL-05 client submit validation (CL-09)', () => {
    it('flags missing integration deliverable & marketing attribution limits inline and in ValidationSummary on submit', async () => {
      const itMktProject = {
        ...makeProject('DRAFT'),
        tags: [{ id: 1, name: 'Martech', tagType: 'DOMAIN' }],
        majors: [
          { id: 1, majorId: 3, majorCode: 'SE', majorName: 'Software Engineering' },
          { id: 2, majorId: 4, majorCode: 'DM', majorName: 'Truyền thông đa phương tiện' },
        ],
        academicScope: {
          projectMode: 'INTERDISCIPLINARY',
          trackCode: 'IT_MKT',
          primaryMajorId: null,
          leadDepartmentId: 1,
          concurrencyToken: 'scope',
          requirements: [],
        },
      }
      mocks.useStudentJourney.mockReturnValue({
        project: itMktProject,
        team: baseTeam,
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 },
        teamActions: null,
        projectActions: {
          asOfUtc: '2026-09-15T00:00:00Z',
          projectId: 5,
          status: 'DRAFT',
          concurrencyToken: 'tok',
          actions: [
            { code: 'edit_project_draft', allowed: true, issues: [] },
            { code: 'submit_project', allowed: true, issues: [] },
          ],
        },
        isLoading: false,
        error: null,
        refreshAll: vi.fn(),
      })
      mocks.getHistory.mockResolvedValue([])

      render(<MemoryRouter initialEntries={['/project/edit']}><ProjectRegistrationFormPage /></MemoryRouter>)
      await screen.findByDisplayValue('Prefilled Project Title')

      fireEvent.click(screen.getByRole('button', { name: 'Nộp đề cương' }))

      const summary = await screen.findByRole('alert')
      expect(summary.textContent).toContain('Hạng mục tích hợp liên ngành IT × Marketing')
      expect(summary.textContent).toContain('Giới hạn ghi nhận dữ liệu Marketing')
      expect(summary.textContent).not.toContain('POL-04')
      expect(summary.textContent).not.toContain('POL-05')
      const intField = document.getElementById('project-integration-deliverable') as HTMLTextAreaElement
      const mktField = document.getElementById('project-mkt-attribution') as HTMLTextAreaElement
      expect(intField.getAttribute('aria-invalid')).toBe('true')
      expect(mktField.getAttribute('aria-invalid')).toBe('true')
      // Auto-jumped to Step 2 so the user immediately sees the invalid POL-04/POL-05 fields
      expect(screen.getByRole('button', { name: /2\. Phạm vi & Công nghệ/ }).getAttribute('aria-current')).toBe('step')
    })
  })

  describe('interactive 4-step registration stepper (CL-16)', () => {
    it('supports step-by-step validation, direct jump navigation across 4 steps, and show-all toggle', async () => {
      mocks.useStudentJourney.mockReturnValue({
        project: null,
        team: { ...baseTeam, eligibility: { canRegister: true, rosterLocked: false, reasons: [] } },
        profile: { id: 10, fullName: 'Le Van A', majorId: 3 },
        teamActions: { canRegister: true, actions: [{ code: 'create_project_draft', allowed: true, issues: [] }] },
        projectActions: null,
        isLoading: false, error: null, refreshAll: vi.fn(),
      })
      mocks.getHistory.mockResolvedValue([])

      render(<MemoryRouter initialEntries={['/project/register']}><ProjectRegistrationFormPage /></MemoryRouter>)
      await waitForForm()

      const step1Btn = screen.getByRole('button', { name: /1\. Thông tin cơ bản & Đề tài/ })
      const step2Btn = screen.getByRole('button', { name: /2\. Phạm vi & Công nghệ/ })
      const step3Btn = screen.getByRole('button', { name: /3\. Đính kèm & Minh chứng/ })
      const step4Btn = screen.getByRole('button', { name: /4\. Rà soát & Nộp đề cương/ })
      expect(step1Btn.getAttribute('aria-current')).toBe('step')

      // Advancing from Step 1 with empty title/domain is blocked with an inline alert
      fireEvent.click(screen.getByRole('button', { name: /Bước tiếp theo/ }))
      expect(screen.getByRole('alert').textContent).toContain('Tên đề tài và Lĩnh vực')
      expect(step1Btn.getAttribute('aria-current')).toBe('step')

      // Fill Step 1 required fields -> advance to Step 2
      fireEvent.change(screen.getByLabelText(/Tên đề tài/), { target: { value: 'Hệ thống gợi ý học tập AI' } })
      fireEvent.change(screen.getByLabelText(/Lĩnh vực/), { target: { value: 'EdTech' } })
      fireEvent.click(screen.getByRole('button', { name: /Bước tiếp theo/ }))
      expect(step2Btn.getAttribute('aria-current')).toBe('step')

      // Direct jump to Step 3 and Step 4
      fireEvent.click(step3Btn)
      expect(step3Btn.getAttribute('aria-current')).toBe('step')
      fireEvent.click(step4Btn)
      expect(step4Btn.getAttribute('aria-current')).toBe('step')
      expect(screen.getByText('Hệ thống gợi ý học tập AI')).toBeTruthy()

      // Toggle "Hiển thị tất cả các bước" exposes all 4 step fieldsets
      fireEvent.click(screen.getByRole('button', { name: 'Hiển thị tất cả các bước' }))
      expect(document.querySelectorAll('fieldset.hidden').length).toBe(0)
    })
  })
})
