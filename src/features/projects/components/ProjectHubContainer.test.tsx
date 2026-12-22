import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExecutionAccessProvider } from '../../execution/context/ExecutionAccessProvider'
import type { ExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { ProjectHubContainer } from './ProjectHubContainer'
import * as hubApi from '../api/project-hub-api'

vi.mock('../api/project-hub-api')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const samplePulse: hubApi.ProjectHealthPulse = {
  projectId: 1,
  status: 'GREEN',
  summary: 'Tiến độ ổn định.',
  signals: {
    evidenceReadyPercent: 85,
    totalMandatoryGateRequirements: 4,
    blockedOver48hCount: 0,
    weeklyReportsLast14Days: 2,
    interdisciplinaryBalanceRatio: 0.9,
  },
  evaluatedAtUtc: '2026-12-01T00:00:00Z',
}

const sampleHeatmap: hubApi.InternalContributionHeatmap = {
  projectId: 1,
  weeks: 4,
  generatedAtUtc: '2026-12-01T00:00:00Z',
  members: [
    { userId: 10, fullName: 'Nguyễn Minh An', majorId: 1, weeklyCounts: [2, 3, 4, 5], totalActions: 14, lastActivityAt: '2026-12-01T00:00:00Z', daysSinceLastActivity: 1, isSilentMember: false },
  ],
  silentMemberIds: [],
}

describe('ProjectHubContainer (CL-02 Fault Isolation, Retry & Decoupled Chat)', () => {
  it('renders 4/5 loaded widgets when heatmap fails and recovers via independent Retry button', async () => {
    vi.mocked(hubApi.listPinnedResources).mockResolvedValue([
      { id: 1, projectId: 1, resourceType: 'FIGMA', title: 'UI Kit v2', url: 'https://figma.com/1', createdBy: 1, createdAt: '2026-12-01T00:00:00Z' },
    ])
    vi.mocked(hubApi.listAnchoredComments).mockResolvedValue([])
    vi.mocked(hubApi.getProjectHealthPulse).mockResolvedValue(samplePulse)
    vi.mocked(hubApi.getHubChannel).mockResolvedValue({ conversationId: 5, projectId: 1, channelScope: 'GENERAL', messages: [] })
    vi.mocked(hubApi.getInternalHeatmap)
      .mockRejectedValueOnce(new Error('500 Heatmap failed'))
      .mockResolvedValueOnce(sampleHeatmap)

    render(<ProjectHubContainer projectId={1} gateCode="G1" canPin canChat />)

    expect(await screen.findByText(/UI Kit v2/)).toBeTruthy()
    expect(screen.getByText(/Tiến độ ổn định/)).toBeTruthy()
    expect(screen.getByText(/500 Heatmap failed|Chưa tải được dữ liệu hoạt động nhóm gần đây/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Thử lại toàn bộ' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('Nguyễn Minh An')).toBeTruthy()
    expect(hubApi.getInternalHeatmap).toHaveBeenCalledTimes(2)
  })

  it('never returns null when all 5 widgets fail, shows "Thử lại toàn bộ", and retries all widgets on click', async () => {
    vi.mocked(hubApi.listPinnedResources).mockRejectedValueOnce(new Error('Pin error')).mockResolvedValueOnce([])
    vi.mocked(hubApi.listAnchoredComments).mockRejectedValueOnce(new Error('Comment error')).mockResolvedValueOnce([])
    vi.mocked(hubApi.getInternalHeatmap).mockRejectedValueOnce(new Error('Heatmap error')).mockResolvedValueOnce(sampleHeatmap)
    vi.mocked(hubApi.getProjectHealthPulse).mockRejectedValueOnce(new Error('Pulse error')).mockResolvedValueOnce(samplePulse)
    vi.mocked(hubApi.getHubChannel).mockRejectedValueOnce(new Error('Channel error')).mockResolvedValueOnce({ conversationId: 5, projectId: 1, channelScope: 'GENERAL', messages: [] })

    render(<ProjectHubContainer projectId={1} gateCode="G1" canPin />)

    const retryAllBtn = await screen.findByRole('button', { name: 'Thử lại toàn bộ' })
    expect(retryAllBtn).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Thử lại chỉ số sức khỏe đồ án' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Thử lại kênh trao đổi' })).toBeTruthy()

    fireEvent.click(retryAllBtn)
    expect(await screen.findByText(/Tiến độ ổn định/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Thử lại toàn bộ' })).toBeNull()
  })

  it('decouples canChat from canPin so chat messaging works even when canPin is false', async () => {
    vi.mocked(hubApi.listPinnedResources).mockResolvedValue([])
    vi.mocked(hubApi.listAnchoredComments).mockResolvedValue([])
    vi.mocked(hubApi.getInternalHeatmap).mockResolvedValue(sampleHeatmap)
    vi.mocked(hubApi.getProjectHealthPulse).mockResolvedValue(samplePulse)
    vi.mocked(hubApi.getHubChannel).mockResolvedValue({ conversationId: 5, projectId: 1, channelScope: 'GENERAL', messages: [] })
    vi.mocked(hubApi.postHubChannelMessage).mockResolvedValue({
      id: 91,
      conversationId: 5,
      channelScope: 'GENERAL',
      sequence: 1,
      senderId: 7,
      body: 'Mentor note in chat',
      createdAt: '2026-12-01T00:00:00Z',
    })

    render(<ProjectHubContainer projectId={1} canPin={false} canChat />)

    const chatInput = await screen.findByLabelText('Tin nhắn kênh chuyên môn')
    expect(screen.queryByLabelText('Tiêu đề tài nguyên ghim')).toBeNull()

    fireEvent.change(chatInput, { target: { value: 'Mentor note in chat' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))

    await waitFor(() => {
      expect(hubApi.postHubChannelMessage).toHaveBeenCalledWith(1, 'GENERAL', { body: 'Mentor note in chat' })
    })
    expect(await screen.findByText('Mentor note in chat')).toBeTruthy()
  })

  it('resets all widget state cleanly when projectId changes so Project A data never leaks into Project B', async () => {
    vi.mocked(hubApi.listPinnedResources)
      .mockResolvedValueOnce([{ id: 1, projectId: 1, resourceType: 'DOC', title: 'Project A Secret Spec', url: 'https://example.com/a', createdBy: 1, createdAt: '2026-12-01T00:00:00Z' }])
      .mockRejectedValueOnce(new Error('Project B pins unavailable'))
    vi.mocked(hubApi.listAnchoredComments).mockResolvedValue([])
    vi.mocked(hubApi.getInternalHeatmap).mockResolvedValue(sampleHeatmap)
    vi.mocked(hubApi.getProjectHealthPulse).mockResolvedValue(samplePulse)
    vi.mocked(hubApi.getHubChannel).mockResolvedValue({ conversationId: 5, projectId: 1, channelScope: 'GENERAL', messages: [] })

    const { rerender } = render(<ProjectHubContainer projectId={1} />)
    expect(await screen.findByText(/Project A Secret Spec/)).toBeTruthy()

    rerender(<ProjectHubContainer projectId={2} />)
    await waitFor(() => {
      expect(screen.queryByText(/Project A Secret Spec/)).toBeNull()
    })
    expect(await screen.findByText(/Project B pins unavailable|Chưa tải được tài nguyên ghim/)).toBeTruthy()
  })

  it('filters 4-week Internal Heatmap rows client-side to mentorMajorId so SE Mentor never sees Marketing students (T03)', async () => {
    vi.mocked(hubApi.listPinnedResources).mockResolvedValue([])
    vi.mocked(hubApi.listAnchoredComments).mockResolvedValue([])
    vi.mocked(hubApi.getProjectHealthPulse).mockResolvedValue(samplePulse)
    vi.mocked(hubApi.getHubChannel).mockResolvedValue({ conversationId: 5, projectId: 1, channelScope: 'GENERAL', messages: [] })
    vi.mocked(hubApi.getInternalHeatmap).mockResolvedValue({
      projectId: 1,
      weeks: 4,
      generatedAtUtc: '2026-12-01T00:00:00Z',
      members: [
        { userId: 10, fullName: 'Nguyễn SE Student', majorId: 1, weeklyCounts: [2, 3, 4, 5], totalActions: 14, lastActivityAt: '2026-12-01T00:00:00Z', daysSinceLastActivity: 1, isSilentMember: false },
        { userId: 20, fullName: 'Trần Marketing Student', majorId: 2, weeklyCounts: [0, 0, 0, 0], totalActions: 0, lastActivityAt: null, daysSinceLastActivity: 14, isSilentMember: true },
      ],
      silentMemberIds: [20],
    })

    const mentorAccess: ExecutionAccess = {
      project: { id: 1, title: 'Đồ án liên ngành' } as ExecutionAccess['project'],
      actor: 'mentor',
      supervisor: {
        id: 7,
        projectId: 1,
        supervisorProfileId: 7,
        supervisorUserId: 99,
        supervisorName: 'TS. SE Mentor',
        supervisorRequestId: 1,
        isPrimary: false,
        assignmentType: 'DISCIPLINE_MENTOR',
        majorId: 1,
        assignedAt: '2026-10-01T00:00:00Z',
      },
      canManageStructure: false,
      routeBase: '/mentor/projects/1/majors/1',
    }

    render(
      <ExecutionAccessProvider value={mentorAccess}>
        <ProjectHubContainer projectId={1} />
      </ExecutionAccessProvider>,
    )

    expect(await screen.findByText('Nguyễn SE Student')).toBeTruthy()
    expect(screen.queryByText('Trần Marketing Student')).toBeNull()
  })

  it('keeps the standalone activity panel visible with busy progress while retrying a failed request', async () => {
    let resolveRetry!: (value: hubApi.InternalContributionHeatmap) => void
    vi.mocked(hubApi.getInternalHeatmap)
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockImplementationOnce(() => new Promise(resolve => { resolveRetry = resolve }))

    render(<ProjectHubContainer projectId={1} sections={['heatmap']} />)

    expect(await screen.findByText(/Network timeout|Chưa tải được dữ liệu hoạt động nhóm gần đây/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))

    // Standalone activity panel stays mounted with explicit busy status during slow retry
    expect(screen.getByRole('region', { name: 'Hoạt động nhóm theo tuần' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Đang tải hoạt động nhóm gần đây')

    resolveRetry(sampleHeatmap)
    expect(await screen.findByText('Tần suất thao tác 4 tuần gần nhất')).toBeTruthy()
    expect(screen.getByText('Nguyễn Minh An')).toBeTruthy()
  })
})
