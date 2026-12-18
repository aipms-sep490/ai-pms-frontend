import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { RecentProjectFilesStrip } from './RecentProjectFilesStrip'

const mockFilesApi = vi.hoisted(() => ({
  getProjectFiles: vi.fn(),
  downloadProjectFile: vi.fn(),
  saveProjectFile: vi.fn(),
  fetchFileViaPreviewToken: vi.fn(),
  getFileSafePreview: vi.fn(),
}))

vi.mock('../../files/project-files-api', () => mockFilesApi)
vi.mock('../../../components/ui/DocumentPreviewModal', () => ({
  getFileCategory: () => 'pdf',
  DocumentPreviewModal: ({ open, fileName, onClose }: { open: boolean; fileName: string; onClose: () => void }) =>
    open ? (
      <div role="dialog" aria-label={`Xem trước ${fileName}`}>
        <span>Preview: {fileName}</span>
        <button type="button" onClick={onClose}>Đóng</button>
      </div>
    ) : null,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('RecentProjectFilesStrip', () => {
  it('renders 3 Craft-style file tiles with icon preview and streamed saveProjectFile download', async () => {
    const samplePdf = {
      id: 1,
      parentType: 'REPORT',
      parentId: 1,
      fileName: 'GreenBite_SRS_Final_v3.pdf',
      contentType: 'application/pdf',
      sizeBytes: 2_516_582,
      uploadedBy: 1,
      createdAt: '2026-12-16T00:00:00Z',
      scanStatus: 'READY',
    }
    mockFilesApi.getProjectFiles.mockResolvedValue({
      page: 1,
      pageSize: 3,
      totalCount: 3,
      totalPages: 1,
      items: [
        samplePdf,
        { id: 2, parentType: 'TASK', parentId: 2, fileName: 'Marketing_Growth_Pilot.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: 1_153_433, uploadedBy: 2, createdAt: '2026-12-16T00:00:00Z', scanStatus: 'SCANNING' },
        { id: 3, parentType: 'REPORT', parentId: 3, fileName: 'GreenBite_Final_Bundle.zip', contentType: 'application/zip', sizeBytes: 19_503_513, uploadedBy: 1, createdAt: '2026-12-16T00:00:00Z', scanStatus: 'QUARANTINED' },
      ],
    })
    mockFilesApi.saveProjectFile.mockResolvedValue(undefined)

    render(
      <MemoryRouter>
        <RecentProjectFilesStrip projectId={10} />
      </MemoryRouter>,
    )

    expect(mockFilesApi.getProjectFiles).toHaveBeenCalledWith(10, { page: 1, pageSize: 3 }, expect.any(AbortSignal))
    expect(await screen.findByText('GreenBite_SRS_Final_v3.pdf')).toBeTruthy()
    expect(screen.getByText('Marketing_Growth_Pilot.docx')).toBeTruthy()
    expect(screen.getByText('GreenBite_Final_Bundle.zip')).toBeTruthy()

    // Honest scan status labels (no fake approval claims, no raw enums)
    expect(screen.getByText('Hợp lệ')).toBeTruthy()
    expect(screen.getByText('Đang kiểm tra')).toBeTruthy()
    expect(screen.getByText('Cảnh báo bảo mật')).toBeTruthy()
    expect(screen.queryByText(/QUARANTINED/)).toBeNull()

    // Quarantined file disables preview and download
    expect(screen.getByRole('button', { name: 'Xem trước GreenBite_Final_Bundle.zip' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Tải xuống GreenBite_Final_Bundle.zip' }).hasAttribute('disabled')).toBe(true)

    // Preview button opens DocumentPreviewModal
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước GreenBite_SRS_Final_v3.pdf' }))
    expect(screen.getByRole('dialog', { name: 'Xem trước GreenBite_SRS_Final_v3.pdf' })).toBeTruthy()

    // Download button reuses streamed saveProjectFile helper
    fireEvent.click(screen.getByRole('button', { name: 'Tải xuống GreenBite_SRS_Final_v3.pdf' }))
    expect(mockFilesApi.saveProjectFile).toHaveBeenCalledWith(samplePdf)
  })

  it('distinguishes fetch failure + retry and 403 denied from genuine empty file list', async () => {
    mockFilesApi.getProjectFiles
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ items: [], page: 1, pageSize: 3, totalCount: 0, totalPages: 0 })

    render(
      <MemoryRouter>
        <RecentProjectFilesStrip projectId={10} />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Không thể tải danh sách tệp mới cập nhật.')).toBeTruthy()
    expect(screen.queryByText('Chưa có tệp nào được cập nhật trong đồ án.')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại tệp mới cập nhật' }))

    expect(await screen.findByText('Chưa có tệp nào được cập nhật trong đồ án.')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Mở kho tệp/ }).getAttribute('href')).toBe('/project/files')
  })

  it('shows permission denied notice on 403', async () => {
    mockFilesApi.getProjectFiles.mockRejectedValue(new HttpError('Forbidden', 403))

    render(
      <MemoryRouter>
        <RecentProjectFilesStrip projectId={10} />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Bạn không có quyền truy cập danh sách tệp của đồ án.')).toBeTruthy()
  })

  it('renders stacked tactile rows inside a card when layout="stacked"', async () => {
    mockFilesApi.getProjectFiles.mockResolvedValue({
      page: 1,
      pageSize: 3,
      totalCount: 1,
      totalPages: 1,
      items: [
        {
          id: 10,
          parentType: 'REPORT',
          parentId: 1,
          fileName: 'BaoCao_Tuan12.pdf',
          contentType: 'application/pdf',
          sizeBytes: 512_000,
          uploadedBy: 1,
          createdAt: '2026-12-16T00:00:00Z',
          scanStatus: 'READY',
        },
      ],
    })

    const { container } = render(
      <MemoryRouter>
        <RecentProjectFilesStrip projectId={10} layout="stacked" />
      </MemoryRouter>,
    )

    expect(await screen.findByText('BaoCao_Tuan12.pdf')).toBeTruthy()
    expect(container.querySelector('.sh-files-card')).not.toBeNull()
    expect(container.querySelector('.sh-files-stack')).not.toBeNull()
    expect(container.querySelector('.sh-file-row')).not.toBeNull()
  })

  it('renders nothing and avoids network fetches when projectId is 0', () => {
    const { container } = render(
      <MemoryRouter>
        <RecentProjectFilesStrip projectId={0} />
      </MemoryRouter>,
    )
    expect(container.firstChild).toBeNull()
    expect(mockFilesApi.getProjectFiles).not.toHaveBeenCalled()
  })
})
