// 指标走势序列生成器：按 metricKey 固定种子，同一指标每次生成完全一致的序列，
// 卡片日环比（昨天值-前天值）与趋势图共用同一数据源

/** 字符串 → 32 位种子（供指标平台 MockProvider 复用） */
export function hashSeed(str: string): number {
  let h = 1779033703 ^ str.length
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return h >>> 0
}

/** mulberry32 伪随机数生成器（供指标平台 MockProvider 复用） */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface MetricSeriesPoint {
  date: string
  value: number
}

export function getMetricSeries(metricKey: string, base: number, days = 30): MetricSeriesPoint[] {
  const rand = mulberry32(hashSeed(metricKey))
  // 每个指标一个随机相位，避免正弦周期导致序列尾部涨跌方向一致
  const phase = rand() * Math.PI * 2
  const points: MetricSeriesPoint[] = []
  const now = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 3600 * 1000)
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    const fluctuation = Math.sin(i / 2.5 + phase) * 0.12 + (rand() - 0.5) * 0.05
    points.push({
      date: `${mm}-${dd}`,
      value: Number((base * (1 + fluctuation)).toFixed(1))
    })
  }
  return points
}
