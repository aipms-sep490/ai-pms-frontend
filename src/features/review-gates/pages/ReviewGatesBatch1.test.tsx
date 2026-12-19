import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { ReviewGateGovernancePage } from './ReviewGateGovernancePage'
import { toTemplateRequest } from '../api/review-gates-contract'
import { StudentReviewTimeline } from '../components/StudentReviewTimeline'
import type { ReviewGateTemplate, StudentReviewTimelineDto } from '../types/review-gates.types'

const api = vi.hoisted(() => ({ getReviewGateTemplates: vi.fn(), getProjectReviewMatrix: vi.fn(), getDefenseReadiness: vi.fn(), saveReviewGateTemplate: vi.fn(), publishReviewGateTemplate: vi.fn(), updateGateDecision: vi.fn(), updateHybridScopeDecision: vi.fn() }))
vi.mock('../api/review-gates-api', () => api)
const template: ReviewGateTemplate = { id: '1', code: 'T', name: 'Mẫu kiểm thử trọng số', mode: 'SINGLE_MAJOR', major: '', gatesCount: 2, status: 'DRAFT', version: '1', concurrencyToken: 'v1', gates: [20, 80].map((weight, i) => ({ id: String(i), code: `R${i + 1}`, title: `Cổng ${i + 1}`, objective: '', required: true, blockNextGate: false, start: null, end: null, reviewerPolicy: 'Assigned Reviewer', reviewScope: 'COMMON', requirements: [], weight })) }
const timeline: StudentReviewTimelineDto = { projectId: '1', projectCode: 'P1', projectName: 'Đồ án kiểm thử', projectMode: 'INTERDISCIPLINARY', major: '', effectivePolicyVersion: '1', currentGateCode: 'R2', academicProgress: 20, taskProgress: 75, isDefenseReady: false, gates: template.gates.map((g, i) => ({ gateInstanceId: g.id, code: g.code, title: g.title, objective: '', status: i === 0 ? 'PASSED' : 'IN_REVIEW', reviewEligibility: 'READY', isRequired: true, windowStart: null, windowEnd: null, blockingReasons: [], requirements: [], weight: g.weight })), capabilities: { canSubmitPackage: true, canSubmitRevision: true, blockingReasons: [] } }
beforeEach(() => { vi.resetAllMocks(); api.getReviewGateTemplates.mockResolvedValue(structuredClone([template])); api.getProjectReviewMatrix.mockResolvedValue([]); api.saveReviewGateTemplate.mockResolvedValue(template) })
afterEach(cleanup)
async function builder() {
  render(<MemoryRouter><ReviewGateGovernancePage /></MemoryRouter>)
  await screen.findByText(template.name)
  fireEvent.click(screen.getByRole('button', { name: 'Thiết kế Chặng đánh giá' }))
  return screen.getByLabelText('Tên đợt thẩm định *') as HTMLInputElement
}

describe('batch 1 template form (V5.2 weight-free)', () => {
  it('removes V4 weight % inputs, strips legacy weights on adding a Chặng, and serializes cleanly via toTemplateRequest', async () => {
    const titleInput = await builder()
    expect(screen.queryByLabelText(/Trọng số học vụ/i)).toBeNull()
    expect(screen.queryByRole('spinbutton')).toBeNull()
    fireEvent.change(titleInput, { target: { value: 'Tên dài đang nhập' } })
    // Adding a Chặng to a legacy 20/80 weighted draft must strip legacy weights so serialization succeeds
    fireEvent.click(screen.getByRole('button', { name: '＋ Thêm Chặng' }))
    expect((screen.getByRole('button', { name: 'Lưu bản nháp' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }))
    expect(api.saveReviewGateTemplate).toHaveBeenCalledTimes(1)
    const savedArg = api.saveReviewGateTemplate.mock.calls[0][0] as ReviewGateTemplate
    const serialized = toTemplateRequest(savedArg)
    expect(serialized.gates).toHaveLength(3)
    expect(serialized.gates.every(g => g.weight === null)).toBe(true)
  })
  it.each([422, 409])('keeps draft values and a useful form error after server %s', async status => {
    api.saveReviewGateTemplate.mockRejectedValue(new HttpError('Technical message', status))
    const titleInput = await builder()
    fireEvent.change(titleInput, { target: { value: 'Giữ nội dung' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }))
    await screen.findAllByText(status === 422 ? /điều kiện nghiệp vụ/ : /nhân bản thành phiên bản nháp mới/)
    expect(titleInput.value).toBe('Giữ nội dung')
  })
  it('makes a published template read-only and offers cloning', async () => {
    api.getReviewGateTemplates.mockResolvedValue([{ ...template, status: 'PUBLISHED' }])
    const titleInput = await builder()
    expect(titleInput.matches(':disabled')).toBe(true)
    expect((screen.getByRole('button', { name: '＋ Thêm Chặng' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Nhân bản bản nháp mới' })).toBeTruthy()
  })
  it('announces loading and empty templates without fabricating defaults', async () => {
    api.getReviewGateTemplates.mockResolvedValue([])
    render(<MemoryRouter><ReviewGateGovernancePage /></MemoryRouter>)
    expect(screen.getByText('Đang tải dữ liệu tiến trình học vụ…')).toBeTruthy()
    await screen.findByText('Chưa cấu hình')
    expect(screen.queryByRole('spinbutton')).toBeNull()
  })
})

describe('server-authoritative timeline progress (V3 compact stage UI)', () => {
  const renderTimeline = (over: Partial<StudentReviewTimelineDto> = {}, isLeader = true) => render(<StudentReviewTimeline timeline={{ ...timeline, ...over }} isLeader={isLeader} onSubmitRevision={vi.fn()} onSubmitForReview={vi.fn()} />)
  it('shows accurate passed gates count and task progress in the compact stage strip without V4 weight labels', () => {
    const { container } = renderTimeline()
    expect(container.textContent).toContain('(1/2)')
    expect(container.textContent).toContain('75%')
    expect(screen.queryByText(/Trọng số:/)).toBeNull()
  })
  it('never exposes raw backend academicProgressSource enum codes', () => {
    const { container } = renderTimeline({ academicProgress: null, academicProgressSource: 'NEW_BACKEND_SOURCE' })
    expect(container.textContent).not.toContain('NEW_BACKEND_SOURCE')
  })
  it('uses server submit capabilities independently of advisory readiness', () => {
    renderTimeline({ gates: timeline.gates.map(g => ({ ...g, status: 'PLANNED' })), isDefenseReady: false })
    expect((screen.getByRole('button', { name: 'Gửi hồ sơ thẩm định' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
