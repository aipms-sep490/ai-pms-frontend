import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'

const resultApi = vi.hoisted(() => ({ getExternalResult: vi.fn() }))
const portalApi = vi.hoisted(() => ({ getProjectExternalPortals: vi.fn() }))
vi.mock('../../../services/api/project-results.api', () => resultApi)
vi.mock('../../../services/api/external-portals.api', () => portalApi)
vi.mock('../../execution/context/ExecutionAccessContext', () => ({
  useExecutionAccess: () => ({
    project: { id: 12, code: 'PRJ-12', title: 'Đồ án AI-PMS', status: 'FINAL_SUBMISSION' },
    routeBase: '/supervisor/projects/12',
  }),
}))

import { SupervisorProjectResultPage } from './SupervisorProjectResultPage'

afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('SupervisorProjectResultPage (V5.2 External FAP Result)', () => {
  it('renders live FAP & EduNext portal links without calling decommissioned 410 score APIs', async () => {
    resultApi.getExternalResult.mockResolvedValue({
      projectId: 12,
      provider: 'FAP',
      connectionStatus: 'NOT_CONNECTED',
      fapPortalUrl: 'https://fap.fpt.edu.vn/grade',
      lastSyncedAt: null,
      message: 'Điểm Hội đồng bảo vệ được công bố chính thức trên FAP.',
    })
    portalApi.getProjectExternalPortals.mockResolvedValue({
      flmUrl: 'https://flm.fpt.edu.vn',
      eduNextUrl: 'https://fu-edunext.fpt.edu.vn/sep490',
      fapUrl: 'https://fap.fpt.edu.vn/grade',
    })

    render(<MemoryRouter><SupervisorProjectResultPage /></MemoryRouter>)

    expect(await screen.findByText('Điểm Hội đồng bảo vệ được công bố chính thức trên FAP.')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Mở Cổng FAP tra cứu điểm/ }).getAttribute('href')).toBe('https://fap.fpt.edu.vn/grade')
    expect(screen.getByRole('link', { name: /Mở EduNext xem bài nộp cuối/ }).getAttribute('href')).toBe('https://fu-edunext.fpt.edu.vn/sep490')
  })

  it('shows 403 permission error when caller is not authorized for the project', async () => {
    resultApi.getExternalResult.mockRejectedValue(new HttpError('forbidden', 403))
    portalApi.getProjectExternalPortals.mockResolvedValue(null)

    render(<MemoryRouter><SupervisorProjectResultPage /></MemoryRouter>)

    expect((await screen.findByRole('alert')).textContent).toContain('Bạn chỉ có quyền xem trạng thái kết quả')
  })
})
