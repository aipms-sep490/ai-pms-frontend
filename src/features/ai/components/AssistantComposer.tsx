import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { AssistantDraft, AssistantRubricOption, AssistantToolMode } from '../academic-ai-api'

const acceptedFiles = '.png,.jpg,.jpeg,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.md,.csv,.json'

interface SlashCommandItem {
  command: string
  value: string
  label: string
  description: string
  icon: string
  requiresProject?: boolean
  requiresRubricPerm?: boolean
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  { command: '/tiendo', value: 'PROGRESS', label: 'Tiến độ & hạn nộp', description: 'Tổng hợp tài liệu, Chặng đánh giá & công việc quá hạn', icon: 'monitoring', requiresProject: true },
  { command: '/setup', value: 'PROJECT_SETUP', label: 'Tự động setup đồ án', description: 'Đề xuất mốc, tiêu chí nghiệm thu & danh sách task áp dụng 1 chạm', icon: 'auto_fix_high', requiresProject: true },
  { command: '/rubric', value: 'RUBRIC_SETUP', label: 'Thiết lập bộ tiêu chí', description: 'Tạo bản nháp khung bộ tiêu chí chấm điểm tổng 100%', icon: 'grading', requiresRubricPerm: true },
  { command: '/soatbaocao', value: 'REPORT_REVIEW', label: 'Nhận xét báo cáo theo Rubric', description: 'Đính kèm báo cáo để AI đối chiếu từng tiêu chí', icon: 'fact_check', requiresProject: true },
  { command: '/baocao', value: 'WEEKLY_REPORT', label: 'Soạn báo cáo tuần', description: 'Tổng hợp việc đã làm, đang làm, vướng mắc & kế hoạch', icon: 'assignment' },
  { command: '/bienban', value: 'MEETING_MINUTES', label: 'Soạn biên bản họp', description: 'Chuyển ghi chú cuộc họp thành biên bản chuẩn', icon: 'summarize' },
  { command: '/kehoach', value: 'WORK_PLAN', label: 'Soạn kế hoạch công việc', description: 'Chia mục tiêu thành danh sách công việc & sản phẩm', icon: 'account_tree' },
  { command: '/task', value: 'TASK', label: 'Soạn công việc mới', description: 'Tạo bản nháp Task để lưu nhanh vào đồ án', icon: 'add_task' },
  { command: '/lichhop', value: 'MEETING', label: 'Soạn lịch họp mới', description: 'Tạo bản nháp lịch họp kèm thời gian & kênh video', icon: 'calendar_add_on' },
]

const modeBadgeLabels: Record<string, string> = {
  PROGRESS: 'Tiến độ & hạn nộp',
  PROJECT_SETUP: 'Thiết lập đồ án',
  RUBRIC_SETUP: 'Thiết lập bộ tiêu chí',
  REPORT_REVIEW: 'Rà soát báo cáo',
  WEEKLY_REPORT: 'Báo cáo tuần',
  MEETING_MINUTES: 'Biên bản họp',
  WORK_PLAN: 'Kế hoạch',
  TASK: 'Tạo công việc',
  MEETING: 'Tạo lịch họp',
}

interface SpeechRecognitionAlternativeLike { transcript: string }
interface SpeechRecognitionResultLike { isFinal: boolean; 0: SpeechRecognitionAlternativeLike }
interface SpeechRecognitionEventLike { results: ArrayLike<SpeechRecognitionResultLike> }
interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function ImagePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url ? <img src={url} alt={`Xem trước ${file.name}`} className="h-10 w-10 shrink-0 rounded-md object-cover" /> : null
}

export function AssistantComposer({
  query,
  onQueryChange,
  onJump,
  files,
  onChooseFiles,
  onRemoveFile,
  busy,
  hidden = false,
  dock = false,
  projectId,
  userRoles,
  allowReportForm = true,
  canApplyProjectSetup = false,
  canApplyRubricSetup = false,
  toolMode,
  draftKind,
  onApplyMode,
  rubrics,
  rubricId,
  onRubricChange,
  rubricLoading,
  rubricError,
  onRubricRetry,
  onSubmit,
  onStop,
}: {
  query: string
  onQueryChange: (value: string) => void
  onJump?: () => void
  files: File[]
  onChooseFiles: (files: File[]) => void
  onRemoveFile: (index: number) => void
  busy: boolean
  hidden?: boolean
  dock?: boolean
  projectId?: number
  userRoles?: readonly string[]
  allowReportForm?: boolean
  canApplyProjectSetup?: boolean
  canApplyRubricSetup?: boolean
  toolMode?: AssistantToolMode
  draftKind?: AssistantDraft['kind']
  onApplyMode: (value: string) => void
  rubrics: AssistantRubricOption[]
  rubricId?: number
  onRubricChange: (id?: number) => void
  rubricLoading: boolean
  rubricError: boolean
  onRubricRetry: () => void
  onSubmit: (event?: FormEvent) => void
  onStop: () => void
}) {
  const [dragging, setDragging] = useState(false)
  const [slashManualOpen, setSlashManualOpen] = useState(false)
  const [slashDismissedFor, setSlashDismissedFor] = useState<string | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)
  const [recording, setRecording] = useState(false)
  const composerBoxRef = useRef<HTMLDivElement | null>(null)
  const fileInput = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), [])
  const activeModeValue = toolMode ?? draftKind ?? ''
  const activeModeLabel = activeModeValue ? (modeBadgeLabels[activeModeValue] ?? activeModeValue) : ''

  const visibleCommands = useMemo(() => {
    const roles = (userRoles ?? []).map(r => r.toUpperCase())
    const isStudent = roles.includes('STUDENT')
    const isStaff = roles.includes('DEPARTMENT_STAFF')
    const isLecturer = roles.includes('LECTURER')
    const isStaffOnly = isStaff && !isStudent
    const isLecturerOnly = isLecturer && !isStudent && !isStaff
    const isAdminOnly = roles.includes('ADMIN') && !isStudent && !isStaff && !isLecturer

    return SLASH_COMMANDS.filter(cmd => {
      if (cmd.requiresRubricPerm && !canApplyRubricSetup) return false
      if (cmd.value === 'WEEKLY_REPORT' && (isStaffOnly || isLecturerOnly || isAdminOnly || (!isStudent && !allowReportForm))) return false
      if (cmd.value === 'PROJECT_SETUP' && (isStaffOnly || isAdminOnly || (isLecturerOnly && !canApplyProjectSetup))) return false
      if ((cmd.value === 'TASK' || cmd.value === 'WORK_PLAN') && (isStaffOnly || isAdminOnly)) return false
      return true
    })
  }, [canApplyRubricSetup, userRoles, allowReportForm, canApplyProjectSetup])

  const slashTypedMatch = query.startsWith('/') && !query.includes(' ') && !query.includes('\n')
  const slashFilter = slashTypedMatch ? query.slice(1).toLowerCase() : ''
  const filteredCommands = useMemo(() => {
    const base = slashFilter
      ? visibleCommands.filter(cmd =>
          cmd.command.slice(1).includes(slashFilter) || cmd.label.toLowerCase().includes(slashFilter),
        )
      : visibleCommands
    // Put currently usable commands ahead of project-locked ones when browsing without a project.
    if (!projectId) {
      return [...base].sort((a, b) => Number(Boolean(a.requiresProject)) - Number(Boolean(b.requiresProject)))
    }
    return base
  }, [visibleCommands, slashFilter, projectId])

  const isCommandDisabled = (cmd: SlashCommandItem) => Boolean(cmd.requiresProject && !projectId)

  const slashOpen = !busy && (slashManualOpen || (slashTypedMatch && slashDismissedFor !== query)) && filteredCommands.length > 0

  const dismissSlash = () => {
    setSlashManualOpen(false)
    if (slashTypedMatch) setSlashDismissedFor(query)
  }

  // Close slash command popover on outside click
  useEffect(() => {
    if (!slashOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (composerBoxRef.current && !composerBoxRef.current.contains(event.target as Node)) {
        dismissSlash()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [slashOpen, slashTypedMatch, query])

  useEffect(() => {
    const firstEnabled = filteredCommands.findIndex(cmd => !isCommandDisabled(cmd))
    setSlashIndex(firstEnabled >= 0 ? firstEnabled : 0)
  }, [slashFilter, slashOpen, projectId])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const next = Math.min(el.scrollHeight, dock ? 128 : 180)
    el.style.height = query ? `${next}px` : ''
  }, [query, dock])

  useEffect(() => () => {
    try { recognitionRef.current?.stop() } catch { /* ignore */ }
  }, [])

  const pickSlashCommand = (cmd: SlashCommandItem) => {
    if (isCommandDisabled(cmd)) return
    setSlashManualOpen(false)
    onApplyMode(cmd.value)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  const moveSlashSelection = (delta: 1 | -1) => {
    if (filteredCommands.length === 0) return
    let next = slashIndex
    for (let step = 0; step < filteredCommands.length; step++) {
      next = (next + delta + filteredCommands.length) % filteredCommands.length
      if (!isCommandDisabled(filteredCommands[next])) {
        setSlashIndex(next)
        return
      }
    }
  }

  const toggleVoice = () => {
    if (recording) {
      try { recognitionRef.current?.stop() } catch { /* ignore */ }
      setRecording(false)
      return
    }
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) return
    try {
      const rec = new Ctor()
      rec.lang = 'vi-VN'
      rec.continuous = false
      rec.interimResults = true
      const baseText = query.trim()
      rec.onresult = (event) => {
        let transcript = ''
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript
        }
        const combined = baseText ? `${baseText} ${transcript.trim()}` : transcript.trim()
        onQueryChange(combined.slice(0, 2000))
      }
      rec.onerror = () => setRecording(false)
      rec.onend = () => setRecording(false)
      recognitionRef.current = rec
      setRecording(true)
      rec.start()
    } catch {
      setRecording(false)
    }
  }

  return (
    <form
      hidden={hidden}
      className={dock ? 'assistant-composer' : 'assistant-composer is-standalone'}
      onSubmit={event => {
        setSlashManualOpen(false)
        onSubmit(event)
      }}
      onDragOver={event => { if (!busy) { event.preventDefault(); setDragging(true) } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={event => {
        event.preventDefault()
        setDragging(false)
        if (!busy && event.dataTransfer.files.length) onChooseFiles(Array.from(event.dataTransfer.files))
      }}
    >
      {toolMode && (
        <div className="assistant-tool-help">
          <div className="assistant-tool-help-head">
            <span className="assistant-active-tool-pill">
              <span className="material-symbols-outlined" aria-hidden="true">auto_awesome</span>
              {modeBadgeLabels[toolMode] ?? toolMode}
              <button type="button" aria-label="Tắt chế độ công cụ" onClick={() => onApplyMode('')}>×</button>
            </span>
          </div>
          <p>
            {toolMode === 'PROGRESS'
              ? 'Tổng hợp tài liệu bàn giao, Chặng đánh giá và công việc theo ngữ cảnh đồ án.'
              : toolMode === 'REPORT_REVIEW'
              ? 'Chọn rubric và gửi báo cáo. Góp ý có dẫn nguồn, không phải điểm chấm chính thức.'
              : toolMode === 'PROJECT_SETUP'
              ? 'AI đọc ngữ cảnh đồ án để đề xuất mốc, tài liệu, tiêu chí và task. Bạn xem trước, chỉnh nhanh rồi bấm Áp dụng 1 chạm.'
              : toolMode === 'RUBRIC_SETUP'
              ? 'AI tạo bản nháp bộ tiêu chí (tổng 100%, lưu ở trạng thái bản nháp để Khoa rà soát và phê duyệt).'
              : 'Soạn bản nháp để bạn kiểm tra, sau đó tải Word, Excel hoặc PDF từ câu trả lời.'}
          </p>
          {toolMode === 'REPORT_REVIEW' && (
            <>
              <select
                aria-label="Bộ tiêu chí nhận xét"
                value={rubricId ?? ''}
                disabled={busy || rubricLoading}
                onChange={event => onRubricChange(event.target.value ? Number(event.target.value) : undefined)}
              >
                <option value="">{rubricLoading ? 'Đang tải tiêu chí…' : 'Chọn bộ tiêu chí'}</option>
                {rubrics.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.title} · v{item.version}{item.assignedToProject ? ' · Đã gắn đồ án' : ' · Tham khảo'}
                  </option>
                ))}
              </select>
              {rubricError ? (
                <p role="alert">Chưa tải được tiêu chí. <button type="button" onClick={onRubricRetry}>Thử lại</button></p>
              ) : !rubricLoading && !rubrics.length && (
                <p>Chưa có rubric đã công bố thuộc khoa và kỳ của bạn. Liên hệ Khoa để bổ sung.</p>
              )}
            </>
          )}
        </div>
      )}

      <input
        ref={fileInput}
        type="file"
        multiple
        accept={acceptedFiles}
        aria-label="Đính kèm ảnh hoặc tài liệu"
        className="sr-only"
        disabled={busy}
        onChange={event => {
          onChooseFiles(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />

      <div
        ref={composerBoxRef}
        className={`assistant-composer-box${dragging ? ' is-dragging' : ''}${recording ? ' is-recording' : ''}`}
      >
        {slashOpen && (
          <div className="assistant-slash-popover" role="listbox" aria-label="Lệnh nhanh trợ lý AI">
            <div className="assistant-slash-head">
              <span className="assistant-slash-head-title">
                <span className="material-symbols-outlined" aria-hidden="true">bolt</span>
                Lệnh nhanh
                <span className="assistant-slash-kbd-hint">↑↓ chọn · Enter áp dụng</span>
              </span>
              <div className="assistant-slash-head-right">
                {activeModeValue && (
                  <button
                    type="button"
                    className="assistant-slash-reset"
                    onClick={() => {
                      setSlashManualOpen(false)
                      onApplyMode('')
                    }}
                  >
                    Hỏi đáp tự do
                  </button>
                )}
                <button type="button" className="assistant-slash-close" onClick={dismissSlash} aria-label="Đóng lệnh nhanh">×</button>
              </div>
            </div>
            <ul>
              {filteredCommands.map((cmd, idx) => {
                const disabled = isCommandDisabled(cmd)
                const isActive = activeModeValue === cmd.value
                return (
                  <li key={cmd.command}>
                    <button
                      type="button"
                      role="option"
                      disabled={disabled}
                      aria-disabled={disabled}
                      aria-selected={idx === slashIndex}
                      className={`${idx === slashIndex && !disabled ? 'is-selected' : ''}${isActive ? ' is-current' : ''}${disabled ? ' is-locked' : ''}`}
                      onMouseEnter={() => { if (!disabled) setSlashIndex(idx) }}
                      onClick={() => pickSlashCommand(cmd)}
                    >
                      <span className="assistant-slash-icon" aria-hidden="true">
                        <span className="material-symbols-outlined">{cmd.icon}</span>
                      </span>
                      <div className="assistant-slash-copy">
                        <div className="assistant-slash-row-top">
                          <strong><code>{cmd.command}</code> · {cmd.label}</strong>
                          {disabled && <span className="assistant-slash-lock-tag">Cần mở đồ án</span>}
                          {isActive && !disabled && (
                            <span className="assistant-slash-active-tag">
                              <span className="material-symbols-outlined" aria-hidden="true">check</span>
                              Đang chọn
                            </span>
                          )}
                        </div>
                        <small>{cmd.description}</small>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {dragging && (
          <div className="assistant-drop-hint" aria-hidden="true">
            <span className="material-symbols-outlined">upload_file</span>
            Thả ảnh hoặc tài liệu (PDF, DOCX, XLSX, PNG…) vào đây
          </div>
        )}

        {files.length > 0 && (
          <ul aria-label="Tệp đã chọn" className="assistant-file-chips">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="assistant-file-chip">
                {/\.(png|jpe?g|webp)$/i.test(file.name)
                  ? <ImagePreview file={file} />
                  : <span className="material-symbols-outlined assistant-file-icon" aria-hidden="true">description</span>}
                <span className="min-w-0 flex-1 truncate" title={file.name}>
                  {file.name} <span className="text-ink-muted">({Math.ceil(file.size / 1024)} KB)</span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Bỏ ${file.name}`}
                  className="assistant-file-remove"
                  onClick={() => onRemoveFile(index)}
                >
                  {dock ? '×' : 'Bỏ'}
                </button>
              </li>
            ))}
          </ul>
        )}

        <textarea
          ref={textareaRef}
          aria-label="Câu hỏi học vụ"
          value={query}
          onChange={event => {
            if (slashDismissedFor !== null) setSlashDismissedFor(null)
            onQueryChange(event.target.value)
          }}
          onKeyDown={event => {
            if (slashOpen) {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                moveSlashSelection(1)
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                moveSlashSelection(-1)
                return
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault()
                const chosen = filteredCommands[slashIndex] ?? filteredCommands.find(c => !isCommandDisabled(c))
                if (chosen) pickSlashCommand(chosen)
                return
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                dismissSlash()
                return
              }
            }
            if (dock && event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              onSubmit()
            }
          }}
          onPaste={event => {
            if (!busy && event.clipboardData.files.length) {
              event.preventDefault()
              onChooseFiles(Array.from(event.clipboardData.files))
            }
          }}
          rows={dock ? 1 : 3}
          maxLength={2000}
          className="assistant-textarea"
          placeholder={
            recording
              ? 'Đang nghe giọng nói tiếng Việt…'
              : files.length
              ? 'Hỏi về tệp đính kèm…'
              : projectId ? 'Hỏi về đồ án…' : 'Nhập câu hỏi học vụ…'
          }
        />

        <div className="assistant-composer-actions">
          <div className="assistant-composer-tools">
            <button
              type="button"
              aria-label="+ Ảnh / tài liệu"
              title="Đính kèm ảnh (PNG/JPG/WebP) hoặc tài liệu (PDF/DOCX/XLSX/TXT/CSV/JSON)"
              disabled={busy || files.length >= 4}
              className={`assistant-attach${files.length > 0 ? ' has-files' : ''}`}
              onClick={() => fileInput.current?.click()}
            >
              <span className="material-symbols-outlined" aria-hidden="true">attach_file</span>
              {!dock && <span>Ảnh / tài liệu</span>}
              {dock && files.length > 0 && <span className="assistant-attach-count">{files.length}</span>}
            </button>

            {dock && (
              <button
                type="button"
                className={`assistant-slash-trigger${slashOpen || activeModeValue ? ' is-active' : ''}`}
                disabled={busy}
                aria-label="Mở danh sách lệnh nhanh"
                aria-expanded={slashOpen}
                aria-haspopup="listbox"
                title="Chọn nhanh công cụ & lệnh AI (/)"
                onClick={() => {
                  if (slashOpen) dismissSlash()
                  else setSlashManualOpen(true)
                }}
              >
                <span className="material-symbols-outlined" aria-hidden="true">bolt</span>
                <span className="assistant-slash-trigger-label">
                  {activeModeLabel || 'Lệnh nhanh'}
                </span>
                <span className="material-symbols-outlined assistant-slash-chevron" aria-hidden="true">
                  {slashOpen ? 'expand_less' : 'expand_more'}
                </span>
              </button>
            )}

            {!toolMode && draftKind && (
              <button type="button" className="assistant-clear-mode" aria-label="Tắt chế độ soạn thảo"
                title="Tắt chế độ soạn thảo" onClick={() => onApplyMode('')}>
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            )}

            {speechSupported && (
              <button
                type="button"
                className={`assistant-voice-btn${recording ? ' is-recording' : ''}`}
                disabled={busy}
                aria-label={recording ? 'Dừng ghi âm giọng nói' : 'Nhập bằng giọng nói'}
                title={recording ? 'Đang ghi âm · bấm để dừng' : 'Nhập bằng giọng nói (Tiếng Việt)'}
                onClick={toggleVoice}
              >
                <span className="material-symbols-outlined" aria-hidden="true">{recording ? 'mic_off' : 'mic'}</span>
              </button>
            )}
          </div>

          <div className="assistant-composer-submit-group">
            {onJump && <button type="button" className="assistant-scroll-jump" onClick={onJump}
              title="Tin mới nhất" aria-label="Cuộn xuống tin nhắn mới nhất">
              <span className="material-symbols-outlined" aria-hidden="true">arrow_downward</span>
            </button>}
            {query.length > 1400 && (
              <span className="assistant-char-count" aria-live="polite">{query.length}/2000</span>
            )}

            {busy ? (
              <button
                type="button"
                className="assistant-send is-stop"
                aria-label="Dừng trả lời"
                title="Dừng trả lời"
                onClick={onStop}
              >
                <span className="material-symbols-outlined" aria-hidden="true">stop</span>
              </button>
            ) : (
              <button
                type="submit"
                aria-label={dock ? 'Gửi' : 'Hỏi trợ lý học vụ'}
                title="Gửi tin nhắn (Enter)"
                disabled={!query.trim() && files.length === 0}
                className="assistant-send"
              >
                <span className="material-symbols-outlined" aria-hidden="true">arrow_upward</span>
                {!dock && <span>Hỏi trợ lý học vụ</span>}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="assistant-composer-meta">
        <p className="assistant-advisory">AI chỉ tư vấn, không chấm điểm.</p>
        <details className="assistant-file-help">
          <summary>Tệp &amp; phím tắt</summary>
          <p>
            Kiểm tra nguồn trước khi sử dụng. Hỗ trợ PNG, JPG, WebP, PDF, DOCX, XLSX, TXT, MD, CSV, JSON (tối đa 4 tệp, 10 MB/tệp, tổng 20 MB).
            Gõ <code>/</code> để chọn nhanh công cụ AI, bấm <code>Alt + A</code> để mở/thu gọn nhanh trợ lý từ mọi trang.
          </p>
        </details>
      </div>
    </form>
  )
}
