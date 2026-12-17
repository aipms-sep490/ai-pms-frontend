import { useId, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { topicErrorMessage } from '../api/topic-api'
import type { CreateTopic, TopicContent } from '../api/topic-api'
import type { useTopicCatalog } from '../hooks/useTopicCatalog'

const emptyTopicContent: TopicContent = { title: '', description: null, problemStatement: null, objectives: null, expectedOutput: null, domain: null, technologies: [], keywords: [], projectMode: 'SINGLE_MAJOR', primaryMajorId: null, requirements: [], maxTeams: 1, trackCode: null, integrationDeliverableSummary: null, mktAttributionLimits: null }
type Catalog = ReturnType<typeof useTopicCatalog>
type Props = { initial?: TopicContent; catalog: Catalog; busy: boolean; onSave: (content: TopicContent) => Promise<unknown>; onDirtyChange?: (dirty: boolean) => void; onCancel?: () => void; create?: { onCreate: (input: CreateTopic) => Promise<unknown> } }
type TopicTrackCode = 'IT_ONLY' | 'MKT_ONLY' | 'IT_MKT'

function isMarketingMajorOption(major: { code?: string; name: string }): boolean {
  const haystack = `${major.code ?? ''} ${major.name}`.toUpperCase()
  return /\b(MKT|DM|MC|MARCOM|IB|PR)\b|MARKETING|TRUYỀN THÔNG|DIGITAL MARKETING/.test(haystack)
}

function inferTrackCode(content: TopicContent, majors: Array<{ id: number; code?: string; name: string }>): TopicTrackCode | null {
  const explicit = (content.trackCode ?? '').toUpperCase()
  if (explicit === 'IT_ONLY' || explicit === 'MKT_ONLY' || explicit === 'IT_MKT') return explicit
  if (content.projectMode === 'INTERDISCIPLINARY') return 'IT_MKT'
  const majorId = content.primaryMajorId ?? content.requirements[0]?.majorId ?? null
  if (!majorId) return null
  const found = majors.find(m => m.id === majorId)
  if (!found) return null
  return isMarketingMajorOption(found) ? 'MKT_ONLY' : 'IT_ONLY'
}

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
  const majors = [
    ...catalog.majors.map(m => ({ ...m, departmentName: 'departmentName' in m ? m.departmentName : undefined, code: 'code' in m ? m.code : undefined })),
    ...initial.requirements
      .filter(item => !catalog.majors.some(major => major.id === item.majorId))
      .map(item => ({ id: item.majorId, code: item.majorCode, name: item.majorName || `Ngành #${item.majorId}`, departmentId: item.departmentId ?? null, departmentName: item.departmentName })),
  ]
  const activeTrack = inferTrackCode(content, majors)
  const isInterdisciplinary = content.projectMode === 'INTERDISCIPLINARY' || activeTrack === 'IT_MKT'
  const involvesMarketing = activeTrack === 'MKT_ONLY'
    || activeTrack === 'IT_MKT'
    || content.requirements.some(req => {
      const m = majors.find(item => item.id === req.majorId)
      return m ? isMarketingMajorOption(m) : false
    })
  const participatingDepartments = Array.from(new Set(
    content.requirements
      .map(req => majors.find(m => m.id === req.majorId))
      .filter((m): m is NonNullable<typeof m> => Boolean(m && m.departmentId != null && m.departmentId !== catalog.department?.id))
      .map(m => m.departmentName || `Khoa #${m.departmentId}`),
  ))
  const patch = (field: keyof TopicContent, value: TopicContent[keyof TopicContent]) => { onDirtyChange?.(true); setContent(previous => ({ ...previous, [field]: value })) }
  const requirement = (index: number, field: string, value: string | number) => {
    onDirtyChange?.(true)
    setContent(previous => {
      const nextReqs = previous.requirements.map((item, i) => i === index ? { ...item, [field]: value } : item)
      const syncPrimary = previous.projectMode === 'SINGLE_MAJOR' && field === 'majorId' && nextReqs.length === 1
        ? Number(value) || null
        : previous.primaryMajorId
      return { ...previous, primaryMajorId: syncPrimary, requirements: nextReqs }
    })
  }
  const applyTrackPreset = (track: TopicTrackCode) => {
    onDirtyChange?.(true)
    const deptMajors = majors.filter(m => m.departmentId === catalog.department?.id)
    const scopedPool = deptMajors.length > 0 ? deptMajors : majors
    const findMajor = (marketing: boolean) =>
      scopedPool.find(m => isMarketingMajorOption(m) === marketing)
      ?? majors.find(m => isMarketingMajorOption(m) === marketing)
      ?? null

    if (track === 'IT_MKT') {
      const itMajor = findMajor(false) ?? majors[0] ?? null
      const mktMajor = findMajor(true) ?? majors.find(m => m.id !== itMajor?.id) ?? null
      const nextReqs = [
        ...(itMajor ? [{ majorId: itMajor.id, minMembers: 2, maxMembers: 4, responsibility: 'Phát triển sản phẩm phần mềm & hạ tầng kỹ thuật' }] : []),
        ...(mktMajor && mktMajor.id !== itMajor?.id ? [{ majorId: mktMajor.id, minMembers: 1, maxMembers: 3, responsibility: 'Nghiên cứu thị trường, tăng trưởng & đo lường hiệu quả' }] : []),
      ]
      setContent(previous => ({
        ...previous,
        trackCode: 'IT_MKT',
        projectMode: 'INTERDISCIPLINARY',
        primaryMajorId: null,
        requirements: nextReqs.length >= 2 ? nextReqs : previous.requirements,
      }))
      return
    }

    const picked = findMajor(track === 'MKT_ONLY') ?? scopedPool[0] ?? null
    setContent(previous => {
      const existingResp = previous.requirements[0]?.responsibility ?? ''
      const existingMin = previous.requirements[0]?.minMembers ?? 3
      const existingMax = Math.max(existingMin, previous.requirements[0]?.maxMembers ?? 5)
      return {
        ...previous,
        trackCode: track,
        projectMode: 'SINGLE_MAJOR',
        primaryMajorId: picked?.id ?? previous.primaryMajorId,
        requirements: picked
          ? [{ majorId: picked.id, minMembers: existingMin, maxMembers: existingMax, responsibility: existingResp }]
          : previous.requirements,
      }
    })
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
      trackCode: activeTrack ?? content.trackCode ?? null,
      title: content.title.trim(),
      integrationDeliverableSummary: isInterdisciplinary ? (content.integrationDeliverableSummary?.trim() || null) : null,
      mktAttributionLimits: involvesMarketing ? (content.mktAttributionLimits?.trim() || null) : null,
      technologies: technologiesText.split(',').map(item => item.trim()).filter(Boolean),
      keywords: keywordsText.split(',').map(item => item.trim()).filter(Boolean),
      requirements: content.requirements.map(item => ({ majorId: item.majorId, minMembers: item.minMembers, maxMembers: item.maxMembers, responsibility: item.responsibility.trim() })),
    }
    try {
      if (create) {
        if (!catalog.department || !periodId || !code.trim()) { setMessage('Chọn kỳ đăng ký và nhập mã đề tài trong phạm vi bộ môn đã xác minh.'); return }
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
        {/* Section 1: Core info & Track selector */}
        <section className="space-y-4 rounded-xl border border-hairline bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
            <div>
              <h3 className="text-sm font-bold text-ink">1. Thông tin cốt lõi &amp; Hướng đề tài (*)</h3>
              <p className="text-xs text-ink-muted">Chọn nhanh hướng đề tài để tự đồng bộ hình thức đồ án và chuyên ngành yêu cầu.</p>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn nhanh hướng đề tài">
              {([
                { code: 'IT_ONLY' as const, label: 'CNTT đơn ngành (IT_ONLY)' },
                { code: 'MKT_ONLY' as const, label: 'Marketing đơn ngành (MKT_ONLY)' },
                { code: 'IT_MKT' as const, label: 'Liên ngành CNTT × MKT (IT_MKT)' },
              ]).map((track) => {
                const selected = activeTrack === track.code
                return (
                  <button
                    key={track.code}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => applyTrackPreset(track.code)}
                    className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-primary bg-primary text-white'
                        : 'border-hairline bg-canvas text-ink-soft hover:border-primary hover:text-primary'
                    }`}
                  >
                    {track.label}
                  </button>
                )
              })}
            </div>
          </div>

          {create && (
            <div className="rounded-xl border border-hairline bg-canvas/60 p-4">
              <div className="topic__form-grid">
                <label>
                  <span>Kỳ đăng ký <span className="text-status-error-text" aria-hidden="true">*</span></span>
                  <select {...attributes('period')} aria-label="Kỳ đăng ký" required value={periodId} onChange={event => setPeriodId(event.target.value)}>
                    <option value="">Chọn kỳ đăng ký</option>
                    {catalog.periods.map(period => (
                      <option key={period.id} value={period.id}>{period.semesterCode} · {period.name}</option>
                    ))}
                  </select>
                  {inlineError('period')}
                </label>
                <label>
                  <span>Mã đề tài <span className="text-status-error-text" aria-hidden="true">*</span></span>
                  <input aria-label="Mã đề tài" {...attributes('code')} required placeholder="VD: CAP_SE_01" value={code} onChange={event => setCode(event.target.value)} />
                  {inlineError('code')}
                </label>
                <p className="topic__wide text-xs text-ink-muted">
                  Khoa chủ trì: <strong className="text-ink-soft">{catalog.department?.name || 'Chưa có phạm vi bộ môn đã xác minh'}</strong>
                  {isInterdisciplinary && (
                    <>
                      {' · '}Khoa phối hợp:{' '}
                      <strong className="text-ink-soft">
                        {participatingDepartments.length > 0
                          ? participatingDepartments.join(', ')
                          : 'Tự nhận diện khi chọn ngành thuộc khoa phối hợp'}
                      </strong>
                    </>
                  )}
                  . Hệ thống kiểm tra lại thời gian và chính sách kỳ khi lưu.
                </p>
              </div>
            </div>
          )}

          <div className="topic__form-grid">
            <label className="topic__wide">
              <span>Tên đề tài <span className="text-status-error-text" aria-hidden="true">*</span></span>
              <input aria-label="Tên đề tài" {...attributes('title')} required value={content.title} onChange={event => patch('title', event.target.value)} />
              {inlineError('title')}
            </label>
            <label>
              <span>Hình thức đồ án <span className="text-status-error-text" aria-hidden="true">*</span></span>
              <select
                aria-label="Hình thức đồ án"
                value={content.projectMode}
                onChange={event => {
                  onDirtyChange?.(true)
                  const nextMode = event.target.value as TopicContent['projectMode']
                  setContent(previous => ({
                    ...previous,
                    projectMode: nextMode,
                    trackCode: nextMode === 'INTERDISCIPLINARY' ? 'IT_MKT' : (previous.trackCode === 'IT_MKT' ? 'IT_ONLY' : previous.trackCode),
                    primaryMajorId: nextMode === 'INTERDISCIPLINARY' ? null : previous.primaryMajorId,
                  }))
                }}
              >
                <option value="SINGLE_MAJOR">Đơn ngành</option>
                <option value="INTERDISCIPLINARY">Liên ngành</option>
              </select>
            </label>
            <label>
              <span>Số nhóm tối đa được chọn <span className="text-status-error-text" aria-hidden="true">*</span></span>
              <input aria-label="Số nhóm tối đa được chọn" {...attributes('maxTeams')} type="number" min={1} max={20} step={1} value={content.maxTeams ?? 1} onChange={event => patch('maxTeams', Math.max(1, Number(event.target.value) || 1))} />
              {inlineError('maxTeams')}
            </label>
            {content.projectMode === 'SINGLE_MAJOR' && (
              <label className="topic__wide">
                <span>Ngành chính <span className="text-status-error-text" aria-hidden="true">*</span></span>
                <select
                  {...attributes('primary')}
                  aria-label="Ngành chính"
                  required
                  value={content.primaryMajorId ?? ''}
                  onChange={event => {
                    onDirtyChange?.(true)
                    const nextMajorId = Number(event.target.value) || null
                    const pickedMajor = majors.find(m => m.id === nextMajorId)
                    setContent(previous => ({
                      ...previous,
                      primaryMajorId: nextMajorId,
                      trackCode: pickedMajor ? (isMarketingMajorOption(pickedMajor) ? 'MKT_ONLY' : 'IT_ONLY') : previous.trackCode,
                      requirements: previous.requirements.length === 1 && nextMajorId
                        ? [{ ...previous.requirements[0], majorId: nextMajorId }]
                        : previous.requirements,
                    }))
                  }}
                >
                  <option value="">Chọn ngành chính</option>
                  {majors.filter(major => major.departmentId === catalog.department?.id || major.id === initial.primaryMajorId).map(major => (
                    <option key={major.id} value={major.id}>{major.name}</option>
                  ))}
                </select>
                {inlineError('primary')}
              </label>
            )}
            {isInterdisciplinary && !create && (
              <p className="topic__wide rounded-lg border border-primary/25 bg-primary-subtle px-3 py-2 text-xs text-primary">
                Khoa chủ trì: <strong>{catalog.department?.name || 'Đang xác minh'}</strong> · Khoa phối hợp:{' '}
                <strong>{participatingDepartments.length > 0 ? participatingDepartments.join(', ') : 'Chọn thêm chuyên ngành thuộc khoa phối hợp bên dưới'}</strong>
              </p>
            )}
          </div>

          {(isInterdisciplinary || involvesMarketing) && (
            <div className="topic__form-grid rounded-xl border border-hairline bg-canvas/60 p-3.5">
              {isInterdisciplinary && (
                <label className="topic__wide">
                  Hạng mục tích hợp liên ngành (INT-*)
                  <textarea
                    rows={2}
                    aria-label="Hạng mục tích hợp liên ngành (INT-*)"
                    placeholder="VD: INT-01: Kết nối luồng dữ liệu phân tích hành vi người dùng từ web app sang bảng điều khiển chiến dịch Marketing"
                    value={content.integrationDeliverableSummary ?? ''}
                    onChange={event => patch('integrationDeliverableSummary', event.target.value || null)}
                  />
                </label>
              )}
              {involvesMarketing && (
                <label className="topic__wide">
                  Giới hạn ghi nhận dữ liệu Marketing (Attribution Limits)
                  <textarea
                    rows={2}
                    aria-label="Giới hạn ghi nhận dữ liệu Marketing (Attribution Limits)"
                    placeholder="VD: Chỉ đo lường trên môi trường sandbox & khảo sát nội bộ, không chạy quảng cáo trả phí thật."
                    value={content.mktAttributionLimits ?? ''}
                    onChange={event => patch('mktAttributionLimits', event.target.value || null)}
                  />
                </label>
              )}
            </div>
          )}

          <div className="space-y-3 border-t border-hairline pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 {...attributes('requirements')} tabIndex={-1} className="text-sm font-bold text-ink">
                  Yêu cầu và trách nhiệm theo ngành <span className="text-status-error-text" aria-hidden="true">*</span>
                </h4>
                {inlineError('requirements')}
              </div>
              <Button
                type="button"
                variant="secondary"
                icon="add"
                onClick={() => patch('requirements', [
                  ...content.requirements,
                  {
                    majorId: content.projectMode === 'SINGLE_MAJOR' && content.requirements.length === 0 && content.primaryMajorId ? content.primaryMajorId : 0,
                    minMembers: 1,
                    maxMembers: 1,
                    responsibility: '',
                  },
                ])}
              >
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
                      <span>Chuyên ngành <span className="text-status-error-text" aria-hidden="true">*</span></span>
                      <select {...attributes(`major-${index}`)} aria-label={`Ngành yêu cầu ${index + 1}`} required value={item.majorId || ''} onChange={event => requirement(index, 'majorId', Number(event.target.value))}>
                        <option value="">Chọn ngành</option>
                        {majors.map(major => <option key={major.id} value={major.id}>{major.name}</option>)}
                      </select>
                      {inlineError(`major-${index}`)}
                    </label>
                    <label>
                      <span>Số SV tối thiểu <span className="text-status-error-text" aria-hidden="true">*</span></span>
                      <input aria-label={`Tối thiểu ${index + 1}`} {...attributes(`min-${index}`)} required type="number" min={1} step={1} value={item.minMembers} onChange={event => requirement(index, 'minMembers', Number(event.target.value))} />
                      {inlineError(`min-${index}`)}
                    </label>
                    <label>
                      <span>Số SV tối đa <span className="text-status-error-text" aria-hidden="true">*</span></span>
                      <input aria-label={`Tối đa ${index + 1}`} {...attributes(`max-${index}`)} required type="number" min={item.minMembers} step={1} value={item.maxMembers} onChange={event => requirement(index, 'maxMembers', Number(event.target.value))} />
                      {inlineError(`max-${index}`)}
                    </label>
                    <label className="topic__wide">
                      <span>Trách nhiệm chuyên môn <span className="text-status-error-text" aria-hidden="true">*</span></span>
                      <textarea aria-label={`Trách nhiệm ${index + 1}`} {...attributes(`responsibility-${index}`)} required rows={2} value={item.responsibility} onChange={event => requirement(index, 'responsibility', event.target.value)} />
                      {inlineError(`responsibility-${index}`)}
                    </label>
                  </div>
                </fieldset>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: Detailed syllabus & tags (progressive disclosure) */}
        <details open={!create} className="rounded-xl border border-hairline bg-card p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-ink">
            <span>2. Đề cương chi tiết &amp; Thẻ công nghệ (bắt buộc trước khi công bố)</span>
            <span className="text-xs font-medium text-ink-muted">Mô tả · Bối cảnh · Mục tiêu · Công nghệ</span>
          </summary>
          <div className="mt-4 topic__form-grid">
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
          </div>
        </details>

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
