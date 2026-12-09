<template>
  <div class="table-widget">
    <table class="tw-table">
      <thead>
        <tr>
          <th>机构</th>
          <th class="num">完成值</th>
          <th class="num">环比</th>
          <th class="num">状态</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in sortedRows" :key="row.orgId">
          <td class="org-cell">
            <span class="org-name">{{ row.orgName }}</span>
            <span class="org-region">{{ row.region }}</span>
          </td>
          <td class="num val-cell">{{ formatValue(row.value) }}</td>
          <td class="num" :style="{ color: dodColor(row.dod) }">
            {{ (row.dod ?? 0) > 0 ? '↑' : (row.dod ?? 0) < 0 ? '↓' : '—' }}
            {{ formatValue(Math.abs(row.dod ?? 0)) }}
          </td>
          <td class="num">
            <span class="achieve-tag" :style="statusStyle(row)" :class="statusClass(row)">
              {{ statusText(row) }}
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
/**
 * 表格组件：单指标各机构明细（机构 / 完成值 / 环比 / 达标）
 */
import { computed } from 'vue'
import type { RenderItem } from '@/store/modules/dashboardConfig'
import type { BreakdownRow, MetricQueryResult } from '@/metrics-platform/types'
import { usePolicyStore } from '@/policy-engine/store'
import { LEVEL_META, type PolicyHit } from '@/policy-engine/types'

const props = defineProps<{ item: RenderItem; rows: BreakdownRow[] }>()

const policyStore = usePolicyStore()

const sortedRows = computed(() => [...props.rows].sort((a, b) => b.value - a.value))

/**
 * 行级策略判定：breakdown 行只带 value/target/dod，构造最小查询结果即可；
 * 依赖趋势序列的口径（连续未达标、偏离7日均值）在表格行上不参与判定（无序列）。
 */
const hitForRow = (row: BreakdownRow): PolicyHit | null => {
  if (props.item.policyMode === 'off') return null
  const result: MetricQueryResult = {
    metricKey: props.item.metricKey,
    orgId: row.orgId,
    date: '',
    value: row.value,
    targetValue: row.targetValue,
    dod: row.dod,
    wow: null,
    trendSeries: []
  }
  return policyStore.hitsFor(props.item.metricKey, row.orgId, result)[0] ?? null
}

const statusText = (row: BreakdownRow): string => {
  const hit = hitForRow(row)
  if (hit) return hit.label || LEVEL_META[hit.level].label
  return row.targetValue != null ? (row.isAchieved ? '达标' : '未达') : '-'
}

const statusStyle = (row: BreakdownRow) => {
  const hit = hitForRow(row)
  if (!hit) return {}
  const color = hit.color || LEVEL_META[hit.level].color
  return { color, backgroundColor: `${color}14` }
}

const statusClass = (row: BreakdownRow) => {
  if (hitForRow(row)) return ''
  if (row.targetValue == null) return ''
  return row.isAchieved ? 'is-ok' : 'is-bad'
}

const formatValue = (val: number) => {
  const v = Number(val)
  if (Number.isNaN(v)) return '-'
  const decimals = props.item.valueDecimals ?? 1
  if (props.item.valueType === 'int') return Math.round(v).toLocaleString('zh-CN')
  if (props.item.valueType === 'percent') return `${v.toFixed(decimals)}%`
  return v.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

const dodColor = (dod: number | null) => {
  const d = dod ?? 0
  if (d === 0) return '#475569'
  return d > 0 ? (props.item.dodRiseColor || '#b91c1c') : (props.item.dodFallColor || '#166534')
}
</script>

<style scoped lang="scss">
.table-widget {
  max-height: 240px;
  overflow-y: auto;

  .tw-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;

    th {
      position: sticky;
      top: 0;
      background: #f8fafc;
      color: #64748b;
      font-weight: 600;
      padding: 6px 8px;
      border-bottom: 1px solid #e2e8f0;
      text-align: left;

      &.num { text-align: right; }
    }

    td {
      padding: 6px 8px;
      border-bottom: 1px solid #f1f5f9;
      color: #334155;

      &.num { text-align: right; font-variant-numeric: tabular-nums; }
    }

    .org-cell {
      display: flex;
      flex-direction: column;
      gap: 1px;

      .org-name { font-weight: 500; }
      .org-region { font-size: 10px; color: #94a3b8; }
    }

    .val-cell { font-weight: 600; }

    .achieve-tag {
      display: inline-block;
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 4px;

      &.is-ok { background: #dcfce7; color: #15803d; }
      &.is-bad { background: #fee2e2; color: #dc2626; }
    }
  }
}
</style>
