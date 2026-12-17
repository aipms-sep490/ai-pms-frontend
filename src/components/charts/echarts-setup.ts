import * as echarts from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

let registered = false

export function ensureEChartsRegistered(): typeof echarts {
  if (!registered) {
    echarts.use([
      LineChart,
      BarChart,
      GridComponent,
      TooltipComponent,
      LegendComponent,
      CanvasRenderer,
    ])
    registered = true
  }
  return echarts
}

export function escapeChartHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
