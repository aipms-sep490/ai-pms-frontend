import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { EligibilityBanner } from '../EligibilityBanner'

afterEach(() => {
  cleanup()
})

describe('EligibilityBanner', () => {
  it('renders eligible state when canRegister is true', () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined)
    render(
      <EligibilityBanner
        eligibility={{
          canRegister: true,
          rosterLocked: false,
          reasons: [],
        }}
        onRefresh={onRefresh}
      />,
    )

    expect(screen.getByText(/Nhóm đã đủ điều kiện đăng ký đồ án/i)).toBeDefined()
    expect(screen.getByRole('button', { name: /Kiểm tra lại/i })).toBeDefined()
  })

  it('renders backend rule violations when canRegister is false', () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined)
    render(
      <EligibilityBanner
        eligibility={{
          canRegister: false,
          rosterLocked: false,
          reasons: ['TOO_FEW_MEMBERS', 'TEAM_MUST_BE_SINGLE_MAJOR'],
        }}
        onRefresh={onRefresh}
      />,
    )

    expect(screen.getByText(/Nhóm chưa đủ điều kiện đăng ký đề tài/i)).toBeDefined()
    expect(screen.getByText('Chưa đủ số lượng thành viên tối thiểu')).toBeDefined()
    expect(screen.getByText('Vi phạm quy chế chuyên ngành đơn ngành')).toBeDefined()

    const refreshBtn = screen.getByRole('button', { name: /Thẩm định lại/i })
    fireEvent.click(refreshBtn)
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('localizes dynamic major quota and qualification codes without exposing raw English codes', () => {
    render(
      <EligibilityBanner
        eligibility={{
          canRegister: false,
          rosterLocked: false,
          reasons: ['MAJOR_MIN_MEMBERS:20003', 'CERTIFICATE_EXPIRED'],
        }}
        majorNames={{ 20003: '[TEST] Marketing' }}
        onRefresh={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    expect(screen.getByText('Một ngành chưa đủ thành viên')).toBeDefined()
    expect(screen.getByText('Số thành viên của chuyên ngành [TEST] Marketing chưa đạt mức tối thiểu.')).toBeDefined()
    expect(screen.getByText('Chứng chỉ điều kiện đã hết hạn')).toBeDefined()
    expect(screen.queryByText(/MAJOR_MIN_MEMBERS|CERTIFICATE_EXPIRED/)).toBeNull()
  })
})
