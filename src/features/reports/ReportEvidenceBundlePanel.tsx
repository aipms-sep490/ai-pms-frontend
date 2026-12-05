import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import * as reportApi from '../../services/api/progress-reports.api'
import type { ProgressReportEvidenceCandidate } from '../../services/api/progress-reports.api'
import {
  deleteProjectFile,
  fetchFileViaPreviewToken,
  getFileSafePreview,
  saveProjectFile,
  uploadProjectFile,
  type ProjectFile,
} from '../files/project-files-api'
import { DocumentPreviewModal } from '../../components/ui/DocumentPreviewModal'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import { formatReportDate, type ReportDetail } from './report-types'
import type { ExecutionAccess } from '../execution/context/ExecutionAccessContext'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDateTimeVn(iso?: string | null): string {
  if (!iso) return ''
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return ''
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(parsed))
}

function sourceTypeLabel(type: string): string {
  switch (type) {
    case 'TASK': return 'Công việc'
    case 'VERSION': return 'Hạng mục nộp'
    case 'MEETING': return 'Cuộc họp'
    default: return 'Tệp đồ án'
  }
}

function fileIconName(fileName: string, contentType?: string): string {
  const lower = fileName.toLowerCase()
  const mime = (contentType ?? '').toLowerCase()
  if (lower.endsWith('.zip') || mime.includes('zip')) return 'folder_zip'
  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'picture_as_pdf'
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp)$/.test(lower)) return 'image'
  return 'description'
}

function isGeneratedBundle(file: ProjectFile): boolean {
  return file.fileName.toLowerCase().startsWith('minhchung_baocao_') && file.fileName.toLowerCase().endsWith('.zip')
}

interface PreviewTarget {
  id: number
  fileName: string
  sizeBytes: number
  contentType: string
}

export function ReportEvidenceBundlePanel({
  report,
  actor,
  editable,
  disabled = false,
  onAttachmentsCountChange,
}: {
  report: ReportDetail
  actor: ExecutionAccess['actor']
  editable: boolean
  disabled?: boolean
  onAttachmentsCountChange?: (count: number) => void
}) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [attachedFiles, setAttachedFiles] = useState<ProjectFile[]>([])
  const [candidates, setCandidates] = useState<ProgressReportEvidenceCandidate[]>([])
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [mode, setMode] = useState<'bundle' | 'upload'>('bundle')
  const [includeSummary, setIncludeSummary] = useState(true)
  const [replaceOldBundle, setReplaceOldBundle] = useState(true)
  const [working, setWorking] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [actionError, setActionError] = useState('')
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const initializedSelectionForReport = useRef<number | null>(null)

  const loadEvidence = useCallback(async (signal?: AbortSignal) => {
    if (typeof reportApi.getProgressReportEvidence !== 'function') {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError('')
    try {
      const data = await reportApi.getProgressReportEvidence(report.id, signal)
      if (signal?.aborted || !data) return
      const files = Array.isArray(data.attachedFiles) ? data.attachedFiles : []
      const cands = Array.isArray(data.candidates) ? data.candidates : []
      setAttachedFiles(files)
      setCandidates(cands)
      onAttachmentsCountChange?.(files.length)
      if (initializedSelectionForReport.current !== report.id) {
        initializedSelectionForReport.current = report.id
        const inWindow = cands.filter(c => c.inReportWindow).map(c => c.fileId)
        setSelectedIds(inWindow.length > 0 ? inWindow : cands.slice(0, 10).map(c => c.fileId))
      } else {
        const validSet = new Set(cands.map(c => c.fileId))
        setSelectedIds(prev => prev.filter(id => validSet.has(id)))
      }
    } catch (reason) {
      if (!signal?.aborted) {
        setLoadError(humanizeHttpError(reason, 'Chưa tải được danh sách minh chứng đính kèm báo cáo.'))
      }
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [report.id, onAttachmentsCountChange])

  useEffect(() => {
    const controller = new AbortController()
    void loadEvidence(controller.signal)
    return () => controller.abort()
  }, [loadEvidence, report.status])

  const inWindowCandidates = useMemo(() => candidates.filter(c => c.inReportWindow), [candidates])
  const otherCandidates = useMemo(() => candidates.filter(c => !c.inReportWindow), [candidates])
  const selectedTotalBytes = useMemo(() => {
    const selectedSet = new Set(selectedIds)
    return candidates.filter(c => selectedSet.has(c.fileId)).reduce((sum, c) => sum + c.sizeBytes, 0)
  }, [candidates, selectedIds])

  const toggleCandidate = (fileId: number) => {
    setSelectedIds(prev => prev.includes(fileId) ? prev.filter(id => id !== fileId) : [...prev, fileId])
  }

  const handleBundle = async () => {
    if (!editable || working || disabled || selectedIds.length === 0) return
    setWorking(true)
    setActionError('')
    setStatusMessage('')
    setWarnings([])
    try {
      const res = await reportApi.bundleProgressReportEvidence(report.id, {
        fileIds: selectedIds,
        includeReportSummary: includeSummary,
        replacePreviousBundles: replaceOldBundle,
      })
      setStatusMessage(
        `Đã gom ${res.includedFileCount} minh chứng thành tệp "${res.bundleFile.fileName}" và đính kèm vào báo cáo.`
        + (res.replacedPreviousCount > 0 ? ' Gói cũ đã được cập nhật thay thế.' : ''),
      )
      setWarnings(res.warnings ?? [])
      await loadEvidence()
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Chưa gom được gói minh chứng tuần. Hãy kiểm tra lại các tệp đã chọn.'))
    } finally {
      setWorking(false)
    }
  }

  const handleManualUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !editable || working || disabled) return
    setWorking(true)
    setActionError('')
    setStatusMessage('')
    setWarnings([])
    try {
      const uploaded = await uploadProjectFile('REPORT', report.id, file)
      setStatusMessage(`Đã tải lên và đính kèm "${uploaded.fileName}" vào báo cáo tuần.`)
      await loadEvidence()
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Chưa tải lên được tệp minh chứng. Kiểm tra định dạng (PDF, DOCX, ZIP, PNG, JPG) và dung lượng.'))
    } finally {
      setWorking(false)
    }
  }

  const handleDeleteFile = async (file: ProjectFile) => {
    if (!editable || working || disabled || !file.canDelete) return
    setWorking(true)
    setActionError('')
    setStatusMessage('')
    try {
      await deleteProjectFile(file.id)
      setStatusMessage(`Đã gỡ tệp "${file.fileName}" khỏi bản nháp báo cáo.`)
      await loadEvidence()
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Không thể xóa tệp đính kèm lúc này.'))
    } finally {
      setWorking(false)
    }
  }

  const handleDownload = async (file: ProjectFile) => {
    setActionError('')
    try {
      await saveProjectFile(file)
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Chưa tải xuống được tệp đính kèm.'))
    }
  }

  const periodRange = `${formatReportDate(report.periodStart)} – ${formatReportDate(report.periodEnd)}`

  return (
    <section
      id="report-evidence-section"
      className="report-panel report-evidence-panel"
      aria-labelledby="report-evidence-heading"
    >
      <div className="report-section-heading report-evidence-head">
        <div>
          <h2 id="report-evidence-heading">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">folder_zip</span>
            <span>Hồ sơ minh chứng tuần đính kèm</span>
          </h2>
          <p className="report-editor-subtitle">
            {editable
              ? `Gom các minh chứng phát sinh trong kỳ (${periodRange}) thành 1 tệp (.zip) hoặc tải tệp tổng hợp để gửi kèm báo cáo cho GVHD xem và nhận xét.`
              : actor === 'supervisor' || actor === 'mentor'
                ? 'Tệp minh chứng nhóm đã đính kèm cùng báo cáo tuần để bạn đối chiếu và nhận xét.'
                : 'Tệp minh chứng đã đính kèm cùng báo cáo tuần (đã khóa cùng báo cáo sau khi nộp).'}
          </p>
        </div>
        <span className={`report-evidence-count ${attachedFiles.length > 0 ? 'has-files' : ''}`}>
          {attachedFiles.length} tệp đính kèm
        </span>
      </div>

      {statusMessage && <p role="status" className="report-notice report-notice--success report-evidence-alert">{statusMessage}</p>}
      {warnings.length > 0 && (
        <ul className="report-evidence-warnings" role="status">
          {warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}
      {actionError && <p role="alert" className="report-notice report-notice--error report-evidence-alert">{actionError}</p>}

      {loading ? (
        <p className="report-help">Đang tải danh sách minh chứng của báo cáo…</p>
      ) : loadError ? (
        <div className="report-evidence-error-row">
          <p role="alert" className="report-validation">{loadError}</p>
          <button type="button" className="report-button report-button--secondary" onClick={() => void loadEvidence()}>
            Thử tải lại
          </button>
        </div>
      ) : (
        <>
          {/* 1. Attached Files List (visible to Students AND Supervisors/Mentors) */}
          <div className="report-evidence-attached">
            <h3>Tệp đã đính kèm báo cáo</h3>
            {attachedFiles.length === 0 ? (
              <div className="report-evidence-empty">
                <span className="material-symbols-outlined" aria-hidden="true">attach_file</span>
                <p>
                  {editable
                    ? 'Chưa có tệp minh chứng nào đính kèm. Hãy gom các minh chứng tuần thành 1 tệp (.zip) hoặc tải tệp từ máy bên dưới.'
                    : 'Báo cáo tuần này chưa có tệp minh chứng đính kèm.'}
                </p>
              </div>
            ) : (
              <ul className="report-evidence-file-list" aria-label="Tệp minh chứng đã đính kèm">
                {attachedFiles.map(file => {
                  const bundle = isGeneratedBundle(file)
                  return (
                    <li key={file.id} className={`report-evidence-file-card ${bundle ? 'is-bundle' : ''}`}>
                      <div className="report-evidence-file-main">
                        <span className="report-evidence-file-icon material-symbols-outlined" aria-hidden="true">
                          {fileIconName(file.fileName, file.contentType)}
                        </span>
                        <div className="min-w-0">
                          <div className="report-evidence-file-title-row">
                            <strong className="truncate">{file.fileName}</strong>
                            {bundle && <span className="report-evidence-bundle-pill">Gói minh chứng tuần</span>}
                          </div>
                          <small>
                            {formatBytes(file.sizeBytes)}
                            {file.uploadedByName ? ` · ${file.uploadedByName}` : ''}
                            {file.createdAt ? ` · ${formatDateTimeVn(file.createdAt)}` : ''}
                          </small>
                        </div>
                      </div>
                      <div className="report-evidence-file-actions">
                        <button
                          type="button"
                          className="report-button report-button--secondary report-evidence-btn-sm"
                          onClick={() => setPreviewTarget({
                            id: file.id,
                            fileName: file.fileName,
                            sizeBytes: file.sizeBytes,
                            contentType: file.contentType,
                          })}
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">visibility</span>
                          <span>Xem trước</span>
                        </button>
                        <button
                          type="button"
                          className="report-button report-button--secondary report-evidence-btn-sm"
                          onClick={() => void handleDownload(file)}
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">download</span>
                          <span>Tải xuống</span>
                        </button>
                        {editable && file.canDelete && (
                          <button
                            type="button"
                            className="report-button report-button--secondary report-evidence-btn-sm report-evidence-btn-danger"
                            disabled={working || disabled}
                            aria-label={`Xóa tệp ${file.fileName}`}
                            onClick={() => void handleDeleteFile(file)}
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>
                            <span>Gỡ</span>
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* 2. Student Builder / Uploader (only when DRAFT & Student) */}
          {editable && (
            <div className="report-evidence-builder">
              <div className="report-evidence-tabs" role="tablist" aria-label="Cách đính kèm minh chứng tuần">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'bundle'}
                  className={mode === 'bundle' ? 'is-active' : ''}
                  onClick={() => setMode('bundle')}
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">inventory_2</span>
                  <span>Gom minh chứng tuần thành 1 tệp (.zip)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'upload'}
                  className={mode === 'upload' ? 'is-active' : ''}
                  onClick={() => setMode('upload')}
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">upload_file</span>
                  <span>Tải lên 1 tệp từ máy tính</span>
                </button>
              </div>

              {mode === 'bundle' ? (
                <div className="report-evidence-bundler">
                  {candidates.length === 0 ? (
                    <div className="report-evidence-empty">
                      <span className="material-symbols-outlined" aria-hidden="true">folder_open</span>
                      <p>
                        Chưa có tệp minh chứng nào trong Công việc, Hạng mục nộp hoặc Cuộc họp của đồ án để gom.
                        Bạn có thể chuyển sang tab <strong>Tải lên 1 tệp từ máy tính</strong> hoặc đính kèm minh chứng trong từng Công việc trước.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="report-evidence-toolbar">
                        <span className="report-evidence-selection-info">
                          Đã chọn <strong>{selectedIds.length}/{candidates.length}</strong> tệp ({formatBytes(selectedTotalBytes)})
                        </span>
                        <div className="report-evidence-quick-select">
                          {inWindowCandidates.length > 0 && (
                            <button
                              type="button"
                              className="report-evidence-link-btn"
                              disabled={working || disabled}
                              onClick={() => setSelectedIds(inWindowCandidates.map(c => c.fileId))}
                            >
                              Chọn trong tuần ({inWindowCandidates.length})
                            </button>
                          )}
                          <button
                            type="button"
                            className="report-evidence-link-btn"
                            disabled={working || disabled}
                            onClick={() => setSelectedIds(candidates.slice(0, 50).map(c => c.fileId))}
                          >
                            Chọn tất cả
                          </button>
                          <button
                            type="button"
                            className="report-evidence-link-btn"
                            disabled={working || disabled || selectedIds.length === 0}
                            onClick={() => setSelectedIds([])}
                          >
                            Bỏ chọn
                          </button>
                        </div>
                      </div>

                      {inWindowCandidates.length > 0 ? (
                        <div className="report-evidence-group">
                          <p className="report-evidence-group-title">
                            Minh chứng phát sinh trong kỳ {periodRange} ({inWindowCandidates.length})
                          </p>
                          <ul className="report-evidence-candidate-list">
                            {inWindowCandidates.map(cand => (
                              <CandidateRow
                                key={cand.fileId}
                                candidate={cand}
                                checked={selectedIds.includes(cand.fileId)}
                                disabled={working || disabled}
                                onToggle={() => toggleCandidate(cand.fileId)}
                                onPreview={() => setPreviewTarget({
                                  id: cand.fileId,
                                  fileName: cand.fileName,
                                  sizeBytes: cand.sizeBytes,
                                  contentType: cand.contentType,
                                })}
                              />
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className="report-help">
                          Chưa có tệp mới tải lên đúng khoảng thời gian {periodRange}. Bạn có thể chọn minh chứng sẵn có của đồ án bên dưới.
                        </p>
                      )}

                      {otherCandidates.length > 0 && (
                        <details className="report-evidence-other-group" open={inWindowCandidates.length === 0}>
                          <summary>
                            Minh chứng khác của đồ án ({otherCandidates.length})
                          </summary>
                          <ul className="report-evidence-candidate-list">
                            {otherCandidates.map(cand => (
                              <CandidateRow
                                key={cand.fileId}
                                candidate={cand}
                                checked={selectedIds.includes(cand.fileId)}
                                disabled={working || disabled}
                                onToggle={() => toggleCandidate(cand.fileId)}
                                onPreview={() => setPreviewTarget({
                                  id: cand.fileId,
                                  fileName: cand.fileName,
                                  sizeBytes: cand.sizeBytes,
                                  contentType: cand.contentType,
                                })}
                              />
                            ))}
                          </ul>
                        </details>
                      )}

                      <div className="report-evidence-options">
                        <label className="report-evidence-checkbox">
                          <input
                            type="checkbox"
                            checked={includeSummary}
                            disabled={working || disabled}
                            onChange={e => setIncludeSummary(e.target.checked)}
                          />
                          <span>Đính kèm mục lục &amp; tóm tắt báo cáo tuần (<code>00_MucLuc_BaoCao_Tuan.txt</code>)</span>
                        </label>
                        <label className="report-evidence-checkbox">
                          <input
                            type="checkbox"
                            checked={replaceOldBundle}
                            disabled={working || disabled}
                            onChange={e => setReplaceOldBundle(e.target.checked)}
                          />
                          <span>Thay thế gói minh chứng tuần cũ (giữ gọn 1 tệp duy nhất)</span>
                        </label>
                      </div>

                      <div className="report-evidence-submit-row">
                        <button
                          type="button"
                          className="report-button"
                          disabled={working || disabled || selectedIds.length === 0}
                          onClick={() => void handleBundle()}
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">archive</span>
                          <span>
                            {working
                              ? 'Đang đóng gói minh chứng…'
                              : `Gom ${selectedIds.length} minh chứng thành 1 tệp & đính kèm`}
                          </span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="report-evidence-uploader">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.zip,.docx,.png,.jpg,.jpeg"
                    className="sr-only"
                    aria-label="Chọn tệp minh chứng tải lên"
                    disabled={working || disabled}
                    onChange={e => void handleManualUpload(e)}
                  />
                  <div className="report-evidence-dropzone">
                    <span className="material-symbols-outlined" aria-hidden="true">cloud_upload</span>
                    <div>
                      <strong>Tải lên 1 tệp minh chứng tổng hợp của tuần</strong>
                      <p>Hỗ trợ PDF, DOCX, ZIP, PNG, JPG · Tài liệu/ảnh tối đa 20 MiB, tệp nén ZIP tối đa 500 MiB.</p>
                    </div>
                    <button
                      type="button"
                      className="report-button report-button--secondary"
                      disabled={working || disabled}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {working ? 'Đang tải lên…' : 'Chọn tệp từ máy tính'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {previewTarget && (
        <DocumentPreviewModal
          fileId={previewTarget.id}
          open={Boolean(previewTarget)}
          onClose={() => setPreviewTarget(null)}
          fileName={previewTarget.fileName}
          fileSize={previewTarget.sizeBytes}
          contentType={previewTarget.contentType}
          loadBlob={(signal) => fetchFileViaPreviewToken(previewTarget.id, signal)}
          loadSafePreview={(signal) => getFileSafePreview(previewTarget.id, signal)}
          onDownload={() => void saveProjectFile({
            id: previewTarget.id,
            parentType: 'REPORT',
            parentId: report.id,
            fileName: previewTarget.fileName,
            contentType: previewTarget.contentType,
            sizeBytes: previewTarget.sizeBytes,
            uploadedBy: 0,
            createdAt: '',
          })}
        />
      )}
    </section>
  )
}

function CandidateRow({
  candidate,
  checked,
  disabled,
  onToggle,
  onPreview,
}: {
  candidate: ProgressReportEvidenceCandidate
  checked: boolean
  disabled: boolean
  onToggle: () => void
  onPreview: () => void
}) {
  return (
    <li className={`report-evidence-candidate ${checked ? 'is-selected' : ''}`}>
      <label className="report-evidence-candidate-label">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={onToggle} />
        <span className="min-w-0 flex-1">
          <span className="report-evidence-candidate-top">
            <span className={`report-evidence-src-pill src-${candidate.sourceType.toLowerCase()}`}>
              {sourceTypeLabel(candidate.sourceType)}
            </span>
            {candidate.inReportWindow && <span className="report-evidence-window-pill">Trong tuần</span>}
            <strong className="truncate">{candidate.fileName}</strong>
          </span>
          <small className="report-evidence-candidate-meta">
            {candidate.sourceTitle} · {formatBytes(candidate.sizeBytes)}
            {candidate.uploadedByName ? ` · ${candidate.uploadedByName}` : ''}
          </small>
        </span>
      </label>
      <button
        type="button"
        className="report-evidence-preview-icon"
        aria-label={`Xem trước ${candidate.fileName}`}
        title="Xem trước tệp"
        onClick={onPreview}
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">visibility</span>
      </button>
    </li>
  )
}
