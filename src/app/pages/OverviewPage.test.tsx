import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { OverviewPage } from './OverviewPage'

const journey = vi.hoisted(() => ({ useStudentJourney: vi.fn() }))
const navigate = vi.hoisted(() => vi.fn())
const aiApi = vi.hoisted(() => ({ getProjectProgressAnalysis: vi.fn() }))
const handoverApi = vi.hoisted(() => ({ getFinalHandoverLockStatus: vi.fn() }))

vi.mock('../context', () => journey)
vi.mock('../../features/dashboard/components', () => ({ StudentJourneyHero: () => <div>Journey hero</div> }))
vi.mock('../../features/dashboard/components/StudentDashboardSummary', () => ({ StudentDashboardSummary: () => <div>Summary</div> }))
vi.mock('../../features/ai/ai-api', () => aiApi)
vi.mock('../../features/final-submission/final-submission-api', () => handoverApi)
vi.mock('react-router-dom', async () => ({ ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')), useNavigate: () => navigate }))

const baseJourney = {
  error: null,
  isLoading: false,
  project: null,
  team: null,
  assignments: [],
  semester: null,
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('OverviewPage (V5.2 15-week journey + AI Risk Banner + EduNext reminder)', () => {
  it('uses the central resolver for the next pre-ACTIVE action', () => {
    journey.useStudentJourney.mockReturnValue({ ...baseJourney, journeyState: 'REVISION_REQUIRED' })
    render(<MemoryRouter><OverviewPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }))
    expect(navigate).toHaveBeenCalledWith('/project/edit')
  })

  it('renders 15-week journey stepper and AI Actionable Risk Banner for ACTIVE project', async () => {
    aiApi.getProjectProgressAnalysis.mockResolvedValue({
      projectId: 9,
      riskLevel: 'MEDIUM',
      recommendations: ['Bổ sung kiểm thử tích hợp trước Chặng 3'],
      factors: [],
    })
    handoverApi.getFinalHandoverLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'ACTIVE',
      lockWorkflowStatus: 'OPEN',
    })
    journey.useStudentJourney.mockReturnValue({
      ...baseJourney,
      journeyState: 'ACTIVE',
      project: { id: 9, title: 'AI-PMS', code: 'PRJ-9', status: 'ACTIVE' },
      team: { name: 'SE-9', code: 'SE9', members: [] },
      assignments: [{ id: 3, projectId: 9, isPrimary: true, supervisorName: 'Dr. Mai' }],
    })
    render(
      <MemoryRouter initialEntries={['/project/home']}>
        <Routes>
          <Route path="/project/home" element={<OverviewPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('Hành trình đồ án 15 tuần')).toBeTruthy()
    expect(await screen.findByText('Bổ sung kiểm thử tích hợp trước Chặng 3')).toBeTruthy()
  })

  it('pins EduNext submission reminder when project is in FINAL_SUBMISSION without a receipt', async () => {
    aiApi.getProjectProgressAnalysis.mockRejectedValue(new Error('skip'))
    handoverApi.getFinalHandoverLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
      edunextReceipt: null,
    })
    journey.useStudentJourney.mockReturnValue({
      ...baseJourney,
      journeyState: 'FINAL_SUBMISSION',
      project: { id: 9, title: 'AI-PMS', code: 'PRJ-9', status: 'FINAL_SUBMISSION' },
      team: { name: 'SE-9', code: 'SE9', members: [] },
      assignments: [],
    })
    render(<MemoryRouter><OverviewPage /></MemoryRouter>)
    expect(await screen.findByText(/Nhắc nộp bài chính thức trên cổng EduNext/i)).toBeTruthy()
  })
})
