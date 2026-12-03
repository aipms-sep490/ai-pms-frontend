import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ProposalComplianceSummaryCard } from './ProposalComplianceSummaryCard'

afterEach(cleanup)

describe('ProposalComplianceSummaryCard (CL-09)', () => {
  it.each([
    { majorCode: 'DM', majorName: 'Digital Media' },
    { majorCode: 'MARCOM', majorName: 'Truyền thông tiếp thị' },
    { majorCode: 'BRAND', majorName: 'Quản trị thương hiệu' },
    { majorCode: 'COMM', majorName: 'Truyền thông đa phương tiện' },
    { majorCode: 'MC', majorName: 'Marketing & Communication' },
  ])('recognizes marketing major $majorCode ($majorName) and renders Vietnamese track label without raw MKT_ONLY', (major) => {
    render(
      <ProposalComplianceSummaryCard
        trackCode="MKT_ONLY"
        projectMode="SINGLE_MAJOR"
        majors={[major]}
        mktAttributionLimits="Đo lường qua khảo sát thực nghiệm."
      />,
    )

    expect(screen.getByText(/Đơn ngành Marketing/)).toBeTruthy()
    expect(screen.queryByText(/MKT_ONLY/)).toBeNull()
    expect(screen.getByText('Đo lường qua khảo sát thực nghiệm.')).toBeTruthy()
  })

  it('renders localized Vietnamese label for IT_MKT interdisciplinary projects without raw IT_MKT text', () => {
    render(
      <ProposalComplianceSummaryCard
        trackCode="IT_MKT"
        projectMode="INTERDISCIPLINARY"
        integrationDeliverableSummary="INT-01: Dashboard đo chuyển đổi dùng chung"
        mktAttributionLimits="Không chạy quảng cáo trả phí thật."
      />,
    )

    expect(screen.getByText(/Liên ngành CNTT × Marketing/)).toBeTruthy()
    expect(screen.queryByText(/IT_MKT/)).toBeNull()
    expect(screen.getByText('INT-01: Dashboard đo chuyển đổi dùng chung')).toBeTruthy()
    expect(screen.getByText('Không chạy quảng cáo trả phí thật.')).toBeTruthy()
  })

  it('returns null for pure IT_ONLY projects without compliance notes', () => {
    const { container } = render(
      <ProposalComplianceSummaryCard
        trackCode="IT_ONLY"
        projectMode="SINGLE_MAJOR"
        majors={[{ majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' }]}
      />,
    )
    expect(container.firstChild).toBeNull()
  })
})
