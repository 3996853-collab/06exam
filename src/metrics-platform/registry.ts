/**
 * 指标注册表（底层）：MetricDefinition 的注册 / 查询 / 上下线
 *
 * 存储：localStorage zto_metric_registry_v1
 * 种子：首次加载时由 metricConfig 存量配置迁移（旧 key zto_metric_configs_v3 保留不删，回滚安全）
 *
 * 业务错误码：
 * - MTR_DUP_KEY：metricKey 重复注册
 * - MTR_NOT_FOUND：指标不存在
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import type {
  MetricDefinition,
  MetricStatus,
  SubCategory
} from './types'
import { useMetricConfigStore } from '@/store/modules/metricConfig'

export const METRIC_REGISTRY_STORAGE_KEY = 'zto_metric_registry_v1'

/** 批量导入结果摘要 */
export interface ImportSummary {
  created: number
  updated: number
  skipped: { metricKey: string; reason: string }[]
}

/** 存量配置 → 注册表定义的迁移映射（仅取定义类字段，展示类字段留在看板） */
function definitionFromLegacy(item: {
  id: string
  metricKey: string
  displayName: string
  unit: string
  category: 'business' | 'basic'
  subCategory: SubCategory
  valueType?: 'int' | 'decimal' | 'percent'
  valueDecimals?: number
  trendType?: 'positive' | 'negative'
}): MetricDefinition {
  return {
    id: `m-${item.metricKey}`,
    metricKey: item.metricKey,
    displayName: item.displayName,
    unit: item.unit,
    category: item.category,
    subCategory: item.subCategory,
    valueType: item.valueType ?? 'decimal',
    valueDecimals: item.valueDecimals === 2 ? 2 : 1,
    trendType: item.trendType ?? 'positive',
    sourceSystem: 'T+1 跑批数据 (出站T-2)',
    status: 'online',
    createdAt: new Date().toISOString().slice(0, 10),
    updatedAt: new Date().toISOString().slice(0, 10)
  }
}

export const useMetricRegistryStore = defineStore('metricRegistry', () => {
  const definitions = ref<MetricDefinition[]>(
    (() => {
      try {
        const saved = localStorage.getItem(METRIC_REGISTRY_STORAGE_KEY)
        if (saved) {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed) && parsed.length > 0) return parsed as MetricDefinition[]
        }
      } catch (e) {
        console.error('[metricRegistry] 读取注册表失败，将重新迁移种子数据', e)
      }
      // 种子迁移：来自存量指标配置（含用户已编辑的 localStorage v3）
      const metricStore = useMetricConfigStore()
      return metricStore.configs.map(definitionFromLegacy)
    })()
  )

  const persist = () => {
    try {
      localStorage.setItem(METRIC_REGISTRY_STORAGE_KEY, JSON.stringify(definitions.value))
    } catch (e) {
      console.error('[metricRegistry] localStorage 写入失败，配置未持久化', e)
    }
  }

  const findByKey = (metricKey: string): MetricDefinition | undefined =>
    definitions.value.find(d => d.metricKey === metricKey)

  /** 注册新指标；metricKey 唯一，重复抛 MTR_DUP_KEY */
  const register = (input: Omit<MetricDefinition, 'id' | 'createdAt' | 'updatedAt' | 'status'> & { status?: MetricStatus }) => {
    if (findByKey(input.metricKey)) {
      throw new Error('MTR_DUP_KEY')
    }
    const today = new Date().toISOString().slice(0, 10)
    const def: MetricDefinition = {
      ...input,
      status: input.status ?? 'online',
      id: `m-${input.metricKey}`,
      createdAt: today,
      updatedAt: today
    }
    definitions.value.push(def)
    persist()
    return def
  }

  const update = (metricKey: string, partial: Partial<MetricDefinition>) => {
    const target = findByKey(metricKey)
    if (!target) throw new Error('MTR_NOT_FOUND')
    Object.assign(target, partial, { updatedAt: new Date().toISOString().slice(0, 10) })
    persist()
  }

  /** 下线/上线：下线后看板引用标红、移动端跳过该指标卡 */
  const setStatus = (metricKey: string, status: MetricStatus) => {
    update(metricKey, { status })
  }

  /**
   * 硬删除指标定义。看板中已引用的条目变为悬空引用：
   * resolveItems 标记 isOnline=false（编辑器标红、移动端跳过），不阻塞看板渲染
   */
  const remove = (metricKey: string) => {
    definitions.value = definitions.value.filter(d => d.metricKey !== metricKey)
    persist()
  }

  // ---------- 批量导入 / 导出（注册配置化） ----------

  const subCategories: SubCategory[] = [
    'operation_volume', 'operation_quality', 'transport_quality',
    'site_info', 'material_info', 'service_outlet'
  ]

  /** 宽松校验 + 字段归一：非法条目返回 null（计入 skipped，不阻塞整批） */
  const normalizeDefinition = (raw: any): MetricDefinition | null => {
    if (!raw || typeof raw !== 'object') return null
    const metricKey = typeof raw.metricKey === 'string' ? raw.metricKey.trim() : ''
    const displayName = typeof raw.displayName === 'string' ? raw.displayName.trim() : ''
    if (!metricKey || !displayName) return null
    const todayStr = new Date().toISOString().slice(0, 10)
    return {
      id: `m-${metricKey}`,
      metricKey,
      displayName,
      unit: typeof raw.unit === 'string' ? raw.unit : '',
      category: raw.category === 'basic' ? 'basic' : 'business',
      subCategory: subCategories.includes(raw.subCategory) ? raw.subCategory : 'operation_volume',
      valueType: ['int', 'decimal', 'percent'].includes(raw.valueType) ? raw.valueType : 'decimal',
      valueDecimals: Number(raw.valueDecimals) === 2 ? 2 : 1,
      trendType: raw.trendType === 'negative' ? 'negative' : 'positive',
      sourceSystem: typeof raw.sourceSystem === 'string' && raw.sourceSystem.trim() ? raw.sourceSystem.trim() : '批量导入',
      status: raw.status === 'offline' ? 'offline' : 'online',
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : todayStr,
      updatedAt: todayStr
    }
  }

  /**
   * 批量导入指标定义。
   * mode='skip'：已存在的指标键跳过；mode='overwrite'：覆盖更新已有定义。
   * 悬空引用安全性同 remove：不阻塞，编辑器标红 / 移动端跳过照常生效。
   */
  const importDefinitions = (rawList: any[], mode: 'skip' | 'overwrite'): ImportSummary => {
    const summary: ImportSummary = { created: 0, updated: 0, skipped: [] }
    for (const raw of rawList) {
      const def = normalizeDefinition(raw)
      if (!def) {
        summary.skipped.push({
          metricKey: String(raw?.metricKey ?? '(缺少指标键)'),
          reason: '字段缺失或格式非法（metricKey / displayName 必填）'
        })
        continue
      }
      const existing = findByKey(def.metricKey)
      if (existing) {
        if (mode === 'skip') {
          summary.skipped.push({ metricKey: def.metricKey, reason: '指标键已存在（跳过模式）' })
          continue
        }
        Object.assign(existing, { ...def, id: existing.id, createdAt: existing.createdAt })
        summary.updated++
      } else {
        definitions.value.push(def)
        summary.created++
      }
    }
    persist()
    return summary
  }

  /** status=online 的定义列表（编辑器第②步数据源） */
  const listOnline = () => definitions.value.filter(d => d.status === 'online')

  return {
    definitions,
    findByKey,
    register,
    update,
    setStatus,
    remove,
    importDefinitions,
    listOnline,
    persist
  }
})

/** 由注册表定义构建 Provider 所需的查询键校验：仅 online 指标可参与取数 */
export const onlineKeysOf = (registry: ReturnType<typeof useMetricRegistryStore>, keys: string[]): string[] =>
  keys.filter(k => registry.findByKey(k)?.status === 'online')
