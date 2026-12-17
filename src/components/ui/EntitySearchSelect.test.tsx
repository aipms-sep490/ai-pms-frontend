import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EntitySearchSelect, type EntitySearchOption } from './EntitySearchSelect'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const SAMPLE_OPTIONS: EntitySearchOption[] = [
  {
    id: 101,
    primaryLabel: 'TS. Nguyễn Văn An',
    secondaryLabel: 'annv@fpt.edu.vn',
    metaLabel: 'Khoa CNTT',
    badgeLabel: 'GVHD',
  },
  {
    id: 102,
    primaryLabel: 'ThS. Trần Thị Bình',
    secondaryLabel: 'binhtt@fpt.edu.vn',
    metaLabel: 'Khoa CNTT',
    conflictReason: 'Xung đột COI D17',
  },
  {
    id: 103,
    primaryLabel: 'TS. Lê Minh Cường',
    secondaryLabel: 'cuonglm@fpt.edu.vn',
    metaLabel: 'Khoa Kinh tế',
  },
]

describe('EntitySearchSelect', () => {
  it('renders 2-line rich items, filters static options, and selects via click', () => {
    const onChange = vi.fn()
    render(
      <EntitySearchSelect
        label="Giảng viên phản biện"
        required
        value={null}
        options={SAMPLE_OPTIONS}
        onChange={onChange}
      />,
    )

    const input = screen.getByRole('combobox')
    fireEvent.focus(input)

    expect(screen.getByText('TS. Nguyễn Văn An')).toBeTruthy()
    expect(screen.getByText(/annv@fpt\.edu\.vn/)).toBeTruthy()
    expect(screen.getByText('Xung đột COI D17')).toBeTruthy()

    fireEvent.change(input, { target: { value: 'Cường' } })
    expect(screen.getByText('TS. Lê Minh Cường')).toBeTruthy()
    expect(screen.queryByText('TS. Nguyễn Văn An')).toBeNull()

    fireEvent.click(screen.getByRole('option', { name: /TS\. Lê Minh Cường/i }))
    expect(onChange).toHaveBeenCalledWith(103, SAMPLE_OPTIONS[2])
  })

  it('prevents selecting an option with conflictReason (COI D17) via click or keyboard', () => {
    const onChange = vi.fn()
    render(
      <EntitySearchSelect
        label="Giảng viên"
        value={null}
        options={SAMPLE_OPTIONS}
        onChange={onChange}
      />,
    )

    const input = screen.getByRole('combobox')
    fireEvent.focus(input)

    const blockedOption = screen.getByRole('option', { name: /ThS\. Trần Thị Bình/i })
    expect(blockedOption.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(blockedOption)
    expect(onChange).not.toHaveBeenCalled()

    // Keyboard ArrowDown skips blocked option 102 and lands on 103
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith(103, SAMPLE_OPTIONS[2])
  })

  it('supports debounced async search with AbortSignal and clear button', async () => {
    const onChange = vi.fn()
    const loadOptions = vi.fn().mockImplementation(async (query: string) =>
      SAMPLE_OPTIONS.filter((opt) => !query || opt.primaryLabel.toLowerCase().includes(query.toLowerCase())),
    )

    render(
      <EntitySearchSelect
        label="Sinh viên"
        value={101}
        selectedOption={SAMPLE_OPTIONS[0]}
        loadOptions={loadOptions}
        debounceMs={20}
        onChange={onChange}
      />,
    )

    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    await waitFor(() => expect(loadOptions).toHaveBeenCalledWith('', expect.any(AbortSignal)))

    fireEvent.change(input, { target: { value: 'An' } })
    await waitFor(() => expect(loadOptions).toHaveBeenCalledWith('An', expect.any(AbortSignal)))

    const clearBtn = screen.getByRole('button', { name: 'Xóa lựa chọn' })
    fireEvent.click(clearBtn)
    expect(onChange).toHaveBeenCalledWith(null, null)
  })
})
