import { describe, expect, it } from 'vitest'
import {
  cleanTaxonomyOptionLabel,
  formatSprintDisplayName,
  humanizeTaskChip,
  resolveTaskDisplayIdentity,
  safeLocalizeProjectLabel,
  safeLocalizeTaskCategory,
  safeOwnString,
} from './task-display-utils'

describe('task-display-utils', () => {
  it('guards label and category lookups against inherited Object.prototype properties', () => {
    for (const key of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']) {
      expect(typeof safeLocalizeTaskCategory(key)).toBe('string')
      expect(typeof safeLocalizeProjectLabel(key)).toBe('string')
      const chip = humanizeTaskChip(key)
      expect(typeof chip.label).toBe('string')
      expect(chip.label.toLowerCase()).toBe(key.toLowerCase())
    }
    expect(safeOwnString({ HIGH: 'Cao' }, 'constructor')).toBeUndefined()
    expect(safeOwnString({ HIGH: 'Cao' }, 'HIGH')).toBe('Cao')
  })

  it('humanizes raw discipline enums and common English project tags cleanly', () => {
    expect(humanizeTaskChip('INTEGRATION')).toEqual({ label: 'Liên ngành', tone: 'integration' })
    expect(humanizeTaskChip('SE')).toEqual({ label: 'CNTT', tone: 'se' })
    expect(humanizeTaskChip('MKT')).toEqual({ label: 'Marketing', tone: 'mkt' })
    expect(safeLocalizeProjectLabel('pilot-data')).toBe('Dữ liệu thử nghiệm')
    expect(safeLocalizeProjectLabel('priority-review')).toBe('Ưu tiên rà soát')
    expect(safeLocalizeProjectLabel('g3-ready')).toBe('Sẵn sàng Chặng 3')
    expect(safeLocalizeProjectLabel('cold-submission')).toBe('Hồ sơ nộp cuối')
    expect(safeLocalizeProjectLabel('PROJECT')).toBe('Chung toàn nhóm')
  })

  it('formats sprint names and strips raw enum suffixes from taxonomy option labels', () => {
    expect(formatSprintDisplayName('Sprint 9: Hoàn thiện sản phẩm và G3')).toBe('Đợt 9: Hoàn thiện sản phẩm và Chặng 3')
    expect(formatSprintDisplayName('Sprint 1')).toBe('Đợt 1')
    expect(formatSprintDisplayName('Đợt 2 — Kiểm thử')).toBe('Đợt 2 — Kiểm thử')
    expect(cleanTaxonomyOptionLabel('Đang soạn thảo (DRAFTING)')).toBe('Đang soạn thảo')
    expect(cleanTaxonomyOptionLabel('Chờ đầu ra từ nhánh MKT (WAITING_FOR_MKT)')).toBe('Chờ đầu ra từ nhánh MKT')
    expect(cleanTaxonomyOptionLabel('Đã merge/deploy (MERGED_DEPLOYED)')).toBe('Đã hợp nhất và triển khai')
  })

  it('keeps persisted taskCode authoritative for non-code bracket prefixes like [FE] while extracting structured keys like [GB-M3-30] across all views', () => {
    expect(resolveTaskDisplayIdentity('[FE] Build login', 'TASK-42', 'sprint')).toEqual({
      code: 'TASK-42',
      title: '[FE] Build login',
    })
    expect(resolveTaskDisplayIdentity('[FE] Build login', 'TASK-42', 'board')).toEqual({
      code: 'TASK-42',
      title: '[FE] Build login',
    })
    expect(resolveTaskDisplayIdentity('[TASK-42] Build login', 'TASK-42', 'sprint')).toEqual({
      code: 'TASK-42',
      title: 'Build login',
    })
    expect(resolveTaskDisplayIdentity('[GB-M3-30] Nghiệm thu chiến dịch', 'TASK-68178', 'board')).toEqual({
      code: 'GB-M3-30',
      title: 'Nghiệm thu chiến dịch',
    })
    expect(resolveTaskDisplayIdentity('[GB-M3-30] Nghiệm thu chiến dịch', 'TASK-68178', 'sprint')).toEqual({
      code: 'GB-M3-30',
      title: 'Nghiệm thu chiến dịch',
    })
    expect(resolveTaskDisplayIdentity('Phân tích yêu cầu', null, 'board')).toEqual({
      code: null,
      title: 'Phân tích yêu cầu',
    })
  })
})
