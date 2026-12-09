/**
 * 策略层 store（共享资产）：PolicySet CRUD / 生命周期 / 判定入口
 *
 * 存储：localStorage zto_policies_v1
 * 业务错误码：
 * - POL_REMOVE_ENABLED：启用中策略不可删除（先停用）
 * - POL_ENABLE_CHECK_FAIL：启用校验不通过（reasons 见 validate）
 * - POL_PRESET_NOT_FOUND / POL_PRESET_NO_METRIC：模板创建失败
 *
 * 判定：只读取 MetricQueryResult，不取数；无命中时调用方回退条目兜底色。
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { DimensionScope, MetricQueryResult } from '@/metrics-platform/types'
import { ORG_LIST, ORG_TYPE_LABELS, matchDimension } from '@/metrics-platform/dimensions'
import { useMetricRegistryStore } from '@/metrics-platform/registry'
import { evaluatePolicies, validateRules } from './evaluate'
import { POLICY_PRESETS, findPreset } from './presets'
import type { PolicyHit, PolicyRule, PolicySet } from './types'

export const POLICIES_STORAGE_KEY = 'zto_policies_v1'

const today = () => new Date().toISOString().slice(0, 10)

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const emptyScope = (): DimensionScope => ({ orgTypes: [], regionIds: [], orgIds: [] })

function normalizeRules(rules: PolicyRule[]): PolicyRule[] {
  return [...rules]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((r, i) => ({ ...r, sortOrder: i + 1 }))
}

export const usePolicyStore = defineStore('policyEngine', () => {
  const registryStore = useMetricRegistryStore()

  const policies = ref<PolicySet[]>(loadPolicies())

  function loadPolicies(): PolicySet[] {
    try {
      const saved = localStorage.getItem(POLICIES_STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) return parsed as PolicySet[]
      }
    } catch (e) {
      console.error('[policyEngine] 读取策略失败，使用空列表', e)
    }
    return []
  }

  const persist = () => {
    try {
      localStorage.setItem(POLICIES_STORAGE_KEY, JSON.stringify(policies.value))
    } catch (e) {
      console.error('[policyEngine] localStorage 写入失败，策略未持久化', e)
    }
  }

  const byId = (id: string) => policies.value.find(p => p.id === id)

  const enabledPolicies = computed(() => policies.value.filter(p => p.status === 'enabled'))

  const touch = (policy: PolicySet) => {
    policy.updatedAt = today()
    persist()
  }

  // ---------- CRUD ----------

  const create = (input: { name?: string; description?: string } = {}): PolicySet => {
    const policy: PolicySet = {
      id: uid('ps'),
      name: input.name?.trim() || '未命名策略',
      description: input.description,
      status: 'draft',
      metricKeys: [],
      orgScope: emptyScope(),
      rules: [],
      priority: (policies.value.reduce((m, p) => Math.max(m, p.priority), 0) || 0) + 10,
      createdAt: today(),
      updatedAt: today()
    }
    policies.value.push(policy)
    persist()
    return policy
  }

  const update = (
    id: string,
    partial: Partial<Pick<PolicySet, 'name' | 'description' | 'metricKeys' | 'orgScope' | 'rules' | 'priority' | 'levelColors'>>
  ) => {
    const policy = byId(id)
    if (!policy) return
    Object.assign(policy, partial)
    if (partial.rules) policy.rules = normalizeRules(partial.rules)
    touch(policy)
  }

  const remove = (id: string) => {
    const policy = byId(id)
    if (!policy) return
    if (policy.status === 'enabled') throw new Error('POL_REMOVE_ENABLED')
    policies.value = policies.value.filter(p => p.id !== id)
    persist()
  }

  const duplicate = (id: string): PolicySet | null => {
    const src = byId(id)
    if (!src) return null
    const copy: PolicySet = JSON.parse(JSON.stringify(src))
    copy.id = uid('ps')
    copy.name = `${src.name} - 副本`
    copy.status = 'draft'
    copy.createdAt = today()
    copy.updatedAt = today()
    policies.value.push(copy)
    persist()
    return copy
  }

  // ---------- 生命周期 ----------

  const matchedOrgIds = (scope: DimensionScope): string[] =>
    ORG_LIST.filter(o => matchDimension(scope, o.id)).map(o => o.id)

  const validate = (id: string): { ok: boolean; reasons: string[] } => {
    const policy = byId(id)
    if (!policy) return { ok: false, reasons: ['策略不存在'] }
    const reasons: string[] = []
    if (!policy.name.trim()) reasons.push('策略名称必填')
    if (matchedOrgIds(policy.orgScope).length === 0) reasons.push('机构范围未命中任何机构')
    reasons.push(...validateRules(policy))
    return { ok: reasons.length === 0, reasons }
  }

  const setStatus = (id: string, status: 'draft' | 'enabled' | 'disabled') => {
    const policy = byId(id)
    if (!policy) return
    if (status === 'enabled') {
      const check = validate(id)
      if (!check.ok) throw Object.assign(new Error('POL_ENABLE_CHECK_FAIL'), { reasons: check.reasons })
    }
    policy.status = status
    touch(policy)
  }

  // ---------- 模板 ----------

  const presets = POLICY_PRESETS

  const createFromPreset = (presetId: string): PolicySet => {
    const preset = findPreset(presetId)
    if (!preset) throw new Error('POL_PRESET_NOT_FOUND')
    const metricKeys = registryStore.definitions
      .filter(d => d.status === 'online' && preset.metricFilter(d))
      .map(d => d.metricKey)
    if (metricKeys.length === 0) throw new Error('POL_PRESET_NO_METRIC')

    const policy = create({ name: preset.name, description: preset.description })
    policy.metricKeys = metricKeys
    policy.priority = preset.priority
    policy.presetId = preset.id
    policy.rules = normalizeRules(
      preset.rules.map((r, i) => ({ ...r, id: uid('pr'), sortOrder: i + 1 }))
    )
    touch(policy)
    return policy
  }

  // ---------- 判定 ----------

  /**
   * 某指标在某机构的一次判定：返回按严重度排序的全部命中（首个用于着色）。
   * 只考虑 enabled + 指标在范围内 + 机构在范围内 的策略。
   */
  const hitsFor = (metricKey: string, orgId: string, result: MetricQueryResult): PolicyHit[] => {
    const applicable = policies.value.filter(
      p =>
        p.status === 'enabled' &&
        p.metricKeys.includes(metricKey) &&
        matchDimension(p.orgScope, orgId)
    )
    if (applicable.length === 0) return []
    const def = registryStore.findByKey(metricKey)
    return evaluatePolicies(applicable, result, {
      orgId,
      def,
      valueType: def?.valueType,
      valueDecimals: def?.valueDecimals,
      trendType: def?.trendType
    })
  }

  const describeScope = (scope: DimensionScope): string => {
    const parts: string[] = []
    if (scope.orgTypes.length > 0) parts.push(scope.orgTypes.map(t => ORG_TYPE_LABELS[t]).join('/'))
    if (scope.regionIds.length > 0) parts.push(scope.regionIds.join('、'))
    if (scope.orgIds.length > 0) parts.push(`指定 ${scope.orgIds.length} 家机构`)
    return parts.length > 0 ? parts.join(' × ') : '全部机构'
  }

  return {
    policies,
    enabledPolicies,
    presets,
    byId,
    create,
    createFromPreset,
    update,
    remove,
    duplicate,
    validate,
    setStatus,
    matchedOrgIds,
    hitsFor,
    describeScope,
    persist
  }
})
