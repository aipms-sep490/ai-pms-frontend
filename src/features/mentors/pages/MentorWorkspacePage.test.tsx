import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { MentorProjectWorkspacePage } from './MentorWorkspacePage'

const accessMock = vi.hoisted(() => ({ useExecutionAccess: vi.fn() }))
const progressMock = vi.hoisted(() => ({ useSupervisorProgressReview: vi.fn() }))
const hubSpy = vi.hoisted(() => vi.fn(() => <div data-testid="mock-mentor-hub" />))
const checklistSpy = vi.hoisted(() => vi.fn(() => <div data-testid="mock-mentor-checklist" />))

vi.mock('../../execution/context/ExecutionAccessContext', () => accessMock)
vi.mock('../../supervisors/hooks/useSupervisorProgressReview', () => progressMock)
vi.mock('../../projects/components/ProjectHubContainer', () => ({ ProjectHubContainer: hubSpy }))
vi.mock('../../review-gates/components/ProjectChecklistPanel', () => ({ ProjectChecklistPanel: checklistSpy }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('MentorProjectWorkspacePage (CL-01 & CL-02 mounts)', () => {
  it('mounts ProjectHubContainer (with canChat & canPin) and ProjectChecklistPanel (with isPrimarySupervisor=false & G1|G2|G3 switcher)', () => {
    accessMock.useExecutionAccess.mockReturnValue({
      project: {
        id: 42,
        code: 'PRJ-42',
        title: 'AI Marketing Hub',
        status: 'ACTIVE',
        teamName: 'Team Nova',
        majors: [{ id: 1, majorId: 2, majorCode: 'MKT', majorName: 'Marketing số' }],
      },
      supervisor: { assignmentType: 'DISCIPLINE_MENTOR', majorId: 2, isPrimary: false, endedAt: null },
      team: { name: 'Team Nova', members: [{ userId: 7, fullName: 'Lê Minh', majorId: 2, isLeader: true }] },
      readOnly: false,
      currentUserId: 99,
      routeBase: '/mentor/projects/42/majors/2',
    })
    progressMock.useSupervisorProgressReview.mockReturnValue({
      summary: { state: 'ready', data: { progressPercentage: 50, doneTasks: 5, totalTasks: 10, completedMilestones: 1, totalMilestones: 2 } },
      attention: { state: 'ready', data: { overdueTasks: [], blockedTasks: [] } },
      reports: { state: 'ready', data: { totalCount: 1, items: [] } },
      reload: vi.fn(),
    })

    render(
      <MemoryRouter>
        <MentorProjectWorkspacePage />
      </MemoryRouter>,
    )

    expect(screen.getByTestId('mock-mentor-hub')).toBeTruthy()
    expect(screen.getByTestId('mock-mentor-checklist')).toBeTruthy()
    expect(hubSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 42,
        gateCode: 'G1',
        canChat: true,
        canPin: true,
        isStudent: false,
      }),
      undefined,
    )
    expect(checklistSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 42,
        gateCode: 'G1',
        canAdvise: true,
        isPrimarySupervisor: false,
      }),
      undefined,
    )

    // Switch gate selector to G3 -> propagates gateCode="G3" to both checklist and hub
    fireEvent.click(screen.getByRole('button', { name: 'G3' }))
    expect(checklistSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ projectId: 42, gateCode: 'G3', isPrimarySupervisor: false }),
      undefined,
    )
    expect(hubSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ projectId: 42, gateCode: 'G3' }),
      undefined,
    )
  })
})
