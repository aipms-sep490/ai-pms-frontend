import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { DocumentAnnotationContext } from '../document-annotation/AnnotatableDocumentViewer'
import type { OfficePreview } from '../../services/api/office-preview.api'
import { EmbeddedDocumentViewer, getFileCategory } from './EmbeddedDocumentViewer'
import './document-preview-modal.css'

export { getFileCategory }

export interface DocumentPreviewModalProps {
  fileId?: string | number
  open: boolean
  onClose: () => void
  fileName: string
  fileSize?: number
  contentType?: string
  loadBlob: (signal?: AbortSignal) => Promise<Blob>
  loadSafePreview?: (signal?: AbortSignal) => Promise<OfficePreview>
  loadStreamPdf?: (signal?: AbortSignal) => Promise<Blob>
  onDownload?: () => Promise<void> | void
  annotationContext?: DocumentAnnotationContext
  preferPdfJsViewer?: boolean
}

export function DocumentPreviewModal({
  fileId,
  open,
  onClose,
  fileName,
  fileSize,
  contentType,
  loadBlob,
  loadSafePreview,
  loadStreamPdf,
  onDownload,
  annotationContext,
  preferPdfJsViewer = false,
}: DocumentPreviewModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !open) return
    const originalOverflow = document.body.style.overflow
    if (!dialog.open) dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      if (dialog.open) dialog.close()
      document.body.style.overflow = originalOverflow
    }
  }, [open])

  if (!open) return null

  const dialogNode = (
    <dialog
      ref={dialogRef}
      className="doc-preview-dialog"
      aria-labelledby="doc-preview-title"
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}
    >
      <EmbeddedDocumentViewer
        variant="modal"
        titleId="doc-preview-title"
        fileId={fileId}
        fileName={fileName}
        fileSize={fileSize}
        contentType={contentType}
        loadBlob={loadBlob}
        loadSafePreview={loadSafePreview}
        loadStreamPdf={loadStreamPdf}
        onDownload={onDownload}
        annotationContext={annotationContext}
        preferPdfJsViewer={preferPdfJsViewer}
        onClose={onClose}
        closeLabel="Đóng bản xem trước"
        downloadLabel="Tải về"
      />
    </dialog>
  )

  return typeof document !== 'undefined' ? createPortal(dialogNode, document.body) : dialogNode
}
