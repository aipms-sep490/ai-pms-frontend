import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import * as reportApi from '../../services/api/progress-reports.api'
import type {
  ProgressReportEvidenceCandidate,
  ProgressReportMeetingMinutes,
} from '../../services/api/progress-reports.api'
import {
  deleteProjectFile,
  fetchFileViaPreviewToken,
  getFileSafePreview,
  saveProjectFile,
  uploadProjectFile,
  type ProjectFile,
} from '../files/project-files-api'
import { DocumentPreviewModal } from '../../components/ui/DocumentPreviewModal'
import { Modal } from '../../components/ui/Modal'
import {
  getDocumentAnnotationSummary,
  type DocumentAnnotationDto,
  type DocumentAnnotationTargetSummaryDto,
} from '../../services/api/document-annotations.api'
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

function detectCandidateDisciplineBadge(candidate: ProgressReportEvidenceCandidate): 'IT' | 'MKT' | 'INT' | null {
  const raw = (
    (candidate as ProgressReportEvidenceCandidate & { disciplineCode?: string | null; majorCode?: string | null }).disciplineCode
    ?? (candidate as ProgressReportEvidenceCandidate & { disciplineCode?: string | null; majorCode?: string | null }).majorCode
    ?? ''
  ).trim().toUpperCase()
  if (raw === 'INT' || raw === 'INTEGRATION' || raw === 'IT_MKT') return 'INT'
  if (raw === 'MKT' || raw === 'MARKETING' || raw === 'DM' || raw === 'MC') return 'MKT'
  if (raw === 'IT' || raw === 'SE' || raw === 'AI' || raw === 'IA' || raw === 'IS') return 'IT'
  const text = `${candidate.sourceTitle ?? ''} ${candidate.fileName ?? ''}`.toUpperCase()
  if (/\bINT[-_\s]?\d*\b|\[INT\]|LIÊN NGÀNH|IT\s*[×x↔]\s*MKT/.test(text)) return 'INT'
  if (/\[MKT\]|\bMKT[-_\s]\d|\bMARKETING\b/.test(text)) return 'MKT'
  if (/\[IT\]|\[SE\]|\bSE[-_\s]\d|\bBACKEND\b|\bFRONTEND\b/.test(text)) return 'IT'
  return null
}

function fileIconName(fileName: string, contentType?: string): string {
  const lower = fileName.toLowerCase()
  const mime = (contentType ?? '').toLowerCase()
  if (lower.endsWith('.zip') || mime.includes('zip')) return 'folder_zip'
  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'picture_as_pdf'
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp)$/.test(lower)) return 'image'
  return 'description'
}

function getBundleBadgeLabel(file: ProjectFile): string | null {
  const lower = file.fileName.toLowerCase()
  if (!lower.endsWith('.zip')) return null
  if (lower.startsWith('minhchung_baocao_')) return 'Gói minh chứng tuần'
  if (lower.startsWith('bienbancuochop_baocao_')) return 'Gói biên bản cuộc họp'
  return null
}

function downloadMinutesTextFile(minutes: ProgressReportMeetingMinutes): void {
  const blob = new Blob(['\uFEFF', minutes.fullMinutesText], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = minutes.suggestedFileName || `BienBan_CuocHop_${minutes.meetingId}.txt`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

interface PreviewTarget {
  id: number
  fileName: string
  sizeBytes: number
  contentType: string
  initialAnnotationId?: number | null
}

export interface ReportFileAnnotationItem extends DocumentAnnotationDto {
  fileName: string
}

export function ReportEvidenceBundlePanel({
  report,
  actor,
  editable,
  disabled = false,
  routeBase,
  attachmentCount,
  onAttachmentsCountChange,
  onMeetingMinutesCountChange,
  onDocumentAnnotationsChange,
  externalOpenRequest,
}: {
  report: ReportDetail
  actor: ExecutionAccess['actor']
  editable: boolean
  disabled?: boolean
  routeBase?: string
  attachmentCount?: number
  onAttachmentsCountChange?: (count: number) => void
  onMeetingMinutesCountChange?: (count: number) => void
  onDocumentAnnotationsChange?: (items: ReportFileAnnotationItem[]) => void
  externalOpenRequest?: { fileId: number; annotationId?: number | null; seq: number } | null
}) {
  const [loading, setLoading] = useState(true)
  const [hasLoadedEvidence, setHasLoadedEvidence] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [attachedFiles, setAttachedFiles] = useState<ProjectFile[]>([])
  const [candidates, setCandidates] = useState<ProgressReportEvidenceCandidate[]>([])
  const [meetingMinutes, setMeetingMinutes] = useState<ProgressReportMeetingMinutes[]>([])
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [selectedMeetingIds, setSelectedMeetingIds] = useState<number[]>([])
  const [mode, setMode] = useState<'bundle' | 'upload'>('bundle')
  const [includeSummary, setIncludeSummary] = useState(true)
  const [replaceOldBundle, setReplaceOldBundle] = useState(true)
  const [working, setWorking] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [actionError, setActionError] = useState('')
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null)
  const [previewMinutes, setPreviewMinutes] = useState<ProgressReportMeetingMinutes | null>(null)
  const [copiedMinutesId, setCopiedMinutesId] = useState<number | null>(null)
  const [annotationSummaryByFileId, setAnnotationSummaryByFileId] = useState<Record<number, DocumentAnnotationTargetSummaryDto>>({})
  const [annotationRefreshSeq, setAnnotationRefreshSeq] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const initializedSelectionForReport = useRef<number | null>(null)
  const handledOpenSeqRef = useRef<number>(0)

  // Fetch inline document annotation summaries & published items for attached files of this report
  useEffect(() => {
    if (!report.projectId || attachedFiles.length === 0 || typeof getDocumentAnnotationSummary !== 'function') {
      setAnnotationSummaryByFileId({})
      onDocumentAnnotationsChange?.([])
      return
    }
    const controller = new AbortController()
    const fileIds = attachedFiles.map(f => f.id)
    const fileNameById = new Map(attachedFiles.map(f => [f.id, f.fileName]))
    void getDocumentAnnotationSummary(
      report.projectId,
      { targetType: 'PROJECT_FILE', targetIds: fileIds, includeItems: true },
      controller.signal,
    )
      .then(summary => {
        if (controller.signal.aborted || !summary) return
        const map: Record<number, DocumentAnnotationTargetSummaryDto> = {}
        for (const t of summary.targets ?? []) {
          map[t.targetId] = t
        }
        setAnnotationSummaryByFileId(map)
        const enriched: ReportFileAnnotationItem[] = (summary.items ?? []).map(item => ({
          ...item,
          fileName: fileNameById.get(item.targetId) ?? `Tệp #${item.targetId}`,
        }))
        onDocumentAnnotationsChange?.(enriched)
      })
      .catch(() => {
        // Optional annotation summary
      })
    return () => controller.abort()
  }, [report.projectId, attachedFiles, annotationRefreshSeq, onDocumentAnnotationsChange])

  // Honor external open requests (e.g., from "Phản hồi của GVHD" highlight list or URL ?openFile=)
  useEffect(() => {
    if (!externalOpenRequest || externalOpenRequest.seq === handledOpenSeqRef.current) return
    const targetFile = attachedFiles.find(f => f.id === externalOpenRequest.fileId)
    if (!targetFile) return
    handledOpenSeqRef.current = externalOpenRequest.seq
    setPreviewTarget({
      id: targetFile.id,
      fileName: targetFile.fileName,
      sizeBytes: targetFile.sizeBytes,
      contentType: targetFile.contentType,
      initialAnnotationId: externalOpenRequest.annotationId ?? null,
    })
  }, [externalOpenRequest, attachedFiles])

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
      const minutes = Array.isArray(data.meetingMinutes) ? data.meetingMinutes : []
      setAttachedFiles(files)
      setCandidates(cands)
      setMeetingMinutes(minutes)
      setHasLoadedEvidence(true)
      onAttachmentsCountChange?.(files.length)
      const activePeriodMinutesCount = editable
        ? minutes.filter(m => m.inReportWindow || m.includedInBundle).length
        : minutes.length
      onMeetingMinutesCountChange?.(activePeriodMinutesCount)

      if (initializedSelectionForReport.current !== report.id) {
        initializedSelectionForReport.current = report.id
        const inWindowFiles = cands.filter(c => c.inReportWindow).map(c => c.fileId)
        const inWindowMinutes = minutes.filter(m => m.inReportWindow).map(m => m.meetingId)
        if (inWindowFiles.length > 0 || inWindowMinutes.length > 0) {
          setSelectedIds(inWindowFiles)
          setSelectedMeetingIds(inWindowMinutes)
        } else {
          setSelectedIds(cands.slice(0, 10).map(c => c.fileId))
          setSelectedMeetingIds(minutes.slice(0, 5).map(m => m.meetingId))
        }
      } else {
        const validFileSet = new Set(cands.map(c => c.fileId))
        const validMeetingSet = new Set(minutes.map(m => m.meetingId))
        setSelectedIds(prev => prev.filter(id => validFileSet.has(id)))
        setSelectedMeetingIds(prev => prev.filter(id => validMeetingSet.has(id)))
      }
    } catch (reason) {
      if (!signal?.aborted) {
        setLoadError(humanizeHttpError(reason, 'Chưa tải được danh sách minh chứng đính kèm báo cáo.'))
      }
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [report.id, editable, onAttachmentsCountChange, onMeetingMinutesCountChange])

  useEffect(() => {
    setHasLoadedEvidence(false)
  }, [report.id])

  useEffect(() => {
    const controller = new AbortController()
    void loadEvidence(controller.signal)
    return () => controller.abort()
  }, [loadEvidence, report.status])

  const inWindowCandidates = useMemo(() => candidates.filter(c => c.inReportWindow), [candidates])
  const otherCandidates = useMemo(() => candidates.filter(c => !c.inReportWindow), [candidates])
  const inWindowMinutes = useMemo(() => meetingMinutes.filter(m => m.inReportWindow), [meetingMinutes])
  const otherMinutes = useMemo(() => meetingMinutes.filter(m => !m.inReportWindow), [meetingMinutes])
  const totalSelectableCount = candidates.length + meetingMinutes.length
  const totalSelectedCount = selectedIds.length + selectedMeetingIds.length
  const inWindowTotalCount = inWindowCandidates.length + inWindowMinutes.length
  const otherTotalCount = otherCandidates.length + otherMinutes.length

  const selectedTotalBytes = useMemo(() => {
    const selectedFileSet = new Set(selectedIds)
    const selectedMeetingSet = new Set(selectedMeetingIds)
    const fileBytes = candidates.filter(c => selectedFileSet.has(c.fileId)).reduce((sum, c) => sum + c.sizeBytes, 0)
    const minutesBytes = meetingMinutes.filter(m => selectedMeetingSet.has(m.meetingId)).reduce((sum, m) => sum + m.estimatedSizeBytes, 0)
    return fileBytes + minutesBytes
  }, [candidates, meetingMinutes, selectedIds, selectedMeetingIds])

  const toggleCandidate = (fileId: number) => {
    setSelectedIds(prev => prev.includes(fileId) ? prev.filter(id => id !== fileId) : [...prev, fileId])
  }

  const toggleMeetingMinutes = (meetingId: number) => {
    setSelectedMeetingIds(prev => prev.includes(meetingId) ? prev.filter(id => id !== meetingId) : [...prev, meetingId])
  }

  const handleSelectInWindow = () => {
    setSelectedIds(inWindowCandidates.map(c => c.fileId))
    setSelectedMeetingIds(inWindowMinutes.map(m => m.meetingId))
  }

  const handleSelectAll = () => {
    const pickedMeetings = meetingMinutes.slice(0, 50).map(m => m.meetingId)
    const remainingSlots = Math.max(0, 50 - pickedMeetings.length)
    const pickedFiles = candidates.slice(0, remainingSlots).map(c => c.fileId)
    setSelectedMeetingIds(pickedMeetings)
    setSelectedIds(pickedFiles)
  }

  const handleClearSelection = () => {
    setSelectedIds([])
    setSelectedMeetingIds([])
  }

  const handleBundle = async () => {
    if (!editable || working || disabled || totalSelectedCount === 0) return
    setWorking(true)
    setActionError('')
    setStatusMessage('')
    setWarnings([])
    try {
      const payload: reportApi.BundleProgressReportEvidenceRequest = {
        fileIds: selectedIds,
        includeReportSummary: includeSummary,
        replacePreviousBundles: replaceOldBundle,
        ...(selectedMeetingIds.length > 0 ? { meetingIds: selectedMeetingIds } : {}),
      }
      const res = await reportApi.bundleProgressReportEvidence(report.id, payload)
      setStatusMessage(
        `Đã gom ${res.includedFileCount} minh chứng thành tệp "${res.bundleFile.fileName}" và đính kèm vào báo cáo.`
        + (res.replacedPreviousCount > 0 ? ' Gói cũ đã được cập nhật thay thế.' : ''),
      )
      setWarnings(res.warnings ?? [])
      await loadEvidence()
    } catch (reason) {
      setActionError(humanizeHttpError(reason, 'Chưa gom được gói minh chứng tuần. Hãy kiểm tra lại các mục đã chọn.'))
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

  const handleCopyMinutes = async (minutes: ProgressReportMeetingMinutes) => {
    try {
      await navigator.clipboard?.writeText(minutes.fullMinutesText)
      setCopiedMinutesId(minutes.meetingId)
      window.setTimeout(() => {
        setCopiedMinutesId(current => (current === minutes.meetingId ? null : current))
      }, 2000)
    } catch {
      // Clipboard unavailable in restricted context.
    }
  }

  const fallbackAttachmentCount = attachmentCount ?? report.attachmentCount ?? 0
  const displayedAttachmentCount = hasLoadedEvidence ? attachedFiles.length : fallbackAttachmentCount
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
            <span>Hồ sơ minh chứng &amp; biên bản cuộc họp tuần</span>
          </h2>
          <p className="report-editor-subtitle">
            {editable
              ? `Gom tệp minh chứng và biên bản cuộc họp trong kỳ (${periodRange}) thành 1 tệp (.zip) hoặc tải tệp tổng hợp để gửi kèm báo cáo cho GVHD xem và nhận xét.`
              : actor === 'supervisor' || actor === 'mentor'
                ? 'Tệp minh chứng và biên bản cuộc họp trong kỳ nhóm gửi kèm báo cáo tuần để bạn đối chiếu và nhận xét.'
                : 'Tệp minh chứng và biên bản cuộc họp đã đính kèm cùng báo cáo tuần (đã khóa sau khi nộp).'}
          </p>
        </div>
        <div className="report-evidence-head-badges">
          {meetingMinutes.length > 0 && (
            <span className="report-evidence-count has-minutes">
              {editable ? inWindowMinutes.length : meetingMinutes.length} biên bản họp
            </span>
          )}
          <span className={`report-evidence-count ${displayedAttachmentCount > 0 ? 'has-files' : ''}`}>
            {loading && !hasLoadedEvidence && displayedAttachmentCount === 0
              ? 'Đang kiểm tra tệp…'
              : `${displayedAttachmentCount} tệp đính kèm`}
          </span>
        </div>
      </div>

      {statusMessage && <p role="status" className="report-notice report-notice--success report-evidence-alert">{statusMessage}</p>}
      {warnings.length > 0 && (
        <ul className="report-evidence-warnings" role="status">
          {warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}
      {actionError && <p role="alert" className="report-notice report-notice--error report-evidence-alert">{actionError}</p>}

      {loading ? (
        <div role="status" aria-busy="true" className="space-y-2.5 py-1">
          <p className="report-help">
            {fallbackAttachmentCount > 0
              ? `Đang tải danh sách minh chứng của báo cáo (${fallbackAttachmentCount} tệp đính kèm)…`
              : 'Đang tải danh sách minh chứng của báo cáo…'}
          </p>
          <div className="space-y-2" aria-hidden="true">
            <div className="h-12 w-full animate-pulse rounded-lg border border-hairline bg-canvas" />
            {fallbackAttachmentCount > 1 && (
              <div className="h-12 w-full animate-pulse rounded-lg border border-hairline bg-canvas" />
            )}
          </div>
        </div>
      ) : loadError ? (
        <div className="report-evidence-error-row">
          <p role="alert" className="report-validation">
            {loadError}
            {!hasLoadedEvidence && fallbackAttachmentCount > 0
              ? ` (Báo cáo hiện ghi nhận ${fallbackAttachmentCount} tệp đính kèm.)`
              : ''}
          </p>
          <button type="button" className="report-button report-button--secondary min-h-10" onClick={() => void loadEvidence()}>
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
                    ? 'Chưa có tệp minh chứng nào đính kèm. Hãy gom các minh chứng & biên bản cuộc họp tuần thành 1 tệp (.zip) hoặc tải tệp từ máy bên dưới.'
                    : 'Báo cáo tuần này chưa có tệp minh chứng đính kèm.'}
                </p>
              </div>
            ) : (
              <ul className="report-evidence-file-list" aria-label="Tệp minh chứng đã đính kèm">
                {attachedFiles.map(file => {
                  const bundleBadge = getBundleBadgeLabel(file)
                  const annSummary = annotationSummaryByFileId[file.id]
                  const openAnnCount = annSummary?.openCount ?? 0
                  const resolvedAnnCount = annSummary?.resolvedCount ?? 0
                  const verifiedAnnCount = annSummary?.verifiedCount ?? 0
                  const draftAnnCount = annSummary?.draftCount ?? 0
                  return (
                    <li key={file.id} className={`report-evidence-file-card ${bundleBadge ? 'is-bundle' : ''}`}>
                      <div className="report-evidence-file-main">
                        <span className="report-evidence-file-icon material-symbols-outlined" aria-hidden="true">
                          {fileIconName(file.fileName, file.contentType)}
                        </span>
                        <div className="min-w-0">
                          <div className="report-evidence-file-title-row">
                            <strong className="truncate">{file.fileName}</strong>
                            {bundleBadge && <span className="report-evidence-bundle-pill">{bundleBadge}</span>}
                            {openAnnCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setPreviewTarget({
                                  id: file.id,
                                  fileName: file.fileName,
                                  sizeBytes: file.sizeBytes,
                                  contentType: file.contentType,
                                  initialAnnotationId: annSummary?.firstOpenAnnotationId ?? annSummary?.firstAnnotationId ?? null,
                                })}
                                className="inline-flex items-center gap-1 rounded-full border border-status-error-border bg-status-error-bg px-2.5 py-0.5 text-xs font-semibold text-status-error-text hover:opacity-90"
                              >
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">border_color</span>
                                <span>{openAnnCount} góp ý cần sửa</span>
                              </button>
                            )}
                            {openAnnCount === 0 && resolvedAnnCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setPreviewTarget({
                                  id: file.id,
                                  fileName: file.fileName,
                                  sizeBytes: file.sizeBytes,
                                  contentType: file.contentType,
                                  initialAnnotationId: annSummary?.firstAnnotationId ?? null,
                                })}
                                className="inline-flex items-center gap-1 rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning-text hover:opacity-90"
                              >
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">hourglass_top</span>
                                <span>{resolvedAnnCount} đã báo sửa (chờ GV duyệt)</span>
                              </button>
                            )}
                            {openAnnCount === 0 && resolvedAnnCount === 0 && verifiedAnnCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success-text">
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">verified</span>
                                <span>{verifiedAnnCount} góp ý đã đạt</span>
                              </span>
                            )}
                            {draftAnnCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-muted">
                                {draftAnnCount} nháp chưa gửi
                              </span>
                            )}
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
                            initialAnnotationId: annSummary?.firstOpenAnnotationId ?? annSummary?.firstAnnotationId ?? null,
                          })}
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">visibility</span>
                          <span>{openAnnCount > 0 ? 'Xem góp ý' : 'Xem trước'}</span>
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

          {/* 1b. Read-only Meeting Minutes List (visible to Supervisors/Mentors AND Students on submitted/reviewed reports) */}
          {!editable && meetingMinutes.length > 0 && (
            <div id="report-meeting-minutes-section" className="report-evidence-minutes-section">
              <div className="report-evidence-minutes-head">
                <h3>
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">event_note</span>
                  <span>Biên bản cuộc họp trong kỳ báo cáo ({meetingMinutes.length})</span>
                </h3>
                <small>Gửi trực tiếp từ biên bản sau cuộc họp của nhóm để GVHD xem ngay không cần giải nén.</small>
              </div>
              <ul className="report-evidence-file-list" aria-label="Biên bản cuộc họp trong kỳ báo cáo">
                {meetingMinutes.map(minutes => (
                  <li key={minutes.meetingId} className="report-evidence-file-card is-minutes">
                    <div className="report-evidence-file-main">
                      <span className="report-evidence-file-icon report-evidence-file-icon--minutes material-symbols-outlined" aria-hidden="true">
                        assignment
                      </span>
                      <div className="min-w-0">
                        <div className="report-evidence-file-title-row">
                          <strong className="truncate">{minutes.title}</strong>
                          <span className="report-evidence-src-pill src-meeting-minutes">{minutes.sourceLabel}</span>
                          {minutes.isLocked && <span className="report-evidence-lock-pill">Đã khóa</span>}
                          {minutes.includedInBundle && <span className="report-evidence-window-pill">Đã gồm trong gói ZIP</span>}
                        </div>
                        <small>
                          {formatDateTimeVn(minutes.startAt)} · {formatBytes(minutes.estimatedSizeBytes)}
                        </small>
                        {minutes.summaryPreview && (
                          <p className="report-evidence-minutes-preview">{minutes.summaryPreview}</p>
                        )}
                      </div>
                    </div>
                    <div className="report-evidence-file-actions">
                      <button
                        type="button"
                        className="report-button report-button--secondary report-evidence-btn-sm"
                        onClick={() => setPreviewMinutes(minutes)}
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">visibility</span>
                        <span>Xem biên bản</span>
                      </button>
                      <button
                        type="button"
                        className="report-button report-button--secondary report-evidence-btn-sm"
                        onClick={() => downloadMinutesTextFile(minutes)}
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">download</span>
                        <span>Tải (.txt)</span>
                      </button>
                      {routeBase && (
                        <Link
                          to={`${routeBase}/meetings/${minutes.meetingId}`}
                          className="report-button report-button--secondary report-evidence-btn-sm"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">open_in_new</span>
                          <span>Mở cuộc họp</span>
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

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
                  {totalSelectableCount === 0 ? (
                    <div className="report-evidence-empty">
                      <span className="material-symbols-outlined" aria-hidden="true">folder_open</span>
                      <p>
                        Chưa có tệp minh chứng hoặc biên bản cuộc họp nào trong đồ án để gom.
                        Bạn có thể chuyển sang tab <strong>Tải lên 1 tệp từ máy tính</strong> hoặc lưu biên bản sau cuộc họp / đính kèm minh chứng trong từng Công việc trước.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="report-evidence-toolbar">
                        <span className="report-evidence-selection-info">
                          Đã chọn <strong>{totalSelectedCount}/{totalSelectableCount}</strong> mục
                          {selectedMeetingIds.length > 0 ? ` (gồm ${selectedMeetingIds.length} biên bản cuộc họp)` : ''}
                          {' '}({formatBytes(selectedTotalBytes)})
                        </span>
                        <div className="report-evidence-quick-select">
                          {inWindowTotalCount > 0 && (
                            <button
                              type="button"
                              className="report-evidence-link-btn"
                              disabled={working || disabled}
                              onClick={handleSelectInWindow}
                            >
                              Chọn trong tuần ({inWindowTotalCount})
                            </button>
                          )}
                          <button
                            type="button"
                            className="report-evidence-link-btn"
                            disabled={working || disabled}
                            onClick={handleSelectAll}
                          >
                            Chọn tất cả
                          </button>
                          <button
                            type="button"
                            className="report-evidence-link-btn"
                            disabled={working || disabled || totalSelectedCount === 0}
                            onClick={handleClearSelection}
                          >
                            Bỏ chọn
                          </button>
                        </div>
                      </div>

                      {inWindowTotalCount > 0 ? (
                        <div id="report-meeting-minutes-section" className="report-evidence-group">
                          <p className="report-evidence-group-title">
                            Minh chứng &amp; biên bản phát sinh trong kỳ {periodRange} ({inWindowTotalCount})
                          </p>
                          <ul className="report-evidence-candidate-list">
                            {inWindowMinutes.map(minutes => (
                              <MeetingMinutesRow
                                key={`minutes-${minutes.meetingId}`}
                                minutes={minutes}
                                checked={selectedMeetingIds.includes(minutes.meetingId)}
                                disabled={working || disabled}
                                onToggle={() => toggleMeetingMinutes(minutes.meetingId)}
                                onPreview={() => setPreviewMinutes(minutes)}
                              />
                            ))}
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
                          Chưa có tệp hoặc biên bản cuộc họp mới trong khoảng thời gian {periodRange}. Bạn có thể chọn minh chứng sẵn có của đồ án bên dưới.
                        </p>
                      )}

                      {otherTotalCount > 0 && (
                        <details className="report-evidence-other-group" open={inWindowTotalCount === 0}>
                          <summary>
                            Minh chứng &amp; biên bản khác của đồ án ({otherTotalCount})
                          </summary>
                          <ul className="report-evidence-candidate-list">
                            {otherMinutes.map(minutes => (
                              <MeetingMinutesRow
                                key={`minutes-${minutes.meetingId}`}
                                minutes={minutes}
                                checked={selectedMeetingIds.includes(minutes.meetingId)}
                                disabled={working || disabled}
                                onToggle={() => toggleMeetingMinutes(minutes.meetingId)}
                                onPreview={() => setPreviewMinutes(minutes)}
                              />
                            ))}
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

                      {inWindowMinutes.length > 0 && (
                        <p className="report-help report-evidence-minutes-hint">
                          Biên bản cuộc họp trong kỳ sẽ được đóng gói vào thư mục <code>03_CuocHop/</code> trong tệp ZIP — và nếu chưa gom thủ công, hệ thống vẫn tự động gửi kèm cho GVHD chính khi trưởng nhóm bấm <strong>Nộp cho GVHD</strong>.
                        </p>
                      )}

                      <div className="report-evidence-submit-row">
                        <button
                          type="button"
                          className="report-button"
                          disabled={working || disabled || totalSelectedCount === 0}
                          onClick={() => void handleBundle()}
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">archive</span>
                          <span>
                            {working
                              ? 'Đang đóng gói minh chứng…'
                              : `Gom ${totalSelectedCount} minh chứng thành 1 tệp & đính kèm`}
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
          onClose={() => {
            setPreviewTarget(null)
            setAnnotationRefreshSeq(seq => seq + 1)
          }}
          fileName={previewTarget.fileName}
          fileSize={previewTarget.sizeBytes}
          contentType={previewTarget.contentType}
          loadBlob={(signal) => fetchFileViaPreviewToken(previewTarget.id, signal)}
          loadSafePreview={(signal) => getFileSafePreview(previewTarget.id, signal)}
          annotationContext={{
            projectId: report.projectId,
            targetType: 'PROJECT_FILE',
            targetId: previewTarget.id,
            fileVersion: 1,
            initialAnnotationId: previewTarget.initialAnnotationId ?? null,
          }}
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

      <Modal
        open={Boolean(previewMinutes)}
        title={previewMinutes ? `Biên bản cuộc họp: ${previewMinutes.title}` : 'Biên bản cuộc họp'}
        description={
          previewMinutes
            ? `${previewMinutes.sourceLabel} · ${formatDateTimeVn(previewMinutes.startAt)} · ${previewMinutes.suggestedFileName}`
            : undefined
        }
        onClose={() => setPreviewMinutes(null)}
        className="report-minutes-modal"
      >
        {previewMinutes && (
          <div className="report-minutes-modal-body">
            <div className="report-minutes-modal-actions">
              <button
                type="button"
                className="report-button report-button--secondary report-evidence-btn-sm"
                onClick={() => void handleCopyMinutes(previewMinutes)}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">content_copy</span>
                <span>{copiedMinutesId === previewMinutes.meetingId ? 'Đã sao chép ✓' : 'Sao chép nội dung'}</span>
              </button>
              <button
                type="button"
                className="report-button report-button--secondary report-evidence-btn-sm"
                onClick={() => downloadMinutesTextFile(previewMinutes)}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">download</span>
                <span>Tải biên bản (.txt)</span>
              </button>
              {routeBase && (
                <Link
                  to={`${routeBase}/meetings/${previewMinutes.meetingId}`}
                  className="report-button report-button--secondary report-evidence-btn-sm"
                  onClick={() => setPreviewMinutes(null)}
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">open_in_new</span>
                  <span>Mở chi tiết cuộc họp</span>
                </Link>
              )}
            </div>
            <pre className="report-minutes-modal-pre">{previewMinutes.fullMinutesText}</pre>
          </div>
        )}
      </Modal>
    </section>
  )
}

function MeetingMinutesRow({
  minutes,
  checked,
  disabled,
  onToggle,
  onPreview,
}: {
  minutes: ProgressReportMeetingMinutes
  checked: boolean
  disabled: boolean
  onToggle: () => void
  onPreview: () => void
}) {
  return (
    <li className={`report-evidence-candidate is-meeting-minutes ${checked ? 'is-selected' : ''}`}>
      <label className="report-evidence-candidate-label">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={onToggle} />
        <span className="min-w-0 flex-1">
          <span className="report-evidence-candidate-top">
            <span className="report-evidence-src-pill src-meeting-minutes">
              {minutes.sourceLabel}
            </span>
            {minutes.inReportWindow && <span className="report-evidence-window-pill">Trong tuần</span>}
            {minutes.includedInBundle && <span className="report-evidence-bundled-pill">Đã gồm trong gói</span>}
            <strong className="truncate">{minutes.title}</strong>
          </span>
          <small className="report-evidence-candidate-meta">
            {formatDateTimeVn(minutes.startAt)} · {minutes.suggestedFileName} · {formatBytes(minutes.estimatedSizeBytes)}
          </small>
          {minutes.summaryPreview && (
            <span className="report-evidence-candidate-snippet">{minutes.summaryPreview}</span>
          )}
        </span>
      </label>
      <button
        type="button"
        className="report-evidence-preview-icon"
        aria-label={`Xem biên bản ${minutes.title}`}
        title="Xem đầy đủ biên bản cuộc họp"
        onClick={onPreview}
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">visibility</span>
      </button>
    </li>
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
  const disciplineBadge = candidate.sourceType === 'TASK' ? detectCandidateDisciplineBadge(candidate) : null
  return (
    <li className={`report-evidence-candidate ${checked ? 'is-selected' : ''}`}>
      <label className="report-evidence-candidate-label">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={onToggle} />
        <span className="min-w-0 flex-1">
          <span className="report-evidence-candidate-top">
            <span className={`report-evidence-src-pill src-${candidate.sourceType.toLowerCase()}`}>
              {sourceTypeLabel(candidate.sourceType)}
            </span>
            {disciplineBadge && (
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-xs font-bold ${
                  disciplineBadge === 'MKT'
                    ? 'border-hairline bg-tag-mkt-bg text-tag-mkt'
                    : disciplineBadge === 'INT'
                      ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                      : 'border-hairline bg-tag-se-bg text-tag-se'
                }`}
              >
                {disciplineBadge}
              </span>
            )}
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
