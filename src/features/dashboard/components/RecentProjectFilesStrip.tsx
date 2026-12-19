import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { DocumentPreviewModal, getFileCategory } from '../../../components/ui/DocumentPreviewModal'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { HttpError } from '../../../services/http/http-client'
import {
  downloadProjectFile,
  fetchFileViaPreviewToken,
  getFileSafePreview,
  getProjectFiles,
  saveProjectFile,
  type ProjectFile,
} from '../../files/project-files-api'

export interface RecentProjectFilesStripProps {
  projectId: number
  refreshNonce?: number
  /** 'grid' renders the standalone 3-col strip; 'stacked' embeds a Craft tactile list card inside the Home left column. */
  layout?: 'grid' | 'stacked'
}

interface FileCardVisual {
  cardVariant: 'ui-file-card--pdf' | 'ui-file-card--doc' | 'ui-file-card--zip'
  tileKind: 'pdf' | 'doc' | 'sheet' | 'archive'
  icon: string
}

function resolveFileVisual(contentType?: string | null, fileName?: string | null): FileCardVisual {
  const normalized = (contentType ?? '').toLowerCase()
  const lowerName = (fileName ?? '').toLowerCase()

  if (normalized.includes('pdf') || lowerName.endsWith('.pdf')) {
    return { cardVariant: 'ui-file-card--pdf', tileKind: 'pdf', icon: 'picture_as_pdf' }
  }
  if (normalized.includes('zip') || /\.(zip|rar|7z|tar|gz)$/.test(lowerName)) {
    return { cardVariant: 'ui-file-card--zip', tileKind: 'archive', icon: 'folder_zip' }
  }
  if (normalized.includes('spreadsheetml') || /\.(xlsx?|csv)$/.test(lowerName)) {
    return { cardVariant: 'ui-file-card--doc', tileKind: 'sheet', icon: 'table_chart' }
  }
  if (normalized.includes('presentationml') || /\.(pptx?)$/.test(lowerName)) {
    return { cardVariant: 'ui-file-card--doc', tileKind: 'doc', icon: 'slideshow' }
  }
  if (normalized.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(lowerName)) {
    return { cardVariant: 'ui-file-card--doc', tileKind: 'sheet', icon: 'image' }
  }
  return { cardVariant: 'ui-file-card--doc', tileKind: 'doc', icon: 'description' }
}

function formatFileSize(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0) return '—'
  if (sizeBytes < 1024) return `${sizeBytes} B`
  if (sizeBytes < 1024 * 1024) return `${Math.ceil(sizeBytes / 1024)} KB`
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatUploadDay(value?: string | null): string {
  if (!value) return 'Mới cập nhật'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Mới cập nhật'
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

function resolveFileStatusMeta(file: ProjectFile): {
  label: string
  tone: 'success' | 'warning' | 'danger' | 'neutral'
  blocked: boolean
} {
  const status = (file.scanStatus ?? '').trim().toUpperCase()
  if (status === 'READY' || status === 'CLEAN') {
    return { label: 'Hợp lệ', tone: 'success', blocked: false }
  }
  if (status === 'SCANNING' || status === 'PENDING' || status === 'UPLOADING') {
    return { label: 'Đang kiểm tra', tone: 'warning', blocked: false }
  }
  if (status === 'QUARANTINED' || status === 'INFECTED') {
    return { label: 'Cảnh báo bảo mật', tone: 'danger', blocked: true }
  }
  return { label: formatUploadDay(file.createdAt), tone: 'neutral', blocked: false }
}

type FilesFetchState = {
  requestKey: string
  status: 'ready' | 'denied' | 'error'
  items: ProjectFile[]
  errorMessage: string | null
}

export function RecentProjectFilesStrip({
  projectId,
  refreshNonce = 0,
  layout = 'grid',
}: RecentProjectFilesStripProps) {
  const isStacked = layout === 'stacked'
  const prefersReducedMotion = useReducedMotion()
  const [localRetrySeq, setLocalRetrySeq] = useState(0)
  const [filesState, setFilesState] = useState<FilesFetchState | null>(null)
  const [previewTarget, setPreviewTarget] = useState<ProjectFile | null>(null)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const requestKey = `${projectId}:${refreshNonce}:${localRetrySeq}`

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()

    void getProjectFiles(projectId, { page: 1, pageSize: 3 }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setFilesState({
          requestKey,
          status: 'ready',
          items: Array.isArray(res?.items) ? res.items.slice(0, 3) : [],
          errorMessage: null,
        })
      })
      .catch((reason) => {
        if (controller.signal.aborted) return
        const isDenied = reason instanceof HttpError && reason.status === 403
        setFilesState({
          requestKey,
          status: isDenied ? 'denied' : 'error',
          items: [],
          errorMessage: isDenied
            ? 'Bạn không có quyền truy cập danh sách tệp của đồ án.'
            : 'Không thể tải danh sách tệp mới cập nhật.',
        })
      })

    return () => controller.abort()
  }, [projectId, requestKey])

  if (!projectId) return null

  const currentFetch = filesState?.requestKey === requestKey ? filesState : null
  const isLoading = !currentFetch
  const items = currentFetch?.status === 'ready' ? currentFetch.items : []

  const handleDownload = async (file: ProjectFile) => {
    setDownloadingId(file.id)
    setDownloadError(null)
    try {
      await saveProjectFile(file)
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setDownloadError(`Không thể tải xuống tệp “${file.fileName}”. Hãy thử lại sau.`)
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <motion.section
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      className={isStacked ? 'ui-tactile-card sh-card sh-files-card' : 'sh-files-section'}
      aria-labelledby="recent-files-heading"
    >
      <div className={isStacked ? 'sh-card__head sh-files-card__head' : 'sh-files-section__head'}>
        <h2 id="recent-files-heading" className={isStacked ? 'sh-card__title' : 'sh-section-heading'}>
          Hồ sơ &amp; Tệp mới cập nhật
        </h2>
        <Link to="/project/files" className="sh-inline-link">
          <span>Mở kho tệp</span>
          <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
        </Link>
      </div>

      <div className={isStacked ? 'sh-files-card__body' : 'sh-files-section__body'}>
        {downloadError && (
          <div role="alert" className="sh-notice-bar border border-status-error-border bg-status-error-bg text-status-error-text">
            <span>{downloadError}</span>
            <IconActionButton
              icon="close"
              label="Đóng thông báo lỗi"
              tone="danger"
              size="sm"
              onClick={() => setDownloadError(null)}
            />
          </div>
        )}

        {isLoading ? (
          <div
            className={isStacked ? 'sh-files-stack' : 'sh-files-grid'}
            aria-busy="true"
            aria-label="Đang tải tệp mới cập nhật"
          >
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className={
                  isStacked
                    ? 'ui-file-card sh-file-row sh-file-card--skeleton'
                    : 'ui-file-card sh-file-card--skeleton'
                }
              >
                <div className="sh-skeleton-line sh-skeleton-line--wide" />
                <div className="sh-skeleton-line sh-skeleton-line--narrow" />
              </div>
            ))}
          </div>
        ) : currentFetch && (currentFetch.status === 'error' || currentFetch.status === 'denied') ? (
          <div role="alert" className="sh-notice-bar border border-status-error-border bg-status-error-bg text-status-error-text">
            <div className="sh-files-empty__copy">
              <span className="material-symbols-outlined" aria-hidden="true">
                {currentFetch.status === 'denied' ? 'lock' : 'error_outline'}
              </span>
              <span>{currentFetch.errorMessage}</span>
            </div>
            {currentFetch.status === 'error' && (
              <IconActionButton
                icon="refresh"
                label="Thử tải lại tệp mới cập nhật"
                tone="danger"
                size="sm"
                bordered
                onClick={() => setLocalRetrySeq((seq) => seq + 1)}
              />
            )}
          </div>
        ) : items.length === 0 ? (
          <div className={isStacked ? 'sh-files-empty sh-files-empty--embedded' : 'sh-files-empty'}>
            <div className="sh-files-empty__copy">
              <span className="material-symbols-outlined" aria-hidden="true">folder_open</span>
              <span>Chưa có tệp nào được cập nhật trong đồ án.</span>
            </div>
            <Link to="/project/files" className="sh-inline-link">
              <span>Tải tệp lên</span>
              <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
            </Link>
          </div>
        ) : (
          <div className={isStacked ? 'sh-files-stack' : 'sh-files-grid'}>
            {items.map((file) => {
              const visual = resolveFileVisual(file.contentType, file.fileName)
              const statusMeta = resolveFileStatusMeta(file)
              const isDownloading = downloadingId === file.id
              return (
                <article
                  key={file.id}
                  className={`ui-file-card ${visual.cardVariant} ${isStacked ? 'sh-file-row' : 'sh-file-tile'}`}
                >
                  <div className="sh-file-tile__main">
                    <span className="ui-file-tile" data-kind={visual.tileKind} aria-hidden="true">
                      <span className="material-symbols-outlined">{visual.icon}</span>
                    </span>
                    <div className="sh-file-tile__copy">
                      <p className="sh-file-tile__name" title={file.fileName}>
                        {file.fileName}
                      </p>
                      <p className="sh-file-tile__meta">
                        <span className="tabular-nums">{formatFileSize(file.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`sh-file-status sh-file-status--${statusMeta.tone}`}>
                          {statusMeta.label}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="ui-icon-group">
                    <IconActionButton
                      icon="visibility"
                      label={`Xem trước ${file.fileName}`}
                      size="sm"
                      disabled={statusMeta.blocked}
                      onClick={() => setPreviewTarget(file)}
                    />
                    <IconActionButton
                      icon="download"
                      label={`Tải xuống ${file.fileName}`}
                      size="sm"
                      tone="primary"
                      loading={isDownloading}
                      disabled={statusMeta.blocked || isDownloading}
                      onClick={() => void handleDownload(file)}
                    />
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {previewTarget && (
        <DocumentPreviewModal
          key={previewTarget.id}
          fileId={previewTarget.id}
          open
          fileName={previewTarget.fileName}
          fileSize={previewTarget.sizeBytes}
          contentType={previewTarget.contentType}
          loadBlob={(signal) => {
            const isPdfOrVideo =
              getFileCategory(previewTarget.fileName, previewTarget.contentType) === 'pdf'
              || (previewTarget.contentType?.toLowerCase().startsWith('video/') ?? false)
              || /\.(mp4|webm|mov|mkv)$/i.test(previewTarget.fileName)
            return isPdfOrVideo
              ? fetchFileViaPreviewToken(previewTarget.id, signal)
              : downloadProjectFile(previewTarget.id, signal)
          }}
          loadSafePreview={(signal) => getFileSafePreview(previewTarget.id, signal)}
          annotationContext={{
            projectId,
            targetType: 'PROJECT_FILE',
            targetId: previewTarget.id,
            fileVersion: 1,
          }}
          onDownload={() => void handleDownload(previewTarget)}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </motion.section>
  )
}
