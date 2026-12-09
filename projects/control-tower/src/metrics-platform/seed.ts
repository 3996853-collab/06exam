/**
 * 独立版种子数据：替代 06exam 主应用中 metricConfig 的默认指标清单。
 *
 * 形状与 MetricConfigItem 对齐（保留 value/targetValue 作为 Mock 取数的总部量级锚点，
 * 定义与展示分离原则不变：锚点数据只进 MockProvider，不进注册表定义）。
 * 接真实后端后本文件可整体废弃（HttpProvider 替换 MockProvider）。
 */
import type { MainCategory, SubCategory, TrendType, ValueType } from '../types'

export interface SeedMetricConfig {
  id: string
  metricKey: string
  displayName: string
  unit: string
  category: MainCategory
  subCategory: SubCategory
  valueType?: ValueType
  valueDecimals?: number
  trendType?: TrendType
  value: number
  targetValue?: number
}

export const SEED_METRIC_CONFIGS: SeedMetricConfig[] = [
  // 业务数据 - 操作量
  { id: 'seed-1', metricKey: 'total_operation_volume', displayName: '总操作量', unit: '万件', category: 'business', subCategory: 'operation_volume', valueType: 'decimal', trendType: 'positive', value: 864.2, targetValue: 800 },
  { id: 'seed-2', metricKey: 'trunk_operation_volume', displayName: '干线操作量', unit: '万件', category: 'business', subCategory: 'operation_volume', valueType: 'decimal', trendType: 'positive', value: 582.4, targetValue: 550 },
  { id: 'seed-3', metricKey: 'branch_operation_volume', displayName: '支线操作量', unit: '万件', category: 'business', subCategory: 'operation_volume', valueType: 'decimal', trendType: 'positive', value: 281.8, targetValue: 260 },
  // 业务数据 - 操作质量
  { id: 'seed-4', metricKey: 'trunk_loading_efficiency', displayName: '干线装车效率', unit: '件/h', category: 'business', subCategory: 'operation_quality', valueType: 'int', trendType: 'positive', value: 1250, targetValue: 1200 },
  { id: 'seed-5', metricKey: 'trunk_loading_timeliness_rate', displayName: '干线装车及时率', unit: '%', category: 'business', subCategory: 'operation_quality', valueType: 'percent', trendType: 'positive', value: 98.6, targetValue: 98 },
  // 业务数据 - 运输质量
  { id: 'seed-6', metricKey: 'outbound_timeliness_rate', displayName: '出站及时率', unit: '%', category: 'business', subCategory: 'transport_quality', valueType: 'percent', trendType: 'positive', value: 96.8, targetValue: 97 },
  // 基础数据 - 服务网点
  { id: 'seed-7', metricKey: 'total_outlets_count', displayName: '网点总数量', unit: '家', category: 'basic', subCategory: 'service_outlet', valueType: 'int', trendType: 'positive', value: 1680, targetValue: 1600 },
  { id: 'seed-8', metricKey: 'delivery_outlets_count', displayName: '交货网点数', unit: '家', category: 'basic', subCategory: 'service_outlet', valueType: 'int', trendType: 'positive', value: 1120 }
]
