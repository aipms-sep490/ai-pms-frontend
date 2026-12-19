import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { displayLabel } from '../../../components/ui/display-label'
import { httpGet } from '../../../services/http/http-client'
import { listDepartmentDocuments, type DepartmentDocument } from '../../department-documents/department-documents-api'
import type { PagedResult } from '../../../types/backend'
import type {
  GateRequirement,
  RequirementScope,
  RequirementType,
  VerificationMode,
} from '../types/review-gates.types'

interface GateRequirementDrawerProps {
  requirement: GateRequirement | null
  majors?: readonly { id: number; code?: string | null; name: string }[]
  templateMajor?: string | null
  isOpen: boolean
  onClose: () => void
  onSave: (requirement: GateRequirement) => void
}

const requirementTypes: RequirementType[] = [
  'FILE',
  'DOCUMENT',
  'EVIDENCE',
  'DEMO',
  'LINK',
  'PREVIOUS_GATE',
  'MANUAL_DECISION',
  'METRIC',
]

const requirementScopes: RequirementScope[] = [
  'COMMON',
  'MAJOR_SPECIFIC',
  'INDIVIDUAL',
  'INTEGRATION',
]

const verificationModes: VerificationMode[] = ['HUMAN', 'SYSTEM', 'SYSTEM + HUMAN']

const VERIFICATION_MODE_LABELS: Record<VerificationMode, string> = {
  HUMAN: 'Thẩm định thủ công (Phản biện)',
  SYSTEM: 'Kiểm tra tự động bởi hệ thống',
  'SYSTEM + HUMAN': 'Kết hợp Hệ thống & Phản biện',
}

const REQUIREMENT_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,31}$/

function sanitizeRequirementCode(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_-]/g, '')
    .replace(/^[^A-Z0-9]+/, '')
    .slice(0, 32)
}

function isMajorRelevantToTemplate(
  major: { code?: string | null; name: string },
  templateMajor?: string | null,
): boolean {
  if (!templateMajor?.trim()) return false
  const raw = templateMajor.trim().toUpperCase()
  if (raw === 'INTERDISCIPLINARY' || raw === 'ALL') return false
  const tokens = raw
    .split(/[+,/;|\s]+/)
    .map(t => t.trim())
    .filter(t => t.length >= 2)
  if (tokens.length === 0) return false
  const mCode = (major.code ?? '').trim().toUpperCase()
  const mName = major.name.trim().toUpperCase()
  return tokens.some(tok => {
    if (mCode && (mCode === tok || mCode.includes(tok) || tok.includes(mCode))) return true
    if (mName.includes(tok)) return true
    if (tok === 'IT' && (mCode === 'SE' || mCode === 'CS' || mCode === 'IT' || mName.includes('PHẦN MỀM') || mName.includes('CNTT'))) return true
    if (tok === 'MKT' && (mCode.includes('MKT') || mName.includes('MARKETING'))) return true
    return false
  })
}

export function GateRequirementDrawer({
  requirement,
  majors = [],
  templateMajor,
  isOpen,
  onClose,
  onSave,
}: GateRequirementDrawerProps) {
  const [title, setTitle] = useState(requirement?.title || '')
  const [code, setCode] = useState(requirement?.code || '')
  const [majorId, setMajorId] = useState(String(requirement?.majorId ?? ''))
  const [studentId, setStudentId] = useState(String(requirement?.targetStudentId ?? ''))
  const [targetCardinality, setTargetCardinality] = useState<'PROJECT' | 'EACH_STUDENT'>(
    requirement?.targetCardinality === 'EACH_STUDENT'
      ? 'EACH_STUDENT'
      : (requirement?.scope === 'INDIVIDUAL' && !requirement?.targetStudentId ? 'EACH_STUDENT' : 'PROJECT'),
  )
  const [error, setError] = useState<string | null>(null)
  const [type, setType] = useState<RequirementType>(
    requirement?.type === 'EXTERNAL_LINK' ? 'LINK' : (requirement?.type || 'DOCUMENT'),
  )
  const [scope, setScope] = useState<RequirementScope>(requirement?.scope || 'COMMON')
  const [verification, setVerification] = useState<VerificationMode>(
    requirement?.verification || 'HUMAN',
  )
  const [studentOptions, setStudentOptions] = useState<Array<{ userId: number; studentCode?: string | null; fullName: string }>>([])
  const [templateDocumentId, setTemplateDocumentId] = useState<string>(String(requirement?.templateDocumentId ?? ''))
  const [deptDocs, setDeptDocs] = useState<Array<{ doc: DepartmentDocument; majorCode: string | null }>>([])
  const drawerRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!isOpen) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusables = () =>
      drawerRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
    const initial = focusables()
    if (initial && initial.length > 0) initial[0].focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key === 'Tab') {
        const nodes = focusables()
        if (!nodes || nodes.length === 0) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (event.shiftKey) {
          if (document.activeElement === first || !drawerRef.current?.contains(document.activeElement)) {
            event.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !drawerRef.current?.contains(document.activeElement)) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = originalOverflow
      window.removeEventListener('keydown', onKeyDown)
      if (opener?.isConnected) opener.focus()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || scope !== 'INDIVIDUAL' || targetCardinality === 'EACH_STUDENT' || studentOptions.length > 0) return
    let active = true
    void httpGet<PagedResult<{ userId: number; studentCode?: string | null; fullName: string }>>('/department/students?page=1&pageSize=100')
      .then(res => { if (active) setStudentOptions(res.items ?? []) })
      .catch(() => { /* fallback to manual input when endpoint unavailable */ })
    return () => { active = false }
  }, [isOpen, scope, targetCardinality, studentOptions.length])
  const [required, setRequired] = useState<boolean>(requirement?.required ?? true)

  const { relevantMajors, otherMajors, orderedMajors } = useMemo(() => {
    const relevant: Array<{ id: number; code?: string | null; name: string }> = []
    const other: Array<{ id: number; code?: string | null; name: string }> = []
    for (const m of majors) {
      if (isMajorRelevantToTemplate(m, templateMajor)) relevant.push(m)
      else other.push(m)
    }
    return { relevantMajors: relevant, otherMajors: other, orderedMajors: [...relevant, ...other] }
  }, [majors, templateMajor])

  const orderedMajorsJson = JSON.stringify(orderedMajors.map(m => ({ id: m.id, code: m.code ?? null, name: m.name })))
  useEffect(() => {
    if (!isOpen) return
    const controller = new AbortController()
    const parsedMajors = JSON.parse(orderedMajorsJson) as Array<{ id: number; code: string | null; name: string }>
    const explicitMajorId = scope !== 'COMMON' && /^\d+$/.test(majorId) ? Number(majorId) : null
    const targets: Array<{ id: number; code?: string | null; name: string }> = explicitMajorId != null
      ? [parsedMajors.find(m => m.id === explicitMajorId) ?? { id: explicitMajorId, code: null, name: '' }]
      : parsedMajors

    if (targets.length === 0) {
      setDeptDocs([])
      return () => controller.abort()
    }

    void Promise.allSettled(
      targets.map(major =>
        listDepartmentDocuments(major.id, undefined, controller.signal)
          .then(docs => ({ major, docs })),
      ),
    )
      .then(results => {
        if (controller.signal.aborted) return
        const merged: Array<{ doc: DepartmentDocument; majorCode: string | null }> = []
        const seen = new Set<number>()
        for (const settled of results) {
          if (settled.status !== 'fulfilled') continue
          const { major, docs } = settled.value
          if (!Array.isArray(docs)) continue
          const resolvedCode = major.code?.trim() || major.name.trim() || null
          for (const doc of docs) {
            if (doc.status !== 'PUBLISHED' || seen.has(doc.id)) continue
            seen.add(doc.id)
            merged.push({ doc, majorCode: resolvedCode })
          }
        }
        setDeptDocs(merged)
      })
      .catch(() => { if (!controller.signal.aborted) setDeptDocs([]) })

    return () => controller.abort()
  }, [isOpen, scope, majorId, orderedMajorsJson])

  if (!isOpen) return null

  const trimmedCode = code.trim()
  const codeInvalid = trimmedCode.length > 0 && !REQUIREMENT_CODE_REGEX.test(trimmedCode)
  const suggestedCode = codeInvalid ? sanitizeRequirementCode(trimmedCode) : ''

  function handleScopeChange(nextScope: RequirementScope) {
    setScope(nextScope)
    setError(null)
    if (nextScope === 'MAJOR_SPECIFIC' && !majorId && orderedMajors.length > 0) {
      setMajorId(String(orderedMajors[0].id))
    }
  }

  function handleCodeChange(rawValue: string) {
    setError(null)
    // Auto-uppercase ASCII letters immediately while allowing user to see inline error if they pasted accents/spaces
    setCode(rawValue.toUpperCase())
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    if (!trimmedCode || !REQUIREMENT_CODE_REGEX.test(trimmedCode)) {
      setError(
        'Mã yêu cầu chưa đúng định dạng. Chỉ dùng chữ IN HOA không dấu (A–Z), chữ số (0–9), gạch ngang (-) hoặc gạch dưới (_), viết liền không dấu cách (2–32 ký tự, VD: G1_SRS, R1-PLAN).',
      )
      return
    }
    const isIndividualEachStudent = scope === 'INDIVIDUAL' && targetCardinality === 'EACH_STUDENT'
    const needsMajor = scope === 'MAJOR_SPECIFIC' || (scope === 'INDIVIDUAL' && !isIndividualEachStudent)
    const needsStudent = scope === 'INDIVIDUAL' && !isIndividualEachStudent
    const isValidId = (value: string) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0
    if ((needsMajor && !isValidId(majorId)) || (needsStudent && !isValidId(studentId))) {
      setError('Vui lòng chọn chuyên ngành đích hoặc nhập mã sinh viên đích hợp lệ theo phạm vi đã chọn.')
      return
    }

    onSave({
      id: requirement?.id || `req-${Date.now()}`,
      code: trimmedCode,
      title: title.trim(),
      type,
      scope,
      verification,
      required,
      description: requirement?.description,
      majorId: needsMajor ? Number(majorId) || null : (isIndividualEachStudent && isValidId(majorId) ? Number(majorId) : null),
      targetStudentId: needsStudent ? Number(studentId) || null : null,
      targetCardinality: scope === 'INDIVIDUAL' ? targetCardinality : 'PROJECT',
      templateDocumentId: /^\d+$/.test(templateDocumentId) && Number(templateDocumentId) > 0 ? Number(templateDocumentId) : null,
    })
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[var(--z-index-modal)] flex justify-end bg-ink/40 backdrop-blur-[2px] transition-all"
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="requirement-drawer-title"
    >
      <div ref={drawerRef} className="flex h-full w-full max-w-lg flex-col bg-card p-6 shadow-2xl sm:border-l sm:border-hairline">
        <div className="flex items-center justify-between border-b border-hairline pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Cấu hình điều kiện học thuật
            </p>
            <h2 id="requirement-drawer-title" className="text-lg font-bold text-ink">
              {requirement ? 'Chỉnh sửa yêu cầu' : 'Thêm yêu cầu mới'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col justify-between overflow-y-auto py-5">
          <div className="space-y-4">
            <div>
              <label htmlFor="req-code" className="block text-xs font-semibold text-ink-soft">
                Mã yêu cầu (Mã tài liệu) *
              </label>
              <input
                id="req-code"
                required
                maxLength={32}
                value={code}
                onChange={e => handleCodeChange(e.target.value)}
                placeholder="VD: G1_SRS, R1-PLAN, INT-01"
                aria-invalid={codeInvalid}
                className={`mt-1 min-h-11 w-full rounded-lg border bg-card px-3 py-2 font-mono text-sm font-semibold uppercase text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                  codeInvalid ? 'border-status-error-border bg-status-error-bg/30' : 'border-hairline'
                }`}
              />
              <p className="mt-1 text-xs text-ink-muted">
                Viết IN HOA không dấu, viết liền không khoảng trắng — chỉ gồm <code className="font-mono font-semibold text-ink">A–Z</code>, <code className="font-mono font-semibold text-ink">0–9</code>, <code className="font-mono font-semibold text-ink">-</code>, <code className="font-mono font-semibold text-ink">_</code> (2–32 ký tự).
              </p>
              {codeInvalid && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-error-border bg-status-error-bg px-2.5 py-1.5 text-xs text-status-error-text">
                  <span>Mã không hợp lệ (không được chứa dấu tiếng Việt, khoảng trắng hoặc ký tự đặc biệt).</span>
                  {suggestedCode.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => setCode(suggestedCode)}
                      className="rounded border border-status-error-border bg-card px-2 py-0.5 font-mono text-xs font-bold text-ink hover:bg-canvas"
                    >
                      Chuẩn hóa → {suggestedCode}
                    </button>
                  )}
                </div>
              )}
            </div>
            {error && <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-2.5 text-xs font-semibold text-status-error-text">{error}</p>}
            <div>
              <label htmlFor="req-title" className="block text-xs font-semibold text-ink-soft">
                Tên yêu cầu / Tiêu chuẩn đầu ra *
              </label>
              <input
                id="req-title"
                required
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Ví dụ: Đặc tả yêu cầu phần mềm (SRS v1.0)"
                className="mt-1.5 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2.5 text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="req-type" className="block text-xs font-semibold text-ink-soft">
                  Loại minh chứng *
                </label>
                <select
                  id="req-type"
                  value={type}
                  onChange={e => setType(e.target.value as RequirementType)}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
                >
                  {requirementTypes.map(t => (
                    <option key={t} value={t}>
                      {displayLabel(t)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="req-scope" className="block text-xs font-semibold text-ink-soft">
                  Phạm vi chuyên ngành *
                </label>
                <select
                  id="req-scope"
                  value={scope}
                  onChange={e => handleScopeChange(e.target.value as RequirementScope)}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
                >
                  {requirementScopes.map(s => (
                    <option key={s} value={s}>
                      {displayLabel(s)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {scope === 'INDIVIDUAL' && (
              <div>
                <label htmlFor="req-cardinality" className="block text-xs font-semibold text-ink-soft">
                  Đối tượng áp dụng cá nhân *
                </label>
                <select
                  id="req-cardinality"
                  value={targetCardinality}
                  onChange={e => setTargetCardinality(e.target.value as 'PROJECT' | 'EACH_STUDENT')}
                  className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
                >
                  <option value="EACH_STUDENT">Tự động sinh cho từng thành viên</option>
                  <option value="PROJECT">Chỉ định 1 sinh viên cụ thể</option>
                </select>
              </div>
            )}
            {(scope === 'MAJOR_SPECIFIC' || scope === 'INDIVIDUAL') && <div>
              <label htmlFor="req-major" className="block text-xs font-semibold text-ink-soft">
                Chuyên ngành đích {scope === 'MAJOR_SPECIFIC' || targetCardinality !== 'EACH_STUDENT' ? '*' : '(tùy chọn)'}
              </label>
              {orderedMajors.length > 0 ? (
                <select
                  id="req-major"
                  value={majorId}
                  onChange={e => { setError(null); setMajorId(e.target.value) }}
                  className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
                >
                  <option value="">Chọn chuyên ngành</option>
                  {relevantMajors.length > 0 && otherMajors.length > 0 ? (
                    <>
                      <optgroup label="Ngành thuộc phạm vi mẫu Chặng">
                        {relevantMajors.map(m => (
                          <option key={m.id} value={String(m.id)}>
                            {m.code ? `${m.code} · ${m.name}` : m.name}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Các ngành khác trong trường">
                        {otherMajors.map(m => (
                          <option key={m.id} value={String(m.id)}>
                            {m.code ? `${m.code} · ${m.name}` : m.name}
                          </option>
                        ))}
                      </optgroup>
                    </>
                  ) : (
                    orderedMajors.map(m => (
                      <option key={m.id} value={String(m.id)}>
                        {m.code ? `${m.code} · ${m.name}` : m.name}
                      </option>
                    ))
                  )}
                </select>
              ) : (
                <input
                  id="req-major"
                  inputMode="numeric"
                  placeholder="Chưa tải được danh sách ngành — nhập ID chuyên ngành"
                  value={majorId}
                  onChange={e => setMajorId(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
                />
              )}
            </div>}
            {scope === 'INDIVIDUAL' && targetCardinality !== 'EACH_STUDENT' && <div>
              <label htmlFor="req-student" className="block text-xs font-semibold text-ink-soft">Sinh viên đích *</label>
              {studentOptions.length > 0 ? (
                <select
                  id="req-student"
                  value={studentId}
                  onChange={e => setStudentId(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
                >
                  <option value="">Chọn sinh viên…</option>
                  {studentOptions.map(st => (
                    <option key={st.userId} value={String(st.userId)}>
                      {st.studentCode ? `${st.studentCode} · ` : ''}{st.fullName}
                    </option>
                  ))}
                </select>
              ) : (
                <input id="req-student" inputMode="numeric" placeholder="Nhập mã định danh sinh viên" value={studentId} onChange={e => setStudentId(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink" />
              )}
            </div>}

            <div>
              <label htmlFor="req-verification" className="block text-xs font-semibold text-ink-soft">
                Phương thức xác thực *
              </label>
              <select
                id="req-verification"
                value={verification}
                onChange={e => setVerification(e.target.value as VerificationMode)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
              >
                {verificationModes.map(m => (
                  <option key={m} value={m}>
                    {VERIFICATION_MODE_LABELS[m] ?? displayLabel(m)}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-ink-muted">
                Thủ công: Phải do Phản biện được phân công xác nhận; Tự động: Kiểm tra tự động từ hệ thống.
              </p>
            </div>

            {deptDocs.length > 0 && (
              <div>
                <label htmlFor="req-template-doc" className="block text-xs font-semibold text-ink-soft">
                  Biểu mẫu chuẩn Khoa (không bắt buộc)
                </label>
                <select
                  id="req-template-doc"
                  value={templateDocumentId}
                  onChange={e => setTemplateDocumentId(e.target.value)}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
                >
                  <option value="">— Không đính kèm biểu mẫu chuẩn —</option>
                  {deptDocs.map(({ doc, majorCode }) => (
                    <option key={doc.id} value={String(doc.id)}>
                      {majorCode ? `[${majorCode}] ` : ''}{doc.title} · {doc.code} v{doc.version} ({doc.fileName})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-ink-muted">
                  Sinh viên và Phản biện sẽ thấy nút “Tải biểu mẫu chuẩn” ngay tại dòng yêu cầu minh chứng này.
                </p>
              </div>
            )}

            <div className="rounded-lg border border-hairline bg-canvas p-3.5">
              <label className="flex items-center gap-2.5 text-sm font-medium text-ink-soft cursor-pointer">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={e => setRequired(e.target.checked)}
                  className="h-4 w-4 rounded text-primary focus:ring-primary"
                />
                Yêu cầu bắt buộc
              </label>
              <p className="mt-1 text-xs text-ink-muted">
                Nếu không đạt yêu cầu này, nhóm chưa đủ điều kiện để được Phản biện xét Đạt.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-lg border border-hairline px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-canvas"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={codeInvalid}
              className="min-h-11 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-primary-hover disabled:opacity-50"
            >
              Lưu yêu cầu
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
