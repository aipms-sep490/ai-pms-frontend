// @ts-expect-error -- node types are intentionally absent from tsconfig.app.json
import { existsSync, readFileSync } from 'node:fs'
// @ts-expect-error -- node types are intentionally absent from tsconfig.app.json
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HttpError } from './http-client'
import { ERROR_CODE_MAP, humanizeHttpError } from './humanize-http-error'

const testDir = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, ''))

describe('humanizeHttpError', () => {
  it('translates browser network errors into natural Vietnamese', () => {
    expect(humanizeHttpError(new TypeError('Failed to fetch'))).toContain('Không thể kết nối tới máy chủ')
    expect(humanizeHttpError(new Error('NetworkError when attempting to fetch resource.'))).toContain('Kết nối mạng bị gián đoạn')
  })

  it('maps raw English ProblemDetails and HTTP status messages without leaking English jargon', () => {
    expect(humanizeHttpError(new HttpError('Request failed with status 500.', 500))).toContain('Hệ thống đang gặp sự cố tạm thời')
    expect(humanizeHttpError(new HttpError('Forbidden', 403))).toContain('không có quyền')
    expect(humanizeHttpError(new HttpError('The record was modified by another user.', 409))).toContain('vừa được cập nhật')
    expect(humanizeHttpError(new HttpError('Administrative accounts without academic department staff authority cannot access this resource.', 403))).toContain('Tài khoản quản trị chưa được gán quyền cán bộ bộ môn')
  })

  it('preserves already-localized Vietnamese messages from backend validation', () => {
    expect(humanizeHttpError(new HttpError('Tên đề tài đã tồn tại trong học kỳ này.', 409))).toBe('Tên đề tài đã tồn tại trong học kỳ này.')
  })

  it('translates explicit Blueprint and Restricted Delete error codes into clear Vietnamese', () => {
    expect(humanizeHttpError(new HttpError('Task cannot be deleted', 409, { code: 'RESTRICTED_DELETE' }))).toContain('Không thể xóa mục lõi bắt buộc')
    expect(humanizeHttpError(new HttpError('Dual approval required', 422, { code: 'BLUEPRINT_DUAL_APPROVAL_REQUIRED' }))).toContain('cả Khoa chủ trì và Khoa phối hợp')
    expect(humanizeHttpError(new HttpError('Missing INT-*', 422, { code: 'INTEGRATION_DELIVERABLE_REQUIRED' }))).toContain('đầu ra tích hợp')
    expect(humanizeHttpError(new HttpError('Immutable', 409, { code: 'IMMUTABLE_VERSION' }))).toContain('Nhân bản')
  })

  it('translates AVATAR_VERSION_CONFLICT alongside STALE_CONCURRENCY_TOKEN cleanly (CL-18)', () => {
    const staleMsg = humanizeHttpError(new HttpError('Stale', 409, { code: 'STALE_CONCURRENCY_TOKEN' }))
    const avatarConflictMsg = humanizeHttpError(new HttpError('Avatar conflict', 409, { code: 'AVATAR_VERSION_CONFLICT' }))
    expect(staleMsg).toContain('vừa được cập nhật bởi người khác')
    expect(avatarConflictMsg).toContain('vừa được cập nhật bởi người khác')
    expect(avatarConflictMsg).toBe(staleMsg)
    expect(Object.hasOwn(ERROR_CODE_MAP, 'AVATAR_VERSION_CONFLICT')).toBe(true)
  })

  it('returns the provided fallback for unknown or empty failures', () => {
    expect(humanizeHttpError(null, 'Thử lại sau.')).toBe('Thử lại sau.')
    expect(humanizeHttpError(new Error('Something went wrong internally'), 'Không thể lưu biểu mẫu.')).toBe('Không thể lưu biểu mẫu.')
  })

  it('maps 100% of backend WorkflowErrorCodes.cs constants to Vietnamese (MAP-06)', () => {
    expect(Object.keys(ERROR_CODE_MAP).length).toBeGreaterThanOrEqual(128)
    for (const critical of [
      'PROJECT_NOT_ACTIVE',
      'EVALUATOR_ROLE_CONFLICT',
      'INCOMPLETE_SCORES',
      'RESULT_NOT_PUBLISHED',
      'FILE_QUARANTINED',
      'REGISTRATION_WINDOW_CLOSED',
      'STALE_CONCURRENCY_TOKEN',
      'INVALID_GATE_DEADLINE_ORDER',
      'RESTRICTED_DELETE',
      'BLUEPRINT_DUAL_APPROVAL_REQUIRED',
    ]) {
      expect(Object.hasOwn(ERROR_CODE_MAP, critical), `Missing critical code ${critical}`).toBe(true)
    }
    expect(ERROR_CODE_MAP.PROJECT_NOT_ACTIVE).not.toContain('khung kế hoạch')

    const csPath = resolve(testDir, '../../../../ai-pms-backend/src/AIPMS.Application/Common/Exceptions/WorkflowErrorCodes.cs')
    if (existsSync(csPath)) {
      const source: string = readFileSync(csPath, 'utf8')
      const codes = Array.from(source.matchAll(/public const string \w+\s*=\s*"([A-Z0-9_]+)"/g), (m: RegExpExecArray) => m[1])
      expect(codes.length).toBeGreaterThanOrEqual(120)
      const missing = codes.filter(code => !Object.hasOwn(ERROR_CODE_MAP, code))
      expect(missing).toEqual([])
    }
  })
})
