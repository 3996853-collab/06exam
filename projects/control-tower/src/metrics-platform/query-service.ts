/**
 * MetricQueryService（底层）：全应用唯一取数入口
 *
 * - 移动端/下钻页禁止自行计算机构数值（P0-1 修复约束），一律经本服务查询
 * - 响应式缓存：results 以 metricKey 为键，页面 computed 同步读取，
 *   ensureQuery 异步填充（Provider 形状为 Promise，兼容未来 HTTP 取数）
 * - Provider 路由：本期 Mock，接后端时仅替换 createDefaultProvider 返回值
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  BreakdownRow,
  MetricQueryResult,
  MetricsProvider,
  TrendPoint
} from './types'
import { MockMetricsProvider } from './providers/mock'
import { HttpMetricsProvider } from './providers/http'

/** Provider 工厂：切换数据源只改这里 */
function createDefaultProvider(): MetricsProvider {
  // 启用真实后端时替换为：
  // return new HttpMetricsProvider('/api', () => ({ Authorization: `Bearer ${token.value ?? ''}` }))
  return new MockMetricsProvider()
}

export const useMetricQueryStore = defineStore('metricQuery', () => {
  const provider = createDefaultProvider()

  /** 响应式结果缓存：metricKey → 取数结果（当前机构+日期上下文） */
  const results = ref<Record<string, MetricQueryResult>>({})
  const loading = ref(false)
  const lastError = ref<string | null>(null)

  /** localStorage 写入失败降级同款语义：取数失败不阻断渲染，卡片显示 "-" */
  let lastSig = ''

  /**
   * 确保缓存中有一批指标在 (orgId, date) 上下文下的结果。
   * 上下文或键集未变化时不重复请求。
   */
  const ensureQuery = async (metricKeys: string[], orgId: string, date: string) => {
    const sig = `${orgId}|${date}|${[...metricKeys].sort().join(',')}`
    if (sig === lastSig) return
    loading.value = true
    lastError.value = null
    try {
      const res = await provider.query({ metricKeys, orgId, date })
      const map: Record<string, MetricQueryResult> = {}
      for (const r of res) map[r.metricKey] = r
      results.value = map
      lastSig = sig
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e)
      console.error('[metricQuery] 取数失败', e)
    } finally {
      loading.value = false
    }
  }

  const getResult = (metricKey: string): MetricQueryResult | null =>
    results.value[metricKey] ?? null

  /** 便捷读取：完成值（null = 无数据） */
  const valueOf = (metricKey: string): number | null => getResult(metricKey)?.value ?? null

  /** 下钻：某指标在各机构的贡献列表 */
  const queryBreakdown = async (metricKey: string, orgId: string, date: string): Promise<BreakdownRow[]> => {
    try {
      return await provider.queryBreakdown({ metricKey, orgId, date })
    } catch (e) {
      console.error('[metricQuery] 下钻取数失败', e)
      return []
    }
  }

  /** 任意机构视角的趋势序列 */
  const queryTrend = async (metricKey: string, orgId: string, date: string, days = 30): Promise<TrendPoint[]> => {
    try {
      return await provider.queryTrend({ metricKey, orgId, date, days })
    } catch (e) {
      console.error('[metricQuery] 趋势取数失败', e)
      return []
    }
  }

  /** 当前上下文（调试与测试用） */
  const context = computed(() => {
    const first = Object.values(results.value)[0]
    return first ? { orgId: first.orgId, date: first.date } : null
  })

  return {
    results,
    loading,
    lastError,
    ensureQuery,
    getResult,
    valueOf,
    queryBreakdown,
    queryTrend,
    context
  }
})
