import { describe, expect, it } from 'vitest'
import {
  formatGateDisplayTitle,
  humanizeDisciplineTag,
  normalizeSubstantiveNote,
  splitProjectDisplayTitle,
  splitTaskBracketCode,
} from './projectDisplayTitle'

describe('projectDisplayTitle utilities', () => {
  it('splits long capstone titles on colon into a crisp headline and subtitle', () => {
    const result = splitProjectDisplayTitle(
      'GreenBite: Nền tảng giải cứu thực phẩm thông minh ứng dụng AI định giá động',
    )
    expect(result.shortTitle).toBe('GreenBite')
    expect(result.subtitle).toBe('Nền tảng giải cứu thực phẩm thông minh ứng dụng AI định giá động')
    expect(result.fullTitle).toContain('GreenBite:')
  })

  it('keeps plain titles without separator intact', () => {
    const result = splitProjectDisplayTitle('Hệ thống quản lý đồ án tốt nghiệp')
    expect(result.shortTitle).toBe('Hệ thống quản lý đồ án tốt nghiệp')
    expect(result.subtitle).toBeNull()
  })

  it('extracts leading bracket task codes cleanly', () => {
    expect(splitTaskBracketCode('[GB-M3-30] Nghiệm thu cuối cùng')).toEqual({
      code: 'GB-M3-30',
      title: 'Nghiệm thu cuối cùng',
    })
    expect(splitTaskBracketCode('Hoàn thiện tài liệu SRS', 'TASK-12')).toEqual({
      code: 'TASK-12',
      title: 'Hoàn thiện tài liệu SRS',
    })
  })

  it('maps raw backend English discipline/scope enums to natural Vietnamese', () => {
    expect(humanizeDisciplineTag('INTEGRATION')).toBe('Liên ngành')
    expect(humanizeDisciplineTag('DELIVERY')).toBe('Bàn giao')
    expect(humanizeDisciplineTag('SE')).toBe('CNTT')
    expect(humanizeDisciplineTag('MKT')).toBe('Marketing')
    expect(humanizeDisciplineTag('Kỹ thuật phần mềm')).toBe('Kỹ thuật phần mềm')
  })

  it('replaces raw English Review Gate titles with natural Vietnamese stage names', () => {
    expect(formatGateDisplayTitle('G1', 'Review Gate 1')).toBe('Khởi tạo & Đề cương')
    expect(formatGateDisplayTitle('G2', 'Review Gate 2')).toBe('Hiện thực & Thử nghiệm')
    expect(formatGateDisplayTitle('G3', 'Review Gate 3')).toBe('Tiền bảo vệ & Kiểm định')
    expect(formatGateDisplayTitle('G2', 'Review Gate 2: MVP & Marketing Pilot')).toBe('MVP & Marketing Pilot')
  })

  it('filters trivial decision echoes and placeholder notes cleanly', () => {
    expect(normalizeSubstantiveNote('đạt')).toBeNull()
    expect(normalizeSubstantiveNote('dạt')).toBeNull()
    expect(normalizeSubstantiveNote('Đạt.')).toBeNull()
    expect(normalizeSubstantiveNote('tốt')).toBeNull()
    expect(normalizeSubstantiveNote('đạt yêu cầu')).toBeNull()
    expect(normalizeSubstantiveNote('1')).toBeNull()
    expect(normalizeSubstantiveNote('cần bổ sung phụ lục kiểm thử tải')).toBe('Cần bổ sung phụ lục kiểm thử tải')
    expect(normalizeSubstantiveNote('Cần bổ sung phụ lục kiểm thử tải')).toBe('Cần bổ sung phụ lục kiểm thử tải')
  })
})
