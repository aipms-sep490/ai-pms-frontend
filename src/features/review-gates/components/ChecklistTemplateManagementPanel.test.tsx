import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../../services/http/http-client'
import { ChecklistTemplateManagementPanel } from './ChecklistTemplateManagementPanel'
import * as checklistApi from '../api/project-checklists-api'

vi.mock('../api/project-checklists-api')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ChecklistTemplateManagementPanel (CL-01)', () => {
  it('shows majorId select for IT/MKT items, clears majorId when switching to COMMON, and preserves user-typed template name on gate switch', async () => {
    vi.mocked(checklistApi.listChecklistTemplates).mockResolvedValue([])
    vi.mocked(checklistApi.createChecklistTemplate).mockResolvedValue({
      id: 42,
      academicSemesterId: 1,
      trackCode: 'IT_MKT',
      code: 'G1_IT_MKT_V1234',
      name: 'Mẫu tùy chỉnh Khoa CNTT',
      version: 1,
      status: 'DRAFT',
      leadDepartmentId: 2,
      items: [],
      concurrencyToken: 'tok',
      createdAt: '2026-12-01T00:00:00Z',
    })

    render(
      <ChecklistTemplateManagementPanel
        semesterId={1}
        leadDepartmentId={2}
        availableMajors={[
          { id: 10, code: 'SE', name: 'Kỹ thuật phần mềm' },
          { id: 20, code: 'MKT', name: 'Marketing số' },
        ]}
      />,
    )

    await screen.findByText(/Chưa có mẫu Bảng kiểm Master nào/)

    // Item 2 defaults to IT -> Ngành áp dụng select should appear
    const majorSelect = screen.getByLabelText('Ngành áp dụng 2') as HTMLSelectElement
    fireEvent.change(majorSelect, { target: { value: '10' } })
    expect(majorSelect.value).toBe('10')

    // Verify no V4 weight input exists; edit section & conditionTag on Item 2
    expect(screen.queryByLabelText(/Trọng số/i)).toBeNull()
    fireEvent.change(screen.getByLabelText('Nhóm mục 2'), { target: { value: 'Kiến trúc Backend' } })
    fireEvent.change(screen.getByLabelText('Điều kiện áp dụng 2'), { target: { value: 'HAS_API' } })

    // Switch item 1 to MKT, pick MKT major, then switch back to COMMON -> majorId clears
    fireEvent.change(screen.getByLabelText('Phạm vi 1'), { target: { value: 'MKT' } })
    const majorSelect1 = screen.getByLabelText('Ngành áp dụng 1') as HTMLSelectElement
    fireEvent.change(majorSelect1, { target: { value: '20' } })
    expect(majorSelect1.value).toBe('20')
    fireEvent.change(screen.getByLabelText('Phạm vi 1'), { target: { value: 'COMMON' } })
    expect(screen.queryByLabelText('Ngành áp dụng 1')).toBeNull()

    // User types custom template name -> switching gatePrefix must NOT clobber it
    const nameInput = screen.getByLabelText('Tên mẫu Bảng kiểm') as HTMLInputElement
    fireEvent.change(nameInput, { target: { value: 'Mẫu tùy chỉnh Khoa CNTT' } })
    fireEvent.change(screen.getByLabelText('Chặng áp dụng'), { target: { value: 'G1' } })
    expect(nameInput.value).toBe('Mẫu tùy chỉnh Khoa CNTT')

    fireEvent.click(screen.getByRole('button', { name: 'Lưu mẫu Bảng kiểm Master (Bản nháp)' }))
    await waitFor(() => {
      expect(checklistApi.createChecklistTemplate).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Mẫu tùy chỉnh Khoa CNTT',
          items: expect.arrayContaining([
            expect.objectContaining({ itemCode: 'COM-01', trackScope: 'COMMON', majorId: null }),
            expect.objectContaining({
              itemCode: 'IT-01',
              trackScope: 'IT',
              majorId: 10,
              section: 'Kiến trúc Backend',
              conditionTag: 'HAS_API',
              weight: 1,
            }),
          ]),
        }),
      )
    })
  })

  it('derives effectiveProjectId dynamically when projects arrive asynchronously after initial render', async () => {
    vi.mocked(checklistApi.listChecklistTemplates).mockResolvedValue([
      {
        id: 77,
        academicSemesterId: 1,
        trackCode: 'IT_MKT',
        code: 'G3_IT_MKT_V1',
        name: 'Master G3',
        version: 1,
        status: 'PUBLISHED',
        leadDepartmentId: 2,
        items: [],
        concurrencyToken: 'tok',
        createdAt: '2026-12-01T00:00:00Z',
      },
    ])
    vi.mocked(checklistApi.createProjectChecklistFromTemplate).mockResolvedValue({
      id: 99,
      projectId: 505,
      gateInstanceId: 3,
      gateCode: 'G3',
      templateId: 77,
      version: 1,
      status: 'DRAFT',
      advisorRecommendation: 'PENDING',
      reviewerRecommendation: 'PENDING',
      review3ConsensusStatus: 'PENDING_RECOMMENDATIONS',
      concurrencyToken: 'tok',
      items: [],
    })

    const { rerender } = render(
      <ChecklistTemplateManagementPanel semesterId={1} leadDepartmentId={2} projects={[]} />,
    )
    await screen.findByText('G3_IT_MKT_V1')

    // Now projects prop arrives asynchronously
    rerender(
      <ChecklistTemplateManagementPanel
        semesterId={1}
        leadDepartmentId={2}
        projects={[{ projectId: '505', projectCode: 'PRJ-505', projectName: 'AI Commerce' }]}
      />,
    )

    const projectSelect = screen.getByLabelText('Chọn đồ án khởi tạo bảng kiểm') as HTMLSelectElement
    expect(projectSelect.value).toBe('505')

    fireEvent.click(screen.getByRole('button', { name: 'Khởi tạo cho đồ án' }))
    await waitFor(() => {
      expect(checklistApi.createProjectChecklistFromTemplate).toHaveBeenCalledWith(505, 'G3', 77)
    })
  })
})

describe('ChecklistTemplateManagementPanel (CL-07 DRAFT edit/delete/publish & read-only PUBLISHED)', () => {
  const draftTemplate: checklistApi.MasterChecklistTemplateDto = {
    id: 101,
    academicSemesterId: 1,
    trackCode: 'IT_MKT',
    code: 'G2_IT_MKT_V1',
    name: 'Mẫu nháp G2 ban đầu',
    version: 1,
    status: 'DRAFT',
    leadDepartmentId: 2,
    items: [
      {
        itemCode: 'COM-01',
        section: 'Tài liệu',
        trackScope: 'COMMON',
        majorId: null,
        conditionTag: 'NONE',
        coreQuestion: 'Câu hỏi kiểm tra ban đầu',
        priority: 'Mandatory',
        weight: 1,
      },
    ],
    concurrencyToken: 'tok-draft-1',
    createdAt: '2026-12-01T00:00:00Z',
  }

  const publishedTemplate: checklistApi.MasterChecklistTemplateDto = {
    id: 202,
    academicSemesterId: 1,
    trackCode: 'IT_ONLY',
    code: 'G3_IT_ONLY_V1',
    name: 'Mẫu G3 đã phát hành',
    version: 1,
    status: 'PUBLISHED',
    leadDepartmentId: 2,
    items: [],
    concurrencyToken: 'tok-pub-1',
    createdAt: '2026-12-01T00:00:00Z',
    publishedAt: '2026-12-02T00:00:00Z',
  }

  it('edits a DRAFT template via PUT updateChecklistTemplate and supports canceling edit', async () => {
    vi.mocked(checklistApi.listChecklistTemplates).mockResolvedValue([draftTemplate, publishedTemplate])
    vi.mocked(checklistApi.updateChecklistTemplate).mockResolvedValue({
      ...draftTemplate,
      name: 'Mẫu nháp G2 đã cập nhật',
      concurrencyToken: 'tok-draft-2',
    })

    render(<ChecklistTemplateManagementPanel semesterId={1} leadDepartmentId={2} />)

    await screen.findByText('Mẫu nháp G2 ban đầu')
    // PUBLISHED row is strictly read-only (only 1 Edit/Delete/Publish button set for the single DRAFT row)
    expect(screen.getAllByRole('button', { name: 'Sửa nháp' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Xóa nháp' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Phát hành mẫu' })).toHaveLength(1)
    expect(screen.getByText('Đã phát hành · Chỉ đọc')).toBeTruthy()

    // Start edit, cancel edit, then start edit again and save via PUT
    fireEvent.click(screen.getByRole('button', { name: 'Sửa nháp' }))
    expect(screen.getByText(/Chỉnh sửa mẫu Bảng kiểm nháp \(G2_IT_MKT_V1\)/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Hủy chỉnh sửa' })[0])
    expect(screen.getByText('Tạo mẫu Bảng kiểm Master mới')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Sửa nháp' }))
    fireEvent.change(screen.getByLabelText('Tên mẫu Bảng kiểm'), {
      target: { value: 'Mẫu nháp G2 đã cập nhật' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật mẫu nháp' }))

    await waitFor(() => {
      expect(checklistApi.updateChecklistTemplate).toHaveBeenCalledWith(101, {
        name: 'Mẫu nháp G2 đã cập nhật',
        concurrencyToken: 'tok-draft-1',
        items: [
          expect.objectContaining({
            itemCode: 'COM-01',
            coreQuestion: 'Câu hỏi kiểm tra ban đầu',
          }),
        ],
      })
    })
    expect(await screen.findByRole('status')).toBeTruthy()
  })

  it('deletes a DRAFT template after Modal confirmation and humanizes 409 TEMPLATE_IN_USE failure', async () => {
    vi.mocked(checklistApi.listChecklistTemplates).mockResolvedValue([draftTemplate])
    vi.mocked(checklistApi.deleteChecklistTemplate)
      .mockRejectedValueOnce(new HttpError('Template is in use', 409, { code: 'TEMPLATE_IN_USE' }))
      .mockResolvedValueOnce(undefined)

    render(<ChecklistTemplateManagementPanel semesterId={1} leadDepartmentId={2} />)
    await screen.findByText('Mẫu nháp G2 ban đầu')

    // Negative: 409 TEMPLATE_IN_USE
    fireEvent.click(screen.getByRole('button', { name: 'Xóa nháp' }))
    const modal1 = screen.getByRole('dialog')
    fireEvent.click(within(modal1).getByRole('button', { name: 'Xác nhận xóa nháp' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe(
      'Mẫu bảng kiểm đang được sử dụng bởi một hoặc nhiều đồ án nên không thể xóa.',
    )

    // Positive: confirmed DELETE succeeds
    fireEvent.click(screen.getByRole('button', { name: 'Xóa nháp' }))
    const modal2 = screen.getByRole('dialog')
    fireEvent.click(within(modal2).getByRole('button', { name: 'Xác nhận xóa nháp' }))
    await waitFor(() => {
      expect(checklistApi.deleteChecklistTemplate).toHaveBeenCalledWith(101)
    })
    expect(await screen.findByText(/Đã xóa mẫu Bảng kiểm nháp/)).toBeTruthy()
  })

  it('confirms Phát hành mẫu via ImpactDiffSheet warning of immutability before calling publishChecklistTemplate', async () => {
    vi.mocked(checklistApi.listChecklistTemplates).mockResolvedValue([draftTemplate])
    vi.mocked(checklistApi.publishChecklistTemplate).mockResolvedValue({
      ...draftTemplate,
      status: 'PUBLISHED',
      publishedAt: '2026-12-03T00:00:00Z',
    })

    render(<ChecklistTemplateManagementPanel semesterId={1} leadDepartmentId={2} />)
    await screen.findByText('Mẫu nháp G2 ban đầu')

    fireEvent.click(screen.getByRole('button', { name: 'Phát hành mẫu' }))
    expect(checklistApi.publishChecklistTemplate).not.toHaveBeenCalled()

    const sheet = await screen.findByRole('dialog', { name: 'Xác nhận phát hành mẫu Bảng kiểm Master?' })
    expect(sheet.textContent).toContain('bất biến')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Xác nhận phát hành mẫu' }))

    await waitFor(() => {
      expect(checklistApi.publishChecklistTemplate).toHaveBeenCalledWith(101)
    })
    expect(await screen.findByText(/Đã phát hành mẫu Bảng kiểm/)).toBeTruthy()
  })
})
