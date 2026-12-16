import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConvertAnnotationToTaskModal } from './ConvertAnnotationToTaskModal'
import type { DocumentAnnotationDto } from '../../services/api/document-annotations.api'

const mocks = vi.hoisted(() => ({
  getProjectMilestones: vi.fn(),
  getProject: vi.fn(),
  getTeam: vi.fn(),
  listProjectLabels: vi.fn(),
  convertDocumentAnnotationToTask: vi.fn(),
}))

vi.mock('../../services/api/milestones.api', () => ({
  getProjectMilestones: mocks.getProjectMilestones,
}))
vi.mock('../../services/api/projects.api', () => ({
  getProject: mocks.getProject,
}))
vi.mock('../../services/api/teams.api', () => ({
  getTeam: mocks.getTeam,
}))
vi.mock('../../services/api/project-labels.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api/project-labels.api')>()
  return {
    ...actual,
    listProjectLabels: mocks.listProjectLabels,
  }
})
vi.mock('../../services/api/document-annotations.api', () => ({
  convertDocumentAnnotationToTask: mocks.convertDocumentAnnotationToTask,
}))

const sampleAnnotation: DocumentAnnotationDto = {
  id: 4,
  projectId: 120017,
  targetType: 'PROJECT_FILE',
  targetId: 90059,
  gateCode: null,
  fileVersion: 1,
  fileSha256: 'abc123',
  targetMajorId: null,
  authorUserId: 140060,
  authorName: 'GVHD Chính',
  authorRole: 'PRIMARY',
  pageNumber: 2,
  anchorType: 'TEXT_HIGHLIGHT',
  rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.05 }],
  quoteText: 'Đoạn cần sửa',
  severity: 'MUST_FIX',
  rubricCriterionId: null,
  commentBody: 'chỉnh lại đi em',
  visibility: 'PUBLISHED',
  status: 'OPEN',
  resolutionNote: null,
  resolvedBy: null,
  resolvedByName: null,
  resolvedAt: null,
  verifiedBy: null,
  verifiedByName: null,
  verifiedAt: null,
  linkedTaskId: null,
  publishedAt: '2026-12-16T07:00:00Z',
  createdAt: '2026-12-16T07:00:00Z',
  updatedAt: '2026-12-16T07:00:00Z',
  concurrencyToken: 'tok-1',
  replies: [],
}

describe('ConvertAnnotationToTaskModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', '') }),
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: vi.fn(function (this: HTMLDialogElement) { this.removeAttribute('open') }),
    })

    mocks.getProjectMilestones.mockResolvedValue([
      { id: 70029, projectId: 120017, title: 'Khởi động và đề xuất đề tài', status: 'PLANNED', startDate: '2026-09-25', dueDate: '2027-01-15' },
      { id: 70030, projectId: 120017, title: 'Phân tích và thiết kế', status: 'IN_PROGRESS', startDate: '2026-09-25', dueDate: '2027-01-22' },
    ])
    mocks.getProject.mockResolvedValue({
      id: 120017,
      teamId: 120024,
      academicScope: { projectMode: 'INTERDISCIPLINARY', requirements: [{ majorId: 20002 }, { majorId: 20003 }] },
      majors: [
        { id: 1, majorId: 20002, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' },
        { id: 2, majorId: 20003, majorCode: 'MKT', majorName: 'Marketing' },
      ],
    })
    mocks.getTeam.mockResolvedValue({
      id: 120024,
      members: [
        { userId: 140065, fullName: 'sinh viên test 1', majorId: 20002, isLeader: true },
        { userId: 140066, fullName: 'sinh viên test 2', majorId: 20003, isLeader: false },
      ],
    })
    mocks.listProjectLabels.mockResolvedValue([
      { id: 1, projectId: 120017, slug: 'bug', name: 'Bug', colorHex: '#DC2626', isSystem: true },
      { id: 2, projectId: 120017, slug: 'documentation', name: 'Documentation', colorHex: '#2563EB', isSystem: true },
    ])
    mocks.convertDocumentAnnotationToTask.mockResolvedValue({
      annotationId: 4,
      taskId: 888,
      taskCode: 'TASK-888',
      pinnedToWeeklyFocus: true,
      annotation: { ...sampleAnnotation, linkedTaskId: 888 },
    })
  })

  afterEach(cleanup)

  it('locks milestone when boundMilestoneId is provided and submits disciplines, assignees, and labels', async () => {
    const onConverted = vi.fn()
    render(
      <ConvertAnnotationToTaskModal
        projectId={120017}
        annotation={sampleAnnotation}
        currentUserId={140065}
        boundMilestoneId={70030}
        boundMilestoneTitle="Phân tích và thiết kế"
        onClose={vi.fn()}
        onConverted={onConverted}
      />,
    )

    expect(await screen.findByText(/Mốc đồ án \(tự khóa theo tài liệu\)/)).toBeTruthy()
    expect(screen.getByText('Phân tích và thiết kế')).toBeTruthy()
    // Milestone select must NOT exist when locked
    expect(screen.queryByRole('option', { name: /Khởi động và đề xuất đề tài/ })).toBeNull()

    // Select second teammate & Bug label
    fireEvent.click(await screen.findByLabelText(/sinh viên test 2/))
    fireEvent.click(await screen.findByLabelText(/Bug/))

    fireEvent.click(screen.getByRole('button', { name: 'Tạo Công việc' }))

    await waitFor(() => expect(mocks.convertDocumentAnnotationToTask).toHaveBeenCalledTimes(1))
    expect(mocks.convertDocumentAnnotationToTask).toHaveBeenCalledWith(
      120017,
      4,
      expect.objectContaining({
        milestoneId: 70030,
        priority: 'HIGH',
        assigneeUserIds: [140065, 140066],
        disciplines: [{ majorId: 20002, role: 'PRIMARY' }],
        labels: ['bug'],
        pinWeeklyFocus: true,
      }),
    )
    expect(onConverted).toHaveBeenCalledTimes(1)
  })

  it('allows selecting milestone for general report documents and rejects due dates outside milestone bounds', async () => {
    render(
      <ConvertAnnotationToTaskModal
        projectId={120017}
        annotation={sampleAnnotation}
        currentUserId={140065}
        boundMilestoneId={null}
        onClose={vi.fn()}
        onConverted={vi.fn()}
      />,
    )

    const dueInput = await screen.findByLabelText(/Hạn hoàn thành/)
    // Enter a date beyond milestone 70030 dueDate (2027-01-22)
    fireEvent.change(dueInput, { target: { value: '2027-05-01T23:59' } })
    fireEvent.submit(dueInput.closest('form')!)

    expect((await screen.findByRole('alert')).textContent).toContain('không được vượt quá ngày kết thúc mốc')
    expect(mocks.convertDocumentAnnotationToTask).not.toHaveBeenCalled()
  })
})
