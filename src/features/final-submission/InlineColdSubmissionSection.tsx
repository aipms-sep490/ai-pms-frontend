import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import * as coldApi from '../../services/api/cold.api'
import type { ColdChecklist, ColdChecklistItem, ColdFile } from '../../services/api/cold.api'
import { getColdSubmissionFileSafePreview } from '../../services/api/office-preview.api'
import { HttpError } from '../../services/http/http-client'
import { DocumentPreviewModal } from '../../components/ui/DocumentPreviewModal'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { ScanStatusBadge } from '../../components/ui/ScanStatusBadge'
import { coldScopeLabel } from '../cold-reports/cold-types'
import { coldError } from '../cold-reports/cold-errors'

export interface ColdSummarySnapshot {
  applied: boolean
  status: string
  totalItems: number
  requiredTotal: number
  requiredDone: number
  submittedOrLockedCount: number
  allRequiredDone: boolean
}

interface InlineColdSubmissionSectionProps {
  projectId: number
  mode: 'student' | 'readonly'
  readOnlyLocked?: boolean
  fullPageLink?: string
  refreshKey?: number
  onChanged?: () => void
  onSummaryChange?: (summary: ColdSummarySnapshot | null) => void
}

const ACCEPTED_EXTENSIONS = '.pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.zip,.mp4'

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Chưa có'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Không xác định'
    : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
}

function formatBytes(value: number): string {
  return value < 1024 ? `${value} B` : value < 1024 * 1024 ? `${Math.ceil(value / 1024)} KB` : `${(value / 1024 / 1024).toFixed(1)} MB`
}

function itemStatusBadge(item: ColdChecklistItem): { label: string; className: string } {
  if (!item.latest) return { label: 'Chưa nộp', className: 'border-hairline bg-canvas text-ink-muted' }
  if (item.latest.status === 'LOCKED') return { label: 'Đã khóa', className: 'border-status-success-border bg-status-success-bg text-status-success-text' }
  if (item.latest.status === 'SUBMITTED') return { label: `Đã nộp v${item.latest.version}`, className: 'border-status-success-border bg-status-success-bg text-status-success-text' }
  return { label: `Bản nháp v${item.latest.version}`, className: 'border-status-warning-border bg-status-warning-bg text-status-warning-text' }
}

export function InlineColdSubmissionSection({
  projectId,
  mode,
  readOnlyLocked = false,
  fullPageLink,
  refreshKey = 0,
  onChanged,
  onSummaryChange,
}: InlineColdSubmissionSectionProps) {
  const inRouter = useInRouterContext()
  const [checklist, setChecklist] = useState<ColdChecklist | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyItemId, setBusyItemId] = useState<number | null>(null)
  const [downloadingFileKey, setDownloadingFileKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ submissionId: number; file: ColdFile } | null>(null)
  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({})

  const load = useCallback(async (silent = false) => {
    if (!Number.isInteger(projectId) || projectId <= 0 || typeof coldApi.getColdChecklist !== 'function') {
      setLoading(false)
      onSummaryChange?.(null)
      return
    }
    if (!silent) setLoading(true)
    try {
      const data = await coldApi.getColdChecklist(projectId)
      if (!data || !Array.isArray(data.items)) {
        setChecklist(null)
        onSummaryChange?.(null)
        return
      }
      setChecklist(data)
      setError(null)
      const requiredItems = data.items.filter(i => i.required)
      const requiredDone = requiredItems.filter(i => i.latest && (i.latest.status === 'SUBMITTED' || i.latest.status === 'LOCKED')).length
      const submittedOrLocked = data.items.filter(i => i.latest && (i.latest.status === 'SUBMITTED' || i.latest.status === 'LOCKED')).length
      onSummaryChange?.({
        applied: true,
        status: data.status,
        totalItems: data.items.length,
        requiredTotal: requiredItems.length,
        requiredDone,
        submittedOrLockedCount: submittedOrLocked,
        allRequiredDone: data.status === 'LOCKED' || requiredDone >= requiredItems.length,
      })
    } catch (reason) {
      if (reason instanceof HttpError && (reason.status === 404 || reason.status === 403)) {
        setChecklist(null)
        onSummaryChange?.({
          applied: false,
          status: 'NOT_APPLIED',
          totalItems: 0,
          requiredTotal: 0,
          requiredDone: 0,
          submittedOrLockedCount: 0,
          allRequiredDone: true,
        })
      } else {
        setChecklist(null)
        onSummaryChange?.(null)
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [projectId, onSummaryChange])

  useEffect(() => {
    void load(false)
  }, [load, refreshKey])

  const handleQuickUploadAndSubmit = async (item: ColdChecklistItem, file: File) => {
    setBusyItemId(item.id)
    setError(null)
    setNotice(null)
    try {
      let draft = item.latest
      if (!draft || draft.status !== 'DRAFT') {
        draft = await coldApi.saveColdDraft(item.id, {
          expectedLatestVersion: item.latest?.version ?? 0,
        })
      }
      const uploaded = await coldApi.uploadColdSubmissionFile(draft.id, file, draft.concurrencyToken)
      await coldApi.submitColdSubmission(uploaded.id, uploaded.concurrencyToken)
      setNotice(`Đã tải lên và nộp báo cáo Chấm nguội "${item.name}" thành công.`)
      await load(true)
      onChanged?.()
    } catch (reason) {
      setError(coldError(reason))
      await load(true)
    } finally {
      setBusyItemId(null)
      const input = fileInputRefs.current[item.id]
      if (input) input.value = ''
    }
  }

  const handleSubmitExistingDraft = async (item: ColdChecklistItem) => {
    if (!item.latest || item.latest.status !== 'DRAFT' || item.latest.files.length === 0) return
    setBusyItemId(item.id)
    setError(null)
    setNotice(null)
    try {
      await coldApi.submitColdSubmission(item.latest.id, item.latest.concurrencyToken)
      setNotice(`Đã nộp báo cáo Chấm nguội "${item.name}".`)
      await load(true)
      onChanged?.()
    } catch (reason) {
      setError(coldError(reason))
      await load(true)
    } finally {
      setBusyItemId(null)
    }
  }

  const handleDownload = async (submissionId: number, file: ColdFile) => {
    const key = `${submissionId}:${file.id}`
    setDownloadingFileKey(key)
    setError(null)
    try {
      const blob = await coldApi.downloadColdSubmissionFile(submissionId, file.id)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.fileName
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      setError(`Không thể tải tệp "${file.fileName}".`)
    } finally {
      setDownloadingFileKey(null)
    }
  }

  if (loading || !checklist) return null

  const items = checklist.items
  const requiredItems = items.filter(i => i.required)
  const requiredDone = requiredItems.filter(i => i.latest && (i.latest.status === 'SUBMITTED' || i.latest.status === 'LOCKED')).length
  const isColdLocked = checklist.status === 'LOCKED'
  const canEditItems = mode === 'student' && !readOnlyLocked && !isColdLocked

  return (
    <section
      className="workspace-surface workspace-surface-padding space-y-4"
      aria-label="Hồ sơ Chấm nguội theo chuyên ngành"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">fact_check</span>
            <h2 className="font-semibold text-ink">
              {mode === 'student' ? 'Hồ sơ Chấm nguội (Cold) theo chuyên ngành' : 'Hồ sơ Chấm nguội (Cold) đính kèm'}
            </h2>
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              isColdLocked
                ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                : requiredDone >= requiredItems.length
                  ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                  : 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
            }`}>
              {isColdLocked
                ? 'Đã khóa'
                : `Bắt buộc: ${requiredDone}/${requiredItems.length}`}
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Hạn nộp Chấm nguội: <strong>{formatDateTime(checklist.deadline)}</strong>
            {mode === 'student' && !isColdLocked
              ? ' · Bạn có thể tải tệp và nộp ngay tại đây; GVHD Chính sẽ ký khóa đồng thời cả Bàn giao cuối kỳ và Chấm nguội.'
              : ''}
          </p>
        </div>
        {fullPageLink && inRouter && (
          <Link
            to={fullPageLink}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/40 hover:text-primary"
          >
            <span>Mở trang Chấm nguội chi tiết</span>
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">open_in_new</span>
          </Link>
        )}
      </div>

      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}

      {items.length === 0 ? (
        <p className="rounded-lg border border-hairline bg-canvas p-4 text-sm text-ink-muted">
          Chưa có đầu mục báo cáo Chấm nguội trong phạm vi của bạn.
        </p>
      ) : (
        <ul className="space-y-2.5 text-sm">
          {items.map(item => {
            const badge = itemStatusBadge(item)
            const isBusy = busyItemId === item.id
            const canUploadHere = canEditItems && item.canWrite
            const hasDraftWithFiles = canUploadHere && item.latest?.status === 'DRAFT' && item.latest.files.length > 0
            return (
              <li key={item.id} className="rounded-xl border border-hairline bg-canvas p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-ink">{item.name}</strong>
                      <span className="rounded-full border border-hairline bg-card px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                        {item.required ? 'Bắt buộc' : 'Tùy chọn'}
                      </span>
                      <span className="rounded-full border border-hairline bg-card px-2 py-0.5 text-[11px] text-ink-muted">
                        {coldScopeLabel(item.scope)}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>
                      {badge.label}
                    </span>
                    {hasDraftWithFiles && (
                      <button
                        type="button"
                        disabled={busyItemId !== null}
                        onClick={() => void handleSubmitExistingDraft(item)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">check_circle</span>
                        <span>{isBusy ? 'Đang nộp…' : 'Bấm nộp ngay'}</span>
                      </button>
                    )}
                    {canUploadHere && (
                      <>
                        <input
                          ref={el => { fileInputRefs.current[item.id] = el }}
                          type="file"
                          accept={ACCEPTED_EXTENSIONS}
                          className="sr-only"
                          aria-label={`Chọn tệp cho báo cáo ${item.name}`}
                          onChange={e => {
                            const selected = e.target.files?.[0]
                            if (selected) void handleQuickUploadAndSubmit(item, selected)
                          }}
                        />
                        <button
                          type="button"
                          disabled={busyItemId !== null}
                          onClick={() => fileInputRefs.current[item.id]?.click()}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-primary/30 bg-primary-subtle px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">upload_file</span>
                          <span>
                            {isBusy
                              ? 'Đang tải & nộp…'
                              : item.latest?.status === 'SUBMITTED'
                                ? 'Nộp bản mới'
                                : 'Tải tệp & Nộp'}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {item.latest && item.latest.files.length > 0 ? (
                  <ul className="mt-2.5 space-y-1.5">
                    {item.latest.files.map(file => {
                      const dlKey = `${item.latest!.id}:${file.id}`
                      return (
                        <li
                          key={file.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-card px-3 py-2"
                        >
                          <button
                            type="button"
                            className="inline-flex min-h-8 min-w-0 flex-1 items-center gap-2 text-left text-xs font-semibold text-ink transition-colors hover:text-primary hover:underline"
                            onClick={() => setPreview({ submissionId: item.latest!.id, file })}
                            title="Nhấn để xem trước tài liệu"
                          >
                            <span className="material-symbols-outlined shrink-0 text-[16px] text-primary" aria-hidden="true">description</span>
                            <span className="truncate">{file.fileName}</span>
                            <span className="shrink-0 font-mono text-[11px] font-normal text-ink-muted">· {formatBytes(file.sizeBytes)}</span>
                            <ScanStatusBadge scanStatus={file.scanStatus} scanDetails={file.scanDetails} />
                          </button>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-primary/25 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                              onClick={() => setPreview({ submissionId: item.latest!.id, file })}
                            >
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">visibility</span>
                              <span>Xem trước</span>
                            </button>
                            <button
                              type="button"
                              disabled={downloadingFileKey !== null}
                              className="inline-flex min-h-8 items-center gap-1 rounded-md border border-hairline bg-card px-2.5 py-1 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/35 hover:text-primary disabled:opacity-50"
                              onClick={() => void handleDownload(item.latest!.id, file)}
                            >
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">download</span>
                              <span>{downloadingFileKey === dlKey ? 'Đang tải…' : 'Tải xuống'}</span>
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-ink-muted">
                    {canUploadHere ? 'Chưa có tệp nào — nhấn "Tải tệp & Nộp" để tải tài liệu lên ngay.' : 'Chưa có tệp đính kèm.'}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {preview && (
        <DocumentPreviewModal
          open
          fileId={preview.file.id}
          fileName={preview.file.fileName}
          fileSize={preview.file.sizeBytes}
          contentType={preview.file.contentType}
          loadBlob={signal => coldApi.downloadColdSubmissionFile(preview.submissionId, preview.file.id, signal)}
          loadSafePreview={signal => getColdSubmissionFileSafePreview(preview.submissionId, preview.file.id, signal)}
          onDownload={() => void handleDownload(preview.submissionId, preview.file)}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  )
}
