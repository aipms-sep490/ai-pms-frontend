import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DepartmentPortfolioChart } from './DepartmentPortfolioChart'

afterEach(cleanup)

describe('DepartmentPortfolioChart', () => {
  it('renders ECharts bar chart from real portfolio summary and toggles between states and majors', () => {
    render(
      <DepartmentPortfolioChart
        semesterName="Fall 2026"
        summary={{
          totalProjects: 14,
          projectStates: [
            { status: 'ACTIVE', count: 8 },
            { status: 'UNDER_REVIEW', count: 4 },
            { status: 'FINAL_SUBMISSION', count: 2 },
          ],
          majors: [
            { majorId: 1, code: 'SE', name: 'Kỹ thuật phần mềm', projectCount: 9 },
            { majorId: 2, code: 'MKT', name: 'Marketing số', projectCount: 5 },
          ],
          supervisors: [],
          riskLevels: [],
        }}
      />,
    )

    expect(screen.getByRole('img', { name: 'Biểu đồ phân bố 14 đồ án theo trạng thái' })).toBeTruthy()
    expect(screen.getByText('14 đồ án · Fall 2026')).toBeTruthy()
    expect(screen.getByText('Đang thực hiện')).toBeTruthy()
    expect(screen.getByText('8')).toBeTruthy()

    const majorToggle = screen.getByRole('button', { name: /Theo chuyên ngành \(2\)/ })
    fireEvent.click(majorToggle)

    expect(screen.getByRole('img', { name: 'Biểu đồ phân bố 14 đồ án theo chuyên ngành' })).toBeTruthy()
    expect(screen.getByText('SE')).toBeTruthy()
    expect(screen.getByText('9')).toBeTruthy()
  })

  it('renders an honest calm empty state when backend returns empty distributions', () => {
    render(
      <DepartmentPortfolioChart
        summary={{
          totalProjects: 0,
          projectStates: [],
          majors: [],
          supervisors: [],
          riskLevels: [],
        }}
      />,
    )

    expect(screen.getByText(/Chưa có dữ liệu phân bố trạng thái hoặc chuyên ngành/)).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
  })
})
