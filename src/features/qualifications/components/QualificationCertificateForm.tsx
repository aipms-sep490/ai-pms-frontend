import { getUploadPolicy, uploadPolicyLabel, validateUploadFile, type UploadPolicy } from '../../../services/api/upload-policies.api'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { DatePicker } from '../../../components/ui/DatePicker'
import { todayVnIso } from '../../../components/ui/format'
import { env } from '../../../app/config/env'
import { services } from '../../../services/service-gateway'
import { HttpError } from '../../../services/http/http-client'
import type { StudentQualificationDto } from '../../../types/backend'

const inputClass = 'mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:bg-canvas disabled:text-ink-muted'

export function QualificationCertificateForm({
  onSubmitted,
  onBusyChange,
  qualificationType = 'CAPSTONE_READINESS',
}: {
  onSubmitted: (value: StudentQualificationDto) => void
  onBusyChange?: (busy: boolean) => void
  qualificationType?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fileName, setFileName] = useState('Chưa chọn tệp')
  const [issuedAt, setIssuedAt] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [policy, setPolicy] = useState<UploadPolicy | null>(null)
  useEffect(() => { if (!env.isMockMode) void getUploadPolicy('STUDENT_QUALIFICATION').then(setPolicy).catch(() => {}) }, [])
  const pending = useRef(false)
  const errorRef = useRef<HTMLParagraphElement>(null)
  function fail(message: string) { setError(message); requestAnimationFrame(() => errorRef.current?.focus()) }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || env.isMockMode) return
    const form = event.currentTarget
    const data = new FormData(form)
    const file = (form.elements.namedItem('file') as HTMLInputElement).files?.[0]
    if (!file || file.size === 0) return fail('Chọn tệp chứng nhận có nội dung.')
    if (!data.has('completed')) return fail('Xác nhận đã hoàn thành đào tạo trước khi nộp chứng nhận.')
    const issued = String(data.get('issuedAt') ?? '')
    const expires = String(data.get('expiresAt') ?? '')
    if (issued && expires && expires <= issued) return fail('Ngày hết hạn phải sau ngày cấp.')
    pending.current = true; setBusy(true); onBusyChange?.(true); setError('')
    try {
      const problem = validateUploadFile(file, policy ?? await getUploadPolicy('STUDENT_QUALIFICATION').catch(() => null))
      if (problem) return fail(problem)
      const value = await services.qualification.uploadCertificate({ file,
        qualificationType,
        certificateNumber: String(data.get('certificateNumber') ?? '').trim() || undefined,
        issuedAt: issued ? new Date(`${issued}T00:00:00+07:00`).toISOString() : undefined,
        expiresAt: expires ? new Date(`${expires}T00:00:00+07:00`).toISOString() : undefined,
      })
      form.reset()
      setIssuedAt('')
      setExpiresAt('')
      setFileName('Chưa chọn tệp')
      onSubmitted(value)
    } catch (reason) { fail(uploadError(reason)) }
    finally { pending.current = false; setBusy(false); onBusyChange?.(false) }
  }
  return <form className="mt-5 border-t border-hairline pt-4" onSubmit={event => void submit(event)} aria-label="Nộp chứng nhận đào tạo">
    <h3 className="font-semibold text-ink">Nộp hoặc nộp lại chứng nhận</h3>
    <p id="certificate-help" className="mt-1 text-sm leading-6 text-ink-muted">{policy ? uploadPolicyLabel(policy) : 'Giới hạn tệp theo chính sách máy chủ.'} Hồ sơ sẽ chờ bộ môn xác minh; nộp tệp chưa xác nhận đủ điều kiện đăng ký.</p>
    {env.isMockMode && <p role="status" className="mt-2 text-sm text-ink-muted">Chức năng nộp chứng nhận chỉ khả dụng khi kết nối máy chủ chính thức.</p>}
    <fieldset disabled={busy || env.isMockMode} className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
      <div className="min-w-0 sm:col-span-2">
        <label htmlFor="qualification-certificate-file" className="block text-sm font-medium text-ink-soft">Tệp chứng nhận</label>
        <div className="relative mt-1 grid min-h-11 min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] overflow-hidden rounded-lg border border-hairline bg-card font-normal transition-colors hover:border-primary/50 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
          <span aria-hidden="true" className="flex items-center border-r border-hairline bg-primary-subtle px-3.5 text-xs font-semibold text-primary">Chọn tệp</span>
          <span aria-hidden="true" className="flex items-center truncate px-3 text-xs font-medium text-ink-muted">{fileName}</span>
          <input id="qualification-certificate-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg" aria-describedby="certificate-help certificate-error" className="absolute inset-0 cursor-pointer opacity-0" onChange={event => setFileName(event.target.files?.[0]?.name || 'Chưa chọn tệp')} />
        </div>
      </div>
      <label className="text-sm font-medium text-ink-soft sm:col-span-2">Số chứng nhận (không bắt buộc)<input name="certificateNumber" maxLength={100} className={inputClass} /></label>
      <label className="text-sm font-medium text-ink-soft">Ngày cấp (không bắt buộc)<DatePicker name="issuedAt" value={issuedAt} max={todayVnIso()} onChange={setIssuedAt} className="mt-1" /></label>
      <label className="text-sm font-medium text-ink-soft">Ngày hết hạn (không bắt buộc)<DatePicker name="expiresAt" value={expiresAt} min={issuedAt || todayVnIso()} onChange={setExpiresAt} className="mt-1" /></label>
      <label className="flex min-h-11 items-center gap-3 text-sm text-ink sm:col-span-2"><input name="completed" type="checkbox" />Tôi đã hoàn thành đào tạo và gửi chứng nhận để xác minh.</label>
    </fieldset>
    <p id="certificate-error" ref={errorRef} tabIndex={-1} role={error ? 'alert' : undefined} className={error ? 'mt-2 rounded-lg border border-status-error-border bg-status-error-bg p-3 text-sm text-status-error-text' : 'mt-2 text-sm text-status-error-text'}>{error}</p>
    <button type="submit" disabled={busy || env.isMockMode} className="mt-2 min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Đang nộp…' : 'Nộp chứng nhận'}</button>
  </form>
}

function uploadError(reason: unknown) {
  if (reason instanceof HttpError) {
    if (reason.status === 401) return 'Phiên đăng nhập đã hết hạn. Đăng nhập lại trước khi nộp.'
    if (reason.status === 403) return 'Bạn chưa có quyền nộp chứng nhận cho hồ sơ này.'
    if (reason.status === 409) return 'Hồ sơ đã thay đổi hoặc ngày chứng nhận chưa hợp lệ. Tải lại trạng thái và kiểm tra trước khi nộp lại.'
    if (reason.status === 413) return 'Tệp vượt giới hạn tải lên. Chọn tệp nhỏ hơn.'
    if (reason.status === 400 || reason.status === 422) return 'Hệ thống không chấp nhận tệp hoặc thông tin chứng nhận. Kiểm tra nội dung, định dạng và ngày cấp.'
  }
  return 'Chưa xác nhận được việc nộp hồ sơ. Tải lại trạng thái trước khi quyết định nộp lại.'
}
