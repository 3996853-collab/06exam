/**
 * 看板组件元数据（编辑器可视化组件面板用）
 */
import type { WidgetType } from '@/metrics-platform/types'

export interface WidgetMeta {
  value: WidgetType
  name: string
  desc: string
}

export const WIDGET_META: WidgetMeta[] = [
  { value: 'card', name: '指标卡', desc: '紧凑单行：名称 + 完成值 + 环比' },
  { value: 'trend', name: '趋势图', desc: '单指标近 30 天折线走势' },
  { value: 'pie', name: '饼图', desc: '单指标的各机构分布占比' },
  { value: 'table', name: '表格', desc: '各机构明细：完成值/环比/达标' }
]

export const widgetName = (v: WidgetType | undefined): string =>
  WIDGET_META.find(m => m.value === v)?.name ?? '指标卡'
