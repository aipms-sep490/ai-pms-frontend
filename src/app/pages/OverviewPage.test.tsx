import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { OverviewPage, resolveJourney15WeekStepIndex } from './OverviewPage'

const journey = vi.hoisted(() => ({ useStudentJourney: vi.fn() }))
const navigate = vi.hoisted(() => vi.fn())
const aiApi = vi.hoisted(() => ({ getProjectProgressAnalysis: vi.fn() }))
const handoverApi = vi.hoisted(() => ({ getFinalHandoverLockStatus: vi.fn() }))
const reviewGatesApi = vi.hoisted(() => ({ getStudentReviewTimeline: vi.fn() }))

vi.mock('../context', () => journey)
vi.mock('../../features/dashboard/components', () => ({ StudentJourneyHero: () => <div>Journey hero</div> }))
vi.mock('../../features/dashboard/components/StudentDashboardSummary', () => ({ StudentDashboardSummary: () => <div>Summary</div> }))
vi.mock('../../features/ai/ai-api', () => aiApi)
vi.mock('../../features/final-submission/final-submission-api', () => handoverApi)
vi.mock('../../features/review-gates/api/review-gates-api', () => reviewGatesApi)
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
    reviewGatesApi.getStudentReviewTimeline.mockResolvedValue({
      projectId: '9',
      currentGateCode: 'G1',
      gates: [
        { gateInstanceId: '1', code: 'G1', title: 'Chặng 1', objective: '', status: 'IN_REVIEW', reviewEligibility: 'READY', isRequired: true, windowStart: null, windowEnd: null, blockingReasons: [], requirements: [] },
        { gateInstanceId: '2', code: 'G2', title: 'Chặng 2', objective: '', status: 'LOCKED', reviewEligibility: 'NOT_READY', isRequired: true, windowStart: null, windowEnd: null, blockingReasons: [], requirements: [] },
        { gateInstanceId: '3', code: 'G3', title: 'Chặng 3', objective: '', status: 'LOCKED', reviewEligibility: 'NOT_READY', isRequired: true, windowStart: null, windowEnd: null, blockingReasons: [], requirements: [] },
      ],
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
    // T06: ACTIVE project at G1 must show "Đang ở: Chặng 1 & 2", NOT "Đang ở: Chặng 3"
    expect(screen.getByText('Đang ở: Chặng 1 & 2')).toBeTruthy()
    expect(screen.queryByText('Đang ở: Chặng 3')).toBeNull()
  })

  it('pins EduNext submission reminder when project is in FINAL_SUBMISSION without a receipt', async () => {
    aiApi.getProjectProgressAnalysis.mockRejectedValue(new Error('skip'))
    reviewGatesApi.getStudentReviewTimeline.mockRejectedValue(new Error('skip'))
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
    expect(screen.getByText('Đang ở: EduNext & FAP')).toBeTruthy()
  })

  it('computes 15-week stepper step index accurately across G1, G2, G3, Box Voting, Final Submission, and Completed (T06)', () => {
    expect(resolveJourney15WeekStepIndex({ journeyState: 'DRAFT', projectStatus: 'DRAFT' })).toBe(0)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'ACTIVE',
      projectStatus: 'ACTIVE',
      timeline: { currentGateCode: 'G1', gates: [] } as never,
    })).toBe(1)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'ACTIVE',
      projectStatus: 'ACTIVE',
      timeline: { currentGateCode: 'G2', gates: [] } as never,
    })).toBe(1)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'ACTIVE',
      projectStatus: 'ACTIVE',
      timeline: { currentGateCode: 'G3', gates: [{ code: 'G1', status: 'PASSED' }, { code: 'G2', status: 'PASSED' }, { code: 'G3', status: 'IN_REVIEW' }] } as never,
    })).toBe(2)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'ACTIVE',
      projectStatus: 'ACTIVE',
      timeline: { currentGateCode: 'G3', gates: [{ code: 'G1', status: 'PASSED' }, { code: 'G2', status: 'PASSED' }, { code: 'G3', status: 'PASSED' }] } as never,
      handoverStatus: { lockWorkflowStatus: 'OPEN', boxVotingStatus: 'OPEN' } as never,
    })).toBe(3)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'FINAL_SUBMISSION',
      projectStatus: 'FINAL_SUBMISSION',
      handoverStatus: { lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK', boxVotingStatus: 'CLOSED' } as never,
    })).toBe(4)
    expect(resolveJourney15WeekStepIndex({
      journeyState: 'COMPLETED',
      projectStatus: 'COMPLETED',
    })).toBe(5)
  })
})
