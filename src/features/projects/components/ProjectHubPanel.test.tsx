import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ProjectHubPanel } from './ProjectHubPanel'

afterEach(cleanup)

it('renders Health Pulse, Spec Vault pinned resources, CRITICAL anchored comment lock, and Silent Member alert', async () => {
  const onPin = vi.fn().mockResolvedValue(undefined)
  const onResolve = vi.fn().mockResolvedValue(undefined)
  render(
    <ProjectHubPanel
      pinnedResources={[{ id: 1, projectId: 5, resourceType: 'FIGMA', title: 'Design Kit', url: 'https://figma.com/1', createdBy: 1, createdAt: '2026-11-20T00:00:00Z' }]}
      anchoredComments={[{ id: 9, projectId: 5, gateInstanceId: 2, evidenceId: 3, anchorRef: 'Trang 4', severity: 'CRITICAL', status: 'OPEN', content: 'Thiếu biểu đồ tuần tự', createdBy: 2, resolvedBy: null, createdAt: '2026-11-20T00:00:00Z', resolvedAt: null }]}
      heatmap={{
        projectId: 5,
        weeks: 4,
        generatedAtUtc: '2026-11-20T00:00:00Z',
        members: [
          { userId: 10, fullName: 'Nguyễn Minh An', majorId: 1, weeklyCounts: [2, 3, 4, 5], totalActions: 14, lastActivityAt: '2026-11-19T00:00:00Z', daysSinceLastActivity: 1, isSilentMember: false },
          { userId: 11, fullName: 'Trần Văn Im Lặng', majorId: 2, weeklyCounts: [0, 0, 0, 0], totalActions: 0, lastActivityAt: null, daysSinceLastActivity: null, isSilentMember: true },
        ],
        silentMemberIds: [11],
      }}
      healthPulse={{
        projectId: 5,
        status: 'INSUFFICIENT_DATA',
        summary: 'Chưa đủ tín hiệu vận hành.',
        signals: { evidenceReadyPercent: null, totalMandatoryGateRequirements: 0, blockedOver48hCount: 0, weeklyReportsLast14Days: 0, interdisciplinaryBalanceRatio: null },
        evaluatedAtUtc: '2026-11-20T00:00:00Z',
      }}
      onAddPinnedResource={onPin}
      onResolveComment={onResolve}
    />,
  )

  expect(screen.getByText(/Chưa đủ dữ liệu/)).toBeTruthy()
  expect(screen.getByText(/1 góp ý nghiêm trọng chưa giải quyết/)).toBeTruthy()
  expect(screen.getByText('Tần suất thao tác 4 tuần gần nhất')).toBeTruthy()
  expect(screen.queryByText(/Bản đồ hoạt động|Bản đồ 4 tuần/i)).toBeNull()
  expect(screen.getByText('14 lượt thao tác')).toBeTruthy()
  expect(screen.getAllByText('T1').length).toBe(2)
  expect(screen.getAllByText('T4').length).toBe(2)
  expect(screen.getByText(/Cần hỗ trợ — chưa có hoạt động > 10 ngày/)).toBeTruthy()

  // Member name button discloses full name on tap/keyboard and dismisses on Escape
  const memberBtn = screen.getByRole('button', { name: 'Nguyễn Minh An' })
  expect(memberBtn.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(memberBtn)
  expect(memberBtn.getAttribute('aria-expanded')).toBe('true')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(memberBtn.getAttribute('aria-expanded')).toBe('false')

  fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã xử lý' }))
  await waitFor(() => expect(onResolve).toHaveBeenCalledWith(9))

  fireEvent.change(screen.getByLabelText('Tiêu đề tài nguyên ghim'), { target: { value: 'Drive Spec' } })
  fireEvent.change(screen.getByLabelText('URL tài nguyên ghim'), { target: { value: 'https://drive.google.com/spec' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ghim tài nguyên' }))
  await waitFor(() => expect(onPin).toHaveBeenCalledWith({
    resourceType: 'FIGMA',
    title: 'Drive Spec',
    url: 'https://drive.google.com/spec',
  }))
})

it('blocks javascript: XSS URLs, renders empty states, confirms pin deletion, shows chat sender/time and sends on Enter', async () => {
  const onDeletePin = vi.fn().mockResolvedValue(undefined)
  const onPostMessage = vi.fn().mockResolvedValue(undefined)

  render(
    <ProjectHubPanel
      currentUserId={7}
      pinnedResources={[
        { id: 1, projectId: 5, resourceType: 'DOC', title: 'Bad Link', url: 'javascript:alert(1)', createdBy: 1, createdAt: '2026-11-20T00:00:00Z' },
      ]}
      anchoredComments={[]}
      activeChannelScope="GENERAL"
      channelData={{
        conversationId: 1,
        projectId: 5,
        channelScope: 'GENERAL',
        messages: [
          { id: 10, conversationId: 1, channelScope: 'GENERAL', sequence: 1, senderId: 7, body: 'Chào nhóm', createdAt: '2026-11-20T08:30:00Z' },
        ],
      }}
      onSelectChannelScope={vi.fn()}
      onDeletePinnedResource={onDeletePin}
      onPostChannelMessage={onPostMessage}
    />,
  )

  expect(screen.queryByRole('link', { name: 'Mở liên kết' })).toBeNull()
  expect(screen.getByText('Liên kết không hợp lệ (đã chặn)')).toBeTruthy()
  expect(screen.getByText(/Chưa có nhận xét ghim nào cho Chặng G1/)).toBeTruthy()
  expect(screen.getByText('Bạn')).toBeTruthy()

  // Delete pin requires modal confirmation
  fireEvent.click(screen.getByRole('button', { name: 'Gỡ tài nguyên Bad Link' }))
  expect(onDeletePin).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận gỡ' }))
  await waitFor(() => expect(onDeletePin).toHaveBeenCalledWith(1))

  // Enter sends channel message
  const input = screen.getByLabelText('Tin nhắn kênh chuyên môn')
  fireEvent.change(input, { target: { value: 'Nhắn nhanh bằng Enter' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() => expect(onPostMessage).toHaveBeenCalledWith('Nhắn nhanh bằng Enter'))
})

it('renders a 5-member team as a full-width 4-week activity matrix without orphan cards or raw HTML tables', () => {
  const { container } = render(
    <ProjectHubPanel
      sections={['heatmap']}
      pinnedResources={[]}
      anchoredComments={[]}
      heatmap={{
        projectId: 5,
        weeks: 4,
        generatedAtUtc: '2026-11-20T00:00:00Z',
        members: [
          { userId: 1, fullName: 'Thành viên 1', majorId: 1, weeklyCounts: [0, 1, 3, 6], totalActions: 10, lastActivityAt: '2026-11-19T00:00:00Z', daysSinceLastActivity: 1, isSilentMember: false },
          { userId: 2, fullName: 'Thành viên 2', majorId: 1, weeklyCounts: [2, 2, 1, 0], totalActions: 5, lastActivityAt: '2026-11-15T00:00:00Z', daysSinceLastActivity: 5, isSilentMember: false },
          { userId: 3, fullName: 'Thành viên 3', majorId: 2, weeklyCounts: [4, 5, 4, 3], totalActions: 16, lastActivityAt: '2026-11-19T00:00:00Z', daysSinceLastActivity: 1, isSilentMember: false },
          { userId: 4, fullName: 'Thành viên 4', majorId: 2, weeklyCounts: [1, 0, 2, 2], totalActions: 5, lastActivityAt: '2026-11-18T00:00:00Z', daysSinceLastActivity: 2, isSilentMember: false },
          { userId: 5, fullName: 'Thành viên 5', majorId: 1, weeklyCounts: [0, 0], totalActions: 0, lastActivityAt: null, daysSinceLastActivity: null, isSilentMember: true },
        ],
        silentMemberIds: [5],
      }}
    />,
  )

  expect(container.querySelector('table')).toBeNull()
  const rows = container.querySelectorAll('ul > li')
  expect(rows).toHaveLength(5)
  expect(screen.getByText('16 lượt thao tác')).toBeTruthy()
  expect(screen.getByText('Tuần 1')).toBeTruthy()
  expect(screen.getByText('Tuần 4')).toBeTruthy()
  expect(screen.getByText('Tổng thao tác')).toBeTruthy()
  expect(screen.getAllByText('Tuần 1:').length).toBe(5)
  expect(screen.getAllByText('—').length).toBe(2)

  // Every member disclosure uses flex-col so short names (e.g. "Võ Văn") keep warning pills aligned on line 2
  const disclosures = container.querySelectorAll('[data-member-name-disclosure]')
  expect(disclosures).toHaveLength(5)
  disclosures.forEach((node) => {
    expect(node.className).toContain('flex-col')
    expect(node.className).not.toContain('flex-wrap')
  })
})
