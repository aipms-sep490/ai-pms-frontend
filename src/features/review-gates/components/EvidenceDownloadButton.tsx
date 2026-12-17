import { useState } from 'react'
import { DocumentPreviewModal } from '../../../components/ui/DocumentPreviewModal'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { downloadReviewGateEvidence, fetchEvidenceViaPreviewToken, getEvidenceSafePreview } from '../api/review-gates-api'
import { fetchGateEvidenceStreamPdf } from '../../../services/api/document-annotations.api'
import type { StudentGateRequirement } from '../types/review-gates.types'
import { evidenceLinkLabel, isLinkArtifact, safeEvidenceLink } from '../utils/evidence-link'
import { displayLabel } from '../../../components/ui/display-label'

export function EvidenceDownloadButton({ projectId, gateCode, requirement, compact = false }: {
  projectId: string
  gateCode: string
  requirement: StudentGateRequirement
  /** Renders crisp icon-only <IconActionButton /> actions for Stripe/Linear table rows. */
  compact?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const artifact = requirement.latestArtifact
  if (!artifact) return null
  const requiresLink = requirement.type === 'LINK' || requirement.type === 'EXTERNAL_LINK'
  const isLegacyFileOnLinkReq = !isLinkArtifact(artifact) && requiresLink && Boolean(artifact.downloadUrl) && (artifact.sizeBytes ?? 0) > 0

  if (isLinkArtifact(artifact) || (requiresLink && !isLegacyFileOnLinkReq)) {
    const link = safeEvidenceLink(artifact.linkUrl ?? artifact.filename)
    if (compact) {
      if (!link) return null
      return (
        <IconActionButton
          size="sm"
          icon="open_in_new"
          tone="primary"
          href={link}
          label={`Mở minh chứng ngoài hệ thống: ${link}`}
        />
      )
    }
    return link ? (
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        title={link}
        aria-label={`Mở minh chứng ngoài hệ thống: ${link}`}
        className="mt-2 inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg border border-primary/25 bg-primary-subtle/60 px-2.5 py-1.5 break-all text-xs font-semibold text-primary transition-colors hover:bg-primary-subtle hover:underline"
      >
        <span className="material-symbols-outlined shrink-0 text-[15px]" aria-hidden="true">open_in_new</span>
        <span>Mở minh chứng ngoài hệ thống · {evidenceLinkLabel(link)}</span>
      </a>
    ) : requirement.verificationStatus === 'ACCEPTED' ? (
      <p className="mt-1.5 text-xs text-ink-muted italic">Tài liệu đã được hội đồng xác nhận trực tiếp (không đính kèm URL ngoài).</p>
    ) : (
      <p role="alert" className="mt-2 text-xs text-status-error-text">Liên kết minh chứng không hợp lệ; chỉ mở URL HTTPS an toàn.</p>
    )
  }

  async function download() {
    if (!artifact) return
    setBusy(true)
    setError(null)
    try {
      // Construct the protected route from resource IDs, never navigate to a storage URL.
      const blob = await downloadReviewGateEvidence(projectId, gateCode, requirement.id, artifact.version)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = artifact.filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể tải phiên bản minh chứng này.'))
    } finally {
      setBusy(false)
    }
  }

  const canAccessFile = Boolean(artifact.downloadUrl) && artifact.scanStatus !== 'QUARANTINED'

  const previewModal = previewOpen && canAccessFile ? (
    <DocumentPreviewModal
      open
      fileName={artifact.filename}
      fileSize={artifact.sizeBytes}
      contentType={artifact.contentType}
      loadBlob={(signal) => fetchEvidenceViaPreviewToken(projectId, gateCode, requirement.id, artifact.version, signal)}
      loadSafePreview={(signal) => getEvidenceSafePreview(projectId, gateCode, requirement.id, artifact.version, signal)}
      loadStreamPdf={(signal) => fetchGateEvidenceStreamPdf(projectId, gateCode, requirement.id, artifact.version, signal)}
      annotationContext={{
        projectId: Number(projectId),
        targetType: 'GATE_EVIDENCE',
        targetId: Number(requirement.id),
        fileVersion: artifact.version,
        gateCode,
      }}
      onDownload={() => void download()}
      onClose={() => setPreviewOpen(false)}
    />
  ) : null

  if (compact) {
    return (
      <>
        <span className="ui-icon-group">
          {canAccessFile && (
            <IconActionButton
              size="sm"
              icon="visibility"
              tone="primary"
              label="Xem trước"
              disabled={busy}
              onClick={() => setPreviewOpen(true)}
            />
          )}
          <IconActionButton
            size="sm"
            icon="download"
            tone="neutral"
            label={canAccessFile ? `Tải tệp v${artifact.version}` : 'Chưa có tệp được lưu để tải'}
            loading={busy}
            disabled={busy || !canAccessFile}
            onClick={() => void download()}
          />
        </span>
        {error && <p role="alert" className="mt-1 text-xs text-status-error-text">{error}</p>}
        {previewModal}
      </>
    )
  }

  return (
    <div className="mt-2 space-y-1.5">
      {artifact.scanStatus && artifact.scanStatus !== 'READY' && (
        <p role={artifact.scanStatus === 'QUARANTINED' ? 'alert' : 'status'} className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${artifact.scanStatus === 'QUARANTINED' ? 'border-status-error-border bg-status-error-bg text-status-error-text' : 'border-status-warning-border bg-status-warning-bg text-status-warning-text'}`}>
          Kiểm tra bảo mật tệp: {displayLabel(artifact.scanStatus)}
          {artifact.scanDetails ? ` — ${artifact.scanDetails}` : ''}
        </p>
      )}
      {isLegacyFileOnLinkReq && (
        <p className="text-xs font-medium text-status-warning-text">
          Yêu cầu này thuộc loại Liên kết (HTTPS). Tệp dưới đây được tải lên trước đó — vui lòng nộp phiên bản mới bằng đường dẫn HTTPS hợp lệ.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canAccessFile && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setPreviewOpen(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/25 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">visibility</span>
            <span>Xem trước</span>
          </button>
        )}
        <button
          type="button"
          disabled={busy || !canAccessFile}
          onClick={() => void download()}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-card px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:border-primary/35 hover:bg-primary-subtle disabled:border-transparent disabled:bg-transparent disabled:px-0 disabled:text-ink-muted"
        >
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">download</span>
          <span>{busy ? 'Đang tải...' : `Tải tệp v${artifact.version}`}</span>
        </button>
      </div>
      {!artifact.downloadUrl && <p className="text-xs text-ink-muted">Chưa có tệp được lưu để tải.</p>}
      {error && <p role="alert" className="text-xs text-status-error-text">{error}</p>}
      {previewModal}
    </div>
  )
}
