/**
 * 内置策略模板（代码固定，不可删除）
 *
 * 模板只声明「适用哪些指标 + 规则」，创建时才把当前注册表中命中的 metricKey 展开为快照，
 * 因此模板本身不含具体指标键，后续新增指标可重新套用模板。
 *
 * 与设计文档的映射：S1 目标三色档 / S3 连续未达标 / S4 时效红线 / S5 装载率安全区间 /
 * S7 数据完整性 / S8+S9 波动巡检。S2 由 S1 覆盖，S6 温控缺温度指标暂缓，S11 为看板级汇总、
 * S12 策略矩阵顺延至三期。
 */
import type { MetricDefinition } from '@/metrics-platform/types'
import type { FieldKind, Operator, PolicyLevel, PolicyRule } from './types'

export interface PolicyPreset {
  id: string
  name: string
  description: string
  /** 适用指标说明（列表/对话框展示） */
  metricFilterLabel: string
  metricFilter: (def: MetricDefinition) => boolean
  rules: PolicyRule[]
  priority: number
}

let ruleSeq = 0
function rule(
  name: string,
  field: FieldKind,
  op: Operator,
  thresholds: number[],
  level: PolicyLevel,
  label: string
): PolicyRule {
  ruleSeq += 1
  return {
    id: `pr-${ruleSeq}`,
    name,
    field,
    op,
    thresholds,
    level,
    label,
    applyColor: true,
    countInSummary: true,
    isActive: true,
    sortOrder: ruleSeq
  }
}

const isVolume = (def: MetricDefinition) =>
  def.category === 'business' && def.subCategory === 'operation_volume' && def.trendType === 'positive'

const isTimeliness = (def: MetricDefinition) =>
  def.metricKey.includes('timeliness_rate') || def.metricKey.includes('inbound_rate')

const isLoadingRate = (def: MetricDefinition) => def.metricKey.includes('load_rate')

export const POLICY_PRESETS: PolicyPreset[] = [
  {
    id: 'preset-target-3band',
    name: '目标完成三色档',
    description: '把「达成/未达成」扩展为三档：严重滞后、接近目标、达成',
    metricFilterLabel: '全部正向量类指标（操作量）',
    metricFilter: isVolume,
    priority: 10,
    rules: [
      rule('完成率 ≥ 100%', 'rate', 'gte', [100], 'good', '完成率 {rate}'),
      rule('完成率 < 90%', 'rate', 'lt', [90], 'danger', '完成率 {rate}，严重滞后'),
      rule('完成率 90% ~ 100%', 'rate', 'lt', [100], 'warn', '完成率 {rate}，接近目标')
    ]
  },
  {
    id: 'preset-streak-3d',
    name: '连续未达标升级',
    description: '单日波动不升级，连续 3 天关注、连续 5 天预警',
    metricFilterLabel: '全部正向量类指标（操作量）',
    metricFilter: isVolume,
    priority: 20,
    rules: [
      rule('连续未达标 3 天', 'streakUnmet', 'gte', [3], 'warn', '连续 {actual} 天未达标'),
      rule('连续未达标 5 天', 'streakUnmet', 'gte', [5], 'danger', '连续 {actual} 天未达标')
    ]
  },
  {
    id: 'preset-timeliness-redline',
    name: '时效红线',
    description: '低于目标即预警，击穿目标 0.5 个百分点升级为严重',
    metricFilterLabel: '全部及时率 / 进港率指标',
    metricFilter: isTimeliness,
    priority: 5,
    rules: [
      rule('低于目标', 'gap', 'lt', [0], 'danger', '低于目标 {actual}'),
      rule('击穿目标 0.5pp', 'gap', 'lt', [-0.5], 'critical', '已击穿红线 {actual}')
    ]
  },
  {
    id: 'preset-load-safety',
    name: '装载率安全区间',
    description: '装载率不是越高越好：< 85% 欠载、> 98% 爆仓风险',
    metricFilterLabel: '全部装载率指标',
    metricFilter: isLoadingRate,
    priority: 15,
    rules: [
      rule('装载率 < 85%', 'value', 'lt', [85], 'danger', '欠载，装载率 {actual}'),
      rule('装载率 > 98%', 'value', 'gt', [98], 'warn', '接近爆仓，装载率 {actual}')
    ]
  },
  {
    id: 'preset-volatility',
    name: '波动巡检',
    description: '环比骤降与偏离 7 日均值双重识别，默认只对量类指标生效',
    metricFilterLabel: '全部正向量类指标（操作量）',
    metricFilter: isVolume,
    priority: 30,
    rules: [
      rule('环比下降 5%', 'chgPct', 'lte', [-5], 'warn', '环比下降 {actual}%'),
      rule('环比下降 10%', 'chgPct', 'lte', [-10], 'danger', '环比骤降 {actual}%'),
      rule('偏离 7 日均值 30%', 'dev7Abs', 'gte', [30], 'watch', '偏离 7 日均值 {actual}%'),
      rule('偏离 7 日均值 50%', 'dev7Abs', 'gte', [50], 'warn', '异常波动，偏离 7 日均值 {actual}%')
    ]
  },
  {
    id: 'preset-data-integrity',
    name: '数据完整性巡检',
    description: '无数据不当作 0，零值单独提示，防止跑批断链被误读',
    metricFilterLabel: '全部已注册指标',
    metricFilter: () => true,
    priority: 1,
    rules: [
      rule('无数据', 'isNull', 'eq', [1], 'muted', '待补数'),
      rule('零值异常', 'value', 'eq', [0], 'danger', '零值待核')
    ]
  }
]

export const findPreset = (id: string): PolicyPreset | undefined => POLICY_PRESETS.find(p => p.id === id)
