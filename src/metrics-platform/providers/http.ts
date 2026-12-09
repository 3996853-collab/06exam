/**
 * HttpMetricsProvider：真实后端取数实现（预留，本期不启用）
 *
 * REST 契约（与前端 DTO 形状一致，见 ../types.ts）：
 * - POST /api/metrics/query          body: MetricsQueryRequest        → MetricQueryResult[]
 * - GET  /api/metrics/query/trend    ?metricKey&orgId&date&days       → TrendPoint[]
 * - GET  /api/metrics/query/breakdown ?metricKey&orgId&date           → BreakdownRow[]
 *
 * 启用方式：在 query-service.ts 的 createDefaultProvider 中切换，
 * 页面层与配置层零改动。
 */
import type {
  BreakdownRow,
  MetricQueryResult,
  MetricsProvider,
  MetricsQueryRequest,
  TrendPoint
} from '../types'

export class HttpMetricsProvider implements MetricsProvider {
  readonly name = 'http'

  constructor(
    private baseUrl: string,
    /** 统一鉴权入口：页面层不持有凭证（方案第八节） */
    private buildHeaders?: () => Record<string, string>
  ) {}

  private async get<T>(path: string, params: Record<string, string | number>): Promise<T> {
    const qs = new URLSearchParams(
      Object.entries(params).reduce<Record<string, string>>((acc, [k, v]) => {
        acc[k] = String(v)
        return acc
      }, {})
    )
    const resp = await fetch(`${this.baseUrl}${path}?${qs.toString()}`, {
      headers: this.buildHeaders?.() ?? {}
    })
    if (!resp.ok) {
      throw new Error(`[HttpMetricsProvider] ${path} 请求失败: ${resp.status}`)
    }
    return (await resp.json()) as T
  }

  async query(req: MetricsQueryRequest): Promise<MetricQueryResult[]> {
    const resp = await fetch(`${this.baseUrl}/api/metrics/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(this.buildHeaders?.() ?? {}) },
      body: JSON.stringify(req)
    })
    if (!resp.ok) {
      throw new Error(`[HttpMetricsProvider] query 请求失败: ${resp.status}`)
    }
    return (await resp.json()) as MetricQueryResult[]
  }

  async queryTrend(req: { metricKey: string; orgId: string; date: string; days?: number }): Promise<TrendPoint[]> {
    return this.get<TrendPoint[]>('/api/metrics/query/trend', { ...req })
  }

  async queryBreakdown(req: { metricKey: string; orgId: string; date: string }): Promise<BreakdownRow[]> {
    return this.get<BreakdownRow[]>('/api/metrics/query/breakdown', { ...req })
  }
}
