import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import type { StudentGateRequirement } from '../types/review-gates.types'
import { safeEvidenceLink } from '../utils/evidence-link'
import { requirementTypeLabel } from '../utils/review-gate-labels'
import { displayLabel } from '../../../components/ui/display-label'
import { reviewGateError } from '../utils/review-gate-error'
import { getUploadPolicy, uploadPolicyLabel, validateUploadFile, type UploadPolicy } from '../../../services/api/upload-policies.api'

export interface ReviewSubmissionPayload {
  artifactName: string
  notes: string
  mode: 'file' | 'link'
  file?: File | null
  linkUrl?: string
}

interface ReviewSubmissionModalProps {
  open: boolean
  onClose: () => void
  requirement: StudentGateRequirement | null
  gateCode: string
  isLeader: boolean
  canSubmit?: boolean
  blockingMessage?: string
  onSubmit: (payload: ReviewSubmissionPayload) => Promise<void>
  onReload?: () => Promise<void>
  revisionRequired?: boolean
}

export function ReviewSubmissionModal(props: ReviewSubmissionModalProps) {
  if (!props.requirement) return null
  return (
    <ReviewSubmissionModalBody
      key={`${props.requirement.id}:${props.requirement.type}:${props.open ? 'open' : 'closed'}`}
      {...props}
      requirement={props.requirement}
    />
  )
}

function ReviewSubmissionModalBody({
  open,
  onClose,
  requirement,
  gateCode,
  isLeader,
  canSubmit,
  blockingMessage,
  onSubmit,
  onReload,
  revisionRequired = false,
}: Omit<ReviewSubmissionModalProps, 'requirement'> & { requirement: StudentGateRequirement }) {
  const isPermitted = canSubmit !== undefined ? canSubmit : isLeader
  const externalLinkRequired = requirement.type === 'EXTERNAL_LINK' || requirement.type === 'LINK'
  const [submissionMode, setSubmissionMode] = useState<'file' | 'link'>(externalLinkRequired ? 'link' : 'file')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [artifactName, setArtifactName] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)
  const sending = useRef(false)
  const [uploadPolicy, setUploadPolicy] = useState<UploadPolicy | null>(null)
  const [policyState, setPolicyState] = useState<'loading' | 'ready' | 'unavailable'>('loading')

  useEffect(() => {
    if (!open || externalLinkRequired) return
    let active = true
    setPolicyState('loading')
    void getUploadPolicy('REVIEW_GATE_EVIDENCE').then(policy => {
      if (!active) return
      setUploadPolicy(policy)
      setPolicyState(policy ? 'ready' : 'unavailable')
    }).catch(() => { if (active) { setUploadPolicy(null); setPolicyState('unavailable') } })
    return () => { active = false }
  }, [open, externalLinkRequired])

  const currentVer = requirement.latestArtifact?.version ?? 0
  const nextVer = currentVer + 1
  const isRevision = revisionRequired || requirement.verificationStatus === 'REJECTED'

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  }

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase()
    if (ext === 'pdf') return 'picture_as_pdf'
    if (['zip', '7z', 'tar', 'gz'].includes(ext || '')) return 'folder_zip'
    if (['docx'].includes(ext || '')) return 'description'
    if (['png', 'jpg', 'jpeg', 'webp'].includes(ext || '')) return 'image'
    if (['xls', 'xlsx'].includes(ext || '')) return 'table_chart'
    return 'draft'
  }

  const handleFileSelect = (file: File) => {
    const policyError = validateUploadFile(file, policyState === 'ready' ? uploadPolicy : null)
    if (policyError) { setSelectedFile(null); setError(policyError); return }
    setSelectedFile(file)
    setArtifactName(file.name)
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (sending.current) return
    if (!isPermitted) {
      setError(blockingMessage || 'Bạn không có thẩm quyền nộp hồ sơ review hoặc yêu cầu này đang bị chặn.')
      return
    }
    if (submissionMode === 'link' && (!externalLinkRequired || !safeEvidenceLink(artifactName.trim()))) {
      setLinkError('Vui lòng nhập liên kết HTTPS tuyệt đối có tên miền hợp lệ, không chứa thông tin đăng nhập.')
      return
    }
    setLinkError(null)
    if (!artifactName.trim()) {
      setError('Vui lòng chọn tệp tải lên hoặc nhập tên/liên kết minh chứng.')
      return
    }
    if (submissionMode === 'file' && !selectedFile) {
      setError('Vui lòng chọn tệp minh chứng thực tế.')
      return
    }
    if (submissionMode === 'file' && selectedFile) {
      const policyError = validateUploadFile(selectedFile, policyState === 'ready' ? uploadPolicy : null)
      if (policyError) { setError(policyError); return }
    }
    if (!notes.trim()) {
      setError('Vui lòng nhập ghi chú hoặc giải trình nội dung nộp.')
      return
    }

    try {
      sending.current = true
      setBusy(true)
      setError(null)
      await onSubmit({
        artifactName: artifactName.trim(),
        notes: notes.trim(),
        mode: submissionMode,
        file: selectedFile,
        linkUrl: submissionMode === 'link' ? artifactName.trim() : undefined,
      })
      setSelectedFile(null)
      setArtifactName('')
      setNotes('')
      onClose()
    } catch (err) {
      setConflict(err instanceof HttpError && err.status === 409)
      setError(reviewGateError(err))
    } finally {
      setBusy(false)
      sending.current = false
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${isRevision ? 'Nộp bản sửa đổi' : 'Nộp minh chứng'} · ${requirement.code}`}
      description={`Cập nhật minh chứng học thuật cho đợt thẩm định ${gateCode}`}
      busy={busy}
    >
      <form onSubmit={handleSubmit} noValidate className="review-submission-form space-y-4">
        {!isPermitted && (
          <div className="flex items-start gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs font-semibold text-status-warning-text">
            <span className="material-symbols-outlined mt-0.5 shrink-0 text-[16px]" aria-hidden="true">warning</span>
            <span><strong>Quyền hạn:</strong> {blockingMessage || 'Bạn đang xem với vai trò Thành viên (Student Member). Quyền nộp hồ sơ review và bản sửa đổi chính thức thuộc về Trưởng nhóm (Student Leader).'}</span>
          </div>
        )}

        <div className="rounded-xl border border-hairline bg-canvas p-3.5 text-xs text-ink-soft space-y-1.5">
          <div className="flex justify-between">
            <span className="font-semibold text-ink-muted">Yêu cầu:</span>
            <span className="font-bold text-ink">{requirement.title}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-semibold text-ink-muted">Loại minh chứng:</span>
            <span className="font-medium text-ink">{requirementTypeLabel(requirement.type)} · {displayLabel(requirement.scope)}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-semibold text-ink-muted">Phiên bản sẽ tạo:</span>
            <span className="font-bold text-primary">v{nextVer} (Bản mới)</span>
          </div>
          {requirement.reviewerFeedback && (
            <div className="mt-2 rounded-md border border-status-error-border bg-status-error-bg p-2 text-status-error-text">
              <strong>Phản hồi của Reviewer:</strong> {requirement.reviewerFeedback}
            </div>
          )}
        </div>

        {/* Tab switcher: File upload vs Link */}
        <div className="flex border-b border-hairline text-xs font-semibold">
          {!externalLinkRequired && <button
            type="button"
            onClick={() => setSubmissionMode('file')}
            disabled={busy}
            className={`flex min-h-11 items-center gap-1.5 pb-2.5 px-3 border-b-2 transition-colors cursor-pointer ${
              submissionMode === 'file'
                ? 'border-primary text-primary font-bold'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">upload_file</span>
            Tải tệp lên
          </button>}
          {externalLinkRequired && <button
            type="button"
            disabled={busy}
            onClick={() => setSubmissionMode('link')}
            className={`flex min-h-11 items-center gap-1.5 pb-2.5 px-3 border-b-2 transition-colors cursor-pointer ${
              submissionMode === 'link'
                ? 'border-primary text-primary font-bold'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">link</span>
            Liên kết ngoài (Git PR / Cloud)
          </button>}
        </div>

        {submissionMode === 'file' ? (
          <div className="space-y-3">
            <p role="status" className="text-xs text-ink-soft">{policyState === 'ready' && uploadPolicy ? uploadPolicyLabel(uploadPolicy) : policyState === 'loading' ? 'Đang tải giới hạn tệp từ máy chủ…' : 'Chưa tải được chính sách tệp. Máy chủ sẽ kiểm tra giới hạn và định dạng khi gửi.'}</p>
            {!selectedFile ? (
              <div
                role="button"
                tabIndex={isPermitted && !busy ? 0 : -1}
                aria-label="Chọn tệp minh chứng"
                aria-disabled={!isPermitted || busy}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && isPermitted && !busy) {
                    e.preventDefault()
                    fileInputRef.current?.click()
                  }
                }}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
                onDragLeave={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node)) return; setIsDragging(false) }}
                onDrop={(e) => {
                  e.preventDefault()
                  setIsDragging(false)
                  if (!isPermitted || busy) return
                  const dropped = e.dataTransfer.files?.[0]
                  if (dropped) handleFileSelect(dropped)
                }}
                onClick={() => {
                  if (isPermitted && !busy) fileInputRef.current?.click()
                }}
                className={`relative cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-all ${
                  isDragging
                    ? 'border-primary bg-primary/5 scale-[1.01]'
                    : 'border-hairline hover:border-primary/60 hover:bg-canvas'
                } ${!isPermitted || busy ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label="Tệp minh chứng"
                  className="hidden"
                  disabled={!isPermitted || busy}
                  accept={uploadPolicy?.allowedExtensions.join(',') || undefined}
                  onChange={(e) => {
                    const picked = e.target.files?.[0]
                    if (picked) handleFileSelect(picked)
                  }}
                />
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-subtle text-primary mb-3">
                  <span className="material-symbols-outlined text-[28px]" aria-hidden="true">cloud_upload</span>
                </div>
                <p className="text-xs font-semibold text-ink">
                  Kéo thả tệp minh chứng vào đây, hoặc <span className="text-primary underline">chọn từ thiết bị</span>
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {policyState === 'ready' && uploadPolicy ? uploadPolicyLabel(uploadPolicy) : 'Giới hạn và định dạng sẽ do máy chủ xác nhận khi gửi.'}
                </p>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-card border border-primary/20 text-primary shadow-xs">
                    <span className="material-symbols-outlined text-[22px]" aria-hidden="true">{getFileIcon(selectedFile.name)}</span>
                  </div>
                  <div className="min-w-0">
                    <strong className="block text-xs font-semibold text-ink truncate" title={selectedFile.name}>
                      {selectedFile.name}
                    </strong>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-ink-muted">{formatFileSize(selectedFile.size)}</span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-success-text bg-status-success-bg px-1.5 py-0.5 rounded-full border border-status-success-border">
                        <span className="material-symbols-outlined text-[12px]" aria-hidden="true">check</span> Sẵn sàng tải lên
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!isPermitted || busy}
                    onClick={() => { setSelectedFile(null); setArtifactName('') }}
                    className="text-xs font-medium text-primary hover:underline px-2 py-1 cursor-pointer"
                  >
                    Đổi tệp
                  </button>
                  <button
                    type="button"
                    disabled={!isPermitted || busy}
                    onClick={() => { setSelectedFile(null); setArtifactName('') }}
                    aria-label="Hủy chọn tệp"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-canvas hover:text-ink-soft transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
                  </button>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="evidence-filename" className="block text-xs font-bold text-ink-soft">
                Tên hiển thị tài liệu minh chứng <span className="text-status-error-text">*</span>
              </label>
              <input
                id="evidence-filename"
                type="text"
                required
                aria-required="true"
                disabled={!isPermitted || busy}
                value={artifactName}
                onChange={(e) => setArtifactName(e.target.value)}
                placeholder="Ví dụ: SDD_v3.pdf"
                className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-xs text-ink focus:border-primary focus:outline-hidden disabled:bg-canvas"
              />
              <p className="mt-1 text-xs text-ink-muted">
                Chọn tệp ở trên. Tên file tải lên được lưu theo tệp đã chọn.
              </p>
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="external-evidence-url" className="block text-xs font-bold text-ink-soft">
              Liên kết minh chứng ngoài (URL / Git PR / Google Drive) <span className="text-status-error-text">*</span>
            </label>
            <input
              id="external-evidence-url"
              aria-invalid={Boolean(linkError)}
              aria-describedby={linkError ? 'external-evidence-url-error' : 'external-evidence-url-help'}
              type="text"
              required
              aria-required="true"
              disabled={!isPermitted || busy}
              value={artifactName}
              onChange={(e) => setArtifactName(e.target.value)}
              placeholder="Ví dụ: https://github.com/.../pull/42 hoặc https://docs.google.com/..."
              className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-xs text-ink focus:border-primary focus-visible:ring-2 focus-visible:ring-primary disabled:bg-canvas"
            />
            {linkError && <p id="external-evidence-url-error" role="alert" className="mt-1 text-xs text-status-error-text">{linkError}</p>}
            <p id="external-evidence-url-help" className="mt-1 text-xs text-ink-muted">
              Đảm bảo đường dẫn ở chế độ công khai hoặc đã cấp quyền truy cập cho Giảng viên / Hội đồng thẩm định.
            </p>
          </div>
        )}

        <div>
          <label htmlFor="evidence-notes" className="block text-xs font-bold text-ink-soft">
            Giải trình nội dung thay đổi / Ghi chú <span className="text-status-error-text">*</span>
          </label>
          <textarea
            id="evidence-notes"
            required
            aria-required="true"
            rows={3}
            disabled={!isPermitted || busy}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Mô tả cụ thể những điểm đã chỉnh sửa theo phản hồi của reviewer..."
            className="mt-1 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-xs text-ink focus:border-primary focus:outline-hidden disabled:bg-canvas"
          />
          <p className="mt-1 text-xs text-ink-muted">
            Nêu rõ các nội dung hoặc tài liệu đã cập nhật để Hội đồng dễ dàng đối chiếu và thẩm định lại.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-2.5 text-xs font-semibold text-status-error-text">
            {error}
            {conflict && onReload && <button type="button" disabled={busy} className="mt-2 block text-xs underline"
              onClick={async () => {
                setBusy(true)
                try { await onReload(); setError(null); setConflict(false) }
                catch (err) { setError(humanizeHttpError(err, 'Không thể tải lại dữ liệu.')) }
                finally { setBusy(false) }
              }}>Tải lại dữ liệu, giữ tệp và ghi chú</button>}
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <Button type="button" className="min-h-11" variant="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" className="min-h-11" disabled={!isPermitted || busy}>
            {busy ? 'Đang gửi...' : isRevision ? 'Xác nhận nộp bản sửa' : 'Nộp minh chứng'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
