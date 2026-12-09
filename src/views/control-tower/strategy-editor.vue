<template>
  <div class="strategy-editor-container">
    <div class="page-header">
      <div class="header-left">
        <el-button :icon="ArrowLeft" link @click="goList">返回列表</el-button>
        <el-input
          v-model="draft.name"
          class="name-input"
          placeholder="策略名称"
          maxlength="30"
          show-word-limit
        />
        <el-tag size="small" :type="statusTagType">{{ statusText }}</el-tag>
      </div>
      <div class="header-right">
        <el-button @click="handleSaveDraft">保存草稿</el-button>
        <el-button type="primary" @click="handleSaveAndEnable">保存并启用</el-button>
      </div>
    </div>

    <el-steps :active="activeStep" align-center class="editor-steps" finish-status="success">
      <el-step title="选监控对象" description="指标集合 × 机构范围" />
      <el-step title="编排规则" description="口径 / 比较符 / 阈值 / 等级" />
      <el-step title="预览命中" description="用当日数据验证效果" />
    </el-steps>

    <!-- 第①步：监控对象 -->
    <el-card v-show="activeStep === 0" class="step-card" shadow="never">
      <div class="section-title">监控指标（仅可引用指标平台已注册指标）</div>
      <div class="metric-filter">
        <el-radio-group v-model="filterCategory" size="small">
          <el-radio-button value="all">全部 ({{ registryStore.definitions.length }})</el-radio-button>
          <el-radio-button value="business">业务数据</el-radio-button>
          <el-radio-button value="basic">基础数据</el-radio-button>
        </el-radio-group>
        <el-select v-model="filterSubCategory" size="small" clearable placeholder="按子分类筛选" class="sub-select">
          <el-option v-for="(label, key) in subCategoryLabels" :key="key" :label="label" :value="key" />
        </el-select>
        <el-input v-model="filterKeyword" size="small" clearable placeholder="搜索指标键或名称" class="kw-input" />
        <span class="selected-summary">
          已选 <b>{{ draft.metricKeys.length }}</b> 项
        </span>
      </div>

      <el-table
        ref="metricTableRef"
        :data="filteredDefinitions"
        row-key="metricKey"
        stripe
        max-height="340"
        @selection-change="onSelectionChange"
      >
        <el-table-column type="selection" width="46" reserve-selection />
        <el-table-column label="指标键" min-width="210">
          <template #default="{ row }">
            <el-tag size="small" type="info" effect="plain" class="key-tag">{{ row.metricKey }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="指标名称" min-width="140" prop="displayName" />
        <el-table-column label="分类" width="140">
          <template #default="{ row }">{{ subCategoryLabels[row.subCategory] ?? row.subCategory }}</template>
        </el-table-column>
        <el-table-column label="单位" width="80" prop="unit" />
        <el-table-column label="趋势方向" width="100" align="center">
          <template #default="{ row }">{{ row.trendType === 'negative' ? '逆向' : '正向' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="80" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 'online' ? 'success' : 'info'" effect="plain">
              {{ row.status === 'online' ? '在线' : '下线' }}
            </el-tag>
          </template>
        </el-table-column>
      </el-table>

      <div class="section-title scope-title">机构范围（不选 = 不限）</div>
      <div class="scope-grid">
        <div class="scope-block">
          <div class="block-title">机构类型</div>
          <el-checkbox-group v-model="draft.orgScope.orgTypes">
            <el-checkbox value="headquarter">总部</el-checkbox>
            <el-checkbox value="hub">分拨中心</el-checkbox>
            <el-checkbox value="station">集配站</el-checkbox>
          </el-checkbox-group>
        </div>
        <div class="scope-block">
          <div class="block-title">大区</div>
          <el-checkbox-group v-model="draft.orgScope.regionIds">
            <el-checkbox v-for="region in REGION_LIST" :key="region.id" :value="region.id">
              {{ region.name }}
            </el-checkbox>
          </el-checkbox-group>
        </div>
        <div class="scope-block">
          <div class="block-title">指定机构白名单</div>
          <el-select
            v-model="draft.orgScope.orgIds"
            multiple
            collapse-tags
            collapse-tags-tooltip
            clearable
            placeholder="不选 = 以上范围全部命中"
            class="org-select"
          >
            <el-option v-for="org in scopeCandidateOrgs" :key="org.id" :label="org.name" :value="org.id" />
          </el-select>
        </div>
      </div>

      <div class="scope-preview">
        <div class="preview-title">命中预览：{{ matchedOrgs.length }} 家机构 × {{ draft.metricKeys.length }} 项指标</div>
        <div class="preview-orgs">
          <el-tag
            v-for="org in matchedOrgs"
            :key="org.id"
            size="small"
            :type="org.type === 'headquarter' ? 'danger' : org.type === 'hub' ? 'primary' : 'info'"
            effect="plain"
          >
            {{ org.name }}
          </el-tag>
          <el-tag v-if="matchedOrgs.length === 0" size="small" type="danger" effect="dark">
            未命中任何机构，无法启用
          </el-tag>
        </div>
      </div>

      <div class="step-actions">
        <el-button type="primary" @click="activeStep = 1">下一步：编排规则</el-button>
      </div>
    </el-card>

    <!-- 第②步：规则 -->
    <el-card v-show="activeStep === 1" class="step-card" shadow="never">
      <div class="rules-toolbar">
        <div class="toolbar-left">
          <el-button size="small" type="primary" plain :icon="Plus" @click="addRule">添加规则</el-button>
          <span class="hint">同指标多命中时取最严重等级；同级按排序取先</span>
        </div>
        <div class="toolbar-right">
          <span class="hint">等级色（可选覆盖）</span>
          <span class="color-item">
            <i class="color-dot" :style="{ background: draft.levelColors.warn || LEVEL_META.warn.color }"></i>
            关注
            <el-color-picker v-model="draft.levelColors.warn" size="small" />
          </span>
          <span class="color-item">
            <i class="color-dot" :style="{ background: draft.levelColors.danger || LEVEL_META.danger.color }"></i>
            预警
            <el-color-picker v-model="draft.levelColors.danger" size="small" />
          </span>
          <el-button link size="small" @click="resetLevelColors">恢复默认</el-button>
        </div>
      </div>

      <el-table :data="sortedRules" row-key="id" stripe empty-text="还没有规则，点击「添加规则」开始">
        <el-table-column label="启用" width="60" align="center">
          <template #default="{ row }">
            <el-switch v-model="row.isActive" size="small" />
          </template>
        </el-table-column>
        <el-table-column label="指标" width="170">
          <template #default="{ row }">
            <el-select v-model="row.metricKey" size="small" placeholder="全部所选" clearable>
              <el-option v-for="key in draft.metricKeys" :key="key" :label="metricName(key)" :value="key" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="判定口径" width="175">
          <template #default="{ row }">
            <el-select v-model="row.field" size="small" @change="onFieldChange(row)">
              <el-option v-for="opt in fieldOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="比较符" width="115">
          <template #default="{ row }">
            <el-select
              v-model="row.op"
              size="small"
              :disabled="row.field === 'isNull'"
              @change="onOpChange(row)"
            >
              <el-option v-for="opt in operatorOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="阈值" width="210">
          <template #default="{ row }">
            <div v-if="row.field === 'isNull'" class="threshold-none">—</div>
            <div v-else class="threshold-group">
              <el-input-number
                v-model="row.thresholds[0]"
                size="small"
                :controls="false"
                :precision="2"
                class="threshold-input"
              />
              <template v-if="needTwo(row)">
                <span class="tilde">~</span>
                <el-input-number
                  v-model="row.thresholds[1]"
                  size="small"
                  :controls="false"
                  :precision="2"
                  class="threshold-input"
                />
              </template>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="等级" width="130">
          <template #default="{ row }">
            <el-select v-model="row.level" size="small">
              <el-option v-for="level in POLICY_LEVELS" :key="level" :label="LEVEL_META[level].label" :value="level">
                <span class="level-option">
                  <i class="color-dot" :style="{ background: levelColorOf(level) }"></i>
                  {{ LEVEL_META[level].label }}
                </span>
              </el-option>
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="标签文案（可空）" min-width="170">
          <template #default="{ row }">
            <el-input v-model="row.label" size="small" placeholder="如：低于目标 {rate}" />
          </template>
        </el-table-column>
        <el-table-column label="计入预警条" width="100" align="center">
          <template #default="{ row }">
            <el-switch v-model="row.countInSummary" size="small" />
          </template>
        </el-table-column>
        <el-table-column label="排序" width="82" align="center">
          <template #default="{ $index }">
            <el-button link size="small" :icon="Top" :disabled="$index === 0" @click="moveRule($index, -1)" />
            <el-button
              link
              size="small"
              :icon="Bottom"
              :disabled="$index === sortedRules.length - 1"
              @click="moveRule($index, 1)"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="64" align="center">
          <template #default="{ row }">
            <el-button link type="danger" size="small" @click="removeRule(row.id)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="expr-list">
        <div v-for="rule in sortedRules" :key="`expr-${rule.id}`" class="expr-line">
          {{ ruleExpression(rule, metricName(rule.metricKey), unitOf(rule.metricKey)) }}
        </div>
      </div>

      <p class="placeholder-help">
        标签占位符：{value} {target} {rate} {actual} {threshold} {unit}；留空则显示等级名（如「预警」）。
      </p>

      <div v-if="localValidation.reasons.length > 0" class="validation-box">
        <div v-for="reason in localValidation.reasons" :key="reason" class="reason-line">· {{ reason }}</div>
      </div>

      <div class="step-actions">
        <el-button @click="activeStep = 0">上一步</el-button>
        <span class="spacer" />
        <el-button :disabled="!localValidation.ok" @click="handleSaveDraft">保存草稿</el-button>
        <el-button type="primary" :disabled="!localValidation.ok" @click="handleSaveAndEnable">
          保存并启用
        </el-button>
        <el-button @click="activeStep = 2">下一步：预览</el-button>
      </div>
    </el-card>

    <!-- 第③步：预览 -->
    <el-card v-show="activeStep === 2" class="step-card" shadow="never">
      <div class="preview-toolbar">
        <div class="preview-controls">
          <span class="control-label">机构</span>
          <el-select v-model="previewOrgId" size="small" class="org-picker">
            <el-option v-for="org in ORG_LIST" :key="org.id" :label="org.name" :value="org.id" />
          </el-select>
          <span class="control-label">归档日期</span>
          <el-date-picker
            v-model="previewDate"
            type="date"
            size="small"
            value-format="YYYY-MM-DD"
            :clearable="false"
            class="date-picker"
          />
          <el-button size="small" type="primary" :loading="previewLoading" @click="runPreview">运行预览</el-button>
        </div>
        <div class="preview-summary">
          本次将影响 <b>{{ previewHitCount }}</b> / {{ previewRows.length }} 张卡片
          <el-tag v-if="previewSevereCount > 0" size="small" type="danger" effect="dark" class="severe-tag">
            {{ previewSevereCount }} 项预警及以上
          </el-tag>
        </div>
      </div>

      <el-alert type="info" :closable="false" class="preview-note">
        <template #title>
          预览按草稿规则实时计算，未保存也可见效果；趋势类口径（连续未达标、偏离7日均值）依赖近30天序列。
        </template>
      </el-alert>

      <el-table :data="previewRows" row-key="metricKey" stripe max-height="460">
        <el-table-column label="指标" min-width="180">
          <template #default="{ row }">{{ row.name }}</template>
        </el-table-column>
        <el-table-column label="完成值" width="110" align="right">
          <template #default="{ row }">{{ fmtNum(row.value, row.decimals) }}</template>
        </el-table-column>
        <el-table-column label="目标值" width="110" align="right">
          <template #default="{ row }">{{ fmtNum(row.target, row.decimals) }}</template>
        </el-table-column>
        <el-table-column label="完成率" width="100" align="right">
          <template #default="{ row }">{{ row.rate == null ? '-' : `${row.rate.toFixed(1)}%` }}</template>
        </el-table-column>
        <el-table-column label="命中规则" min-width="190">
          <template #default="{ row }">
            <span v-if="row.hit">{{ row.hit.policySetName }} · {{ row.hit.ruleName }}</span>
            <span v-else class="no-hit">未命中</span>
          </template>
        </el-table-column>
        <el-table-column label="等级" width="100" align="center">
          <template #default="{ row }">
            <span v-if="row.hit" class="level-pill" :style="{ color: row.hit.color }">
              <i class="color-dot" :style="{ background: row.hit.color }"></i>
              {{ LEVEL_META[row.hit.level].label }}
            </span>
            <span v-else class="no-hit">—</span>
          </template>
        </el-table-column>
        <el-table-column label="标签" min-width="180">
          <template #default="{ row }">
            <span v-if="row.hit?.label" :style="{ color: row.hit.color }">{{ row.hit.label }}</span>
            <span v-else class="no-hit">—</span>
          </template>
        </el-table-column>
      </el-table>

      <div class="step-actions">
        <el-button @click="activeStep = 1">上一步</el-button>
        <span class="spacer" />
        <el-button :disabled="!localValidation.ok" @click="handleSaveDraft">保存草稿</el-button>
        <el-button type="primary" :disabled="!localValidation.ok" @click="handleSaveAndEnable">
          保存并启用
        </el-button>
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElNotification } from 'element-plus'
import { ArrowLeft, Bottom, Plus, Top } from '@element-plus/icons-vue'
import { usePolicyStore } from '@/policy-engine/store'
import { evaluatePolicy, ruleExpression, validateRules } from '@/policy-engine/evaluate'
import {
  FIELD_META,
  LEVEL_META,
  OPERATOR_META,
  POLICY_LEVELS,
  levelColor,
  type FieldKind,
  type Operator,
  type PolicyHit,
  type PolicyLevel,
  type PolicyRule
} from '@/policy-engine/types'
import { useMetricRegistryStore } from '@/metrics-platform/registry'
import { useMetricQueryStore } from '@/metrics-platform/query-service'
import { ORG_LIST, REGION_LIST, matchDimension } from '@/metrics-platform/dimensions'
import type { DimensionScope, MainCategory, MetricDefinition } from '@/metrics-platform/types'

const route = useRoute()
const router = useRouter()
const policyStore = usePolicyStore()
const registryStore = useMetricRegistryStore()
const queryStore = useMetricQueryStore()

const policyId = computed(() => String(route.params.id || ''))
const policy = computed(() => policyStore.byId(policyId.value))

const subCategoryLabels: Record<string, string> = {
  operation_volume: '操作量',
  operation_quality: '操作质量',
  transport_quality: '运输质量',
  site_info: '场地信息',
  material_info: '物资信息',
  service_outlet: '服务网点'
}

const fieldOptions = (Object.keys(FIELD_META) as FieldKind[]).map(value => ({
  value,
  label: FIELD_META[value].label
}))
const operatorOptions = (Object.keys(OPERATOR_META) as Operator[]).map(value => ({
  value,
  label: OPERATOR_META[value].label
}))

// ---------- 本地草稿 ----------
const draft = reactive({
  name: '',
  description: '',
  metricKeys: [] as string[],
  orgScope: { orgTypes: [], regionIds: [], orgIds: [] } as DimensionScope,
  rules: [] as PolicyRule[],
  priority: 10,
  levelColors: {} as Partial<Record<PolicyLevel, string>>
})
const activeStep = ref(0)

const statusText = computed(() =>
  policy.value?.status === 'enabled' ? '启用中' : policy.value?.status === 'draft' ? '草稿' : '已停用'
)
const statusTagType = computed(() =>
  policy.value?.status === 'enabled' ? 'success' : policy.value?.status === 'draft' ? 'info' : 'warning'
)

const loadPolicyIntoDraft = () => {
  const p = policy.value
  if (!p) return
  draft.name = p.name
  draft.description = p.description ?? ''
  draft.metricKeys = [...p.metricKeys]
  draft.orgScope = JSON.parse(JSON.stringify(p.orgScope))
  draft.rules = JSON.parse(JSON.stringify(p.rules)).sort(
    (a: PolicyRule, b: PolicyRule) => a.sortOrder - b.sortOrder
  )
  draft.priority = p.priority
  draft.levelColors = { ...(p.levelColors ?? {}) }
}

watch(policyId, () => {
  loadPolicyIntoDraft()
  nextTick(syncTableSelection)
})

onMounted(() => {
  if (!policy.value) {
    ElMessage.error('策略不存在')
    router.replace('/control-tower/strategy')
    return
  }
  loadPolicyIntoDraft()
  nextTick(syncTableSelection)
})

const goList = () => router.push('/control-tower/strategy')

// ---------- 第①步：指标与机构 ----------
const filterCategory = ref<'all' | MainCategory>('all')
const filterSubCategory = ref('')
const filterKeyword = ref('')
const metricTableRef = ref<any>(null)
let syncingSelection = false

const filteredDefinitions = computed(() =>
  registryStore.definitions.filter(d => {
    if (filterCategory.value !== 'all' && d.category !== filterCategory.value) return false
    if (filterSubCategory.value && d.subCategory !== filterSubCategory.value) return false
    if (filterKeyword.value.trim()) {
      const kw = filterKeyword.value.trim().toLowerCase()
      if (!d.metricKey.toLowerCase().includes(kw) && !d.displayName.toLowerCase().includes(kw)) return false
    }
    return true
  })
)

const onSelectionChange = (rows: MetricDefinition[]) => {
  if (syncingSelection) return
  const selected = new Set(rows.map(r => r.metricKey))
  draft.metricKeys = draft.metricKeys.filter(k => selected.has(k))
  for (const r of rows) {
    if (!draft.metricKeys.includes(r.metricKey)) draft.metricKeys.push(r.metricKey)
  }
  // 规则指向的指标被取消勾选 → 回落为「全部所选」
  for (const rule of draft.rules) {
    if (rule.metricKey && !draft.metricKeys.includes(rule.metricKey)) rule.metricKey = undefined
  }
}

const syncTableSelection = () => {
  syncingSelection = true
  nextTick(() => {
    const table = metricTableRef.value
    if (!table) {
      syncingSelection = false
      return
    }
    table.clearSelection()
    const chosen = new Set(draft.metricKeys)
    for (const row of registryStore.definitions) {
      if (chosen.has(row.metricKey)) table.toggleRowSelection(row, true)
    }
    syncingSelection = false
  })
}

const matchedOrgs = computed(() => ORG_LIST.filter(o => matchDimension(draft.orgScope, o.id)))

const scopeCandidateOrgs = computed(() =>
  ORG_LIST.filter(o => {
    if (draft.orgScope.orgTypes.length > 0 && !draft.orgScope.orgTypes.includes(o.type)) return false
    if (draft.orgScope.regionIds.length > 0 && !draft.orgScope.regionIds.includes(o.region)) return false
    return true
  })
)

watch(
  () => [draft.orgScope.orgTypes, draft.orgScope.regionIds],
  () => {
    const candidates = new Set(scopeCandidateOrgs.value.map(o => o.id))
    draft.orgScope.orgIds = draft.orgScope.orgIds.filter(id => candidates.has(id))
  }
)

// ---------- 第②步：规则 ----------
const sortedRules = computed(() => [...draft.rules].sort((a, b) => a.sortOrder - b.sortOrder))

const metricName = (key?: string) =>
  key ? registryStore.findByKey(key)?.displayName ?? key : '全部所选指标'

const unitOf = (key?: string) => (key ? registryStore.findByKey(key)?.unit ?? '' : '')

const needTwo = (rule: PolicyRule) => rule.op === 'between' || rule.op === 'outside'

const levelColorOf = (level: PolicyLevel) => levelColor(level, draft.levelColors)

const defaultsForField = (field: FieldKind): { op: Operator; thresholds: number[] } => {
  switch (field) {
    case 'rate':
      return { op: 'lt', thresholds: [90] }
    case 'streakUnmet':
      return { op: 'gte', thresholds: [3] }
    case 'dev7Abs':
      return { op: 'gte', thresholds: [30] }
    case 'gap':
      return { op: 'lt', thresholds: [0] }
    case 'chgPct':
      return { op: 'lte', thresholds: [-5] }
    case 'wowPct':
      return { op: 'lte', thresholds: [-2] }
    case 'isNull':
      return { op: 'eq', thresholds: [] }
    default:
      return { op: 'gt', thresholds: [0] }
  }
}

const addRule = () => {
  const maxOrder = draft.rules.reduce((m, r) => Math.max(m, r.sortOrder), 0)
  draft.rules.push({
    id: `pr-${Date.now().toString(36)}-${draft.rules.length}`,
    name: `规则 ${draft.rules.length + 1}`,
    field: 'rate',
    op: 'lt',
    thresholds: [90],
    level: 'danger',
    label: '',
    applyColor: true,
    countInSummary: true,
    isActive: true,
    sortOrder: maxOrder + 1
  })
}

const removeRule = (id: string) => {
  draft.rules = draft.rules.filter(r => r.id !== id)
  normalizeOrder()
}

const normalizeOrder = () => {
  sortedRules.value.forEach((r, i) => {
    r.sortOrder = i + 1
  })
}

const moveRule = (index: number, delta: number) => {
  const list = sortedRules.value
  const target = index + delta
  if (target < 0 || target >= list.length) return
  const a = list[index]
  const b = list[target]
  const tmp = a.sortOrder
  a.sortOrder = b.sortOrder
  b.sortOrder = tmp
  normalizeOrder()
}

const onFieldChange = (rule: PolicyRule) => {
  const def = defaultsForField(rule.field)
  rule.op = def.op
  rule.thresholds = def.thresholds
  if (rule.field !== 'isNull' && rule.level === 'muted') rule.level = 'warn'
}

const onOpChange = (rule: PolicyRule) => {
  if (needTwo(rule)) {
    if (rule.thresholds.length < 2) {
      const first = rule.thresholds[0] ?? 0
      rule.thresholds = [first, first + 10]
    }
  } else {
    rule.thresholds = [rule.thresholds[0] ?? 0]
  }
}

const resetLevelColors = () => {
  draft.levelColors = {}
}

// ---------- 校验 ----------
const localValidation = computed(() => {
  const reasons: string[] = []
  if (!draft.name.trim()) reasons.push('策略名称必填')
  if (matchedOrgs.value.length === 0) reasons.push('机构范围未命中任何机构')
  reasons.push(...validateRules({ metricKeys: draft.metricKeys, rules: draft.rules }))
  return { ok: reasons.length === 0, reasons }
})

// ---------- 预览 ----------
const todayYd = new Date(Date.now() - 24 * 3600 * 1000)
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const previewOrgId = ref(ORG_LIST[0]?.id ?? 'hq')
const previewDate = ref(ymd(todayYd))
const previewLoading = ref(false)
const previewRows = ref<
  Array<{
    metricKey: string
    name: string
    unit: string
    decimals: 1 | 2
    value: number | null
    target: number | null
    rate: number | null
    hit: PolicyHit | null
  }>
>([])

const previewHitCount = computed(() => previewRows.value.filter(r => r.hit).length)
const previewSevereCount = computed(
  () => previewRows.value.filter(r => r.hit && LEVEL_META[r.hit.level].severity >= 4).length
)

const fmtNum = (val: number | null, decimals: 1 | 2) =>
  val == null ? '-' : Number(val.toFixed(decimals)).toLocaleString('zh-CN')

const toPreviewPolicy = () => ({
  id: policyId.value,
  name: draft.name.trim() || '策略预览',
  description: draft.description,
  status: 'enabled' as const,
  metricKeys: [...draft.metricKeys],
  orgScope: JSON.parse(JSON.stringify(draft.orgScope)),
  rules: JSON.parse(JSON.stringify(draft.rules)),
  priority: draft.priority,
  levelColors: { ...draft.levelColors },
  presetId: policy.value?.presetId,
  createdAt: policy.value?.createdAt ?? '',
  updatedAt: policy.value?.updatedAt ?? ''
})

const runPreview = async () => {
  if (draft.metricKeys.length === 0) {
    ElMessage.warning('请先选择监控指标')
    return
  }
  previewLoading.value = true
  try {
    await queryStore.ensureQuery([...draft.metricKeys], previewOrgId.value, previewDate.value)
    const previewPolicy = toPreviewPolicy()
    previewRows.value = draft.metricKeys.map(key => {
      const def = registryStore.findByKey(key)
      const result = queryStore.getResult(key)
      const decimals = (def?.valueDecimals === 2 ? 2 : 1) as 1 | 2
      if (!result) {
        return {
          metricKey: key,
          name: def?.displayName ?? key,
          unit: def?.unit ?? '',
          decimals,
          value: null,
          target: null,
          rate: null,
          hit: null
        }
      }
      const hit = evaluatePolicy(previewPolicy, result, {
        orgId: previewOrgId.value,
        def,
        valueType: def?.valueType,
        valueDecimals: decimals,
        trendType: def?.trendType
      })
      const value = typeof result.value === 'number' ? result.value : null
      const target = typeof result.targetValue === 'number' ? result.targetValue : null
      return {
        metricKey: key,
        name: def?.displayName ?? key,
        unit: def?.unit ?? '',
        decimals,
        value,
        target,
        rate: value != null && target ? (value / target) * 100 : null,
        hit
      }
    })
  } finally {
    previewLoading.value = false
  }
}

watch(activeStep, step => {
  if (step === 2) runPreview()
})

// ---------- 保存 ----------
const flushDraftToStore = () => {
  policyStore.update(policyId.value, {
    name: draft.name.trim(),
    description: draft.description.trim() || undefined,
    metricKeys: [...draft.metricKeys],
    orgScope: JSON.parse(JSON.stringify(draft.orgScope)),
    rules: JSON.parse(JSON.stringify(draft.rules)),
    priority: draft.priority,
    levelColors: { ...draft.levelColors }
  })
}

const showReasons = (reasons: string[]) => {
  ElNotification({
    title: '启用校验未通过',
    message: reasons.map((r, i) => `${i + 1}. ${r}`).join('<br/>'),
    dangerouslyUseHTMLString: true,
    type: 'warning'
  })
}

const handleSaveDraft = () => {
  if (policy.value?.status === 'enabled' && !localValidation.value.ok) {
    showReasons(['启用中的策略必须保持有效，请先修正以下问题', ...localValidation.value.reasons])
    return
  }
  flushDraftToStore()
  ElMessage.success('草稿已保存')
}

const handleSaveAndEnable = () => {
  if (!localValidation.value.ok) {
    showReasons(localValidation.value.reasons)
    return
  }
  flushDraftToStore()
  try {
    policyStore.setStatus(policyId.value, 'enabled')
    ElMessage.success(`「${draft.name.trim()}」已启用，看板即时生效`)
    router.push('/control-tower/strategy')
  } catch (e: any) {
    showReasons(e?.reasons ?? ['启用失败'])
  }
}
</script>

<style scoped lang="scss">
.strategy-editor-container {
  padding: 20px 24px;
  background-color: #f0f2f5;
  min-height: calc(100vh - 84px);

  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #fff;
    padding: 14px 20px;
    border-radius: 8px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
    margin-bottom: 16px;

    .header-left {
      display: flex;
      align-items: center;
      gap: 12px;

      .name-input {
        width: 260px;

        :deep(.el-input__inner) {
          font-weight: 600;
        }
      }
    }

    .header-right {
      display: flex;
      gap: 12px;
    }
  }

  .editor-steps {
    background: #fff;
    border-radius: 8px;
    padding: 18px 10px;
    margin-bottom: 16px;
  }

  .step-card {
    border-radius: 8px;

    .section-title {
      font-size: 13px;
      font-weight: 600;
      color: #475569;
      margin-bottom: 12px;

      &.scope-title {
        margin-top: 22px;
      }
    }

    .metric-filter {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 12px;

      .sub-select {
        width: 150px;
      }

      .kw-input {
        width: 200px;
      }

      .selected-summary {
        font-size: 12px;
        color: #64748b;
        margin-left: auto;
      }
    }

    .key-tag {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }

    .scope-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 20px;

      .scope-block {
        .block-title {
          font-size: 13px;
          font-weight: 600;
          color: #475569;
          margin-bottom: 10px;
        }

        .org-select {
          width: 100%;
        }
      }
    }

    .scope-preview {
      margin-top: 18px;
      padding: 12px 14px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;

      .preview-title {
        font-size: 13px;
        font-weight: 600;
        color: #334155;
        margin-bottom: 10px;
      }

      .preview-orgs {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
    }

    .rules-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 12px;

      .toolbar-left,
      .toolbar-right {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
      }

      .hint {
        font-size: 12px;
        color: #94a3b8;
      }

      .color-item {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: #475569;
      }
    }

    .color-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      margin-right: 6px;
    }

    .level-option {
      display: inline-flex;
      align-items: center;
    }

    .threshold-group {
      display: flex;
      align-items: center;
      gap: 6px;

      .threshold-input {
        width: 86px;
      }

      .tilde {
        color: #94a3b8;
      }
    }

    .threshold-none {
      color: #94a3b8;
    }

    .expr-list {
      margin-top: 14px;
      padding: 10px 14px;
      background: #f8fafc;
      border-left: 3px solid #0e8f8f;
      border-radius: 4px;

      .expr-line {
        font-size: 12px;
        color: #475569;
        line-height: 22px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
    }

    .placeholder-help {
      margin: 10px 0 0;
      font-size: 12px;
      color: #94a3b8;
    }

    .validation-box {
      margin-top: 14px;
      padding: 10px 14px;
      background: #fff7ed;
      border: 1px solid #fed7aa;
      border-radius: 6px;

      .reason-line {
        font-size: 12px;
        color: #9a3412;
        line-height: 20px;
      }
    }

    .step-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 20px;

      .spacer {
        flex: 1;
      }
    }

    .preview-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 14px;

      .preview-controls {
        display: flex;
        align-items: center;
        gap: 10px;

        .control-label {
          font-size: 13px;
          color: #475569;
        }

        .org-picker {
          width: 180px;
        }

        .date-picker {
          width: 150px;
        }
      }

      .preview-summary {
        font-size: 13px;
        color: #475569;

        .severe-tag {
          margin-left: 8px;
        }
      }
    }

    .preview-note {
      margin-bottom: 14px;
    }

    .level-pill {
      display: inline-flex;
      align-items: center;
      font-size: 12px;
      font-weight: 500;
    }

    .no-hit {
      color: #94a3b8;
      font-size: 12px;
    }
  }
}
</style>
