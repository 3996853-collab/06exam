/**
 * 策略判定纯函数（无 store / 无 IO）
 *
 * 输入：PolicySet + MetricQueryResult + PolicyContext
 * 输出：PolicyHit | null（多规则命中取最严重，同级取排序靠前）
 *
 * 口径约定：
 * - MetricQueryResult.dod / wow 是「差值」不是百分比（见 metrics-platform/types.ts），
 *   变化率必须用 (差值 / |上期值| × 100) 换算
 * - value = null 时除 isNull 外一律不判定（不把「没数据」误判成「差」）
 */
import type { MetricQueryResult, TrendPoint } from '@/metrics-platform/types'
import {
  FIELD_META,
  LEVEL_META,
  OPERATOR_META,
  levelColor,
  levelSeverity,
  type FieldKind,
  type PolicyContext,
  type PolicyHit,
  type PolicyRule,
  type PolicySet
} from './types'

const EPS = 1e-4

const numOrNull = (n: number | null | undefined): number | null =>
  typeof n === 'number' && Number.isFinite(n) ? n : null

const fmt = (n: number | null | undefined, decimals = 1): string => {
  if (n == null || !Number.isFinite(n)) return '-'
  return String(Number(n.toFixed(decimals)))
}

/** 判定口径取值；不可计算返回 null（streakUnmet 需传入趋势方向） */
export function fieldValue(
  field: FieldKind,
  result: MetricQueryResult,
  trendType: 'positive' | 'negative' = 'positive'
): number | null {
  const value = numOrNull(result.value)
  const target = numOrNull(result.targetValue)

  if (field === 'isNull') return result.value == null ? 1 : 0
  if (value == null) return null

  switch (field) {
    case 'value':
      return value
    case 'rate':
      return target == null || target === 0 ? null : (value / target) * 100
    case 'gap':
      return target == null ? null : value - target
    case 'chgPct': {
      const dod = numOrNull(result.dod)
      if (dod == null) return null
      const prev = value - dod
      return prev === 0 ? null : (dod / Math.abs(prev)) * 100
    }
    case 'wowPct': {
      const wow = numOrNull(result.wow)
      if (wow == null) return null
      const prevWeek = value - wow
      return prevWeek === 0 ? null : (wow / Math.abs(prevWeek)) * 100
    }
    case 'dev7Pct':
    case 'dev7Abs': {
      const series = (result.trendSeries ?? []).filter(p => numOrNull(p.value) != null)
      // 排除当日，取之前最多 7 天
      const previous = series.slice(0, -1).slice(-7)
      if (previous.length < 3) return null
      const avg = previous.reduce((sum, p) => sum + (p.value as number), 0) / previous.length
      if (avg === 0) return null
      const pct = ((value - avg) / Math.abs(avg)) * 100
      return field === 'dev7Abs' ? Math.abs(pct) : pct
    }
    case 'streakUnmet': {
      const series = result.trendSeries ?? []
      if (series.length === 0) return null
      return countStreakUnmet(series, target, trendType)
    }
    default:
      return null
  }
}

/**
 * 连续未达标天数（含当日）。trendType 由调用方通过 context 传入时更准确，
 * 这里默认正向；负向指标由 fieldValue 的包装函数覆盖。
 */
function countStreakUnmet(series: TrendPoint[], target: number | null, trendType: 'positive' | 'negative'): number | null {
  if (target == null) return null
  let streak = 0
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const v = numOrNull(series[i].value)
    if (v == null) break
    const met = trendType === 'negative' ? v <= target : v >= target
    if (met) break
    streak += 1
  }
  return streak
}

/** 带趋势方向的连续未达标判定入口（streakUnmet 使用） */
export function streakUnmetOf(result: MetricQueryResult, ctx: PolicyContext): number | null {
  const target = numOrNull(result.targetValue)
  if (target == null) return null
  return countStreakUnmet(result.trendSeries ?? [], target, ctx.trendType ?? 'positive')
}

/** 规则是否命中 */
export function matchRule(rule: PolicyRule, actual: number): boolean {
  const [a, b] = rule.thresholds
  if (rule.field === 'isNull') return actual === 1
  if (!Number.isFinite(actual)) return false
  switch (rule.op) {
    case 'gt':
      return actual > a
    case 'gte':
      return actual >= a
    case 'lt':
      return actual < a
    case 'lte':
      return actual <= a
    case 'eq':
      return Math.abs(actual - a) < EPS
    case 'between':
      return actual >= a && actual <= b
    case 'outside':
      return actual < a || actual > b
    default:
      return false
  }
}

/** 阈值文案（编辑器与 tooltip 共用） */
export function thresholdText(rule: PolicyRule): string {
  if (rule.field === 'isNull') return '无数据'
  const [a, b] = rule.thresholds
  return rule.op === 'between' || rule.op === 'outside' ? `${fmt(a)} ~ ${fmt(b)}` : fmt(a)
}

/** 占位符插值：{value} {target} {rate} {actual} {threshold} {unit} */
export function interpolateLabel(
  template: string | undefined,
  rule: PolicyRule,
  result: MetricQueryResult,
  ctx: PolicyContext,
  actual: number | null
): string | undefined {
  if (!template) return template
  const decimals = ctx.valueDecimals ?? 1
  const map: Record<string, string> = {
    value: fmt(numOrNull(result.value), decimals),
    target: fmt(numOrNull(result.targetValue), decimals),
    rate: result.value != null && result.targetValue ? fmt((Number(result.value) / Number(result.targetValue)) * 100, 1) + '%' : '-',
    actual: fmt(actual, actual != null && Math.abs(actual) < 100 ? 1 : 0),
    threshold: thresholdText(rule),
    unit: ctx.def?.unit ?? ''
  }
  return template.replace(/\{(\w+)\}/g, (_, key: string) => map[key] ?? `{${key}}`)
}

/** 单策略判定：返回最严重的一条命中 */
export function evaluatePolicy(
  policy: PolicySet,
  result: MetricQueryResult,
  ctx: PolicyContext
): PolicyHit | null {
  if (!policy.metricKeys.includes(result.metricKey)) return null
  if (policy.status !== 'enabled') return null

  let best: { hit: PolicyHit; severity: number; sortOrder: number } | null = null

  for (const rule of policy.rules) {
    if (!rule.isActive) continue
    if (rule.metricKey && rule.metricKey !== result.metricKey) continue

    const actual = fieldValue(rule.field, result, ctx.trendType ?? 'positive')
    if (actual == null) continue
    if (!matchRule(rule, actual)) continue

    const severity = levelSeverity(rule.level)
    const hit: PolicyHit = {
      policySetId: policy.id,
      policySetName: policy.name,
      ruleId: rule.id,
      ruleName: rule.name,
      metricKey: result.metricKey,
      level: rule.level,
      color: rule.applyColor ? levelColor(rule.level, policy.levelColors) : undefined,
      label: interpolateLabel(rule.label, rule, result, ctx, actual) || LEVEL_META[rule.level].label,
      countInSummary: rule.countInSummary,
      evidence: { field: rule.field, actual, thresholds: rule.thresholds }
    }

    if (
      !best ||
      severity > best.severity ||
      (severity === best.severity && rule.sortOrder < best.sortOrder)
    ) {
      best = { hit, severity, sortOrder: rule.sortOrder }
    }
  }

  return best?.hit ?? null
}

/** 多策略判定：严重度优先，同级按策略优先级（小者优先），再按 id 稳定排序 */
export function evaluatePolicies(
  policies: PolicySet[],
  result: MetricQueryResult,
  ctx: PolicyContext
): PolicyHit[] {
  const hits: PolicyHit[] = []
  for (const policy of policies) {
    const hit = evaluatePolicy(policy, result, ctx)
    if (hit) hits.push(hit)
  }
  const priorityOf = new Map(policies.map(p => [p.id, p.priority]))
  return hits.sort((a, b) => {
    const sev = levelSeverity(b.level) - levelSeverity(a.level)
    if (sev !== 0) return sev
    const pa = priorityOf.get(a.policySetId) ?? 0
    const pb = priorityOf.get(b.policySetId) ?? 0
    if (pa !== pb) return pa - pb
    return a.policySetId.localeCompare(b.policySetId)
  })
}

/** 规则合法性（纯函数，不含机构范围校验） */
export function validateRules(policy: Pick<PolicySet, 'metricKeys' | 'rules'>): string[] {
  const reasons: string[] = []
  if (policy.metricKeys.length === 0) reasons.push('至少选择 1 个监控指标')
  const active = policy.rules.filter(r => r.isActive)
  if (active.length === 0) reasons.push('至少需要 1 条启用的规则')

  for (const [i, rule] of policy.rules.entries()) {
    const where = `第 ${i + 1} 条规则「${rule.name || '未命名'}」`
    if (rule.metricKey && !policy.metricKeys.includes(rule.metricKey)) {
      reasons.push(`${where}：指定指标不在监控对象内`)
    }
    if (rule.field === 'isNull') continue
    const need = rule.op === 'between' || rule.op === 'outside' ? 2 : 1
    if (rule.thresholds.length !== need || rule.thresholds.some(t => !Number.isFinite(t))) {
      reasons.push(`${where}：阈值数量不正确（需要 ${need} 个数值）`)
      continue
    }
    if (need === 2 && rule.thresholds[0] >= rule.thresholds[1]) {
      reasons.push(`${where}：区间下限必须小于上限`)
    }
    if (rule.field === 'rate' && rule.thresholds.some(t => t < 0 || t > 200)) {
      reasons.push(`${where}：完成率阈值应在 0 ~ 200 之间`)
    }
    if (rule.field === 'streakUnmet' && rule.thresholds.some(t => t < 1 || t % 1 !== 0)) {
      reasons.push(`${where}：连续天数必须是 ≥1 的整数`)
    }
  }
  return reasons
}

/** 人类可读规则表达式（编辑器回显） */
export function ruleExpression(rule: PolicyRule, metricLabel: string, unit = ''): string {
  if (rule.field === 'isNull') return `${metricLabel} 无数据 → ${LEVEL_META[rule.level].label}`
  const fieldLabel = FIELD_META[rule.field].label
  const pctField = ['rate', 'chgPct', 'wowPct', 'dev7Pct', 'dev7Abs'].includes(rule.field)
  const unitText = pctField ? '%' : unit ? ` ${unit}` : ''
  let condition: string
  if (rule.op === 'between' || rule.op === 'outside') {
    const [a, b] = rule.thresholds
    condition = `${fieldLabel} ${rule.op === 'between' ? '∈' : '∉'} [${fmt(a)} ~ ${fmt(b)}]${unitText}`
  } else {
    condition = `${fieldLabel} ${OPERATOR_META[rule.op].symbol} ${fmt(rule.thresholds[0])}${unitText}`
  }
  return `${metricLabel} ${condition} → ${LEVEL_META[rule.level].label}`
}
