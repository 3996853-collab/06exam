/**
 * 指标平台类型契约层（底层）
 *
 * 这里的类型即未来 REST API 的 DTO 形状：
 * - 接真实后端时，仅需将 MockMetricsProvider 替换为 HttpMetricsProvider
 * - 上层（配置层 / 可视化层）零改动
 *
 * 核心约束（见 docs/plans/2026-12-08-control-tower-design.md 第三节）：
 * - 指标唯一来源原则：看板只能引用本注册表中 status=online 的指标
 * - 定义与展示分离原则：口径字段（单位/数值类型/分类）只存这里；
 *   展示覆盖（显示名/目标值/颜色）存在看板条目上
 */

/** 指标主分类 */
export type MainCategory = 'business' | 'basic'

/** 指标子分类（6 类） */
export type SubCategory =
  | 'operation_volume'
  | 'operation_quality'
  | 'transport_quality'
  | 'site_info'
  | 'material_info'
  | 'service_outlet'

/** 数值展示类型 */
export type ValueType = 'int' | 'decimal' | 'percent'

/** 趋势方向：正向(增加为好) / 逆向(减少为好) */
export type TrendType = 'positive' | 'negative'

/** 指标上下线状态 */
export type MetricStatus = 'online' | 'offline'

/**
 * 看板组件类型（迭代 v1.3）：
 * - card：紧凑指标卡（默认，现有形态）
 * - trend：趋势图组件（单指标近30天折线）
 * - pie：饼图组件（单指标各机构分布）
 * - table：表格组件（单指标各机构明细）
 */
export type WidgetType = 'card' | 'trend' | 'pie' | 'table'

/** 机构类型 */
export type OrgType = 'headquarter' | 'hub' | 'station'

/** 大区（维度注册：由机构树归并） */
export interface Region {
  id: string
  name: string
}

/** 机构维度 */
export interface OrgUnit {
  id: string
  name: string
  type: OrgType
  region: string
  /** 占总部的权重比例（仅作为 mock 取数的量级锚点，不再用于页面端缩放） */
  ratio: number
}

/** MetricDefinition：指标注册表条目（指标"是什么"） */
export interface MetricDefinition {
  id: string
  /** 全局唯一键，注册时校验唯一 */
  metricKey: string
  displayName: string
  unit: string
  category: MainCategory
  subCategory: SubCategory
  valueType: ValueType
  valueDecimals: 1 | 2
  trendType: TrendType
  /** 来源系统描述，如 "T-1 跑批（出站 T-2）" */
  sourceSystem: string
  status: MetricStatus
  createdAt: string
  updatedAt: string
}

/** 趋势序列点 */
export interface TrendPoint {
  date: string
  value: number
}

/** 下钻明细行（某指标在各机构的贡献值） */
export interface BreakdownRow {
  orgId: string
  orgName: string
  type: 'headquarter' | 'hub' | 'station'
  region: string
  value: number
  unit: string
  dod: number | null
  targetValue: number | null
  isAchieved: boolean
}

/** MetricQueryResult：一次取数结果（指标"是多少"） */
export interface MetricQueryResult {
  metricKey: string
  orgId: string
  /** 归档日期 YYYY-MM-DD */
  date: string
  /** 完成值；null = 当日无数据（边界情况：卡片显示 "-"） */
  value: number | null
  targetValue: number | null
  /** 日环比差值（昨天值 - 前天值，与趋势序列同源） */
  dod: number | null
  /** 周同比差值 */
  wow: number | null
  /** 近 30 天趋势（窗口止于 date） */
  trendSeries: TrendPoint[]
}

/** 取数请求 */
export interface MetricsQueryRequest {
  metricKeys: string[]
  orgId: string
  date: string
}

/**
 * Provider 接口（可替换）：
 * - MockMetricsProvider：本期启用，数据源 = 迁移自现有默认指标数据 + 机构树
 * - HttpMetricsProvider：预留，形状 = REST（GET /api/metrics/query），本期不启用
 */
export interface MetricsProvider {
  readonly name: string
  query(req: MetricsQueryRequest): Promise<MetricQueryResult[]>
  queryTrend(req: { metricKey: string; orgId: string; date: string; days?: number }): Promise<TrendPoint[]>
  queryBreakdown(req: { metricKey: string; orgId: string; date: string }): Promise<BreakdownRow[]>
}

/** 看板维度范围：空数组 = 不限（如默认看板命中全部机构） */
export interface DimensionScope {
  orgTypes: OrgType[]
  regionIds: string[]
  orgIds: string[]
}
