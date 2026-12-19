import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { EChart } from './EChart'
import { escapeChartHtml } from './echarts-setup'

afterEach(cleanup)

describe('EChart', () => {
  it('mounts cleanly with accessible role and aria-label under JSDOM', () => {
    render(
      <EChart
        ariaLabel="Biểu đồ đóng góp 4 tuần gần nhất"
        height={180}
        option={{
          xAxis: { type: 'category', data: ['Tuần 11', 'Tuần 12', 'Tuần 13', 'Tuần 14'] },
          yAxis: { type: 'value' },
          series: [{ type: 'line', data: [4, 7, 9, 12] }],
        }}
      />,
    )
    const el = screen.getByRole('img', { name: 'Biểu đồ đóng góp 4 tuần gần nhất' })
    expect(el).toBeDefined()
    expect(el.style.height).toBe('180px')
  })

  it('escapes untrusted HTML entities for chart tooltips', () => {
    expect(escapeChartHtml('<script>"x" & \'y\'</script>')).toBe(
      '&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;',
    )
  })
})
