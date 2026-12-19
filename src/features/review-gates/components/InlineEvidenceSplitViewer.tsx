import { useMemo } from 'react'
import { EmbeddedDocumentViewer } from '../../../components/ui/EmbeddedDocumentViewer'
import { fetchGateEvidenceStreamPdf } from '../../../services/api/document-annotations.api'
import { downloadReviewGateEvidence, fetchEvidenceViaPreviewToken, getEvidenceSafePreview } from '../api/review-gates-api'

export interface SplitViewTarget {
  projectId: string
  gateCode: string
  requirementId: string
  requirementTitle: string
  filename: string
  version: number
  contentType?: string
  initialAnnotationId?: number | null
}

export function InlineEvidenceSplitViewer({
  target,
  onClose,
}: {
  target: SplitViewTarget
  onClose: () => void
}) {
  const annotationContext = useMemo(
    () => ({
      projectId: Number(target.projectId),
      targetType: 'GATE_EVIDENCE' as const,
      targetId: Number(target.requirementId),
      fileVersion: target.version,
      gateCode: target.gateCode,
      initialAnnotationId: target.initialAnnotationId ?? null,
    }),
    [target.projectId, target.requirementId, target.version, target.gateCode, target.initialAnnotationId],
  )

  const handleDownload = async () => {
    const blob = await downloadReviewGateEvidence(target.projectId, target.gateCode, target.requirementId, target.version)
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = target.filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <EmbeddedDocumentViewer
      variant="pane"
      className="xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)]"
      ariaLabel="Trình xem tài liệu Split-View"
      fileId={`${target.projectId}:${target.gateCode}:${target.requirementId}:v${target.version}`}
      heading={target.requirementTitle}
      fileName={target.filename}
      subtitle={`v${target.version}`}
      contentType={target.contentType}
      preferPdfJsViewer
      annotationContext={annotationContext}
      loadBlob={signal => fetchEvidenceViaPreviewToken(
        target.projectId,
        target.gateCode,
        target.requirementId,
        target.version,
        signal,
      )}
      loadSafePreview={signal => getEvidenceSafePreview(
        target.projectId,
        target.gateCode,
        target.requirementId,
        target.version,
        signal,
      )}
      loadStreamPdf={signal => fetchGateEvidenceStreamPdf(
        target.projectId,
        target.gateCode,
        target.requirementId,
        target.version,
        signal,
      )}
      onDownload={handleDownload}
      onClose={onClose}
      closeLabel="Đóng Split-View"
      downloadLabel="Tải gốc"
    />
  )
}
