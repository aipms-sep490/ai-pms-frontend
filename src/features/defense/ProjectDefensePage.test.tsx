import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ProjectDefenseManagementPage, ProjectDefensePage } from './ProjectDefensePage'

afterEach(() => cleanup())

describe('V5.2 ProjectDefensePage & ProjectDefenseManagementPage', () => {
  it('renders V5.2 decommissioned notice for ProjectDefensePage', () => {
    render(<MemoryRouter><ProjectDefensePage /></MemoryRouter>)
    expect(screen.getByText('Lịch bảo vệ đồ án')).toBeTruthy()
    expect(screen.getAllByText(/Đề xuất Đa Hội đồng/i).length).toBeGreaterThan(0)
  })

  it('renders V5.2 council proposal direction for department staff management page', () => {
    render(<MemoryRouter><ProjectDefenseManagementPage /></MemoryRouter>)
    expect(screen.getByText('Quản lý phiên bảo vệ')).toBeTruthy()
    expect(screen.getByText(/Excel 3 sheet/i)).toBeTruthy()
  })
})
