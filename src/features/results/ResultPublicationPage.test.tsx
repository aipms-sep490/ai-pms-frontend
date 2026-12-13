import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const resultApi = vi.hoisted(() => ({ getExternalResult: vi.fn() }))
const portalApi = vi.hoisted(() => ({
  getProjectExternalPortals: vi.fn(),
  updateDefenseEligibility: vi.fn(),
  completeProjectDefense: vi.fn(),
}))
const projectsApi = vi.hoisted(() => ({ getProject: vi.fn() }))

vi.mock('../../services/api/project-results.api', () => resultApi)
vi.mock('../../services/api/external-portals.api', () => portalApi)
vi.mock('../../services/api/projects.api', () => projectsApi)

import { ResultPublicationPage } from './ResultPublicationPage'

afterEach(() => { cleanup(); vi.resetAllMocks() })

function mount(path = '/department/projects/9/result') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/department/projects/:projectId/result" element={<ResultPublicationPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ResultPublicationPage (V5.2 Defense Eligibility, Completion & FAP Portal)', () => {
  it('loads live FAP external result and updates defense eligibility & completion', async () => {
    projectsApi.getProject.mockResolvedValue({ id: 9, code: 'SE-09', title: 'AI-PMS', status: 'FINAL_SUBMISSION' })
    resultApi.getExternalResult.mockResolvedValue({
      projectId: 9,
      provider: 'FAP',
      connectionStatus: 'NOT_CONNECTED',
      fapPortalUrl: 'https://fap.fpt.edu.vn/sp26',
      lastSyncedAt: null,
      message: 'Tra cứu điểm chính thức trên FAP.',
    })
    portalApi.getProjectExternalPortals.mockResolvedValue({
      flmUrl: 'https://flm.fpt.edu.vn',
      eduNextUrl: 'https://fu-edunext.fpt.edu.vn',
      fapUrl: 'https://fap.fpt.edu.vn/sp26',
    })
    portalApi.updateDefenseEligibility.mockResolvedValue({
      projectId: 9,
      defenseEligibility: 'ELIGIBLE',
    })
    portalApi.completeProjectDefense.mockResolvedValue({
      projectId: 9,
      previousStatus: 'FINAL_SUBMISSION',
      newStatus: 'COMPLETED',
      completedAt: '2026-12-12T10:00:00Z',
    })

    mount()

    expect(await screen.findByText('Tra cứu điểm chính thức trên FAP.')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Mở cổng FAP/ }).getAttribute('href')).toBe('https://fap.fpt.edu.vn/sp26')

    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật điều kiện bảo vệ' }))
    await waitFor(() => expect(portalApi.updateDefenseEligibility).toHaveBeenCalledWith(9, 'ELIGIBLE', null))
    expect(await screen.findByText(/Đã cập nhật điều kiện bảo vệ/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hoàn thành bảo vệ' }))
    await waitFor(() => expect(portalApi.completeProjectDefense).toHaveBeenCalledWith(9, null))
    expect(await screen.findByText(/Đã xác nhận hoàn thành bảo vệ/)).toBeTruthy()
  })
})
