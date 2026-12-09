<template>
  <div class="metric-breakdown-page">
    <!-- 顶部控制栏 -->
    <div class="control-bar">
      <div class="bar-left">
        <div class="back-btn" @click="goBack">
          <el-icon><ArrowLeft /></el-icon>
          <span>返回看板</span>
        </div>
        <span class="title">{{ metricItem ? metricItem.displayName : '指标' }} · 各中心指标列表</span>
      </div>
      <div class="bar-right">
        <el-tag size="small" type="success" effect="light">T+1 跑批数据 (出站T-2)</el-tag>
        <span class="hint">点击中心行可切换至该中心视角看板</span>
      </div>
    </div>

    <!-- 指标汇总卡 (总部口径) -->
    <div v-if="metricItem" class="summary-card">
      <div class="summary-left">
        <span class="metric-name">{{ metricItem.displayName }}</span>
        <el-tag
          v-if="metricItem.metricKey === 'outbound_timeliness_rate'"
          size="small"
          type="danger"
          effect="dark"
        >
          T-2 数据
        </el-tag>
      </div>
      <div class="summary-right">
        <span class="lbl">总部完成值</span>
        <span class="val">{{ formatValueByType(summaryVal, metricItem) }}</span>
        <span v-if="metricItem?.unit" class="unit">{{ metricItem.unit }}</span>
        <span class="dod" :class="dodCls">
          {{ summaryDod > 0 ? '↑' : summaryDod < 0 ? '↓' : '—' }} {{ formatValueByType(Math.abs(summaryDod), metricItem) }}
        </span>
      </div>
    </div>

    <!-- 顶部固定趋势抽屉：点击中心行的指标值，切换到对应分拨中心的近30天走势（无动画） -->
    <div v-if="activeTrendOrg" class="trend-drawer">
      <div class="trend-head">
        <div class="trend-title">
          <span class="metric-name">{{ trendCenter?.orgName }}</span>
          <span class="trend-sub">{{ metricItem?.displayName }}</span>
          <span class="trend-range">近30天</span>
        </div>
        <span class="trend-close" role="button" aria-label="关闭趋势" @click="closeTrend">×</span>
      </div>
      <div class="trend-chart-box" ref="trendChartEl"></div>
    </div>

    <!-- 各中心/集配站指标列表 (与总部看板指标卡同款样式：名称50% / 数值20%居中 / 日环比30%靠右) -->
    <div class="center-list">
      <div
        v-for="center in centers"
        :key="center.orgId"
        class="metric-card"
        :class="{ 'trend-active': activeTrendOrg === center.orgId }"
        role="button"
        tabindex="0"
        :aria-label="`${center.orgName}，回车展开该中心近30天趋势`"
        @click="toggleTrend(center)"
        @keydown.enter.prevent="toggleTrend(center)"
        @keydown.space.prevent="toggleTrend(center)"
      >
        <div class="card-compact-row">
          <div class="metric-name-group">
            <span
              class="metric-name center-name-link"
              role="button"
              tabindex="0"
              :title="`切换至 ${center.orgName} 视角看板`"
              :aria-label="`${center.orgName}，回车切换至该中心视角看板`"
              @click.stop="switchToCenter(center)"
              @keydown.enter.stop.prevent="switchToCenter(center)"
              @keydown.space.stop.prevent="switchToCenter(center)"
            >{{ center.orgName }}</span>
          </div>

          <div class="val-main-box">
            <span class="main-val" :style="valStyle(center)" :title="hitTitle(center)">{{ formatValueByType(center.value, metricItem) }}</span>
          </div>

          <div class="rate-badge" :class="center.dod > 0 ? 'is-rise' : center.dod < 0 ? 'is-fall' : 'is-flat'">
            <span class="rate-symbol">{{ center.dod > 0 ? '↑' : center.dod < 0 ? '↓' : '—' }}</span>
            <span class="rate-val">{{ formatValueByType(Math.abs(center.dod), metricItem) }}</span>
          </div>
        </div>
      </div>
    </div>

    <div v-if="metricItem && centers.length === 0" class="empty-tip">
      <el-empty description="暂无中心明细数据" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from '@element-plus/icons-vue'
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { useMetricConfigStore } from '@/store/modules/metricConfig'
import { useMetricRegistryStore } from '@/metrics-platform/registry'
import { useMetricQueryStore } from '@/metrics-platform/query-service'
import { usePolicyStore } from '@/policy-engine/store'
import { LEVEL_META, type PolicyHit } from '@/policy-engine/types'
import type { MetricQueryResult } from '@/metrics-platform/types'

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

const route = useRoute()
const router = useRouter()
const metricStore = useMetricConfigStore()
const registryStore = useMetricRegistryStore()
const queryStore = useMetricQueryStore()
const policyStore = usePolicyStore()

// 从路由参数获取指标键 (移动看板点击数值跳入: /metric-breakdown?metric=xxx)
const metricKey = computed(() => String(route.query.metric || ''))
const metricDef = computed(() => registryStore.findByKey(metricKey.value))

// 展示口径：注册表定义 + legacy 读穿（显示名/单位/颜色跟随配置工具）
const metricItem = computed(() => {
  if (!metricDef.value) return null
  const legacy = metricStore.configs.find(c => c.metricKey === metricKey.value)
  return {
    metricKey: metricDef.value.metricKey,
    displayName: legacy?.displayName ?? metricDef.value.displayName,
    unit: legacy?.unit ?? metricDef.value.unit,
    valueType: legacy?.valueType ?? metricDef.value.valueType,
    valueDecimals: (legacy?.valueDecimals === 2 || metricDef.value.valueDecimals === 2 ? 2 : 1) as 1 | 2,
    dodRiseColor: legacy?.dodRiseColor ?? '#b91c1c'
  }
})

// T-1 归档日期（与移动看板默认一致）
const yd = new Date(Date.now() - 24 * 3600 * 1000)
const selectedDate = ref(
  `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, '0')}-${String(yd.getDate()).padStart(2, '0')}`
)

// 取数（P0-1 修复：下钻数值来自指标平台，不再 ratio 缩放）
const summaryVal = ref<number | null>(null)
const summaryDod = ref(0)
const centers = ref<{
  orgId: string
  orgName: string
  type: 'headquarter' | 'hub' | 'station'
  region: string
  value: number
  unit: string
  dod: number | null
  targetValue: number | null
  isAchieved: boolean
}[]>([])

const loadAll = async () => {
  const key = metricKey.value
  if (!key) return
  await queryStore.ensureQuery([key], 'hq', selectedDate.value)
  summaryVal.value = queryStore.valueOf(key)
  summaryDod.value = queryStore.getResult(key)?.dod ?? 0
  const rows = await queryStore.queryBreakdown(key, 'hq', selectedDate.value)
  centers.value = [...rows].sort((a, b) => b.value - a.value)
}

watch(metricKey, loadAll, { immediate: true })

// ---------- 策略层：中心行命中（合成最小查询结果，趋势类口径不参与） ----------
const hitMap = computed<Record<string, PolicyHit | null>>(() => {
  const map: Record<string, PolicyHit | null> = {}
  const key = metricKey.value
  if (!key) return map
  for (const c of centers.value) {
    const result: MetricQueryResult = {
      metricKey: key,
      orgId: c.orgId,
      date: selectedDate.value,
      value: c.value,
      targetValue: c.targetValue,
      dod: c.dod,
      wow: null,
      trendSeries: []
    }
    map[c.orgId] = policyStore.hitsFor(key, c.orgId, result)[0] ?? null
  }
  return map
})

const hitOf = (center: { orgId: string }): PolicyHit | null => hitMap.value[center.orgId] ?? null

const valStyle = (center: { orgId: string }) => {
  const hit = hitOf(center)
  return hit?.color ? { color: hit.color } : {}
}

const hitTitle = (center: { orgId: string }): string => {
  const hit = hitOf(center)
  if (!hit) return ''
  const label = hit.label || LEVEL_META[hit.level].label
  return `触发策略：${hit.policySetName}（${hit.ruleName}）· ${label}`
}

const dodCls = computed(() =>
  summaryDod.value >= 0 ? 'text-rise' : 'text-fall'
)

// 按指标配置的"数值类型"两级规则格式化：整数 / 小数(N位) / 百分比(N位)
const formatValueByType = (val: number | null | undefined, item?: { valueType?: string; valueDecimals?: number } | null) => {
  if (val == null) return '-'
  const v = Number(val)
  if (Number.isNaN(v)) return val as unknown as string
  if (item?.valueType === 'int') {
    return Math.round(v).toLocaleString('zh-CN')
  }
  if (item?.valueType === 'percent') {
    const decimals = item?.valueDecimals ?? 1
    return `${v.toFixed(decimals)}%`
  }
  const decimals = item?.valueDecimals ?? 1
  return v.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

const goBack = () => {
  router.push('/mobile-dashboard')
}

// 点击中心行 → 切换到该中心视角的移动看板 (与原下钻行为一致)
const switchToCenter = (center: { orgId: string }) => {
  metricStore.currentOrgId = center.orgId
  router.push('/mobile-dashboard')
}

// 顶部固定趋势抽屉：点击中心行的指标值，趋势切换到对应分拨中心（无动画）；点 × 关闭
const activeTrendOrg = ref<string | null>(null)
const trendChartEl = ref<HTMLElement | null>(null)
let trendChart: echarts.EChartsType | null = null

const trendCenter = computed(() => centers.value.find(c => c.orgId === activeTrendOrg.value) || null)

const toggleTrend = async (center: { orgId: string; value: number }) => {
  const changed = activeTrendOrg.value !== center.orgId
  activeTrendOrg.value = center.orgId
  if (changed || !trendChart) {
    await nextTick()
    setTimeout(() => renderTrendChart(center), 60)
  }
}

const closeTrend = () => {
  activeTrendOrg.value = null
  if (trendChart) {
    trendChart.dispose()
    trendChart = null
  }
}

const renderTrendChart = async (center: { orgId: string; orgName?: string; value: number }) => {
  const dom = trendChartEl.value
  if (!dom || !metricItem.value) return
  if (trendChart) {
    trendChart.dispose()
    trendChart = null
  }
  const chart = echarts.init(dom)
  trendChart = chart

  // 每个中心一条独立序列：来自指标平台取数（种子 = 指标键 + 机构）
  const series = await queryStore.queryTrend(metricKey.value, center.orgId, selectedDate.value)
  const themeColor = metricItem.value.dodRiseColor

  chart.setOption({
    animation: false,
    grid: { left: 42, right: 14, top: 16, bottom: 24 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(0, 33, 64, 0.90)',
      borderColor: 'transparent',
      textStyle: { color: '#fff', fontSize: 11 },
      formatter: (params: any) => {
        const p = Array.isArray(params) ? params[0] : params
        return `<div style="font-family:sans-serif;">
          <div style="color:#94a3b8;font-size:10px;">${center.orgName || ''} ${p.name}</div>
          <div style="font-size:13px;font-weight:bold;margin-top:2px;">完成值: ${p.value} ${metricItem.value?.unit || ''}</div>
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
    series: [{
      name: center.orgName || metricItem.value.displayName,
      type: 'line',
      smooth: true,
      showSymbol: false,
      data: series.map(p => p.value),
      lineStyle: { width: 2, color: themeColor },
      itemStyle: { color: themeColor },
      areaStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: 'rgba(185, 28, 28, 0.18)' },
          { offset: 1, color: 'rgba(255, 255, 255, 0)' }
        ])
      }
    }]
  })
}
</script>

<style scoped lang="scss">
.metric-breakdown-page {
  min-height: 100vh;
  background: #f0f2f5;
  padding-bottom: 24px;

  .control-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #fff;
    padding: 12px 24px;
    border-bottom: 1px solid #e4e7ed;
    position: sticky;
    top: 0;
    z-index: 10;

    .bar-left {
      display: flex;
      align-items: center;
      gap: 12px;

      .back-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 13px;
        color: #0f766e;
        background: #e6fffb;
        border: 1px solid #99f6e4;
        padding: 4px 10px;
        border-radius: 6px;
        cursor: pointer;
        transition: all 0.2s;

        &:hover {
          background: #00bebe;
          color: #fff;
          border-color: #00bebe;
        }
      }

      .title {
        font-size: 15px;
        font-weight: 700;
        color: #1e293b;
      }
    }

    .bar-right {
      display: flex;
      align-items: center;
      gap: 10px;

      .hint {
        font-size: 11px;
        color: #94a3b8;
      }
    }
  }

  .summary-card {
    max-width: 960px;
    margin: 14px auto 0;
    background: linear-gradient(135deg, #00bebe, #0284c7);
    color: #fff;
    border-radius: 12px;
    padding: 14px 20px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    box-shadow: 0 4px 16px rgba(0, 190, 190, 0.18);

    .summary-left {
      display: flex;
      align-items: center;
      gap: 8px;

      .metric-name {
        font-size: 16px;
        font-weight: 700;
      }
    }

    .summary-right {
      display: flex;
      align-items: baseline;
      gap: 6px;

      .lbl {
        font-size: 11px;
        opacity: 0.92;
      }
      .val {
        font-size: 24px;
        font-weight: 800;
        font-family: 'Helvetica Neue', Arial, sans-serif;
        letter-spacing: -0.5px;
      }
      .unit {
        font-size: 12px;
      }
      .dod {
        font-size: 12px;
        font-weight: 600;
        margin-left: 8px;
        padding: 2px 8px;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.22);

        &.text-rise {
          background: rgba(185, 28, 28, 0.9);
        }
        &.text-fall {
          background: rgba(22, 101, 52, 0.9);
        }
      }
    }
  }

  // 顶部固定趋势抽屉：点击中心行出现（无动画），钉在控制栏下方
  .trend-drawer {
    position: sticky;
    top: 48px;
    z-index: 9;
    max-width: 960px;
    margin: 10px auto 0;
    background: #fff;
    border-radius: 10px;
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
    overflow: hidden;

    .trend-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 16px 0;

      .trend-title {
        display: flex;
        align-items: baseline;
        gap: 6px;
        font-size: 14px;
        font-weight: 600;
        color: #1e293b;

        .trend-range {
          font-size: 11px;
          font-weight: 400;
          color: #94a3b8;
        }
      }

      .trend-close {
        font-size: 16px;
        line-height: 1;
        color: #94a3b8;
        padding: 2px 6px;
        cursor: pointer;

        &:hover {
          color: #475569;
        }
      }
    }

    .trend-chart-box {
      width: 100%;
      height: 210px;
    }
  }

  .center-list {
    max-width: 960px;
    margin: 12px auto 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 16px;

    // 与总部看板指标卡同款（名称35% / 数值35%居中 / 日环比30%靠右）
    .metric-card {
      background: #fff;
      border-radius: 10px;
      padding: 7px 12px;
      border: 1px solid #f1f5f9;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
      transition: all 0.22s ease;
      cursor: pointer;

      &:hover {
        border-color: #00a3a3;
        background: #f0fdfa;
      }

      .card-compact-row {
        display: flex;
        align-items: center;

        .metric-name-group {
          display: flex;
          align-items: center;
          flex: 0 0 50%;
          width: 50%;
          min-width: 0;
          justify-content: flex-start;

          .metric-name {
            font-size: 14px;
            font-weight: 600;
            color: #475569;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          // 中心名称是独立点击目标：切换至该中心视角
          .center-name-link {
            cursor: pointer;

            &:hover {
              color: #0e8f8f;
              text-decoration: underline;
              text-underline-offset: 3px;
            }
          }
        }

        .val-main-box {
          flex: 0 0 20%;
          width: 20%;
          display: flex;
          align-items: baseline;
          justify-content: center;

          .main-val {
            font-size: 14px;
            font-weight: 600;
            color: #0f172a;
          }
        }

        .rate-badge {
          flex: 0 0 30%;
          width: 30%;
          display: inline-flex;
          align-items: center;
          justify-content: flex-end;
          gap: 2px;
          font-size: 14px;
          font-weight: 600;

          .rate-symbol {
            font-size: 14px;
          }

          &.is-rise {
            color: #b91c1c;
          }
          &.is-fall {
            color: #166534;
          }
          &.is-flat {
            color: #64748b;
          }
        }
      }
    }
  }

  .empty-tip {
    max-width: 960px;
    margin: 40px auto;
  }
}
</style>
