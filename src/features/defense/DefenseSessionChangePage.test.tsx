import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DefenseSessionChangePage } from './DefenseSessionChangePage'

afterEach(() => cleanup())

it('renders V5.2 decommissioned notice for defense session change requests', () => {
  render(<MemoryRouter><DefenseSessionChangePage /></MemoryRouter>)
  expect(screen.getByText(/Đổi lịch bảo vệ chính thức/i)).toBeTruthy()
  expect(screen.getByText(/Phòng Khảo thí/i)).toBeTruthy()
})
