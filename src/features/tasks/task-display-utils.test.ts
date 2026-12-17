import { describe, expect, it } from 'vitest'
import {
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

  it('humanizes raw discipline enums cleanly', () => {
    expect(humanizeTaskChip('INTEGRATION')).toEqual({ label: 'Liên ngành', tone: 'integration' })
    expect(humanizeTaskChip('SE')).toEqual({ label: 'CNTT', tone: 'se' })
    expect(humanizeTaskChip('MKT')).toEqual({ label: 'Marketing', tone: 'mkt' })
  })

  it('keeps persisted taskCode authoritative for non-code bracket prefixes like [FE] while extracting structured keys like [GB-M3-30]', () => {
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
      code: 'TASK-68178',
      title: '[GB-M3-30] Nghiệm thu chiến dịch',
    })
    expect(resolveTaskDisplayIdentity('Phân tích yêu cầu', null, 'board')).toEqual({
      code: null,
      title: 'Phân tích yêu cầu',
    })
  })
})
