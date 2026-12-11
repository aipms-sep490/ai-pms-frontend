import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { StudentProjectResultPage } from './StudentProjectResultPage'
import { HttpError } from '../../services/http/http-client'

const mocks = vi.hoisted(() => ({
  journey: {
    project: { id: 1, title: 'Đồ án AI-PMS', majors: [{ majorId: 3, majorName: 'Phần mềm' }] } as { id: number; title: string; majors: { majorId: number; majorName: string }[] } | null,
    profile: { id: 7 },
    isLoading: false,
    error: null as string | null,
    refreshAll: vi.fn(),
  },
  getExternalResult: vi.fn(),
}))

vi.mock('../../app/context', () => ({ useStudentJourney: () => mocks.journey }))
vi.mock('../../services/api/project-results.api', () => ({
  getExternalResult: mocks.getExternalResult,
}))

const fapResult = {
  projectId: 1,
  provider: 'FAP',
  connectionStatus: 'NOT_CONNECTED' as const,
  fapPortalUrl: 'https://fap.fpt.edu.vn',
  lastSyncedAt: null,
  message: 'Điểm chính thức và kết quả tốt nghiệp được Nhà trường công bố trên cổng FAP.',
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  mocks.journey.project = { id: 1, title: 'Đồ án AI-PMS', majors: [{ majorId: 3, majorName: 'Phần mềm' }] }
})

it('renders the V5.2 FAP external result waiting card with link to FAP portal', async () => {
  mocks.getExternalResult.mockResolvedValue(fapResult)
  render(<MemoryRouter><StudentProjectResultPage /></MemoryRouter>)
  expect(await screen.findByText('Chờ kết nối FAP')).toBeTruthy()
  const link = screen.getByRole('link', { name: /Mở cổng FAP/i })
  expect(link.getAttribute('href')).toBe('https://fap.fpt.edu.vn')
})

it('shows empty state when no active project is selected', () => {
  mocks.journey.project = null
  render(<MemoryRouter><StudentProjectResultPage /></MemoryRouter>)
  expect(screen.getByText('Không tìm thấy đồ án hiện tại.')).toBeTruthy()
  expect(mocks.getExternalResult).not.toHaveBeenCalled()
})

it('shows error banner on 403 denied access', async () => {
  mocks.getExternalResult.mockRejectedValueOnce(new HttpError('Denied', 403))
  render(<MemoryRouter><StudentProjectResultPage /></MemoryRouter>)
  expect(await screen.findByText(/Bạn chưa có quyền xem thông tin kết quả của đồ án này/i)).toBeTruthy()
})
