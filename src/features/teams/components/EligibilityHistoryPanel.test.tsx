import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EligibilityHistoryPanel } from './EligibilityHistoryPanel'
const api = vi.hoisted(() => ({ getEligibilityCheck: vi.fn(), getEligibilityHistory: vi.fn(), checkEligibility: vi.fn(), lockEligibility: vi.fn() }))
vi.mock('../team-eligibility-api', () => api)
const check = { checkId: 1, result: 'PASS', freshness: 'FRESH', checkedAt: '2026-10-06T00:00:00Z', policyVersion: '1', issues: [] }
beforeEach(() => { api.getEligibilityCheck.mockResolvedValue(check); api.getEligibilityHistory.mockResolvedValue([check]); api.checkEligibility.mockResolvedValue(check) })
afterEach(() => { cleanup(); vi.clearAllMocks() })
async function open() { const details = screen.getByText('Lịch sử kiểm tra điều kiện nhóm').closest('details')!; details.open = true; fireEvent(details, new Event('toggle')); await screen.findByText('Lần gần nhất:', { exact: false }) }
it('loads checks on demand, hides manual student lock (TK-W1-11), and allows re-checking eligibility', async () => {
  const onChanged = vi.fn()
  render(<EligibilityHistoryPanel teamId={2} canCheck onChanged={onChanged} />)
  expect(api.getEligibilityCheck).not.toHaveBeenCalled()
  await open()
  expect(screen.queryByRole('button', { name: 'Chốt nhóm' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra điều kiện' }))
  await waitFor(() => expect(api.checkEligibility).toHaveBeenCalledWith(2))
  expect(onChanged).toHaveBeenCalled()
})
it('does not offer leader mutations to a member without permission', async () => {
  render(<EligibilityHistoryPanel teamId={2} canCheck={false} onChanged={vi.fn()} />)
  await open()
  expect(screen.queryByRole('button', { name: 'Kiểm tra điều kiện' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Chốt nhóm' })).toBeNull()
})
it('translates backend English eligibility issues to natural Vietnamese and resolves major names', async () => {
  const failed = {
    checkId: 2,
    result: 'FAIL',
    freshness: 'FRESH',
    checkedAt: '2026-11-29T09:18:00Z',
    validUntilAt: null,
    policyVersion: 'v-70014-2-5-1',
    issues: [
      { id: 1, ruleCode: 'MAJOR_MIN_MEMBERS', majorId: 20003, expectedValue: '1', actualValue: '0', message: 'Major quota minimum not reached for major 20003.', sortOrder: 1 },
      { id: 2, ruleCode: 'TOO_FEW_MEMBERS', message: 'The team has fewer members than the required minimum.', sortOrder: 2 },
      { id: 3, ruleCode: 'CERTIFICATE_EXPIRED', message: "Student Nguyễn Văn A's qualification certificate has expired.", sortOrder: 3 },
    ],
  }
  api.getEligibilityCheck.mockResolvedValue(failed)
  api.getEligibilityHistory.mockResolvedValue([failed])
  render(<EligibilityHistoryPanel teamId={2} canCheck={false} majorNames={{ 20003: '[TEST] Marketing' }} onChanged={vi.fn()} />)
  await open()
  expect(screen.getByText('Số thành viên của chuyên ngành [TEST] Marketing chưa đạt mức tối thiểu (hiện có 0/1 thành viên).')).toBeTruthy()
  expect(screen.getByText('Nhóm chưa đủ số lượng thành viên tối thiểu theo quy định.')).toBeTruthy()
  expect(screen.getByText('Chứng chỉ điều kiện tham gia đồ án của sinh viên Nguyễn Văn A đã hết hạn.')).toBeTruthy()
  expect(screen.queryByText(/Major quota|fewer members|has expired|20003/)).toBeNull()
})
it('falls back cleanly to Vietnamese major code label when majorNames omits an ID', async () => {
  const failed = {
    checkId: 3,
    result: 'FAIL',
    freshness: 'FRESH',
    checkedAt: '2026-11-29T09:18:00Z',
    validUntilAt: null,
    policyVersion: 'v1',
    issues: [
      { id: 1, ruleCode: 'MAJOR_MIN_MEMBERS', message: 'Major quota minimum not reached for major 20003.', sortOrder: 1 },
    ],
  }
  api.getEligibilityCheck.mockResolvedValue(failed)
  api.getEligibilityHistory.mockResolvedValue([failed])
  render(<EligibilityHistoryPanel teamId={2} canCheck={false} onChanged={vi.fn()} />)
  await open()
  expect(screen.getByText('Số thành viên của chuyên ngành mã 20003 chưa đạt mức tối thiểu.')).toBeTruthy()
})
