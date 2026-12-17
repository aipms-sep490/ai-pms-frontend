import { describe, expect, it } from 'vitest'
import { humanizeDisciplineTag, splitProjectDisplayTitle, splitTaskBracketCode } from './projectDisplayTitle'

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
})
