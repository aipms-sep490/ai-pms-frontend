import { useEffect, useRef } from 'react'
import type { ComposeOption } from 'echarts/core'
import type { BarSeriesOption, LineSeriesOption } from 'echarts/charts'
import type {
  GridComponentOption,
  LegendComponentOption,
  TooltipComponentOption,
} from 'echarts/components'
import { ensureEChartsRegistered } from './echarts-setup'

export type FusionChartOption = ComposeOption<
  | LineSeriesOption
  | BarSeriesOption
  | GridComponentOption
  | LegendComponentOption
  | TooltipComponentOption
>

export interface EChartProps {
  option: FusionChartOption
  height?: number
  className?: string
  ariaLabel: string
  notMerge?: boolean
}

function canRenderCanvas2D(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext && canvas.getContext('2d'))
  } catch {
    return false
  }
}

export function EChart({
  option,
  height = 176,
  className = '',
  ariaLabel,
  notMerge = false,
}: EChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const instanceRef = useRef<ReturnType<ReturnType<typeof ensureEChartsRegistered>['init']> | null>(null)

  useEffect(() => {
    const node = containerRef.current
    if (!node || !canRenderCanvas2D()) return

    const echarts = ensureEChartsRegistered()
    const existing = echarts.getInstanceByDom(node)
    const chart = existing ?? echarts.init(node, undefined, { renderer: 'canvas' })
    instanceRef.current = chart

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (!chart.isDisposed()) chart.resize()
      })
      observer.observe(node)
    }

    const onWindowResize = () => {
      if (!chart.isDisposed()) chart.resize()
    }
    window.addEventListener('resize', onWindowResize)

    return () => {
      window.removeEventListener('resize', onWindowResize)
      observer?.disconnect()
      if (!chart.isDisposed()) chart.dispose()
      instanceRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = instanceRef.current
    if (!chart || chart.isDisposed()) return
    chart.setOption(option, { notMerge })
  }, [option, notMerge])

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel}
      className={`w-full min-w-0 ${className}`.trim()}
      style={{ height: `${height}px` }}
    />
  )
}
