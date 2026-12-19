import { useEffect, useRef, useState } from 'react'
import { InstantTooltip } from './InstantTooltip'
import { AnnotatableDocumentViewer, type DocumentAnnotationContext } from '../document-annotation/AnnotatableDocumentViewer'
import { fetchFileStreamPdf } from '../../services/api/document-annotations.api'
import { OFFICE_PDF_PREVIEW_EXTENSIONS, previewOfficeAsPdf, previewOfficeFile, type OfficePreview } from '../../services/api/office-preview.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import './document-preview-modal.css'

export interface EmbeddedDocumentViewerProps {
  fileId?: string | number
  fileName: string
  fileSize?: number
  contentType?: string
  /** Optional secondary heading above fileName (e.g. deliverable or requirement title). */
  heading?: string
  /** Optional concise metadata line next to fileName (e.g. version label). */
  subtitle?: string
  loadBlob: (signal?: AbortSignal) => Promise<Blob>
  loadSafePreview?: (signal?: AbortSignal) => Promise<OfficePreview>
  loadStreamPdf?: (signal?: AbortSignal) => Promise<Blob>
  onDownload?: () => Promise<void> | void
  annotationContext?: DocumentAnnotationContext
  preferPdfJsViewer?: boolean
  /** Visual chrome: 'modal' fills a dialog, 'pane' renders a bordered split-pane card. */
  variant?: 'modal' | 'pane'
  onClose?: () => void
  closeLabel?: string
  downloadLabel?: string
  titleId?: string
  ariaLabel?: string
  className?: string
  maxSheetRows?: number
}

export type PreviewCategory = 'pdf' | 'image' | 'code' | 'office' | 'archive' | 'other'

export function getFileCategory(fileName: string, contentType?: string): PreviewCategory {
  const mime = contentType?.toLowerCase() ?? ''
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() ?? '' : ''

  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext)) return 'image'
  if (
    mime.startsWith('text/') ||
    ['txt', 'md', 'json', 'csv', 'ts', 'tsx', 'js', 'jsx', 'html', 'css', 'sql', 'xml', 'yaml', 'yml', 'env', 'log'].includes(ext)
  ) return 'code'
  if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp'].includes(ext) || mime.includes('word') || mime.includes('excel') || mime.includes('officedocument')) return 'office'
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext) || mime.includes('zip') || mime.includes('compressed')) return 'archive'
  return 'other'
}

function categoryLabel(cat: PreviewCategory): string {
  switch (cat) {
    case 'pdf': return 'Tài liệu PDF'
    case 'image': return 'Hình ảnh'
    case 'code': return 'Mã nguồn / Văn bản'
    case 'office': return 'Tài liệu Office'
    case 'archive': return 'Tệp nén'
    default: return 'Tệp đính kèm'
  }
}

function formatBytes(bytes?: number): string {
  if (bytes == null || Number.isNaN(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function EmbeddedDocumentViewer({
  fileId,
  fileName,
  fileSize,
  contentType,
  heading,
  subtitle,
  loadBlob,
  loadSafePreview,
  loadStreamPdf,
  onDownload,
  annotationContext,
  preferPdfJsViewer = false,
  variant = 'pane',
  onClose,
  closeLabel,
  downloadLabel,
  titleId,
  ariaLabel,
  className = '',
  maxSheetRows,
}: EmbeddedDocumentViewerProps) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [officePdfBlob, setOfficePdfBlob] = useState<Blob | null>(null)
  const [officePdfUrl, setOfficePdfUrl] = useState<string | null>(null)
  const [officeStreamLoading, setOfficeStreamLoading] = useState(false)
  const [textContent, setTextContent] = useState<string | null>(null)
  const [officePreview, setOfficePreview] = useState<OfficePreview | null>(null)
  const [officeError, setOfficeError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [scale, setScale] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [downloading, setDownloading] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)
  const objectUrlRef = useRef<string | null>(null)
  const officePdfUrlRef = useRef<string | null>(null)

  // Callers pass inline loader closures; read via refs so unrelated parent re-renders
  // do not re-download the active document unless its identity or reloadSeq changes.
  const loadBlobRef = useRef(loadBlob)
  const loadSafePreviewRef = useRef(loadSafePreview)
  const loadStreamPdfRef = useRef(loadStreamPdf)

  useEffect(() => {
    loadBlobRef.current = loadBlob
    loadSafePreviewRef.current = loadSafePreview
    loadStreamPdfRef.current = loadStreamPdf
  }, [loadBlob, loadSafePreview, loadStreamPdf])

  const category = getFileCategory(fileName, contentType)
  const hasAnnotationContext = Boolean(annotationContext)
  const hasStreamPdf = Boolean(loadStreamPdf)
  const usePdfJsViewer = hasAnnotationContext || preferPdfJsViewer
  const effectiveMaxRows = maxSheetRows ?? (variant === 'pane' ? 50 : undefined)
  const resolvedDownloadLabel = downloadLabel ?? (variant === 'pane' ? 'Tải gốc' : 'Tải về')
  const resolvedCloseLabel = closeLabel ?? (variant === 'pane' ? 'Đóng Split-View' : 'Đóng bản xem trước')

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(null)
    setBlob(null)
    setUrl(null)
    setOfficePdfBlob(null)
    setOfficePdfUrl(null)
    setOfficeStreamLoading(false)
    setTextContent(null)
    setOfficePreview(null)
    setOfficeError(null)
    setScale(1)
    setRotation(0)
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
    if (officePdfUrlRef.current) {
      URL.revokeObjectURL(officePdfUrlRef.current)
      officePdfUrlRef.current = null
    }

    const isZipPreviewable = category === 'archive' && /\.zip$/i.test(fileName) && (fileSize == null || fileSize <= 20 * 1024 * 1024)
    if ((category === 'archive' && !isZipPreviewable) || (fileSize != null && fileSize > 20 * 1024 * 1024)) {
      setLoading(false)
      setError(
        category === 'archive'
          ? 'Tệp nén không hỗ trợ xem trước (hoặc vượt quá 20 MiB). Hãy tải bản gốc về máy.'
          : category === 'office'
            ? 'Tệp Office lớn hơn 20 MiB. Hãy tải bản gốc về máy để xem.'
            : 'Tệp lớn hơn 20 MiB. Hãy tải bản gốc về máy để xem, tránh làm trình duyệt quá tải.',
      )
      return
    }

    // For Office documents with an annotation context or explicit PDF stream loader,
    // automatically render faithful PDF via Gotenberg first so users immediately get the
    // V5.3 viewer (layout-accurate pages + inline highlighting), falling back to safe-preview
    // only if PDF conversion fails.
    const canAutoStreamOfficePdf =
      category === 'office'
      && OFFICE_PDF_PREVIEW_EXTENSIONS.test(fileName)
      && (hasStreamPdf || (hasAnnotationContext && fileId != null))

    if (canAutoStreamOfficePdf) {
      const fetchPdf = loadStreamPdfRef.current
        ? loadStreamPdfRef.current(controller.signal)
        : fetchFileStreamPdf(Number(fileId), controller.signal)
      fetchPdf
        .then((rawPdf) => {
          if (!active) return
          if (!rawPdf || rawPdf.size === 0) throw new Error('Empty PDF stream response')
          const displayPdf = rawPdf.type === 'application/pdf'
            ? rawPdf
            : new Blob([rawPdf], { type: 'application/pdf' })
          setOfficePdfBlob(displayPdf)
          const pdfUrl = URL.createObjectURL(displayPdf)
          officePdfUrlRef.current = pdfUrl
          setOfficePdfUrl(pdfUrl)
        })
        .catch(async (streamErr) => {
          if (!active || controller.signal.aborted) return
          if (loadSafePreviewRef.current) {
            try {
              const preview = await loadSafePreviewRef.current(controller.signal)
              if (active) setOfficePreview(preview)
              return
            } catch (safeErr) {
              if (!active || controller.signal.aborted) return
              setError(
                humanizeHttpError(
                  safeErr,
                  'Không thể tải bản xem trước an toàn của tài liệu. Hãy tải bản gốc về máy.',
                ),
              )
              return
            }
          }
          setOfficeError(
            humanizeHttpError(
              streamErr,
              'Chưa tạo được bản xem trước định dạng PDF cho tệp này. Bạn có thể tải bản gốc về máy.',
            ),
          )
        })
        .finally(() => {
          if (active) setLoading(false)
        })
      return () => {
        active = false
        controller.abort()
        if (objectUrlRef.current) { URL.revokeObjectURL(objectUrlRef.current); objectUrlRef.current = null }
        if (officePdfUrlRef.current) { URL.revokeObjectURL(officePdfUrlRef.current); officePdfUrlRef.current = null }
      }
    }

    // When a server-cached safe-preview endpoint is supplied for Office (without stream-pdf)
    // or ZIP files, fetch it directly without downloading and re-uploading via POST /files/office-preview.
    if ((category === 'office' || isZipPreviewable) && loadSafePreviewRef.current) {
      loadSafePreviewRef.current(controller.signal)
        .then((preview) => {
          if (!active) return
          setOfficePreview(preview)
        })
        .catch((err) => {
          if (!active || controller.signal.aborted) return
          setError(
            humanizeHttpError(
              err,
              category === 'archive'
                ? 'Không thể tải cấu trúc tệp nén. Hãy tải bản gốc về máy.'
                : 'Không thể tải bản xem trước an toàn của tài liệu. Hãy tải bản gốc về máy.',
            ),
          )
        })
        .finally(() => {
          if (active) setLoading(false)
        })
      return () => {
        active = false
        controller.abort()
        if (objectUrlRef.current) { URL.revokeObjectURL(objectUrlRef.current); objectUrlRef.current = null }
        if (officePdfUrlRef.current) { URL.revokeObjectURL(officePdfUrlRef.current); officePdfUrlRef.current = null }
      }
    }

    loadBlobRef.current(controller.signal)
      .then(async (resultBlob) => {
        if (!active) return
        const displayBlob = category === 'pdf' && resultBlob.type !== 'application/pdf'
          ? new Blob([resultBlob], { type: 'application/pdf' })
          : resultBlob
        setBlob(displayBlob)
        const objectUrl = URL.createObjectURL(displayBlob)
        objectUrlRef.current = objectUrl
        setUrl(objectUrl)

        if (category === 'code') {
          try {
            const text = await resultBlob.text()
            if (active) setTextContent(text)
          } catch {
            if (active) setTextContent('Không thể giải mã văn bản dưới dạng UTF-8.')
          }
        }
        if (isZipPreviewable && resultBlob.size <= 20 * 1024 * 1024) {
          try {
            const preview = await previewOfficeFile(resultBlob, fileName, controller.signal)
            if (active) setOfficePreview(preview)
          } catch {
            if (active && !controller.signal.aborted) setOfficeError('Chưa đọc được cấu trúc cây thư mục tệp nén. Bạn có thể tải bản gốc về máy.')
          }
        }
        if (category === 'office' && OFFICE_PDF_PREVIEW_EXTENSIONS.test(fileName)) {
          try {
            const pdfBlob = await previewOfficeAsPdf(resultBlob, fileName, controller.signal)
            if (!active) return
            setOfficePdfBlob(pdfBlob)
            const pdfUrl = URL.createObjectURL(pdfBlob)
            officePdfUrlRef.current = pdfUrl
            setOfficePdfUrl(pdfUrl)
            return
          } catch {
            if (!active || controller.signal.aborted) return
          }
          if (/\.(docx|xlsx|pptx)$/i.test(fileName) && resultBlob.size <= 5 * 1024 * 1024) {
            try {
              const preview = await previewOfficeFile(resultBlob, fileName, controller.signal)
              if (active) setOfficePreview(preview)
            } catch {
              if (active && !controller.signal.aborted) setOfficeError('Chưa tạo được bản xem trước an toàn cho tệp này. Bạn có thể tải bản gốc về máy.')
            }
          } else if (active) {
            setOfficeError('Chưa tạo được bản xem trước định dạng gốc cho tệp này. Bạn có thể tải bản gốc về máy.')
          }
        }
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return
        setError(humanizeHttpError(err, 'Không thể tải bản xem trước của tài liệu.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = null
      }
      if (officePdfUrlRef.current) {
        URL.revokeObjectURL(officePdfUrlRef.current)
        officePdfUrlRef.current = null
      }
    }
  }, [fileId, fileName, fileSize, contentType, category, hasAnnotationContext, hasStreamPdf, reloadSeq])

  const handleDownload = async () => {
    setDownloading(true)
    try {
      if (onDownload) {
        await onDownload()
      } else {
        const downloadBlob = blob ?? (url ? null : await loadBlobRef.current())
        const downloadUrl = url || (downloadBlob ? URL.createObjectURL(downloadBlob) : null)
        if (!downloadUrl) throw new Error('Missing file content')
        const anchor = document.createElement('a')
        anchor.href = downloadUrl
        anchor.download = fileName
        anchor.click()
        if (!url && downloadBlob) window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000)
      }
    } catch (reason) {
      if (!(reason instanceof Error && reason.name === 'AbortError')) {
        setError('Không thể tải tệp về máy. Hãy kiểm tra quyền truy cập và thử lại.')
      }
    } finally {
      setDownloading(false)
    }
  }

  const externalPreviewUrl = category === 'office' ? officePdfUrl : url
  const handleOpenExternal = () => {
    if (!externalPreviewUrl) return
    window.open(externalPreviewUrl, '_blank', 'noopener,noreferrer')
  }

  const handleManualOfficeStreamPdf = () => {
    setOfficeStreamLoading(true)
    const fetchPdf = loadStreamPdfRef.current
      ? loadStreamPdfRef.current()
      : fetchFileStreamPdf(Number(fileId))
    void fetchPdf
      .then(rawPdf => {
        const pdfBlob = rawPdf.type === 'application/pdf'
          ? rawPdf
          : new Blob([rawPdf], { type: 'application/pdf' })
        setOfficePdfBlob(pdfBlob)
        const nextPdfUrl = URL.createObjectURL(pdfBlob)
        if (officePdfUrlRef.current) URL.revokeObjectURL(officePdfUrlRef.current)
        officePdfUrlRef.current = nextPdfUrl
        setOfficePdfUrl(nextPdfUrl)
      })
      .catch(err => setOfficeError(humanizeHttpError(err, 'Không thể mở PDF để tô đen tài liệu Office.')))
      .finally(() => setOfficeStreamLoading(false))
  }

  const isPane = variant === 'pane'
  const rootClass = isPane
    ? `embedded-doc-pane flex flex-col overflow-hidden rounded-xl border border-hairline bg-card shadow-xs ${className}`
    : `embedded-doc-modal-shell flex h-full min-h-0 flex-1 flex-col overflow-hidden ${className}`

  const headerClass = isPane ? 'doc-preview-header doc-preview-header--pane' : 'doc-preview-header'
  const btnClass = isPane ? 'doc-preview-btn doc-preview-btn--compact' : 'doc-preview-btn'

  return (
    <section className={rootClass.trim()} aria-label={ariaLabel ?? (isPane ? 'Trình xem tài liệu Split-View' : undefined)}>
      <header className={headerClass}>
        <div className="doc-preview-meta">
          <div className={`doc-preview-icon ${isPane ? 'doc-preview-icon--pane' : ''}`} aria-hidden="true">
            <span className="material-symbols-outlined">
              {category === 'pdf' ? 'picture_as_pdf'
                : category === 'image' ? 'image'
                : category === 'code' ? 'code'
                : category === 'office' ? 'article'
                : category === 'archive' ? 'folder_zip' : 'description'}
            </span>
          </div>
          <div className="doc-preview-title-box">
            {heading ? (
              <>
                <p id={titleId} className="doc-preview-title" title={heading}>{heading}</p>
                <div className="doc-preview-tags">
                  <span className="truncate font-medium text-ink-soft" title={fileName}>{fileName}</span>
                  {subtitle && <span className="shrink-0 text-ink-muted">· {subtitle}</span>}
                  {fileSize != null && <span className="shrink-0 font-mono text-xs">{formatBytes(fileSize)}</span>}
                </div>
              </>
            ) : (
              <>
                <h2 id={titleId} className="doc-preview-title" title={fileName}>
                  {fileName}
                </h2>
                <div className="doc-preview-tags">
                  <span className={`doc-preview-tag doc-preview-tag--${category}`}>
                    {categoryLabel(category)}
                  </span>
                  {subtitle && <span className="text-ink-muted">{subtitle}</span>}
                  {fileSize != null && (
                    <span className="font-mono text-xs">{formatBytes(fileSize)}</span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="doc-preview-actions">
          {category === 'image' && !loading && !error && !annotationContext && (
            <>
              <InstantTooltip content="Thu nhỏ">
                <button
                  type="button"
                  className={btnClass}
                  aria-label="Thu nhỏ"
                  onClick={() => setScale(s => Math.max(0.5, s - 0.25))}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">zoom_out</span>
                </button>
              </InstantTooltip>
              <InstantTooltip content="Khôi phục kích thước">
                <button
                  type="button"
                  className={btnClass}
                  aria-label="Khôi phục kích thước"
                  onClick={() => { setScale(1); setRotation(0) }}
                >
                  <span className="font-mono text-xs">{Math.round(scale * 100)}%</span>
                </button>
              </InstantTooltip>
              <InstantTooltip content="Phóng to">
                <button
                  type="button"
                  className={btnClass}
                  aria-label="Phóng to"
                  onClick={() => setScale(s => Math.min(3, s + 0.25))}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">zoom_in</span>
                </button>
              </InstantTooltip>
              <InstantTooltip content="Xoay 90°">
                <button
                  type="button"
                  className={btnClass}
                  aria-label="Xoay 90°"
                  onClick={() => setRotation(r => (r + 90) % 360)}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">rotate_right</span>
                </button>
              </InstantTooltip>
            </>
          )}

          {category === 'office' && !loading && !officePdfBlob && (hasStreamPdf || fileId != null) && OFFICE_PDF_PREVIEW_EXTENSIONS.test(fileName) && (
            <button
              type="button"
              className={btnClass}
              disabled={officeStreamLoading}
              onClick={handleManualOfficeStreamPdf}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">border_color</span>
              <span>{officeStreamLoading ? 'Đang mở PDF…' : 'Mở PDF & Tô đen'}</span>
            </button>
          )}

          {(((category === 'pdf' || category === 'image') && url) || (category === 'office' && officePdfUrl)) && (
            <InstantTooltip content="Mở trong tab mới">
              <button
                type="button"
                className={btnClass}
                aria-label="Mở trong tab mới"
                onClick={handleOpenExternal}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">open_in_new</span>
                {!isPane && <span className="hidden sm:inline">Mở tab mới</span>}
              </button>
            </InstantTooltip>
          )}

          <InstantTooltip content="Tải tệp về máy">
            <button
              type="button"
              className={`${btnClass} ${isPane ? '' : 'doc-preview-btn--primary'}`}
              disabled={downloading}
              onClick={() => void handleDownload()}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
              <span>{downloading ? 'Đang tải…' : resolvedDownloadLabel}</span>
            </button>
          </InstantTooltip>

          {onClose && (
            <InstantTooltip content={resolvedCloseLabel}>
              <button
                type="button"
                className={`${btnClass} doc-preview-btn--close ${isPane ? 'doc-preview-btn--close-compact' : ''}`}
                onClick={onClose}
                aria-label={resolvedCloseLabel}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
              </button>
            </InstantTooltip>
          )}
        </div>
      </header>

      <div className={`doc-preview-body ${isPane ? 'doc-preview-body--pane' : ''}`}>
        {loading && (
          <div className="doc-preview-loading" role="status">
            <span className="material-symbols-outlined text-4xl text-primary animate-spin mb-3" aria-hidden="true">
              progress_activity
            </span>
            <p className="text-sm font-semibold text-ink">Đang nạp tài liệu…</p>
            <p className="text-xs text-ink-muted mt-1">{fileName}</p>
          </div>
        )}

        {error && (
          <div className="doc-preview-error" role="alert">
            <span className="material-symbols-outlined text-4xl text-danger-text mb-3" aria-hidden="true">
              error_outline
            </span>
            <p className="text-sm font-semibold text-danger-text">{error}</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                className="doc-preview-btn"
                onClick={() => setReloadSeq(seq => seq + 1)}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">refresh</span>
                <span>Thử lại</span>
              </button>
              <button
                type="button"
                className="doc-preview-btn doc-preview-btn--primary"
                onClick={() => void handleDownload()}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
                <span>Tải về để mở trực tiếp trên máy</span>
              </button>
            </div>
          </div>
        )}

        {!loading && !error && (
          <>
            {category === 'pdf' && (
              usePdfJsViewer && blob ? (
                <div className="flex h-full min-h-0 w-full flex-1 flex-col p-2">
                  <AnnotatableDocumentViewer
                    mode="pdf"
                    blob={blob}
                    fileName={fileName}
                    annotationContext={annotationContext}
                    fillHeight={!isPane}
                  />
                </div>
              ) : url ? (
                <iframe
                  src={url}
                  title={`Bản xem trước ${fileName}`}
                  className="doc-preview-iframe"
                />
              ) : null
            )}

            {category === 'image' && url && (
              annotationContext && blob ? (
                <div className="flex h-full min-h-0 w-full flex-1 flex-col p-2">
                  <AnnotatableDocumentViewer
                    mode="image"
                    blob={blob}
                    fileName={fileName}
                    annotationContext={annotationContext}
                    fillHeight={!isPane}
                  />
                </div>
              ) : (
                <div className="doc-preview-image-stage">
                  <img
                    src={url}
                    alt={fileName}
                    style={{
                      transform: `scale(${scale}) rotate(${rotation}deg)`,
                    }}
                  />
                </div>
              )
            )}

            {category === 'code' && (
              <div className="doc-preview-code-stage">
                <pre>
                  <code>{textContent ?? 'Đang hiển thị nội dung…'}</code>
                </pre>
              </div>
            )}

            {category === 'office' && (officePdfBlob || officePdfUrl) && (
              usePdfJsViewer && officePdfBlob ? (
                <div className="flex h-full min-h-0 w-full flex-1 flex-col p-2">
                  <AnnotatableDocumentViewer
                    mode="pdf"
                    blob={officePdfBlob}
                    fileName={fileName}
                    annotationContext={annotationContext}
                    fillHeight={!isPane}
                  />
                </div>
              ) : officePdfUrl ? (
                <iframe
                  src={officePdfUrl}
                  title={`Bản xem trước ${fileName}`}
                  className="doc-preview-iframe"
                />
              ) : null
            )}

            {(category === 'office' || category === 'archive') && !officePdfUrl && officePreview && (
              <div className="doc-preview-office-stage">
                <p className="doc-preview-office-note">Nội dung xem nhanh chỉ đọc; bố cục và công thức có thể khác bản gốc. Tải về để kiểm tra chính xác.</p>
                {officePreview.truncated && (
                  <p role="status" className="doc-preview-office-note">
                    Bản xem trước an toàn đã được rút gọn (chỉ hiển thị phần đầu tài liệu). Nhấn “{resolvedDownloadLabel}” để xem toàn bộ tệp.
                  </p>
                )}
                {officePreview.kind === 'DOCX_TEXT' && (
                  <div className="doc-preview-office-text">
                    {officePreview.paragraphs.length
                      ? officePreview.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)
                      : <p>Không tìm thấy đoạn văn bản nào trong tệp.</p>}
                  </div>
                )}
                {officePreview.kind === 'PPTX_SLIDES' && (
                  <div className="doc-preview-office-text space-y-2">
                    {officePreview.paragraphs.length
                      ? officePreview.paragraphs.map((slide, index) => <p key={index}>{slide}</p>)
                      : <p>Không tìm thấy nội dung trang trình chiếu nào trong tệp.</p>}
                  </div>
                )}
                {officePreview.kind === 'ZIP_TREE' && (
                  <div className="doc-preview-office-text space-y-1.5">
                    <p className="text-xs font-semibold text-ink-muted">
                      Danh sách tệp bên trong ({officePreview.zipEntries?.length ?? 0} mục):
                    </p>
                    {officePreview.zipEntries && officePreview.zipEntries.length > 0 ? (
                      <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card text-xs">
                        {officePreview.zipEntries.map((entry, idx) => (
                          <li key={`${entry.path}-${idx}`} className="flex items-center justify-between gap-3 px-3 py-1.5">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="material-symbols-outlined shrink-0 text-[15px] text-ink-muted" aria-hidden="true">
                                {entry.isDirectory ? 'folder' : 'description'}
                              </span>
                              <span className="truncate font-mono text-ink" title={entry.path}>{entry.path}</span>
                              {entry.isDirectory && (
                                <span className="shrink-0 rounded border border-hairline bg-canvas px-1.5 py-0.5 text-xs font-medium text-ink-soft">
                                  Thư mục
                                </span>
                              )}
                            </div>
                            {!entry.isDirectory && (
                              <span className="shrink-0 font-mono tabular-nums text-ink-muted">
                                {formatBytes(entry.sizeBytes)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : <p>Tệp nén không có mục nào.</p>}
                  </div>
                )}
                {officePreview.kind === 'XLSX_GRID' && officePreview.sheets.map((sheet, index) => {
                  const visibleRows = effectiveMaxRows ? sheet.rows.slice(0, effectiveMaxRows) : sheet.rows
                  const isRowClipped = Boolean(effectiveMaxRows && sheet.rows.length > effectiveMaxRows)
                  return (
                    <section key={`${sheet.name}-${index}`} className="doc-preview-office-sheet">
                      <h3>{sheet.name}</h3>
                      <div className="doc-preview-office-scroll">
                        <table aria-label={`Bảng tính ${sheet.name}`}>
                          <tbody>
                            {visibleRows.map((row, rowIndex) => (
                              <tr key={rowIndex}>
                                {row.map((value, colIndex) => <td key={colIndex}>{value}</td>)}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {isRowClipped && (
                        <p role="status" className="mt-2 text-xs text-ink-muted">
                          Đang hiển thị {effectiveMaxRows} / {sheet.rows.length} dòng đầu tiên. Tải xuống để xem đầy đủ.
                        </p>
                      )}
                    </section>
                  )
                })}
              </div>
            )}

            {((category === 'office' && !officePdfUrl && !officePreview) || (category === 'archive' && !officePreview) || category === 'other') && (
              <div className="doc-preview-fallback">
                <div className="doc-preview-fallback-icon">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {category === 'office' ? 'description' : category === 'archive' ? 'folder_zip' : 'draft'}
                  </span>
                </div>
                <h3>{fileName}</h3>
                <p>
                  {officeError && <span role="alert">{officeError}<br /></span>}
                  Định dạng <strong>{categoryLabel(category)}</strong>{fileSize != null ? ` (${formatBytes(fileSize)})` : ''} yêu cầu ứng dụng chuyên dụng tương thích để đọc chính xác bố cục và dữ liệu. Hãy tải về để mở trên máy của bạn.
                </p>
                <button
                  type="button"
                  className="doc-preview-btn doc-preview-btn--primary text-sm px-6 py-2.5"
                  onClick={() => void handleDownload()}
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">download</span>
                  <span>Tải tệp về máy</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
