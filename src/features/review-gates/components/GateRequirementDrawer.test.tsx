import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as deptDocsApi from '../../department-documents/department-documents-api'
import { GateRequirementDrawer } from './GateRequirementDrawer'

vi.mock('../../department-documents/department-documents-api')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('GateRequirementDrawer COMMON multi-major template lookup (CL-05)', () => {
  it('fetches PUBLISHED templates across ALL orderedMajors when scope is COMMON, deduplicates by id, and labels options with [majorCode]', async () => {
    vi.mocked(deptDocsApi.listDepartmentDocuments).mockImplementation(async (majorId: number) => {
      if (majorId === 1) {
        return [
          {
            id: 101,
            majorId: 1,
            code: 'BM-SE-01',
            title: 'Biểu mẫu SRS chuẩn',
            version: 1,
            status: 'PUBLISHED',
            fileName: 'srs-template.docx',
          } as deptDocsApi.DepartmentDocument,
          {
            id: 102,
            majorId: 1,
            code: 'BM-SE-DRAFT',
            title: 'Bản nháp chưa phát hành',
            version: 1,
            status: 'DRAFT',
            fileName: 'draft.docx',
          } as deptDocsApi.DepartmentDocument,
        ]
      }
      if (majorId === 2) {
        return [
          // Duplicate id 101 must be deduplicated
          {
            id: 101,
            majorId: 2,
            code: 'BM-SE-01',
            title: 'Biểu mẫu SRS chuẩn',
            version: 1,
            status: 'PUBLISHED',
            fileName: 'srs-template.docx',
          } as deptDocsApi.DepartmentDocument,
          {
            id: 201,
            majorId: 2,
            code: 'BM-MKT-01',
            title: 'Kế hoạch Marketing tích hợp',
            version: 2,
            status: 'PUBLISHED',
            fileName: 'mkt-plan.docx',
          } as deptDocsApi.DepartmentDocument,
        ]
      }
      return []
    })

    render(
      <GateRequirementDrawer
        isOpen
        requirement={null}
        templateMajor="SE + MKT"
        majors={[
          { id: 1, code: 'SE', name: 'Kỹ thuật phần mềm' },
          { id: 2, code: 'MKT', name: 'Marketing số' },
        ]}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    )

    const templateSelect = await screen.findByLabelText(/Biểu mẫu chuẩn Khoa/) as HTMLSelectElement
    const optionTexts = Array.from(templateSelect.options).map(o => o.text)

    expect(deptDocsApi.listDepartmentDocuments).toHaveBeenCalledWith(1, undefined, expect.any(AbortSignal))
    expect(deptDocsApi.listDepartmentDocuments).toHaveBeenCalledWith(2, undefined, expect.any(AbortSignal))
    expect(optionTexts.some(t => t.startsWith('[SE] Biểu mẫu SRS chuẩn'))).toBe(true)
    expect(optionTexts.some(t => t.startsWith('[MKT] Kế hoạch Marketing tích hợp'))).toBe(true)
    expect(optionTexts.filter(t => t.includes('Biểu mẫu SRS chuẩn')).length).toBe(1)
    expect(optionTexts.some(t => t.includes('Bản nháp chưa phát hành'))).toBe(false)
  })

  it('gracefully keeps templates from available majors when one major lookup fails (Promise.allSettled)', async () => {
    vi.mocked(deptDocsApi.listDepartmentDocuments).mockImplementation(async (majorId: number) => {
      if (majorId === 1) throw new Error('403 Forbidden')
      return [
        {
          id: 202,
          majorId: 2,
          code: 'BM-MKT-02',
          title: 'Báo cáo chiến dịch',
          version: 1,
          status: 'PUBLISHED',
          fileName: 'campaign.pdf',
        } as deptDocsApi.DepartmentDocument,
      ]
    })

    render(
      <GateRequirementDrawer
        isOpen
        requirement={null}
        majors={[
          { id: 1, code: 'SE', name: 'Kỹ thuật phần mềm' },
          { id: 2, code: 'MKT', name: 'Marketing số' },
        ]}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    )

    await waitFor(() => {
      const templateSelect = screen.getByLabelText(/Biểu mẫu chuẩn Khoa/) as HTMLSelectElement
      expect(Array.from(templateSelect.options).some(o => o.text.startsWith('[MKT] Báo cáo chiến dịch'))).toBe(true)
    })
  })

  it('uses modal z-index token, locks/restores body scroll, closes on Escape, and localizes verification modes (CL-20)', () => {
    vi.mocked(deptDocsApi.listDepartmentDocuments).mockResolvedValue([])
    document.body.style.overflow = 'scroll'
    const onClose = vi.fn()

    const { rerender, unmount } = render(
      <GateRequirementDrawer
        isOpen
        requirement={null}
        majors={[]}
        onClose={onClose}
        onSave={vi.fn()}
      />,
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog.className).toContain('z-[var(--z-index-modal)]')
    expect(dialog.className).not.toContain('z-50')
    expect(document.body.style.overflow).toBe('hidden')

    const verificationSelect = screen.getByLabelText(/Phương thức xác thực/) as HTMLSelectElement
    const modeLabels = Array.from(verificationSelect.options).map(o => o.text)
    expect(modeLabels).toContain('Thẩm định thủ công (Phản biện)')
    expect(modeLabels).toContain('Kiểm tra tự động bởi hệ thống')
    expect(modeLabels).toContain('Kết hợp Hệ thống & Phản biện')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(
      <GateRequirementDrawer
        isOpen={false}
        requirement={null}
        majors={[]}
        onClose={onClose}
        onSave={vi.fn()}
      />,
    )
    expect(document.body.style.overflow).toBe('scroll')
    unmount()
    document.body.style.overflow = ''
  })
})
