import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import {
  ContributionFourWeekChart,
  buildFourWeekSeries,
} from './ContributionFourWeekChart'

const mockProjectHubApi = vi.hoisted(() => ({
  getInternalHeatmap: vi.fn(),
}))

vi.mock('../../projects/api/project-hub-api', () => mockProjectHubApi)

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ContributionFourWeekChart', () => {
  it('groups real heatmap activity dynamically by project majors and preserves unattributed members in denominator', async () => {
    mockProjectHubApi.getInternalHeatmap.mockResolvedValue({
      projectId: 10,
      weeks: 4,
      generatedAtUtc: '2026-12-17T00:00:00Z',
      silentMemberIds: [],
      members: [
        { userId: 1, fullName: 'Nguyễn A', majorId: 101, weeklyCounts: [4, 5, 6, 5], totalActions: 20, lastActivityAt: null, daysSinceLastActivity: 1, isSilentMember: false },
        { userId: 2, fullName: 'Trần B', majorId: 102, weeklyCounts: [3, 4, 5, 8], totalActions: 20, lastActivityAt: null, daysSinceLastActivity: 1, isSilentMember: false },
        { userId: 3, fullName: 'Lê C', majorId: null, weeklyCounts: [2, 3, 2, 3], totalActions: 10, lastActivityAt: null, daysSinceLastActivity: 1, isSilentMember: false },
      ],
    })

    render(
      <MemoryRouter>
        <ContributionFourWeekChart
          projectId={10}
          projectMajors={[
            { majorId: 101, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' },
            { majorId: 102, majorCode: 'MKT', majorName: 'Digital Marketing' },
          ]}
          riskAnalysis={{
            projectId: 10,
            generatedAtUtc: '2026-12-17T00:00:00Z',
            analysisTimeUtc: '2026-12-17T00:00:00Z',
            dataStatus: 'READY',
            riskLevel: 'LOW',
            riskScore: 12,
            confidence: 0.9,
            trendStatus: 'STABLE',
            progressSummary: { totalMilestones: 4, completedMilestones: 3, totalTasks: 10, doneTasks: 9, blockedTasks: 0, overdueTasks: 0, unassignedTasks: 0, progressPercentage: 90 },
            featureSnapshot: { overdueTaskRatio: 0, averageTaskDelayDays: 0, blockedTaskRatio: 0, milestoneCompletionRate: 0.75, milestoneDelayDays: 0, milestoneNearDueCount: 0, reportSubmissionDelayDays: 0, missingReportCount: 0, meetingFrequencyCount: 4, unassignedTaskRatio: 0, contributionVariance: 0.1 },
            factors: [],
            recommendations: ['Dữ liệu đóng góp đồng đều giữa hai chuyên ngành'],
            ruleVersion: '1',
            featureVersion: '1',
            modelVersion: '1',
            limitations: null,
            runId: null,
            contextScope: 'PROJECT_WITH_INVITED_MEETINGS',
            majorIds: [],
            unavailableMetrics: [],
          }}
        />
      </MemoryRouter>,
    )

    expect(mockProjectHubApi.getInternalHeatmap).toHaveBeenCalledWith(10, 4, expect.any(AbortSignal))
    expect(await screen.findByText('SE')).toBeTruthy()
    expect(screen.getByText('MKT')).toBeTruthy()
    expect(screen.getByText('Chưa gắn ngành')).toBeTruthy()
    expect(screen.getByText('20%')).toBeTruthy() // 10 / 50 unattributed share preserved!
    expect(screen.getByRole('img', { name: /Biểu đồ đóng góp 4 tuần gần nhất/ })).toBeTruthy()
    expect(screen.getByText('Rủi ro Thấp')).toBeTruthy()
    expect(screen.getByText('Dữ liệu đóng góp đồng đều giữa hai chuyên ngành')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Xem phân tích/ }).getAttribute('href')).toBe('/project/ai')
  })

  it('distinguishes failed/denied heatmap requests from genuine empty data and offers retry on network failure', async () => {
    mockProjectHubApi.getInternalHeatmap
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ projectId: 10, weeks: 4, generatedAtUtc: '2026-12-17T00:00:00Z', members: [], silentMemberIds: [] })

    render(
      <MemoryRouter>
        <ContributionFourWeekChart
          projectId={10}
          contributionDataStatus="INSUFFICIENT_DATA"
        />
      </MemoryRouter>,
    )

    // Network failure renders error alert + retry (NOT empty state!)
    expect(await screen.findByText('Không thể tải biểu đồ đóng góp 4 tuần.')).toBeTruthy()
    expect(screen.queryByText('Chưa đủ dữ liệu hoạt động 4 tuần gần nhất')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại biểu đồ đóng góp' }))

    // After retry resolves empty, renders honest empty state without raw enum leak
    expect(await screen.findByText('Chưa đủ dữ liệu hoạt động 4 tuần gần nhất')).toBeTruthy()
    expect(screen.getByText('Chưa đủ dữ liệu tổng hợp')).toBeTruthy()
    expect(screen.queryByText(/INSUFFICIENT_DATA/)).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('shows permission denied notice on 403', async () => {
    mockProjectHubApi.getInternalHeatmap.mockRejectedValue(new HttpError('Forbidden', 403))

    render(
      <MemoryRouter>
        <ContributionFourWeekChart projectId={10} />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Bạn không có quyền xem dữ liệu đóng góp 4 tuần.')).toBeTruthy()
  })

  it('labels team-wide fallback honestly as Cả nhóm when interdisciplinary attribution is incomplete', () => {
    const model = buildFourWeekSeries(
      {
        projectId: 5,
        weeks: 4,
        generatedAtUtc: '2026-12-17T00:00:00Z',
        silentMemberIds: [],
        members: [
          { userId: 1, fullName: 'A', majorId: 1, weeklyCounts: [2, 3, 4, 5], totalActions: 14, lastActivityAt: null, daysSinceLastActivity: 0, isSilentMember: false },
          { userId: 2, fullName: 'B', majorId: null, weeklyCounts: [1, 2, 1, 2], totalActions: 6, lastActivityAt: null, daysSinceLastActivity: 0, isSilentMember: false },
        ],
      },
      [
        { majorId: 1, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' },
        { majorId: 2, majorCode: 'MKT', majorName: 'Digital Marketing' },
      ],
    )

    expect(model.hasData).toBe(true)
    expect(model.series).toHaveLength(1)
    expect(model.series[0].label).toBe('Cả nhóm')
    expect(model.series[0].data).toEqual([3, 5, 5, 7])
  })
})
