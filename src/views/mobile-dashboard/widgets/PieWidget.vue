<template>
  <div ref="chartEl" class="pie-widget-box"></div>
</template>

<script setup lang="ts">
/**
 * 饼图组件：单指标的各机构分布（数据来自指标平台 breakdown）
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { PieChart } from 'echarts/charts'
import { TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { RenderItem } from '@/store/modules/dashboardConfig'
import type { BreakdownRow } from '@/metrics-platform/types'

echarts.use([PieChart, TooltipComponent, CanvasRenderer])

const props = defineProps<{ item: RenderItem; rows: BreakdownRow[] }>()
const chartEl = ref<HTMLElement | null>(null)
let chart: echarts.EChartsType | null = null

const PALETTE = ['#00bebe', '#0284c7', '#6366f1', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#ec4899']

const render = () => {
  if (!chartEl.value) return
  if (!chart) chart = echarts.init(chartEl.value)
  const data = props.rows.map(r => ({ name: r.orgName, value: r.value }))
  chart.setOption({
    animation: false,
    color: PALETTE,
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(0, 33, 64, 0.90)',
      borderColor: 'transparent',
      textStyle: { color: '#fff', fontSize: 11 },
      formatter: (params: any) =>
        `${params.name}<br/>${params.value} ${props.item.unit}（${params.percent}%）`
    },
    series: [
      {
        type: 'pie',
        radius: ['32%', '68%'],
        center: ['50%', '50%'],
        data,
        label: { color: '#475569', fontSize: 10, formatter: '{b}\n{d}%' },
        labelLine: { length: 8, length2: 6, lineStyle: { color: '#cbd5e1' } },
        itemStyle: { borderColor: '#fff', borderWidth: 1 }
      }
    ]
  })
}

const onResize = () => chart?.resize()

onMounted(() => {
  render()
  window.addEventListener('resize', onResize)
})

watch(() => props.rows, render, { deep: true })
watch(() => props.item.metricKey, () => render())

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  chart?.dispose()
  chart = null
})
</script>

<style scoped lang="scss">
.pie-widget-box {
  width: 100%;
  height: 200px;
}
</style>
