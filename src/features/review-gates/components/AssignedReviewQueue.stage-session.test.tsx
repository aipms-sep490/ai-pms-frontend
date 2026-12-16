import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AssignedReviewQueue } from './AssignedReviewQueue'
import type { AssignedReviewItem } from '../types/review-gates.types'

const stageReviewsApi = vi.hoisted(() => ({
  listStageReviewSessions: vi.fn(),
}))

vi.mock('../../../services/api/stage-reviews.api', () => stageReviewsApi)
vi.mock('./ProjectChecklistPanel', () => ({
  ProjectChecklistPanel: vi.fn(() => <div data-testid="mock-checklist-panel" />),
}))
vi.mock('../../projects/components/ProjectHubContainer', () => ({
  GateAnchoredCommentsCard: () => null,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const baseAssignment: AssignedReviewItem = {
  id: '101',
  projectId: '25',
  projectCode: 'SEP-25',
  projectName: 'AI-PMS Stage Review Queue',
  gateCode: 'G1',
  gateTitle: 'Chặng 1 — Phân tích & Thiết kế',
  scope: 'COMMON',
  dueAt: '2026-12-20T10:00:00Z',
  status: 'IN_REVIEW',
  gateStatus: 'IN_REVIEW',
  gateInstanceId: 77,
  concurrencyToken: 'tok-101',
  requirements: [],
}

describe('AssignedReviewQueue (T04 & T08 Stage Review Sessions)', () => {
  it('loads published ONLINE Stage Review session and renders safe external meetingUrl button without GateScriptAiPanel', async () => {
    stageReviewsApi.listStageReviewSessions.mockResolvedValue([
      {
        id: 12,
        gateInstanceId: 77,
        projectId: 25,
        gateCode: 'G1',
        sequence: 1,
        mode: 'ONLINE',
        scheduledStartAt: '2026-12-18T02:00:00Z',
        scheduledEndAt: '2026-12-18T02:45:00Z',
        roomId: null,
        roomCode: null,
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        status: 'PUBLISHED',
        publishedAt: '2026-12-16T08:00:00Z',
        concurrencyToken: 'sess-12',
      },
    ])

    render(
      <MemoryRouter>
        <AssignedReviewQueue
          assignments={[baseAssignment]}
          onVerifyEvidence={vi.fn()}
          onSubmitDecision={vi.fn()}
        />
      </MemoryRouter>,
    )

    const sessionCard = await screen.findByTestId('published-stage-review-session')
    expect(stageReviewsApi.listStageReviewSessions).toHaveBeenCalledWith(25, expect.any(AbortSignal))
    expect(sessionCard.textContent).toContain('Phiên đánh giá Chặng G1 · Trực tuyến')
    expect(sessionCard.textContent).toContain('Đã công bố')

    const joinLink = screen.getByRole('link', { name: /Mở phòng họp trực tuyến/ })
    expect(joinLink.getAttribute('href')).toBe('https://meet.google.com/abc-defg-hij')
    expect(joinLink.getAttribute('target')).toBe('_blank')
    expect(joinLink.getAttribute('rel')).toBe('noopener noreferrer')

    // V4 410 GateScriptAiPanel is completely removed
    expect(screen.queryByText(/AI Gợi ý kịch bản phiên/i)).toBeNull()
  })

  it('displays published OFFLINE room details and ignores DRAFT sessions', async () => {
    stageReviewsApi.listStageReviewSessions.mockResolvedValue([
      {
        id: 13,
        gateInstanceId: 77,
        projectId: 25,
        gateCode: 'G1',
        sequence: 1,
        mode: 'ONLINE',
        scheduledStartAt: '2026-12-18T02:00:00Z',
        scheduledEndAt: '2026-12-18T02:45:00Z',
        meetingUrl: 'https://meet.google.com/draft-only',
        status: 'DRAFT',
        concurrencyToken: 'sess-13',
      },
      {
        id: 14,
        gateInstanceId: 77,
        projectId: 25,
        gateCode: 'G1',
        sequence: 1,
        mode: 'OFFLINE',
        scheduledStartAt: '2026-12-19T03:00:00Z',
        scheduledEndAt: '2026-12-19T03:45:00Z',
        roomCode: 'AL-R302',
        meetingUrl: null,
        status: 'PUBLISHED',
        concurrencyToken: 'sess-14',
      },
    ])

    render(
      <MemoryRouter>
        <AssignedReviewQueue
          assignments={[baseAssignment]}
          onVerifyEvidence={vi.fn()}
          onSubmitDecision={vi.fn()}
        />
      </MemoryRouter>,
    )

    const sessionCard = await screen.findByTestId('published-stage-review-session')
    expect(sessionCard.textContent).toContain('Phòng AL-R302')
    expect(screen.queryByRole('link', { name: /Mở phòng họp trực tuyến/ })).toBeNull()
  })
})
