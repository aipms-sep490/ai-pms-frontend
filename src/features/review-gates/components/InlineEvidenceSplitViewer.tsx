import { useEffect, useState } from 'react'
import { AnnotatableDocumentViewer } from '../../../components/document-annotation/AnnotatableDocumentViewer'
import { getFileCategory } from '../../../components/ui/DocumentPreviewModal'
import { Table, TableBody, TableCell, TableRow } from '../../../components/ui/Table'
import { fetchGateEvidenceStreamPdf } from '../../../services/api/document-annotations.api'
import type { OfficePreview } from '../../../services/api/office-preview.api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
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

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function InlineEvidenceSplitViewer({
  target,
  onClose,
}: {
  target: SplitViewTarget
  onClose: () => void
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [viewerBlob, setViewerBlob] = useState<Blob | null>(null)
  const [officePdfBlob, setOfficePdfBlob] = useState<Blob | null>(null)
  const [officePdfLoading, setOfficePdfLoading] = useState(false)
  const [textContent, setTextContent] = useState<string | null>(null)
  const [officePreview, setOfficePreview] = useState<OfficePreview | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)
  const category = getFileCategory(target.filename, target.contentType)
  const annotationContext = {
    projectId: Number(target.projectId),
    targetType: 'GATE_EVIDENCE' as const,
    targetId: Number(target.requirementId),
    fileVersion: target.version,
    gateCode: target.gateCode,
    initialAnnotationId: target.initialAnnotationId ?? null,
  }

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(null)
    setViewerBlob(null)
    setOfficePdfBlob(null)
    setTextContent(null)
    setOfficePreview(null)

    const load = async () => {
      try {
        if (category === 'office') {
          try {
            const pdfBlob = await fetchGateEvidenceStreamPdf(
              target.projectId, target.gateCode, target.requirementId, target.version, controller.signal,
            )
            if (!active) return
            if (pdfBlob && pdfBlob.size > 0) {
              const displayPdf = pdfBlob.type === 'application/pdf'
                ? pdfBlob
                : new Blob([pdfBlob], { type: 'application/pdf' })
              setOfficePdfBlob(displayPdf)
              return
            }
          } catch {
            if (!active || controller.signal.aborted) return
          }
          const preview = await getEvidenceSafePreview(
            target.projectId, target.gateCode, target.requirementId, target.version, controller.signal,
          )
          if (active) setOfficePreview(preview)
          return
        }
        if (category === 'archive') {
          const preview = await getEvidenceSafePreview(
            target.projectId, target.gateCode, target.requirementId, target.version, controller.signal,
          )
          if (active) setOfficePreview(preview)
          return
        }
        const blob = await fetchEvidenceViaPreviewToken(
          target.projectId, target.gateCode, target.requirementId, target.version, controller.signal,
        )
        if (!active) return
        if (category === 'code') {
          const txt = await blob.text()
          if (active) setTextContent(txt)
          return
        }
        const displayBlob = category === 'pdf' && blob.type !== 'application/pdf'
          ? new Blob([blob], { type: 'application/pdf' })
          : blob
        setViewerBlob(displayBlob)
      } catch (reason) {
        if (active && !controller.signal.aborted) {
          setError(humanizeHttpError(reason, 'Không thể tải tài liệu xem cạnh nhau. Hãy thử tải tệp gốc.'))
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()
    return () => {
      active = false
      controller.abort()
    }
  }, [target.projectId, target.gateCode, target.requirementId, target.version, target.filename, target.contentType, category, reloadSeq])

  const handleLoadOfficePdfForAnnotation = async () => {
    setOfficePdfLoading(true)
    setError(null)
    try {
      const pdfBlob = await fetchGateEvidenceStreamPdf(
        target.projectId,
        target.gateCode,
        target.requirementId,
        target.version,
      )
      setOfficePdfBlob(pdfBlob)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể chuyển đổi tài liệu Office sang PDF để tô đen. Hãy thử tải bản gốc.'))
    } finally {
      setOfficePdfLoading(false)
    }
  }

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const blob = await downloadReviewGateEvidence(target.projectId, target.gateCode, target.requirementId, target.version)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = target.filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tải xuống tệp minh chứng.'))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section
      aria-label="Trình xem tài liệu Split-View"
      className="flex flex-col overflow-hidden rounded-xl border border-hairline bg-card shadow-xs xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-canvas/70 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-ink">{target.requirementTitle}</p>
          <p className="truncate text-xs text-ink-muted">{target.filename} · v{target.version}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {category === 'office' && !loading && !officePdfBlob && (
            <button
              type="button"
              disabled={officePdfLoading}
              onClick={() => void handleLoadOfficePdfForAnnotation()}
              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-primary/35 bg-primary-subtle px-2.5 text-xs font-semibold text-primary hover:opacity-90 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">border_color</span>
              <span>{officePdfLoading ? 'Đang chuyển PDF…' : 'Mở PDF & Tô đen'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownload()}
            className="inline-flex min-h-8 items-center gap-1 rounded-md border border-hairline bg-card px-2.5 text-xs font-semibold text-primary hover:bg-primary-subtle disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">download</span>
            <span>{downloading ? 'Đang tải…' : 'Tải gốc'}</span>
          </button>
          <button
            type="button"
            aria-label="Đóng Split-View"
            onClick={onClose}
            className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-hairline bg-card text-xs text-ink-muted hover:text-ink"
          >
            ✕
          </button>
        </div>
      </header>
      <div className="flex-1 overflow-auto bg-canvas/30 p-3 min-h-[420px]">
        {loading ? (
          <p className="py-12 text-center text-xs text-ink-muted">Đang nạp tài liệu qua Preview Token bảo mật…</p>
        ) : error ? (
          <div role="alert" className="space-y-2 rounded-lg border border-status-error-border bg-status-error-bg p-3 text-xs text-status-error-text">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setReloadSeq(seq => seq + 1)}
              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-status-error-border bg-card px-2.5 py-1 text-xs font-semibold text-status-error-text hover:bg-canvas"
            >
              Thử lại
            </button>
          </div>
        ) : (category === 'pdf' && viewerBlob) || (category === 'office' && officePdfBlob) ? (
          <AnnotatableDocumentViewer
            mode="pdf"
            blob={(category === 'office' ? officePdfBlob : viewerBlob)!}
            fileName={target.filename}
            annotationContext={annotationContext}
          />
        ) : category === 'image' && viewerBlob ? (
          <AnnotatableDocumentViewer
            mode="image"
            blob={viewerBlob}
            fileName={target.filename}
            annotationContext={annotationContext}
          />
        ) : textContent !== null ? (
          <pre className="max-h-[68vh] overflow-auto rounded-lg border border-hairline bg-card p-3 font-mono text-xs text-ink whitespace-pre-wrap">{textContent}</pre>
        ) : officePreview ? (
          <div className="space-y-3 rounded-lg border border-hairline bg-card p-4 text-xs text-ink">
            {officePreview.kind === 'ZIP_TREE' && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-soft">
                  Cấu trúc tệp nén ({officePreview.zipEntries?.length ?? 0} mục):
                </p>
                {officePreview.zipEntries && officePreview.zipEntries.length > 0 ? (
                  <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-canvas/40 text-xs">
                    {officePreview.zipEntries.map((entry, idx) => (
                      <li key={`${entry.path}-${idx}`} className="flex items-center justify-between gap-3 px-3 py-1.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-mono text-ink" title={entry.path}>
                            {entry.path}
                          </span>
                          {entry.isDirectory && (
                            <span className="shrink-0 rounded border border-hairline bg-card px-1.5 py-0.5 text-xs font-medium text-ink-soft">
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
                ) : (
                  <p className="text-xs text-ink-muted">Tệp nén không có mục nào.</p>
                )}
              </div>
            )}
            {officePreview.paragraphs?.length > 0 && (
              <div className="space-y-2">
                {officePreview.paragraphs.map((p, i) => <p key={i} className="leading-relaxed">{p}</p>)}
              </div>
            )}
            {officePreview.sheets?.map((sheet) => (
              <div key={sheet.name} className="space-y-1.5">
                <h5 className="font-bold text-primary">{sheet.name}</h5>
                <Table className="text-xs">
                  <TableBody>
                    {sheet.rows.slice(0, 50).map((row, ri) => (
                      <TableRow key={ri}>
                        {row.map((cell, ci) => (
                          <TableCell key={ci} className="border-r border-hairline px-2 py-1 text-xs">
                            {cell}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {sheet.rows.length > 50 && (
                  <p role="status" className="text-xs text-ink-muted">
                    Đang hiển thị 50 / {sheet.rows.length} dòng đầu tiên. Tải xuống để xem đầy đủ.
                  </p>
                )}
              </div>
            ))}
            {officePreview.truncated && (
              <p className="text-xs italic text-ink-muted">Bản xem trước an toàn đã được rút gọn. Nhấn “Tải gốc” để xem toàn bộ tệp.</p>
            )}
          </div>
        ) : (
          <p className="py-10 text-center text-xs text-ink-muted">Định dạng tệp này không hỗ trợ xem trực tiếp. Vui lòng dùng nút “Tải gốc”.</p>
        )}
      </div>
    </section>
  )
}
