/**
 * 指标注册模板（指标平台 · 注册配置化）
 *
 * 注册新指标时一键套用模板预填关键参数（单位/数值类型/小数位/趋势方向/默认分类），
 * 降低注册成本、减少口径误配。内置模板不可删除，自定义模板持久化 localStorage。
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { MainCategory, SubCategory, TrendType, ValueType } from './types'

const STORAGE_KEY = 'zto_metric_templates_v1'

/** 模板预填参数：除指标键/显示名外的全部注册字段 */
export interface MetricTemplatePreset {
  unit: string
  valueType: ValueType
  valueDecimals: 1 | 2
  trendType: TrendType
  category: MainCategory
  subCategory: SubCategory
  sourceSystem?: string
}

export interface MetricTemplate {
  id: string
  name: string
  description?: string
  /** 内置模板不可删除 */
  builtin?: boolean
  preset: MetricTemplatePreset
}

/** 内置模板：按指标口径类型分族 */
export const BUILTIN_TEMPLATES: MetricTemplate[] = [
  {
    id: 'mt-volume', name: '数量类', builtin: true,
    description: '件量/票量/网点数等计数指标（万件 · 整数 · 正向）',
    preset: { unit: '万件', valueType: 'int', valueDecimals: 1, trendType: 'positive', category: 'business', subCategory: 'operation_volume' }
  },
  {
    id: 'mt-ratio', name: '比率类', builtin: true,
    description: '及时率/合规率/达成率等百分比指标（% · 1位小数 · 正向）',
    preset: { unit: '%', valueType: 'percent', valueDecimals: 1, trendType: 'positive', category: 'business', subCategory: 'operation_quality' }
  },
  {
    id: 'mt-efficiency', name: '效率类', builtin: true,
    description: '装卸效率/处理速率等（件/h · 整数 · 正向）',
    preset: { unit: '件/h', valueType: 'int', valueDecimals: 1, trendType: 'positive', category: 'business', subCategory: 'operation_quality' }
  },
  {
    id: 'mt-timeliness', name: '时效类', builtin: true,
    description: '时长/停留小时等（h · 1位小数 · 超过为坏 → 逆向）',
    preset: { unit: 'h', valueType: 'decimal', valueDecimals: 1, trendType: 'negative', category: 'business', subCategory: 'transport_quality' }
  },
  {
    id: 'mt-temperature', name: '温控类', builtin: true,
    description: '温度/温差（℃ · 1位小数 · 升温为坏 → 逆向）',
    preset: { unit: '℃', valueType: 'decimal', valueDecimals: 1, trendType: 'negative', category: 'basic', subCategory: 'site_info' }
  },
  {
    id: 'mt-amount', name: '金额类', builtin: true,
    description: '费用/产值等金额指标（万元 · 2位小数 · 正向）',
    preset: { unit: '万元', valueType: 'decimal', valueDecimals: 2, trendType: 'positive', category: 'business', subCategory: 'operation_volume' }
  }
]

export const useMetricTemplateStore = defineStore('metricTemplate', () => {
  /** 自定义模板（内置模板代码内固定，不入 localStorage） */
  const customTemplates = ref<MetricTemplate[]>(
    (() => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY)
        if (saved) {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed)) return parsed as MetricTemplate[]
        }
      } catch (e) {
        console.error('[metricTemplate] 读取自定义模板失败', e)
      }
      return []
    })()
  )

  const persist = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customTemplates.value))
    } catch (e) {
      console.error('[metricTemplate] 自定义模板写入失败，未持久化', e)
    }
  }

  const templates = computed<MetricTemplate[]>(() => [...BUILTIN_TEMPLATES, ...customTemplates.value])
  const builtinTemplates = computed<MetricTemplate[]>(() => BUILTIN_TEMPLATES)
  const customList = computed<MetricTemplate[]>(() => customTemplates.value)

  const findById = (id: string): MetricTemplate | undefined => templates.value.find(t => t.id === id)

  /** 保存自定义模板：同名覆盖更新 */
  const saveTemplate = (input: { name: string; description?: string; preset: MetricTemplatePreset }): MetricTemplate => {
    const name = input.name.trim()
    if (!name) throw new Error('MT_TEMPLATE_NAME_REQUIRED')
    const existing = customTemplates.value.find(t => t.name === name)
    if (existing) {
      existing.description = input.description
      existing.preset = input.preset
      persist()
      return existing
    }
    const tpl: MetricTemplate = {
      id: `mt-custom-${Date.now().toString(36)}`,
      name,
      description: input.description,
      preset: input.preset
    }
    customTemplates.value.push(tpl)
    persist()
    return tpl
  }

  const removeTemplate = (id: string) => {
    if (BUILTIN_TEMPLATES.some(t => t.id === id)) throw new Error('MT_REMOVE_BUILTIN')
    customTemplates.value = customTemplates.value.filter(t => t.id !== id)
    persist()
  }

  return { templates, builtinTemplates, customList, findById, saveTemplate, removeTemplate }
})
