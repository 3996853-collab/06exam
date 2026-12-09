<template>
  <div ref="chartEl" class="trend-widget-box"></div>
</template>

<script setup lang="ts">
/**
 * 趋势图组件：单指标近30天折线（数据来自指标平台取数结果 trendSeries）
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { useMetricQueryStore } from '@/metrics-platform/query-service'
import type { RenderItem } from '@/store/modules/dashboardConfig'

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

const props = defineProps<{ item: RenderItem }>()
const queryStore = useMetricQueryStore()
const chartEl = ref<HTMLElement | null>(null)
let chart: echarts.EChartsType | null = null

const render = () => {
  if (!chartEl.value) return
  if (!chart) chart = echarts.init(chartEl.value)
  const series = queryStore.getResult(props.item.metricKey)?.trendSeries ?? []
  const color = props.item.dodRiseColor || '#b91c1c'
  chart.setOption({
    animation: false,
    grid: { left: 42, right: 12, top: 14, bottom: 22 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(0, 33, 64, 0.90)',
      borderColor: 'transparent',
      textStyle: { color: '#fff', fontSize: 11 },
      formatter: (params: any) => {
        const p = Array.isArray(params) ? params[0] : params
        return `<div style="font-family:sans-serif;">
          <div style="color:#94a3b8;font-size:10px;">${p.name}</div>
          <div style="font-size:13px;font-weight:bold;margin-top:2px;">完成值: ${p.value} ${props.item.unit}</div>
        </div>`
      }
    },
    xAxis: {
      type: 'category',
      data: series.map(p => p.date.slice(5)),
      axisLine: { lineStyle: { color: '#e4e7ed' } },
      axisTick: { show: false },
      axisLabel: { color: '#6b7280', fontSize: 10, interval: 5 }
    },
    yAxis: {
      type: 'value',
      scale: true,
      splitLine: { show: false },
      axisLabel: { color: '#6b7280', fontSize: 10 }
    },
    series: [
      {
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: series.map(p => p.value),
        lineStyle: { width: 2, color },
        itemStyle: { color },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(185, 28, 28, 0.16)' },
            { offset: 1, color: 'rgba(255, 255, 255, 0)' }
          ])
        }
      }
    ]
  })
}

const onResize = () => chart?.resize()

onMounted(() => {
  render()
  window.addEventListener('resize', onResize)
})

watch(() => queryStore.results, () => render())
watch(() => props.item.metricKey, () => render())

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  chart?.dispose()
  chart = null
})
</script>

<style scoped lang="scss">
.trend-widget-box {
  width: 100%;
  height: 180px;
}
</style>
