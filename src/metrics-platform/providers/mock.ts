/**
 * MockMetricsProvider：指标平台 Mock 取数实现（本期启用）
 *
 * 数据规则：
 * - 总部量级锚点 = 迁移自 metricConfig 的 DEFAULT_CONFIGS（value/targetValue）
 * - 机构值 = 锚点 × ratio × 有界噪声（种子 = metricKey|orgId）
 *   → 与总部值不再是固定倍数（P0-1 修复：页面端禁止再用 ratio 缩放）
 * - 目标值 = 锚点目标 × ratio × 稳定噪声（种子含 'target'，跨日期稳定）
 * - 趋势序列 = 30 天窗口止于 date，形状由 metricKey|orgId 种子决定，与日环比同源
 * - 未注册量级锚点的指标（管理员新注册）返回 value=null → 移动端显示 "-"
 */
import type {
  BreakdownRow,
  MetricQueryResult,
  MetricsProvider,
  MetricsQueryRequest,
  TrendPoint
} from '../types'
import { ORG_LIST, findOrg } from '../dimensions'
import { hashSeed, mulberry32 } from '@/utils/metricSeries'
import { DEFAULT_CONFIGS } from '@/store/modules/metricConfig'

/** 总部量级锚点：metricKey → { value, targetValue } */
const HQ_BASE: Record<string, { value: number; targetValue: number | null }> = (() => {
  const map: Record<string, { value: number; targetValue: number | null }> = {}
  for (const c of DEFAULT_CONFIGS) {
    if (typeof c.value === 'number') {
      map[c.metricKey] = { value: c.value, targetValue: typeof c.targetValue === 'number' ? c.targetValue : null }
    }
  }
  return map
})()

/** 有界噪声：种子 → [0,1) */
function seededUnit(seed: string): number {
  const rand = mulberry32(hashSeed(seed))
  return rand()
}

/** 机构相对总部的独立系数：ratio × (0.82 ~ 1.18) */
function orgFactor(metricKey: string, orgId: string): number {
  const org = findOrg(orgId)
  const ratio = org?.ratio ?? 1
  const noise = 0.82 + seededUnit(`${metricKey}|${orgId}`) * 0.36
  return ratio * noise
}

/** 目标值系数：跨日期稳定 */
function orgTargetFactor(metricKey: string, orgId: string): number {
  const org = findOrg(orgId)
  const ratio = org?.ratio ?? 1
  const noise = 0.88 + seededUnit(`${metricKey}|${orgId}|target`) * 0.24
  return ratio * noise
}

const round1 = (n: number): number => Number(n.toFixed(1))

/** YYYY-MM-DD → Date（本地时区，避免 UTC 偏移） */
function parseDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

function fmtDate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/**
 * 生成止于 date 的趋势序列（窗口 30 天）。
 * 形状种子 = metricKey|orgId（不含日期）：同一机构同一指标的曲线形状稳定，
 * 仅随 date 平移窗口；末点即当日完成值，与日环比天然同源。
 */
function buildSeries(metricKey: string, orgId: string, date: string, days = 30): { series: TrendPoint[]; value: number | null } {
  const base = HQ_BASE[metricKey]
  if (!base) return { series: [], value: null }

  const factor = orgFactor(metricKey, orgId)
  const anchor = base.value * factor

  const rand = mulberry32(hashSeed(`${metricKey}|${orgId}|series`))
  const phase = rand() * Math.PI * 2
  const end = parseDate(date)

  const series: TrendPoint[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 24 * 3600 * 1000)
    const fluctuation = Math.sin(i / 2.5 + phase) * 0.12 + (rand() - 0.5) * 0.05
    series.push({ date: fmtDate(d), value: round1(anchor * (1 + fluctuation)) })
  }
  // 末点对齐当日系数值，保证卡片数值与趋势终点一致
  series[series.length - 1] = { date: fmtDate(end), value: round1(anchor) }
  return { series, value: round1(anchor) }
}

function buildResult(metricKey: string, orgId: string, date: string): MetricQueryResult {
  const { series, value } = buildSeries(metricKey, orgId, date)
  const base = HQ_BASE[metricKey]
  const target = base?.targetValue != null ? round1(base.targetValue * orgTargetFactor(metricKey, orgId)) : null

  const dod = series.length >= 2 && value != null ? round1(value - series[series.length - 2].value) : null
  const wow =
    series.length >= 8 && value != null ? round1(value - series[series.length - 8].value) : null

  return {
    metricKey,
    orgId,
    date,
    value,
    targetValue: target,
    dod,
    wow,
    trendSeries: series
  }
}

export class MockMetricsProvider implements MetricsProvider {
  readonly name = 'mock'

  async query(req: MetricsQueryRequest): Promise<MetricQueryResult[]> {
    return req.metricKeys.map(key => buildResult(key, req.orgId, req.date))
  }

  async queryTrend(req: { metricKey: string; orgId: string; date: string; days?: number }): Promise<TrendPoint[]> {
    const { series } = buildSeries(req.metricKey, req.orgId, req.date, req.days ?? 30)
    return series
  }

  async queryBreakdown(req: { metricKey: string; orgId: string; date: string }): Promise<BreakdownRow[]> {
    // 无总部量级锚点的指标（管理员新注册、暂无数据）返回空分布，避免 0 值行误导饼图/表格
    if (!HQ_BASE[req.metricKey]) return []
    const centers = ORG_LIST.filter(o => o.type !== 'headquarter')

    return centers.map(center => {
      const row = buildResult(req.metricKey, center.id, req.date)
      const target = row.targetValue
      return {
        orgId: center.id,
        orgName: center.name,
        type: center.type,
        region: center.region,
        value: row.value ?? 0,
        unit: '',
        dod: row.dod,
        targetValue: target,
        isAchieved: target != null && row.value != null ? row.value >= target : true
      }
    })
  }
}
