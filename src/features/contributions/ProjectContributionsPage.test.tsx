import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const api = vi.hoisted(() => ({ getContributions: vi.fn(), getContributionEvidence: vi.fn(), rebuildContributionSnapshot: vi.fn() }))
vi.mock('./contributions-api', () => api)
vi.mock('../../app/context', () => ({ useStudentJourney: () => ({ isLoading: false, project: null }) }))
vi.mock('../auth/context/useAuthSession', () => ({ useAuthSession: () => ({ session: { user: { id: 2, roles: ['DEPARTMENT_STAFF'] } } }) }))

import { ProjectContributionsPage } from './ProjectContributionsPage'

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('ProjectContributionsPage', () => {
  it('states insufficient data clearly and sends the selected evidence source to the scoped endpoint', async () => {
    api.getContributions.mockResolvedValue({ dataStatus: 'INSUFFICIENT_DATA', activityVariance: null, page: 1, pageSize: 20, totalCount: 1, ruleVersion: 'activity-v2', snapshotHash: null, snapshotAt: null, members: [{ userId: 4, displayName: 'Khang', assignedTasks: 1, completedTasks: 0, submittedReports: 0, attendedMeetings: 0, submittedDeliverableVersions: 0, activityScore: 0, evidenceCount: 0, uploadedFiles: 0 }] })
    api.getContributionEvidence.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0 })
    render(<MemoryRouter initialEntries={['/department/projects/9/contributions']}><Routes><Route path="/department/projects/:projectId/contributions" element={<ProjectContributionsPage />} /></Routes></MemoryRouter>)

    expect(await screen.findByText(/Chưa đủ chứng cứ để so sánh/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xem chứng cứ' }))
    await screen.findByRole('combobox', { name: 'Nguồn chứng cứ' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Nguồn chứng cứ' }), { target: { value: 'MEETING' } })
    await waitFor(() => expect(api.getContributionEvidence).toHaveBeenLastCalledWith(9, 4, 1, 'MEETING'))
  })

  it('exports contribution metrics as UTF-8 CSV when download button is clicked', async () => {
    api.getContributions.mockResolvedValue({
      dataStatus: 'CURRENT',
      activityVariance: 0.12,
      page: 1,
      pageSize: 20,
      totalCount: 1,
      ruleVersion: 'activity-v2',
      snapshotHash: null,
      snapshotAt: null,
      members: [{
        userId: 4,
        displayName: 'Khang Le',
        assignedTasks: 5,
        completedTasks: 4,
        submittedReports: 2,
        attendedMeetings: 3,
        submittedDeliverableVersions: 1,
        activityScore: 85,
        evidenceCount: 10,
        uploadedFiles: 6,
      }],
    })

    const createObjectURL = vi.fn().mockReturnValue('blob:mock-url')
    const revokeObjectURL = vi.fn()
    window.URL.createObjectURL = createObjectURL
    window.URL.revokeObjectURL = revokeObjectURL

    render(
      <MemoryRouter initialEntries={['/department/projects/9/contributions']}>
        <Routes>
          <Route path="/department/projects/:projectId/contributions" element={<ProjectContributionsPage />} />
        </Routes>
      </MemoryRouter>
    )

    const exportBtn = await screen.findByRole('button', { name: /Xuất báo cáo \(CSV\)/ })
    expect(exportBtn).toBeTruthy()
    fireEvent.click(exportBtn)
    expect(createObjectURL).toHaveBeenCalled()
  })

  it('renders Apache ECharts horizontal breakdown chart from real API members and switches metrics cleanly', async () => {
    api.getContributions.mockResolvedValue({
      dataStatus: 'SUFFICIENT',
      activityVariance: 0.08,
      page: 1,
      pageSize: 20,
      totalCount: 2,
      ruleVersion: 'activity-v2',
      snapshotHash: null,
      snapshotAt: null,
      members: [
        {
          userId: 4,
          displayName: 'Nguyễn An',
          assignedTasks: 6,
          completedTasks: 5,
          submittedReports: 4,
          attendedMeetings: 5,
          submittedDeliverableVersions: 2,
          activityScore: 92,
          evidenceCount: 14,
          uploadedFiles: 7,
          teamSharePercent: 56.4,
        },
        {
          userId: 5,
          displayName: 'Trần Bình',
          assignedTasks: 5,
          completedTasks: 4,
          submittedReports: 3,
          attendedMeetings: 4,
          submittedDeliverableVersions: 1,
          activityScore: 71,
          evidenceCount: 9,
          uploadedFiles: 4,
          teamSharePercent: 43.6,
        },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/department/projects/9/contributions']}>
        <Routes>
          <Route path="/department/projects/:projectId/contributions" element={<ProjectContributionsPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('img', { name: 'Biểu đồ phân bổ đóng góp thành viên theo Điểm hoạt động' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Công việc hoàn tất' }))
    expect(screen.getByRole('img', { name: 'Biểu đồ phân bổ đóng góp thành viên theo Công việc hoàn tất' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tỷ trọng nhóm (%)' }))
    expect(screen.getByRole('img', { name: 'Biểu đồ phân bổ đóng góp thành viên theo Tỷ trọng nhóm (%)' })).toBeTruthy()
  })

  it('renders graceful empty state instead of mounting chart when summary has zero members', async () => {
    api.getContributions.mockResolvedValue({
      dataStatus: 'INSUFFICIENT_DATA',
      activityVariance: null,
      page: 1,
      pageSize: 20,
      totalCount: 0,
      ruleVersion: 'activity-v2',
      snapshotHash: null,
      snapshotAt: null,
      members: [],
    })

    render(
      <MemoryRouter initialEntries={['/department/projects/9/contributions']}>
        <Routes>
          <Route path="/department/projects/:projectId/contributions" element={<ProjectContributionsPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Chưa có dữ liệu thành viên để hiển thị biểu đồ đóng góp.')).toBeTruthy()
    expect(screen.queryByRole('img', { name: /Biểu đồ phân bổ đóng góp thành viên/ })).toBeNull()
  })

  it('excludes members without teamSharePercent from share chart instead of fabricating zero and uses period-neutral header', async () => {
    api.getContributions.mockResolvedValue({
      dataStatus: 'SUFFICIENT',
      activityVariance: 0.12,
      page: 1,
      pageSize: 20,
      totalCount: 2,
      ruleVersion: 'activity-v2',
      snapshotHash: null,
      snapshotAt: null,
      members: [
        {
          userId: 4,
          displayName: 'Nguyễn An',
          assignedTasks: 6,
          completedTasks: 5,
          submittedReports: 4,
          attendedMeetings: 5,
          submittedDeliverableVersions: 2,
          activityScore: 92,
          evidenceCount: 14,
          uploadedFiles: 7,
          teamSharePercent: 60,
        },
        {
          userId: 5,
          displayName: 'Trần Bình',
          assignedTasks: 5,
          completedTasks: 4,
          submittedReports: 3,
          attendedMeetings: 4,
          submittedDeliverableVersions: 1,
          activityScore: 71,
          evidenceCount: 9,
          uploadedFiles: 4,
        },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/department/projects/9/contributions']}>
        <Routes>
          <Route path="/department/projects/:projectId/contributions" element={<ProjectContributionsPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Thống kê đóng góp nhóm' })).toBeTruthy()
    expect(screen.queryByText(/4 tuần/i)).toBeNull()
    expect(await screen.findByRole('button', { name: 'Tỷ trọng nhóm (%)' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tỷ trọng nhóm (%)' }))
    expect(screen.getByText(/Đang ẩn 1 thành viên chưa có dữ liệu tỷ trọng nhóm\./)).toBeTruthy()
  })
})
