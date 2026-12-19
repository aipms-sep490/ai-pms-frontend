import { describe, expect, it } from 'vitest'
import { displayLabel } from '../components/ui/display-label'
import { finalSubmissionStatusLabel, V5_LABELS, v5Label } from './v5-terminology'

describe('v5-terminology (T06 LOCKED mapping)', () => {
  it('maps generic/Gantt/Review Gate LOCKED to "Chưa mở" and never "Đã xác nhận"', () => {
    expect(V5_LABELS.LOCKED).toBe('Chưa mở')
    expect(v5Label('LOCKED')).toBe('Chưa mở')
    expect(displayLabel('LOCKED')).toBe('Chưa mở')
    expect(displayLabel('LOCKED')).not.toBe('Đã xác nhận')
  })

  it('preserves dedicated "Đã xác nhận bản cuối" label for Final Submission LOCKED status', () => {
    expect(finalSubmissionStatusLabel('LOCKED')).toBe('Đã xác nhận bản cuối')
    expect(finalSubmissionStatusLabel('PENDING_SUPERVISOR_LOCK')).toBe('Chờ GVHD chính xác nhận')
    expect(finalSubmissionStatusLabel('OPEN')).toBe('Đang soạn thảo')
    expect(finalSubmissionStatusLabel(null)).toBe('Chưa có')
  })
})
