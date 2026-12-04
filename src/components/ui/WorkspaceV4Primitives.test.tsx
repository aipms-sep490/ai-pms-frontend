import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ContextualBlockerBanner, ImpactDiffSheet } from './WorkspacePrimitives'

afterEach(cleanup)

describe('Workspace V4 Primitives (ContextualBlockerBanner & ImpactDiffSheet)', () => {
  it('renders ContextualBlockerBanner with blocker code and optional CTA callback', () => {
    const onAction = vi.fn()
    render(
      <ContextualBlockerBanner
        code="PROJECT_NOT_ACTIVE"
        title="Đồ án chưa kích hoạt"
        detail="Hoàn tất Cam kết nhóm trước khi tạo Task."
        actionLabel="Mở Cam kết nhóm"
        onAction={onAction}
      />,
    )

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText('PROJECT_NOT_ACTIVE')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mở Cam kết nhóm' }))
    expect(onAction).toHaveBeenCalledTimes(1)
  })

  it('renders ImpactDiffSheet with before/after rows, confirms action, and closes on Escape', () => {
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(
      <ImpactDiffSheet
        open
        title="Xác nhận Công bố"
        summary="Kiểm tra khác biệt trước khi chốt."
        rows={[{ label: 'Trạng thái', before: 'DRAFT', after: 'PUBLISHED', highlight: 'warning' }]}
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Xác nhận Công bố' })).toBeTruthy()
    expect(screen.getByText('DRAFT')).toBeTruthy()
    expect(screen.getByText('PUBLISHED')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận áp dụng' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('blocks closing ImpactDiffSheet via Escape while busy', () => {
    const onClose = vi.fn()
    render(
      <ImpactDiffSheet
        open
        busy
        danger
        title="Xác nhận xóa"
        summary="Đang xử lý yêu cầu."
        rows={[{ label: 'Mục tiêu', before: 'ACTIVE', after: 'REMOVED', highlight: 'danger' }]}
        onConfirm={vi.fn()}
        onClose={onClose}
      />,
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Đang xử lý…' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('uses modal z-index token and locks/restores body scroll while ImpactDiffSheet is open', () => {
    document.body.style.overflow = 'auto'
    const { rerender, unmount } = render(
      <ImpactDiffSheet
        open
        title="Khóa hồ sơ"
        summary="Xác nhận thay đổi."
        rows={[{ label: 'Trạng thái', before: 'OPEN', after: 'LOCKED', highlight: 'danger' }]}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: 'Khóa hồ sơ' })
    expect(dialog.parentElement?.className).toContain('z-[var(--z-index-modal)]')
    expect(document.body.style.overflow).toBe('hidden')

    rerender(
      <ImpactDiffSheet
        open={false}
        title="Khóa hồ sơ"
        summary="Xác nhận thay đổi."
        rows={[]}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(document.body.style.overflow).toBe('auto')
    unmount()
  })
})
