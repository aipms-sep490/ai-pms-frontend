import { useId, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { topicErrorMessage } from '../api/topic-api'
import type { CreateTopic, TopicContent } from '../api/topic-api'
import type { useTopicCatalog } from '../hooks/useTopicCatalog'

const emptyTopicContent: TopicContent = { title: '', description: null, problemStatement: null, objectives: null, expectedOutput: null, domain: null, technologies: [], keywords: [], projectMode: 'SINGLE_MAJOR', primaryMajorId: null, requirements: [], maxTeams: 1 }
type Catalog = ReturnType<typeof useTopicCatalog>
type Props = { initial?: TopicContent; catalog: Catalog; busy: boolean; onSave: (content: TopicContent) => Promise<unknown>; onDirtyChange?: (dirty: boolean) => void; onCancel?: () => void; create?: { onCreate: (input: CreateTopic) => Promise<unknown> } }

export function TopicContentForm({ initial = emptyTopicContent, catalog, busy, onSave, onDirtyChange, onCancel, create }: Props) {
  const [content, setContent] = useState<TopicContent>(() => ({ ...initial, requirements: initial.requirements.map(item => ({ ...item })) }))
  const [technologiesText, setTechnologiesText] = useState(() => initial.technologies.join(', '))
  const [keywordsText, setKeywordsText] = useState(() => initial.keywords.join(', '))
  const [code, setCode] = useState(''), [periodId, setPeriodId] = useState(''), [message, setMessage] = useState(''), [success, setSuccess] = useState('')
  const lock = useRef(false), summary = useRef<HTMLDivElement>(null)
  const prefix = useId()
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const fieldId = (field: string) => `${prefix}-${field}`
  const attributes = (field: string) => ({ id: fieldId(field), 'aria-invalid': Boolean(fieldErrors[field]), 'aria-describedby': fieldErrors[field] ? `${fieldId(field)}-error` : undefined })
  const inlineError = (field: string) => fieldErrors[field] && <span id={`${fieldId(field)}-error`} className="block text-xs font-medium text-status-error-text">{fieldErrors[field]}</span>
  const majors = [...catalog.majors, ...initial.requirements.filter(item => !catalog.majors.some(major => major.id === item.majorId)).map(item => ({ id: item.majorId, name: item.majorName || `Ngành #${item.majorId}`, departmentId: item.departmentId ?? null }))]
  const patch = (field: keyof TopicContent, value: TopicContent[keyof TopicContent]) => { onDirtyChange?.(true); setContent(previous => ({ ...previous, [field]: value })) }
  const requirement = (index: number, field: string, value: string | number) => {
    onDirtyChange?.(true)
    setContent(previous => ({ ...previous, requirements: previous.requirements.map((item, i) => i === index ? { ...item, [field]: value } : item) }))
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (lock.current || busy) return
    setMessage(''); setSuccess(''); setFieldErrors({})
    const ids = content.requirements.map(item => item.majorId)
    const errors: Record<string, string> = {}
    if (!content.title.trim()) errors.title = 'Nhập tên đề tài.'
    if (create && !periodId) errors.period = 'Chọn kỳ đăng ký.'
    if (create && !code.trim()) errors.code = 'Nhập mã đề tài.'
    if (!ids.length || (content.projectMode === 'SINGLE_MAJOR' && ids.length !== 1)) errors.requirements = 'Đề tài đơn ngành cần đúng một ngành yêu cầu.'
    if (content.projectMode === 'INTERDISCIPLINARY' && ids.length < 2) errors.requirements = 'Đề tài liên ngành cần ít nhất hai ngành yêu cầu.'
    if (content.projectMode === 'SINGLE_MAJOR' && (!content.primaryMajorId || content.primaryMajorId !== ids[0])) errors.primary = 'Chọn ngành chính trùng với ngành yêu cầu.'
    content.requirements.forEach((item, index) => {
      if (item.majorId < 1 || !majors.some(major => major.id === item.majorId)) errors[`major-${index}`] = 'Chọn ngành trong danh mục.'
      else if (ids.filter(id => id === item.majorId).length > 1) errors[`major-${index}`] = 'Ngành yêu cầu không được trùng.'
      if (!Number.isInteger(item.minMembers) || item.minMembers < 1) errors[`min-${index}`] = 'Số tối thiểu phải là số nguyên từ 1.'
      if (!Number.isInteger(item.maxMembers) || item.maxMembers < item.minMembers) errors[`max-${index}`] = 'Số tối đa phải là số nguyên, không nhỏ hơn tối thiểu.'
      if (!item.responsibility.trim()) errors[`responsibility-${index}`] = 'Nhập trách nhiệm của ngành.'
    })
    const maxTeamsVal = content.maxTeams ?? 1
    if (!Number.isInteger(maxTeamsVal) || maxTeamsVal < 1) errors.maxTeams = 'Số nhóm tối đa phải là số nguyên từ 1.'
    if (Object.keys(errors).length) { setFieldErrors(errors); requestAnimationFrame(() => summary.current?.focus()); return }
    lock.current = true
    const value = {
      ...content,
      maxTeams: maxTeamsVal,
      title: content.title.trim(),
      technologies: technologiesText.split(',').map(item => item.trim()).filter(Boolean),
      keywords: keywordsText.split(',').map(item => item.trim()).filter(Boolean),
      requirements: content.requirements.map(item => ({ majorId: item.majorId, minMembers: item.minMembers, maxMembers: item.maxMembers, responsibility: item.responsibility.trim() })),
    }
    try {
      if (create) {
        if (!catalog.department || !periodId || !code.trim()) { setMessage('Chọn kỳ đăng ký và nhập mã đề tài trong scope bộ môn đã xác minh.'); return }
        await create.onCreate({ projectPeriodId: Number(periodId), leadDepartmentId: catalog.department.id, code: code.trim(), content: value })
        setContent({ ...emptyTopicContent, requirements: [] }); setTechnologiesText(''); setKeywordsText(''); setCode(''); setPeriodId('')
      } else await onSave(value)
      onDirtyChange?.(false)
      setSuccess(create ? 'Đã tạo bản nháp đề tài.' : 'Đã lưu đầy đủ nội dung đề cương.')
    } catch (reason) { setMessage(topicErrorMessage(reason)); requestAnimationFrame(() => summary.current?.focus()) }
    finally { lock.current = false }
  }

  return (
    <form noValidate className="topic__create space-y-5" onChange={() => onDirtyChange?.(true)} onSubmit={event => void submit(event)}>
      {Object.keys(fieldErrors).length > 0 && (
        <div ref={summary} role="alert" tabIndex={-1} className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">
          <p className="font-semibold">Kiểm tra các trường sau trước khi lưu:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs">
            {Object.entries(fieldErrors).map(([field, error]) => (
              <li key={field}>
                <a className="underline" href={`#${fieldId(field)}`} onClick={event => { event.preventDefault(); document.getElementById(fieldId(field))?.focus() }}>
                  {error}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {message && <div ref={summary} role="alert" tabIndex={-1} className="rounded-xl border border-status-error-border bg-status-error-bg p-3.5 text-sm text-status-error-text">{message}</div>}
      {success && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card px-3.5 py-2.5 text-sm font-medium text-ink shadow-2xs">
          <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">check_circle</span>
          <span>{success}</span>
        </p>
      )}
      {catalog.loading && <p role="status" className="text-sm text-ink-muted">Đang tải kỳ đăng ký và danh mục ngành…</p>}
      {catalog.error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-error-border bg-status-error-bg p-3 text-sm text-status-error-text">
          <p>Chưa tải được danh mục học vụ để chọn kỳ/ngành.</p>
          <Button type="button" variant="secondary" onClick={catalog.retry}>Tải lại danh mục</Button>
        </div>
      )}

      <fieldset disabled={busy || catalog.loading} className="space-y-5">
        {create && (
          <div className="rounded-xl border border-hairline bg-canvas/60 p-4">
            <div className="topic__form-grid">
              <label>
                Kỳ đăng ký
                <select {...attributes('period')} aria-label="Kỳ đăng ký" required value={periodId} onChange={event => setPeriodId(event.target.value)}>
                  <option value="">Chọn kỳ đăng ký</option>
                  {catalog.periods.map(period => (
                    <option key={period.id} value={period.id}>{period.semesterCode} · {period.name}</option>
                  ))}
                </select>
                {inlineError('period')}
              </label>
              <label>
                Mã đề tài
                <input aria-label="Mã đề tài" {...attributes('code')} required placeholder="VD: CAP_SE_01" value={code} onChange={event => setCode(event.target.value)} />
                {inlineError('code')}
              </label>
              <p className="topic__wide text-xs text-ink-muted">
                Khoa chủ trì: <strong className="text-ink-soft">{catalog.department?.name || 'Chưa có scope đã xác minh'}</strong>. Hệ thống kiểm tra lại thời gian và chính sách kỳ khi lưu.
              </p>
            </div>
          </div>
        )}

        <div className="topic__form-grid">
          <label className="topic__wide">
            Tên đề tài
            <input aria-label="Tên đề tài" {...attributes('title')} required value={content.title} onChange={event => patch('title', event.target.value)} />
            {inlineError('title')}
          </label>
          <label className="topic__wide">
            Mô tả
            <textarea rows={2} value={content.description ?? ''} onChange={event => patch('description', event.target.value || null)} />
          </label>
          <label>
            Bối cảnh và vấn đề
            <textarea rows={3} value={content.problemStatement ?? ''} onChange={event => patch('problemStatement', event.target.value || null)} />
          </label>
          <label>
            Mục tiêu
            <textarea rows={3} value={content.objectives ?? ''} onChange={event => patch('objectives', event.target.value || null)} />
          </label>
          <label className="topic__wide">
            Sản phẩm kỳ vọng
            <textarea rows={2} value={content.expectedOutput ?? ''} onChange={event => patch('expectedOutput', event.target.value || null)} />
          </label>
          <label>
            Lĩnh vực
            <input value={content.domain ?? ''} placeholder="VD: EdTech, AI, Thương mại điện tử" onChange={event => patch('domain', event.target.value || null)} />
          </label>
          <label>
            Công nghệ (phân cách bằng dấu phẩy)
            <input
              value={technologiesText}
              placeholder="VD: React, .NET, SQL Server"
              onChange={event => {
                onDirtyChange?.(true)
                setTechnologiesText(event.target.value)
              }}
              onBlur={() => {
                const parsed = technologiesText.split(',').map(item => item.trim()).filter(Boolean)
                setContent(previous => ({ ...previous, technologies: parsed }))
                setTechnologiesText(parsed.join(', '))
              }}
            />
          </label>
          <label className="topic__wide">
            Từ khóa (phân cách bằng dấu phẩy)
            <input
              value={keywordsText}
              placeholder="VD: RAG, học vụ, trích xuất tri thức"
              onChange={event => {
                onDirtyChange?.(true)
                setKeywordsText(event.target.value)
              }}
              onBlur={() => {
                const parsed = keywordsText.split(',').map(item => item.trim()).filter(Boolean)
                setContent(previous => ({ ...previous, keywords: parsed }))
                setKeywordsText(parsed.join(', '))
              }}
            />
          </label>
          <label>
            Hình thức đồ án
            <select aria-label="Hình thức đồ án" value={content.projectMode} onChange={event => { onDirtyChange?.(true); setContent(previous => ({ ...previous, projectMode: event.target.value as TopicContent['projectMode'], primaryMajorId: null })) }}>
              <option value="SINGLE_MAJOR">Đơn ngành</option>
              <option value="INTERDISCIPLINARY">Liên ngành</option>
            </select>
          </label>
          <label>
            Số nhóm tối đa được chọn
            <input aria-label="Số nhóm tối đa được chọn" {...attributes('maxTeams')} type="number" min={1} max={20} step={1} value={content.maxTeams ?? 1} onChange={event => patch('maxTeams', Math.max(1, Number(event.target.value) || 1))} />
            {inlineError('maxTeams')}
          </label>
          {content.projectMode === 'SINGLE_MAJOR' && (
            <label>
              Ngành chính
              <select {...attributes('primary')} aria-label="Ngành chính" required value={content.primaryMajorId ?? ''} onChange={event => patch('primaryMajorId', Number(event.target.value))}>
                <option value="">Chọn ngành chính</option>
                {majors.filter(major => major.departmentId === catalog.department?.id || major.id === initial.primaryMajorId).map(major => (
                  <option key={major.id} value={major.id}>{major.name}</option>
                ))}
              </select>
              {inlineError('primary')}
            </label>
          )}
        </div>

        <div className="space-y-3 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 {...attributes('requirements')} tabIndex={-1} className="text-sm font-bold text-ink">
                Yêu cầu và trách nhiệm theo ngành
              </h3>
              {inlineError('requirements')}
            </div>
            <Button type="button" variant="secondary" icon="add" onClick={() => patch('requirements', [...content.requirements, { majorId: 0, minMembers: 1, maxMembers: 1, responsibility: '' }])}>
              Thêm ngành yêu cầu
            </Button>
          </div>

          <div className="space-y-3">
            {content.requirements.map((item, index) => (
              <fieldset key={index} className="rounded-xl border border-hairline bg-canvas/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-xs font-semibold text-ink-soft">Ngành tham gia #{index + 1}</legend>
                  <Button type="button" variant="secondary" onClick={() => patch('requirements', content.requirements.filter((_, i) => i !== index))}>
                    Xóa ngành
                  </Button>
                </div>
                <div className="topic__form-grid">
                  <label className="topic__wide">
                    Chuyên ngành *
                    <select {...attributes(`major-${index}`)} aria-label={`Ngành yêu cầu ${index + 1}`} required value={item.majorId || ''} onChange={event => requirement(index, 'majorId', Number(event.target.value))}>
                      <option value="">Chọn ngành</option>
                      {majors.map(major => <option key={major.id} value={major.id}>{major.name}</option>)}
                    </select>
                    {inlineError(`major-${index}`)}
                  </label>
                  <label>
                    Số SV tối thiểu *
                    <input aria-label={`Tối thiểu ${index + 1}`} {...attributes(`min-${index}`)} required type="number" min={1} step={1} value={item.minMembers} onChange={event => requirement(index, 'minMembers', Number(event.target.value))} />
                    {inlineError(`min-${index}`)}
                  </label>
                  <label>
                    Số SV tối đa *
                    <input aria-label={`Tối đa ${index + 1}`} {...attributes(`max-${index}`)} required type="number" min={item.minMembers} step={1} value={item.maxMembers} onChange={event => requirement(index, 'maxMembers', Number(event.target.value))} />
                    {inlineError(`max-${index}`)}
                  </label>
                  <label className="topic__wide">
                    Trách nhiệm chuyên môn *
                    <textarea aria-label={`Trách nhiệm ${index + 1}`} {...attributes(`responsibility-${index}`)} required rows={2} value={item.responsibility} onChange={event => requirement(index, 'responsibility', event.target.value)} />
                    {inlineError(`responsibility-${index}`)}
                  </label>
                </div>
              </fieldset>
            ))}
          </div>
        </div>

        <div className={onCancel ? 'app-modal__actions justify-between' : 'flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4'}>
          <p className="max-w-md text-xs leading-relaxed text-ink-muted">
            Bản nháp có thể lưu từng phần. Trước khi công bố, cần hoàn thiện bối cảnh, mục tiêu, sản phẩm, lĩnh vực, công nghệ và từ khóa.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onCancel && (
              <button type="button" disabled={busy} onClick={onCancel} className="app-modal__button">
                Hủy
              </button>
            )}
            <Button id="topic-form-save-btn" type="submit" icon="save" disabled={busy || !!catalog.error || (create !== undefined && !catalog.department)}>
              {busy ? 'Đang lưu…' : create ? 'Tạo bản nháp' : 'Lưu bản nháp'}
            </Button>
          </div>
        </div>
      </fieldset>
    </form>
  )
}
