import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ReportPreviewPanel } from './ReportPreviewPanel'
import { downloadEvaluationEvidenceFile } from '../../../services/api/evaluations.api'

vi.mock('../../../services/api/evaluations.api', () => ({ downloadEvaluationEvidenceFile: vi.fn() }))
const office = vi.hoisted(() => ({
  getEvaluationEvidenceFileSafePreview: vi.fn(),
  previewOfficeFile: vi.fn(),
  previewOfficeAsPdf: vi.fn(),
}))
vi.mock('../../../services/api/office-preview.api', () => office)

afterEach(() => { cleanup(); vi.resetAllMocks() })

it('loads assignment-authorized DOCX via server safe-preview with 0 blob downloads or office-preview uploads (CL-08)', async () => {
  office.getEvaluationEvidenceFileSafePreview.mockResolvedValue({
    kind: 'DOCX_TEXT',
    paragraphs: ['Yêu cầu Gate 1'],
    sheets: [],
    truncated: false,
  })
  render(<ReportPreviewPanel assignmentId={41} files={[
    { id: 8, fileName: 'Bao-cao.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: 500 },
  ]} />)
  expect(await screen.findByText('Yêu cầu Gate 1')).toBeTruthy()
  expect(office.getEvaluationEvidenceFileSafePreview).toHaveBeenCalledWith(41, 8, expect.any(AbortSignal))
  expect(downloadEvaluationEvidenceFile).not.toHaveBeenCalled()
  expect(office.previewOfficeFile).not.toHaveBeenCalled()
})

it('renders ZIP archive tree via assignment-scoped safe-preview endpoint (CL-08)', async () => {
  office.getEvaluationEvidenceFileSafePreview.mockResolvedValue({
    kind: 'ZIP_TREE',
    paragraphs: [],
    sheets: [],
    zipEntries: [
      { path: 'docs/', sizeBytes: 0, compressedBytes: 0, isDirectory: true },
      { path: 'docs/report.md', sizeBytes: 2048, compressedBytes: 512, isDirectory: false },
    ],
    truncated: true,
  })
  render(<ReportPreviewPanel assignmentId={41} files={[
    { id: 12, fileName: 'source-code.zip', contentType: 'application/zip', sizeBytes: 8 * 1024 * 1024 },
  ]} />)
  expect(await screen.findByText('docs/report.md')).toBeTruthy()
  expect(screen.getByText('Thư mục')).toBeTruthy()
  expect(screen.getByText(/Chỉ hiển thị phần đầu tài liệu/)).toBeTruthy()
  expect(office.getEvaluationEvidenceFileSafePreview).toHaveBeenCalledWith(41, 12, expect.any(AbortSignal))
  expect(downloadEvaluationEvidenceFile).not.toHaveBeenCalled()
})

it('renders PDF files inline via assignment-scoped download endpoint', async () => {
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf')
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  try {
    vi.mocked(downloadEvaluationEvidenceFile).mockResolvedValue(new Blob(['%PDF-1.7'], { type: 'application/pdf' }))
    render(<ReportPreviewPanel assignmentId={41} files={[
      { id: 7, fileName: 'Bao-cao.pdf', contentType: 'application/pdf', sizeBytes: 500 },
    ]} />)
    const frame = await screen.findByTitle('Báo cáo Bao-cao.pdf')
    expect(frame.tagName).toBe('IFRAME')
    expect(frame.getAttribute('src')).toBe('blob:mock-pdf')
    expect(office.getEvaluationEvidenceFileSafePreview).not.toHaveBeenCalled()
  } finally {
    createUrl.mockRestore()
    revokeUrl.mockRestore()
  }
})

it('uses a native modal for fullscreen viewing and restores focus when cancelled', () => {
  office.getEvaluationEvidenceFileSafePreview.mockResolvedValue({
    kind: 'DOCX_TEXT',
    paragraphs: ['Report'],
    sheets: [],
    truncated: false,
  })
  render(<ReportPreviewPanel assignmentId={41} files={[
    { id: 8, fileName: 'Bao-cao.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: 500 },
  ]} />)
  const opener = screen.getByRole('button', { name: 'Phóng to' })
  opener.focus()
  fireEvent.click(opener)
  const dialog = screen.getByRole('dialog', { name: 'Xem tài liệu Bao-cao.docx toàn màn hình' })
  expect(dialog.tagName).toBe('DIALOG')
  expect(dialog.hasAttribute('open')).toBe(true)
  expect(document.body.style.overflow).toBe('hidden')
  fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.body.style.overflow).toBe('')
  expect(document.activeElement).toBe(opener)
})

it('keeps the fullscreen download failure visible inside the active dialog', async () => {
  office.getEvaluationEvidenceFileSafePreview.mockRejectedValue(new Error('Forbidden'))
  vi.mocked(downloadEvaluationEvidenceFile).mockRejectedValue(new Error('Forbidden'))
  render(<ReportPreviewPanel assignmentId={41} files={[
    { id: 8, fileName: 'Bao-cao.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: 500 },
  ]} />)
  const opener = screen.getByRole('button', { name: 'Phóng to' })
  expect(opener.getAttribute('aria-label')).toBe('Phóng to')
  fireEvent.click(opener)
  const dialog = screen.getByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Tải tệp' }))
  expect(await within(dialog).findByText(/Không thể tải tệp\. Quyền phân công/)).toBeTruthy()
  expect(downloadEvaluationEvidenceFile).toHaveBeenCalledWith(41, 8)
})

it('renders PPTX slide safe-preview and offers offline download when safe-preview fails', async () => {
  office.getEvaluationEvidenceFileSafePreview
    .mockResolvedValueOnce({ kind: 'PPTX_SLIDES', paragraphs: ['Slide 1: Kiến trúc hệ thống'], sheets: [], truncated: false })
    .mockRejectedValueOnce(new Error('parse failed'))

  const { rerender } = render(<ReportPreviewPanel assignmentId={41} files={[
    { id: 9, fileName: 'Thuyet-trinh.pptx', contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', sizeBytes: 1024 },
  ]} />)
  expect(await screen.findByText('Slide 1: Kiến trúc hệ thống')).toBeTruthy()

  rerender(<ReportPreviewPanel assignmentId={41} files={[
    { id: 10, fileName: 'Hong.pptx', contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', sizeBytes: 1024 },
  ]} />)
  expect(await screen.findByText('Chưa tải được bản xem trước trực tuyến.')).toBeTruthy()
  expect(screen.getByRole('button', { name: /Tải xuống để đọc ngoại tuyến/ })).toBeTruthy()
})
