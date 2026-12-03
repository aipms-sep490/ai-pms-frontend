import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../../services/http/http-client'
import * as gatesApi from '../api/review-gates-api'
import { InlineEvidenceSplitViewer, type SplitViewTarget } from './InlineEvidenceSplitViewer'

vi.mock('../api/review-gates-api', () => ({
  getEvidenceSafePreview: vi.fn(),
  fetchEvidenceViaPreviewToken: vi.fn(),
  downloadReviewGateEvidence: vi.fn(),
}))

const baseTarget = (overrides: Partial<SplitViewTarget> = {}): SplitViewTarget => ({
  projectId: '12',
  gateCode: 'G2',
  requirementId: '44',
  requirementTitle: 'Mã nguồn & Tài liệu kiến trúc',
  filename: 'bundle.zip',
  version: 2,
  contentType: 'application/zip',
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(cleanup)

describe('InlineEvidenceSplitViewer (CL-08)', () => {
  it('routes .zip archives through getEvidenceSafePreview and renders ZIP_TREE entries with directory badge and truncation note', async () => {
    vi.mocked(gatesApi.getEvidenceSafePreview).mockResolvedValue({
      kind: 'ZIP_TREE',
      paragraphs: [],
      sheets: [],
      zipEntries: [
        { path: 'backend/', sizeBytes: 0, compressedBytes: 0, isDirectory: true },
        { path: 'backend/Program.cs', sizeBytes: 3072, compressedBytes: 1024, isDirectory: false },
      ],
      truncated: true,
    })

    render(<InlineEvidenceSplitViewer target={baseTarget()} onClose={vi.fn()} />)

    expect(await screen.findByText('backend/Program.cs')).toBeTruthy()
    expect(screen.getByText('Thư mục')).toBeTruthy()
    expect(screen.getByText('3 KB')).toBeTruthy()
    expect(screen.getByText(/Bản xem trước an toàn đã được rút gọn/)).toBeTruthy()
    expect(gatesApi.getEvidenceSafePreview).toHaveBeenCalledWith('12', 'G2', '44', 2, expect.any(AbortSignal))
    expect(gatesApi.fetchEvidenceViaPreviewToken).not.toHaveBeenCalled()
  })

  it('displays explicit Vietnamese row-truncation notice when an XLSX sheet exceeds 50 rows', async () => {
    const rows = Array.from({ length: 65 }, (_, idx) => [`Row ${idx + 1}`, `Val ${idx + 1}`])
    vi.mocked(gatesApi.getEvidenceSafePreview).mockResolvedValue({
      kind: 'XLSX_GRID',
      paragraphs: [],
      sheets: [{ name: 'TestCases', rows }],
      truncated: false,
    })

    render(
      <InlineEvidenceSplitViewer
        target={baseTarget({ filename: 'test-matrix.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })}
        onClose={vi.fn()}
      />,
    )

    expect(await screen.findByText('TestCases')).toBeTruthy()
    expect(screen.getByText('Đang hiển thị 50 / 65 dòng đầu tiên. Tải xuống để xem đầy đủ.')).toBeTruthy()
    expect(screen.queryByText('Row 51')).toBeNull()
  })

  it('shows error banner with Thử lại button and re-triggers preview loading when clicked', async () => {
    vi.mocked(gatesApi.getEvidenceSafePreview)
      .mockRejectedValueOnce(new HttpError('Temporary failure', 503))
      .mockResolvedValueOnce({
        kind: 'DOCX_TEXT',
        paragraphs: ['Nội dung đã nạp lại thành công'],
        sheets: [],
        truncated: false,
      })

    render(
      <InlineEvidenceSplitViewer
        target={baseTarget({ filename: 'architecture.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })}
        onClose={vi.fn()}
      />,
    )

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Hệ thống đang gặp sự cố tạm thời')
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))

    await waitFor(() => {
      expect(gatesApi.getEvidenceSafePreview).toHaveBeenCalledTimes(2)
    })
    expect(await screen.findByText('Nội dung đã nạp lại thành công')).toBeTruthy()
  })
})
