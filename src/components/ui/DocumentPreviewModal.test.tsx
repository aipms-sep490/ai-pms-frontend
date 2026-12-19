import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DocumentPreviewModal, getFileCategory } from './DocumentPreviewModal'

const office = vi.hoisted(() => ({
  OFFICE_PDF_PREVIEW_EXTENSIONS: /\.(docx?|xlsx?|pptx?|odt|ods|odp)$/i,
  previewOfficeFile: vi.fn(),
  previewOfficeAsPdf: vi.fn(),
}))
const annotationsApi = vi.hoisted(() => ({
  fetchFileStreamPdf: vi.fn(),
  listDocumentAnnotations: vi.fn().mockResolvedValue({
    draftCount: 0, openCount: 0, resolvedCount: 0, verifiedCount: 0, reopenedCount: 0, items: [],
  }),
  getDocumentRevisionChecklist: vi.fn().mockResolvedValue(null),
}))
vi.mock('../../services/api/office-preview.api', () => office)
vi.mock('../../services/api/document-annotations.api', () => annotationsApi)

describe('getFileCategory', () => {
  it('identifies PDF, images, code, and office documents', () => {
    expect(getFileCategory('report.pdf', 'application/pdf')).toBe('pdf')
    expect(getFileCategory('diagram.PNG', 'image/png')).toBe('image')
    expect(getFileCategory('schema.sql', 'text/plain')).toBe('code')
    expect(getFileCategory('document.docx', 'application/vnd.openxmlformats')).toBe('office')
    expect(getFileCategory('bundle.zip')).toBe('archive')
    expect(getFileCategory('binary.dat')).toBe('other')
  })
})

describe('DocumentPreviewModal', () => {
  beforeEach(() => {
    office.previewOfficeFile.mockReset()
    office.previewOfficeAsPdf.mockReset()
    office.previewOfficeAsPdf.mockRejectedValue(new Error('pdf preview disabled'))
    annotationsApi.fetchFileStreamPdf.mockReset()
    annotationsApi.listDocumentAnnotations.mockClear()
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn(),
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: vi.fn(function (this: HTMLDialogElement) {
        this.setAttribute('open', '')
      }),
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: vi.fn(function (this: HTMLDialogElement) {
        this.removeAttribute('open')
      }),
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders loading state and displays PDF preview on resolution', async () => {
    const loadBlob = vi.fn().mockResolvedValue(new Blob(['pdf content'], { type: 'application/pdf' }))
    const onClose = vi.fn()

    render(
      <DocumentPreviewModal
        open={true}
        onClose={onClose}
        fileName="srs_document.pdf"
        fileSize={1048576}
        contentType="application/pdf"
        loadBlob={loadBlob}
      />
    )

    expect(screen.getAllByText('srs_document.pdf').length).toBeGreaterThan(0)
    expect(screen.getByText('Tài liệu PDF')).toBeTruthy()
    expect(screen.getByText('1.0 MB')).toBeTruthy()

    await waitFor(() => {
      expect(screen.getByTitle('Bản xem trước srs_document.pdf')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Đóng bản xem trước' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('does not fetch a large preview and still offers the authorized original download', async () => {
    const loadBlob = vi.fn()
    const download = vi.fn()
    render(<DocumentPreviewModal open onClose={vi.fn()} fileName="large.pdf" fileSize={500 * 1024 * 1024} loadBlob={loadBlob} onDownload={download} />)
    expect(await screen.findByText(/Tệp lớn hơn 20 MiB/)).toBeTruthy()
    expect(loadBlob).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Tải về' }))
    expect(download).toHaveBeenCalledTimes(1)
  })

  it.each([['archive.rar', 1024], ['huge.zip', 21 * 1024 * 1024], ['report.docx', 21 * 1024 * 1024]])('does not prefetch unsupported or oversized %s previews', async (fileName, fileSize) => {
    const loadBlob = vi.fn().mockResolvedValue(new Blob(['content']))
    render(<DocumentPreviewModal open onClose={vi.fn()} fileName={String(fileName)} fileSize={Number(fileSize)} loadBlob={loadBlob} />)
    await screen.findByRole('alert')
    expect(loadBlob).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Tải về' }))
    await waitFor(() => expect(loadBlob).toHaveBeenCalledTimes(1))
  })

  it('previews bounded .zip archives as a safe read-only file tree (E2E-72)', async () => {
    office.previewOfficeFile.mockResolvedValueOnce({
      kind: 'ZIP_TREE',
      paragraphs: [],
      sheets: [],
      zipEntries: [{ path: 'docs/README.md', sizeBytes: 512, compressedBytes: 256, isDirectory: false }],
      truncated: false,
    })
    const loadBlob = vi.fn().mockResolvedValue(new Blob(['zip bytes'], { type: 'application/zip' }))
    render(<DocumentPreviewModal open fileId={44} onClose={vi.fn()} fileName="source.zip" fileSize={2048} loadBlob={loadBlob} />)
    expect(await screen.findByText('docs/README.md')).toBeTruthy()
    expect(office.previewOfficeFile).toHaveBeenCalledWith(expect.any(Blob), 'source.zip', expect.any(AbortSignal))
  })

  it('renders fallback card and triggers download for office files', async () => {
    office.previewOfficeFile.mockRejectedValue(new Error('preview unavailable'))
    const loadBlob = vi.fn().mockResolvedValue(new Blob(['word content'], { type: 'application/msword' }))
    const onDownload = vi.fn()

    render(
      <DocumentPreviewModal
        open={true}
        onClose={vi.fn()}
        fileName="thesis.docx"
        fileSize={20480}
        contentType="application/vnd.openxmlformats"
        loadBlob={loadBlob}
        onDownload={onDownload}
      />
    )

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'thesis.docx' })).toBeTruthy()
    })

    const downloadButtons = screen.getAllByRole('button', { name: /Tải/ })
    expect(downloadButtons.length).toBeGreaterThan(0)

    fireEvent.click(downloadButtons[0])
    expect(onDownload).toHaveBeenCalled()
  })

  it('shows extracted DOCX text safely and a bounded XLSX grid', async () => {
    office.previewOfficeFile.mockResolvedValueOnce({ kind: 'DOCX_TEXT', paragraphs: ['Đề cương <script>alert(1)</script>'], sheets: [], truncated: false })
      .mockResolvedValueOnce({ kind: 'XLSX_GRID', paragraphs: [], sheets: [{ name: 'Tiêu chí', rows: [['Gate 1', '50']] }], truncated: true })
    const loadBlob = vi.fn().mockResolvedValue(new Blob(['office content']))
    const { rerender } = render(<DocumentPreviewModal open fileId={1} onClose={vi.fn()} fileName="template.docx" loadBlob={loadBlob} />)
    expect(await screen.findByText('Đề cương <script>alert(1)</script>')).toBeTruthy()
    expect(document.querySelector('script')).toBeNull()
    rerender(<DocumentPreviewModal open fileId={2} onClose={vi.fn()} fileName="criteria.xlsx" loadBlob={loadBlob} />)
    expect(await screen.findByRole('table', { name: 'Bảng tính Tiêu chí' })).toBeTruthy()
    expect(screen.getByText('Gate 1')).toBeTruthy()
    expect(screen.getByText(/chỉ hiển thị phần đầu/)).toBeTruthy()
  })

  it('renders Office documents as faithful PDF preview when PDF conversion succeeds', async () => {
    const pdfBlob = new Blob(['%PDF-1.7'], { type: 'application/pdf' })
    office.previewOfficeAsPdf.mockResolvedValueOnce(pdfBlob)
    const loadBlob = vi.fn().mockResolvedValue(new Blob(['docx bytes']))
    render(<DocumentPreviewModal open fileId={9} onClose={vi.fn()} fileName="MỞ BÀI.docx" fileSize={17000} loadBlob={loadBlob} />)
    const iframe = await screen.findByTitle('Bản xem trước MỞ BÀI.docx')
    expect(iframe.tagName).toBe('IFRAME')
    expect(office.previewOfficeAsPdf).toHaveBeenCalledWith(expect.any(Blob), 'MỞ BÀI.docx', expect.any(AbortSignal))
    expect(office.previewOfficeFile).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Mở trong tab mới' })).toBeTruthy()
  })

  it('shows a recoverable error when an authorized download fails', async () => {
    render(<DocumentPreviewModal open onClose={vi.fn()} fileName="report.pdf"
      loadBlob={vi.fn().mockResolvedValue(new Blob(['%PDF']))}
      onDownload={vi.fn().mockRejectedValue(new Error('network'))} />)
    await screen.findByRole('button', { name: 'Mở trong tab mới' })
    fireEvent.click(screen.getByRole('button', { name: 'Tải về' }))
    expect(await screen.findByText(/Không thể tải tệp về máy/)).toBeTruthy()
  })

  it('revokes previous objectUrl and refetches when fileId changes with same fileName (fixes F-DOC-01)', async () => {
    const blob1 = new Blob(['version 1 content'], { type: 'application/pdf' })
    const blob2 = new Blob(['version 2 content'], { type: 'application/pdf' })
    const loadBlob1 = vi.fn().mockResolvedValue(blob1)
    const loadBlob2 = vi.fn().mockResolvedValue(blob2)

    const { rerender } = render(
      <DocumentPreviewModal
        fileId={101}
        open={true}
        onClose={vi.fn()}
        fileName="report.pdf"
        contentType="application/pdf"
        loadBlob={loadBlob1}
      />
    )

    await waitFor(() => {
      expect(loadBlob1).toHaveBeenCalled()
    })
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob1)

    // Now switch to another file with identical name and content type but different fileId
    rerender(
      <DocumentPreviewModal
        fileId={102}
        open={true}
        onClose={vi.fn()}
        fileName="report.pdf"
        contentType="application/pdf"
        loadBlob={loadBlob2}
      />
    )

    await waitFor(() => {
      expect(loadBlob2).toHaveBeenCalled()
    })
    expect(URL.revokeObjectURL).toHaveBeenCalled()
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob2)
  })

  it('uses loadSafePreview for Office documents with 0 calls to loadBlob or POST /files/office-preview (CL-08)', async () => {
    const loadBlob = vi.fn()
    const loadSafePreview = vi.fn().mockResolvedValue({
      kind: 'DOCX_TEXT',
      paragraphs: ['Nội dung Safe Preview từ server'],
      sheets: [],
      truncated: false,
    })

    render(
      <DocumentPreviewModal
        open
        fileId={301}
        onClose={vi.fn()}
        fileName="srs-final.docx"
        fileSize={2 * 1024 * 1024}
        loadBlob={loadBlob}
        loadSafePreview={loadSafePreview}
      />,
    )

    expect(await screen.findByText('Nội dung Safe Preview từ server')).toBeTruthy()
    expect(loadSafePreview).toHaveBeenCalledWith(expect.any(AbortSignal))
    expect(loadBlob).not.toHaveBeenCalled()
    expect(office.previewOfficeFile).not.toHaveBeenCalled()
    expect(office.previewOfficeAsPdf).not.toHaveBeenCalled()
  })

  it('uses loadSafePreview for an 8 MiB .zip archive up to 20 MiB with 0 calls to POST /files/office-preview (CL-08)', async () => {
    const loadBlob = vi.fn()
    const loadSafePreview = vi.fn().mockResolvedValue({
      kind: 'ZIP_TREE',
      paragraphs: [],
      sheets: [],
      zipEntries: [
        { path: 'src/', sizeBytes: 0, compressedBytes: 0, isDirectory: true },
        { path: 'src/index.ts', sizeBytes: 4096, compressedBytes: 1200, isDirectory: false },
      ],
      truncated: false,
    })

    render(
      <DocumentPreviewModal
        open
        fileId={302}
        onClose={vi.fn()}
        fileName="release-bundle.zip"
        fileSize={8 * 1024 * 1024}
        contentType="application/zip"
        loadBlob={loadBlob}
        loadSafePreview={loadSafePreview}
      />,
    )

    expect(await screen.findByText('src/index.ts')).toBeTruthy()
    expect(loadSafePreview).toHaveBeenCalledWith(expect.any(AbortSignal))
    expect(loadBlob).not.toHaveBeenCalled()
    expect(office.previewOfficeFile).not.toHaveBeenCalled()
  })

  it('surfaces a clean error when loadSafePreview fails without falling back to POST /files/office-preview (CL-08 negative)', async () => {
    const loadBlob = vi.fn()
    const loadSafePreview = vi.fn().mockRejectedValue(new Error('Quarantined'))

    render(
      <DocumentPreviewModal
        open
        fileId={303}
        onClose={vi.fn()}
        fileName="suspicious.zip"
        fileSize={1024 * 1024}
        loadBlob={loadBlob}
        loadSafePreview={loadSafePreview}
      />,
    )

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(loadBlob).not.toHaveBeenCalled()
    expect(office.previewOfficeFile).not.toHaveBeenCalled()
  })

  it('captures and restores prior document.body.style.overflow on close instead of clobbering to empty string (CL-19)', async () => {
    document.body.style.overflow = 'auto'
    const loadBlob = vi.fn().mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' }))
    const { rerender, unmount } = render(
      <DocumentPreviewModal
        open
        fileId={404}
        onClose={vi.fn()}
        fileName="overflow-check.pdf"
        contentType="application/pdf"
        loadBlob={loadBlob}
      />,
    )

    expect(document.body.style.overflow).toBe('hidden')

    rerender(
      <DocumentPreviewModal
        open={false}
        fileId={404}
        onClose={vi.fn()}
        fileName="overflow-check.pdf"
        contentType="application/pdf"
        loadBlob={loadBlob}
      />,
    )
    expect(document.body.style.overflow).toBe('auto')
    unmount()
    document.body.style.overflow = ''
  })

  it('auto-streams Office documents as faithful PDF in the V5.3 viewer when annotationContext is supplied', async () => {
    const loadBlob = vi.fn()
    const loadSafePreview = vi.fn()
    annotationsApi.fetchFileStreamPdf.mockResolvedValueOnce(new Blob(['%PDF-1.7'], { type: 'application/pdf' }))

    render(
      <MemoryRouter>
        <DocumentPreviewModal
          open
          fileId={501}
          onClose={vi.fn()}
          fileName="spec-v53.docx"
          fileSize={102400}
          loadBlob={loadBlob}
          loadSafePreview={loadSafePreview}
          annotationContext={{
            projectId: 120017,
            targetType: 'PROJECT_FILE',
            targetId: 501,
            fileVersion: 1,
          }}
        />
      </MemoryRouter>,
    )

    expect(await screen.findByLabelText('Nội dung tài liệu spec-v53.docx')).toBeTruthy()
    expect(annotationsApi.fetchFileStreamPdf).toHaveBeenCalledWith(501, expect.any(AbortSignal))
    expect(loadSafePreview).not.toHaveBeenCalled()
    expect(screen.queryByText(/Nội dung xem nhanh chỉ đọc/)).toBeNull()
  })

  it('falls back seamlessly to loadSafePreview when Office PDF streaming fails', async () => {
    const loadBlob = vi.fn()
    const loadStreamPdf = vi.fn().mockRejectedValueOnce(new Error('Gotenberg unavailable'))
    const loadSafePreview = vi.fn().mockResolvedValueOnce({
      kind: 'DOCX_TEXT',
      paragraphs: ['Nội dung dự phòng khi Gotenberg tạm bận'],
      sheets: [],
      truncated: false,
    })

    render(
      <DocumentPreviewModal
        open
        fileId={502}
        onClose={vi.fn()}
        fileName="fallback-doc.docx"
        fileSize={51200}
        loadBlob={loadBlob}
        loadStreamPdf={loadStreamPdf}
        loadSafePreview={loadSafePreview}
      />,
    )

    expect(await screen.findByText('Nội dung dự phòng khi Gotenberg tạm bận')).toBeTruthy()
    expect(loadStreamPdf).toHaveBeenCalledTimes(1)
    expect(loadSafePreview).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Mở PDF & Tô đen/ })).toBeTruthy()
  })
})
