import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../../services/api/supervisor-broadcasts.api'
import { LecturerBroadcastsTab } from './LecturerBroadcastsTab'

vi.mock('../../../services/api/supervisor-broadcasts.api', () => ({
  verifyBroadcastTarget: vi.fn(),
  remindBroadcastTarget: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('LecturerBroadcastsTab (V5.3 Pillar 3)', () => {
  it('displays target progress rows and invokes verify & remind endpoints', async () => {
    const onTargetUpdated = vi.fn()
    const targetSubmitted: api.SupervisorBroadcastTargetDto = {
      id: 101, broadcastId: 10, projectId: 500, projectCode: 'PRJ-500', projectTitle: 'AI-PMS', teamName: 'Team 1',
      status: 'SUBMITTED', acknowledgedBy: 31, acknowledgedAt: null, responseNote: 'Đã nộp sơ đồ', evidenceFileId: 7,
      evidenceFileName: 'erd.pdf', linkedTaskId: 12, respondedBy: 31, respondedByName: 'Leader', respondedAt: '2026-12-14T10:00:00Z',
      reviewerNote: null, verifiedBy: null, verifiedAt: null, lastRemindedAt: null, concurrencyToken: 'tok-1',
    }
    const targetUnread: api.SupervisorBroadcastTargetDto = {
      ...targetSubmitted, id: 102, projectId: 501, projectCode: 'PRJ-501', teamName: 'Team 2',
      status: 'UNREAD', responseNote: null, evidenceFileId: null, evidenceFileName: null, respondedAt: null, concurrencyToken: 'tok-2',
    }

    vi.mocked(api.verifyBroadcastTarget).mockResolvedValue({ ...targetSubmitted, status: 'VERIFIED' })
    vi.mocked(api.remindBroadcastTarget).mockResolvedValue({ ...targetUnread, lastRemindedAt: '2026-12-14T11:00:00Z' })

    render(
      <MemoryRouter>
        <LecturerBroadcastsTab
          broadcasts={[
            {
              id: 10, lecturerUserId: 25, lecturerName: 'GVHD', senderRole: 'PRIMARY',
              title: 'Kiểm tra tuần 7', instructions: 'Nộp sơ đồ', requireAttachment: true, dueAt: null,
              createdAt: '2026-12-14T09:00:00Z', totalTargets: 2, unreadCount: 1, acknowledgedCount: 0,
              submittedCount: 1, verifiedCount: 0, needsRevisionCount: 0, overdueCount: 0,
              targets: [targetSubmitted, targetUnread],
            },
          ]}
          loading={false}
          onOpenCreate={vi.fn()}
          onTargetUpdated={onTargetUpdated}
        />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Duyệt đạt' }))
    await waitFor(() => expect(api.verifyBroadcastTarget).toHaveBeenCalledWith(10, 101, expect.objectContaining({ decision: 'VERIFIED' })))

    fireEvent.click(screen.getByRole('button', { name: 'Nhắc' }))
    await waitFor(() => expect(api.remindBroadcastTarget).toHaveBeenCalledWith(10, 102))
    expect(onTargetUpdated).toHaveBeenCalledTimes(2)
  })
})
