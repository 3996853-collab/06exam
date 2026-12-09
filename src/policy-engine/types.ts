/**
 * 策略层类型契约（中层：指标平台之上、配置层之下的共享判定层）
 *
 * 核心约束（见 docs/plans/2026-12-09-strategy-layer-design.md）：
 * - 判定与取数分离：策略只消费 MetricQueryResult，不取数、不改口径
 * - 颜色是等级的输出：等级 → 固定色板（可主题化），不鼓励自由选色
 * - 策略是共享资产：看板引用/关闭，不复制
 */
import type {
  DimensionScope,
  MetricDefinition,
  MetricQueryResult,
  TrendType,
  ValueType
} from '@/metrics-platform/types'

/** 策略等级：严重度从高到低 critical > danger > warn > watch > good > muted */
export type PolicyLevel = 'critical' | 'danger' | 'warn' | 'watch' | 'good' | 'muted'

export const POLICY_LEVELS: PolicyLevel[] = ['critical', 'danger', 'warn', 'watch', 'good', 'muted']

/** 等级元数据：固定色板已按白底 WCAG AA 校准（与现有看板色值同源） */
export const LEVEL_META: Record<PolicyLevel, { label: string; color: string; severity: number }> = {
  critical: { label: '严重', color: '#991b1b', severity: 5 },
  danger: { label: '预警', color: '#dc2626', severity: 4 },
  warn: { label: '关注', color: '#b45309', severity: 3 },
  watch: { label: '观察', color: '#0369a1', severity: 2 },
  good: { label: '正常', color: '#15803d', severity: 1 },
  muted: { label: '无判定', color: '#64748b', severity: 0 }
}

/** 判定取值口径 */
export type FieldKind =
  | 'value'
  | 'rate'
  | 'gap'
  | 'chgPct'
  | 'wowPct'
  | 'dev7Pct'
  | 'dev7Abs'
  | 'streakUnmet'
  | 'isNull'

export const FIELD_META: Record<FieldKind, { label: string; hint: string }> = {
  value: { label: '完成值', hint: '与指标单位一致' },
  rate: { label: '完成率', hint: 'value / target × 100' },
  gap: { label: '目标差额', hint: 'value - target' },
  chgPct: { label: '较上期变化率', hint: '由序列换算，单位 %' },
  wowPct: { label: '较上周同期变化率', hint: '单位 %' },
  dev7Pct: { label: '偏离近7日均值', hint: '带方向，单位 %' },
  dev7Abs: { label: '偏离近7日均值(绝对值)', hint: '识别异常波动，单位 %' },
  streakUnmet: { label: '连续未达标天数', hint: '从近30天序列由近及远数' },
  isNull: { label: '是否无数据', hint: 'null = 触发，忽略比较符与阈值' }
}

/** 比较符 */
export type Operator = 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'between' | 'outside'

export const OPERATOR_META: Record<Operator, { label: string; symbol: string; needTwo: boolean }> = {
  gt: { label: '大于', symbol: '>', needTwo: false },
  gte: { label: '大于等于', symbol: '≥', needTwo: false },
  lt: { label: '小于', symbol: '<', needTwo: false },
  lte: { label: '小于等于', symbol: '≤', needTwo: false },
  eq: { label: '等于', symbol: '=', needTwo: false },
  between: { label: '区间内', symbol: '∈', needTwo: true },
  outside: { label: '区间外', symbol: '∉', needTwo: true }
}

export interface PolicyRule {
  id: string
  name: string
  /** 空 = 作用于策略监控对象内的全部指标 */
  metricKey?: string
  field: FieldKind
  op: Operator
  /** between/outside 用 [min,max]；其余用 [threshold]；isNull 忽略 */
  thresholds: number[]
  level: PolicyLevel
  /** 支持占位符 {value} {target} {rate} {actual} {threshold} {unit} */
  label?: string
  /** 是否参与数值着色（默认 true） */
  applyColor: boolean
  /** 是否计入看板预警汇总条（默认 true） */
  countInSummary: boolean
  isActive: boolean
  sortOrder: number
}

export interface PolicySet {
  id: string
  name: string
  description?: string
  status: 'draft' | 'enabled' | 'disabled'
  /** 监控对象：指标集合（注册表 metricKey） */
  metricKeys: string[]
  /** 监控对象：机构范围，复用 DimensionScope */
  orgScope: DimensionScope
  rules: PolicyRule[]
  /** 多策略同等级时的优先级，小者优先 */
  priority: number
  /** 等级色覆盖（仅建议覆盖 warn/danger，实现上不限；未覆盖用 LEVEL_META） */
  levelColors?: Partial<Record<PolicyLevel, string>>
  /** 内置模板来源，便于展示与恢复默认 */
  presetId?: string
  createdAt: string
  updatedAt: string
}

export interface PolicyHit {
  policySetId: string
  policySetName: string
  ruleId: string
  ruleName: string
  metricKey: string
  level: PolicyLevel
  /** 未参与着色时为 undefined（如仅计数的规则） */
  color?: string
  label?: string
  countInSummary: boolean
  /** 可解释性快照：口径 / 实际值 / 阈值 */
  evidence: { field: FieldKind; actual: number | null; thresholds: number[] }
}

/** 判定上下文：由调用方从注册表解析后传入 */
export interface PolicyContext {
  orgId: string
  def?: MetricDefinition
  valueType?: ValueType
  valueDecimals?: 1 | 2
  trendType?: TrendType
}

export const levelColor = (level: PolicyLevel, override?: Partial<Record<PolicyLevel, string>>): string =>
  override?.[level] || LEVEL_META[level].color

export const levelSeverity = (level: PolicyLevel): number => LEVEL_META[level].severity
