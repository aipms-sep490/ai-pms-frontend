import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import * as meetingsApi from '../../../services/api/meetings.api'
import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { ReviewerMeetingRoute } from './ReviewerMeetingRoute'

vi.mock('../../auth/context/useAuthSession', () => ({
  useAuthSession: () => ({ session: { user: { id: 201, fullName: 'TS. Phản Biện' } } }),
}))

vi.mock('../../../services/api/meetings.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api/meetings.api')>()
  return {
    ...actual,
    getMeeting: vi.fn(),
  }
})

function Probe() {
  const access = useExecutionAccess()
  return <p data-testid="probe">{`${access.actor}:${access.project.id}:${access.routeBase}`}</p>
}

describe('ReviewerMeetingRoute', () => {
  it('provides reviewer ExecutionAccess when meeting belongs to route projectId', async () => {
    vi.mocked(meetingsApi.getMeeting).mockResolvedValue({
      id: 88,
      projectId: 501,
      title: '[G1] Phiên thẩm định trực tuyến — PRJ-01',
      status: 'SCHEDULED',
      meetingDeliveryMode: 'REMOTE',
      videoChannel: 'IN_APP_VIDEO',
      startAt: '2026-12-08T01:00:00Z',
      endAt: '2026-12-08T01:30:00Z',
      participants: [],
    } as never)

    render(
      <MemoryRouter initialEntries={['/review/projects/501/meetings/88/video']}>
        <Routes>
          <Route element={<ReviewerMeetingRoute />}>
            <Route path="/review/projects/:projectId/meetings/:meetingId/video" element={<Probe />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('reviewer:501:/review/projects/501'))
  })
})
