<template>
  <div class="board-editor-container">
    <!-- 顶部：返回 / 名称 / 状态 / 保存 -->
    <div class="page-header">
      <div class="header-left">
        <el-button :icon="ArrowLeft" link @click="goList">返回列表</el-button>
        <el-input
          v-model="draft.name"
          class="name-input"
          placeholder="看板名称"
          maxlength="30"
          show-word-limit
        />
        <el-tag
          size="small"
          :type="board?.status === 'enabled' ? 'success' : board?.status === 'draft' ? 'info' : 'warning'"
        >
          {{ board?.status === 'enabled' ? '启用中' : board?.status === 'draft' ? '草稿' : '已停用' }}
        </el-tag>
      </div>
      <div class="header-right">
        <el-button @click="handleSaveDraft">保存草稿</el-button>
        <el-button type="primary" @click="handleSaveAndEnable">保存并启用</el-button>
      </div>
    </div>

    <el-steps :active="activeStep" align-center class="editor-steps" finish-status="success">
      <el-step title="选维度范围" description="机构类型 / 大区 / 指定机构" />
      <el-step title="从指标平台选指标" description="仅可引用已注册指标" />
      <el-step title="逐项展示配置" description="排序 / 目标值 / 颜色 / 可见性" />
    </el-steps>

    <!-- 第①步：选维度范围 -->
    <el-card v-show="activeStep === 0" class="step-card" shadow="never">
      <div class="scope-grid">
        <div class="scope-block">
          <div class="block-title">机构类型（不选 = 不限）</div>
          <el-checkbox-group v-model="draft.dimensionScope.orgTypes">
            <el-checkbox value="headquarter">总部</el-checkbox>
            <el-checkbox value="hub">分拨中心</el-checkbox>
            <el-checkbox value="station">集配站</el-checkbox>
          </el-checkbox-group>
        </div>
        <div class="scope-block">
          <div class="block-title">大区（不选 = 不限）</div>
          <el-checkbox-group v-model="draft.dimensionScope.regionIds">
            <el-checkbox v-for="region in REGION_LIST" :key="region.id" :value="region.id">
              {{ region.name }}
            </el-checkbox>
          </el-checkbox-group>
        </div>
        <div class="scope-block">
          <div class="block-title">指定机构白名单（不选 = 以上范围全部命中）</div>
          <el-select
            v-model="draft.dimensionScope.orgIds"
            multiple
            collapse-tags
            collapse-tags-tooltip
            clearable
            placeholder="在上述范围内指定机构"
            class="org-select"
          >
            <el-option v-for="org in scopeCandidateOrgs" :key="org.id" :label="org.name" :value="org.id" />
          </el-select>
        </div>
      </div>

      <div class="scope-preview">
        <div class="preview-title">维度命中预览：{{ matchedOrgs.length }} 家机构</div>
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
          <el-tag v-if="matchedOrgs.length === 0" size="small" type="danger" effect="dark">未命中任何机构，无法启用</el-tag>
        </div>
      </div>

      <div class="step-actions">
        <el-button type="primary" @click="activeStep = 1">下一步：选指标</el-button>
      </div>
    </el-card>

    <!-- 第②步：从指标平台选指标 -->
    <el-card v-show="activeStep === 1" class="step-card" shadow="never">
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
          已选 <b>{{ draft.items.length }}</b> 项
          <el-tag v-if="offlineSelectedCount > 0" size="small" type="danger" effect="plain">
            {{ offlineSelectedCount }} 项已下线
          </el-tag>
        </span>
        <el-button size="small" type="primary" plain :icon="Plus" @click="openRegister">注册新指标</el-button>
        <el-button size="small" :icon="Download" title="导出全部指标定义为 JSON" @click="handleExport">导出</el-button>
        <el-button size="small" :icon="Upload" title="从 JSON 批量导入指标定义" @click="triggerImport">导入</el-button>
        <input
          ref="importInputRef"
          type="file"
          accept=".json,application/json"
          style="display: none"
          @change="onImportFile"
        />
      </div>

      <el-table
        ref="metricTableRef"
        :data="filteredDefinitions"
        row-key="metricKey"
        stripe
        max-height="420"
        @selection-change="onSelectionChange"
      >
        <el-table-column type="selection" width="46" reserve-selection />
        <el-table-column label="状态" width="80" align="center">
          <template #default="{ row }">
            <el-switch
              :model-value="row.status === 'online'"
              inline-prompt
              active-text="在线"
              inactive-text="下线"
              @change="(val: any) => registryStore.setStatus(row.metricKey, val ? 'online' : 'offline')"
            />
          </template>
        </el-table-column>
        <el-table-column label="指标键" min-width="200">
          <template #default="{ row }">
            <el-tag size="small" type="info" effect="plain" class="key-tag">{{ row.metricKey }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="指标名称" min-width="140" prop="displayName" />
        <el-table-column label="分类" width="150">
          <template #default="{ row }">
            {{ subCategoryLabels[row.subCategory] ?? row.subCategory }}
          </template>
        </el-table-column>
        <el-table-column label="单位" width="80" prop="unit" />
        <el-table-column label="数值类型" width="90" align="center">
          <template #default="{ row }">{{ valueTypeLabel(row.valueType) }}</template>
        </el-table-column>
        <el-table-column label="来源" min-width="160" prop="sourceSystem" />
        <el-table-column label="操作" width="110" align="center">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEditDef(row)">编辑</el-button>
            <el-button link type="danger" size="small" @click="handleRemoveMetric(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="step-actions">
        <el-button @click="activeStep = 0">上一步</el-button>
        <el-button type="primary" :disabled="draft.items.length === 0" @click="activeStep = 2">
          下一步：逐项配置
        </el-button>
      </div>
    </el-card>

    <!-- 第③步：逐项展示配置 -->
    <el-card v-show="activeStep === 2" class="step-card" shadow="never">
      <el-table ref="itemsTableRef" :data="sortedDraftItems" row-key="metricKey" stripe>
        <el-table-column label="排序" width="80" align="center">
          <template #default="{ row }">
            <el-icon class="drag-handle" title="拖拽调整顺序"><Rank /></el-icon>
          </template>
        </el-table-column>
        <el-table-column label="指标" min-width="150">
          <template #default="{ row }">
            <div class="item-name-cell">
              <span>{{ row.metricKey }}</span>
              <el-tag v-if="!isOnline(row.metricKey)" size="small" type="danger" effect="dark">已下线</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="组件" width="150">
          <template #default="{ row }">
            <el-popover placement="bottom-start" trigger="click" :width="340" :persistent="false" popper-class="widget-picker-popper">
              <template #reference>
                <div class="widget-tile" role="button" tabindex="0" :title="`当前组件：${widgetName(row.widget)}，点击更换`">
                  <WidgetThumb :type="row.widget ?? 'card'" />
                  <span class="widget-tile-name">{{ widgetName(row.widget) }}</span>
                </div>
              </template>
              <div class="widget-picker">
                <div
                  v-for="m in WIDGET_META"
                  :key="m.value"
                  class="wp-item"
                  :class="{ 'is-active': (row.widget ?? 'card') === m.value }"
                  role="button"
                  tabindex="0"
                  @click="pickWidget(row, m.value)"
                  @keydown.enter.prevent="pickWidget(row, m.value)"
                >
                  <WidgetThumb :type="m.value" />
                  <div class="wp-text">
                    <div class="wp-name">{{ m.name }}</div>
                    <div class="wp-desc">{{ m.desc }}</div>
                  </div>
                </div>
              </div>
            </el-popover>
          </template>
        </el-table-column>
        <el-table-column label="显示名" min-width="130">
          <template #default="{ row }">
            <el-input v-model="row.displayName" size="small" placeholder="默认注册名" />
          </template>
        </el-table-column>
        <el-table-column label="单位" width="85">
          <template #default="{ row }">
            <el-input v-model="row.unit" size="small" placeholder="默认" />
          </template>
        </el-table-column>
        <el-table-column label="目标值" width="110">
          <template #default="{ row }">
            <el-input-number v-model="row.targetValue" size="small" :controls="false" placeholder="未设定" style="width: 100%" />
          </template>
        </el-table-column>
        <el-table-column label="兜底颜色（无策略命中时）" width="150" align="center">
          <template #default="{ row }">
            <div class="color-pair">
              <el-color-picker v-model="row.achievedColor" size="small" />
              <el-color-picker v-model="row.unachievedColor" size="small" />
            </div>
          </template>
        </el-table-column>
        <el-table-column label="环比颜色 (升/降)" width="110" align="center">
          <template #default="{ row }">
            <div class="color-pair">
              <el-color-picker v-model="row.dodRiseColor" size="small" />
              <el-color-picker v-model="row.dodFallColor" size="small" />
            </div>
          </template>
        </el-table-column>
        <el-table-column label="策略" width="105" align="center">
          <template #default="{ row }">
            <el-switch
              :model-value="row.policyMode !== 'off'"
              size="small"
              inline-prompt
              active-text="自动"
              inactive-text="关闭"
              @change="(val: any) => (row.policyMode = val ? 'auto' : 'off')"
            />
          </template>
        </el-table-column>
        <el-table-column label="端上可见" width="90" align="center">
          <template #default="{ row }">
            <el-switch v-model="row.isVisible" inline-prompt active-text="开" inactive-text="关" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="60" align="center">
          <template #default="{ row }">
            <el-button link type="danger" size="small" @click="removeItem(row.metricKey)">移除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="localValidation.reasons.length > 0" class="validation-box">
        <div v-for="reason in localValidation.reasons" :key="reason" class="reason-line">· {{ reason }}</div>
      </div>

      <div class="step-actions">
        <el-button @click="activeStep = 1">上一步</el-button>
        <span class="spacer" />
        <el-button :disabled="!localValidation.ok" @click="handleSaveDraft">保存草稿</el-button>
        <el-button type="primary" :disabled="!localValidation.ok" @click="handleSaveAndEnable">保存并启用</el-button>
      </div>
    </el-card>
    <!-- 指标定义 注册/编辑 对话框（指标平台能力：增改） -->
    <el-dialog
      v-model="metricDialog.visible"
      :title="metricDialog.mode === 'register' ? '注册新指标' : `编辑指标定义：${metricDialog.form.metricKey}`"
      width="540px"
      destroy-on-close
    >
      <el-form label-width="100px" size="small">
        <el-form-item label="套用模板">
          <div style="width: 100%">
            <el-select v-model="metricDialog.templateId" clearable placeholder="选择模板快速填充（可选）" style="width: 100%" @change="applyTemplate">
              <el-option-group label="内置模板">
                <el-option
                  v-for="t in templateStore.builtinTemplates"
                  :key="t.id"
                  :label="`${t.name} · ${t.preset.unit}`"
                  :value="t.id"
                />
              </el-option-group>
              <el-option-group v-if="templateStore.customList.length > 0" label="自定义模板">
                <el-option
                  v-for="t in templateStore.customList"
                  :key="t.id"
                  :label="`${t.name} · ${t.preset.unit}`"
                  :value="t.id"
                />
              </el-option-group>
            </el-select>
            <div v-if="currentTemplateDesc" class="tpl-desc">{{ currentTemplateDesc }}</div>
          </div>
        </el-form-item>
        <el-form-item label="指标键" required>
          <el-input
            v-model="metricDialog.form.metricKey"
            :disabled="metricDialog.mode === 'edit'"
            placeholder="全局唯一，如 operation_in"
            maxlength="60"
          />
        </el-form-item>
        <el-form-item label="显示名" required>
          <el-input v-model="metricDialog.form.displayName" placeholder="如 操作量-进港" maxlength="30" />
        </el-form-item>
        <el-form-item label="单位">
          <el-input v-model="metricDialog.form.unit" placeholder="如 万件 / % / 吨" style="width: 160px" />
        </el-form-item>
        <el-form-item label="主分类">
          <el-radio-group v-model="metricDialog.form.category">
            <el-radio value="business">业务数据</el-radio>
            <el-radio value="basic">基础数据</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="子分类">
          <el-select v-model="metricDialog.form.subCategory" style="width: 200px">
            <el-option v-for="(label, key) in subCategoryLabels" :key="key" :label="label" :value="key" />
          </el-select>
        </el-form-item>
        <el-form-item label="数值类型">
          <el-select v-model="metricDialog.form.valueType" style="width: 110px">
            <el-option label="整数" value="int" />
            <el-option label="小数" value="decimal" />
            <el-option label="百分比" value="percent" />
          </el-select>
          <el-select
            v-if="metricDialog.form.valueType !== 'int'"
            v-model="metricDialog.form.valueDecimals"
            style="width: 90px; margin-left: 8px"
          >
            <el-option label="1位" :value="1" />
            <el-option label="2位" :value="2" />
          </el-select>
        </el-form-item>
        <el-form-item label="趋势方向">
          <el-radio-group v-model="metricDialog.form.trendType">
            <el-radio value="positive">正向（增加为好）</el-radio>
            <el-radio value="negative">逆向（减少为好）</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="来源说明">
          <el-input v-model="metricDialog.form.sourceSystem" placeholder="如 T+1 跑批数据" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :icon="Collection" @click="saveAsTemplate">存为模板</el-button>
        <el-button @click="metricDialog.visible = false">取消</el-button>
        <el-button type="primary" @click="submitMetricDialog">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import Sortable from 'sortablejs'
import { ArrowLeft, Rank, Plus, Collection, Download, Upload } from '@element-plus/icons-vue'
import { useDashboardStore, type DashboardItem, type DimensionScope } from '@/store/modules/dashboardConfig'
import { useMetricRegistryStore } from '@/metrics-platform/registry'
import { useMetricTemplateStore } from '@/metrics-platform/metric-templates'
import { ORG_LIST, REGION_LIST, matchDimension } from '@/metrics-platform/dimensions'
import type { MainCategory, SubCategory, ValueType, TrendType, WidgetType } from '@/metrics-platform/types'
import { WIDGET_META, widgetName } from './widget-meta'
import WidgetThumb from './WidgetThumb.vue'

const route = useRoute()
const router = useRouter()
const dashboardStore = useDashboardStore()
const registryStore = useMetricRegistryStore()

const boardId = computed(() => String(route.params.id || ''))
const board = computed(() => dashboardStore.byId(boardId.value))

const subCategoryLabels: Record<string, string> = {
  operation_volume: '操作量',
  operation_quality: '操作质量',
  transport_quality: '运输质量',
  site_info: '场地信息',
  material_info: '物资信息',
  service_outlet: '服务网点'
}
const valueTypeLabel = (v: ValueType) => (v === 'int' ? '整数' : v === 'percent' ? '百分比' : '小数')

// ---------- 本地草稿（保存才落 store，离开未保存即丢弃） ----------
interface DraftItem extends DashboardItem {}
const draft = reactive({
  name: '',
  description: '',
  dimensionScope: { orgTypes: [], regionIds: [], orgIds: [] } as DimensionScope,
  items: [] as DraftItem[]
})
const activeStep = ref(0)

const loadBoardIntoDraft = () => {
  const b = board.value
  if (!b) return
  draft.name = b.name
  draft.description = b.description ?? ''
  draft.dimensionScope = JSON.parse(JSON.stringify(b.dimensionScope))
  draft.items = (JSON.parse(JSON.stringify(b.items)) as DraftItem[]).map(i => ({ ...i, widget: i.widget ?? 'card' }))
}

watch(boardId, () => {
  loadBoardIntoDraft()
  syncTableSelection()
})

onMounted(async () => {
  if (!board.value) {
    ElMessage.error('看板不存在')
    router.replace('/control-tower/config')
    return
  }
  loadBoardIntoDraft()
  await nextTick()
  syncTableSelection()
  initItemsDrag()
})

const goList = () => router.push('/control-tower/config')

// ---------- 第①步：维度 ----------
const matchedOrgs = computed(() =>
  ORG_LIST.filter(o => matchDimension(draft.dimensionScope, o.id))
)

const scopeCandidateOrgs = computed(() =>
  ORG_LIST.filter(o => {
    if (draft.dimensionScope.orgTypes.length > 0 && !draft.dimensionScope.orgTypes.includes(o.type)) return false
    if (draft.dimensionScope.regionIds.length > 0 && !draft.dimensionScope.regionIds.includes(o.region)) return false
    return true
  })
)

// orgIds 白名单必须落在候选范围内：范围收窄时自动剔除越界项
watch(() => [draft.dimensionScope.orgTypes, draft.dimensionScope.regionIds], () => {
  const candidates = new Set(scopeCandidateOrgs.value.map(o => o.id))
  draft.dimensionScope.orgIds = draft.dimensionScope.orgIds.filter(id => candidates.has(id))
})

// ---------- 第②步：选指标 ----------
const filterCategory = ref<'all' | MainCategory>('all')
const filterSubCategory = ref<string>('')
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

const offlineSelectedCount = computed(
  () => draft.items.filter(i => !isOnline(i.metricKey)).length
)

const isOnline = (metricKey: string) => registryStore.findByKey(metricKey)?.status === 'online'

const onSelectionChange = (rows: any[]) => {
  if (syncingSelection) return
  const selectedKeys = new Set(rows.map(r => r.metricKey))
  // 移除取消勾选的
  draft.items = draft.items.filter(i => selectedKeys.has(i.metricKey))
  // 新增勾选的（保留已有条目的覆盖配置）
  const existing = new Set(draft.items.map(i => i.metricKey))
  const maxOrder = draft.items.reduce((m, i) => Math.max(m, i.sortOrder), 0)
  let cursor = maxOrder
  for (const r of rows) {
    if (!existing.has(r.metricKey)) {
      cursor += 1
      draft.items.push({ metricKey: r.metricKey, sortOrder: cursor, isVisible: true, widget: 'card' })
    }
  }
}

/** 进入页面/换看板时，把草稿已有指标同步为表格勾选态 */
const syncTableSelection = () => {
  syncingSelection = true
  nextTick(() => {
    const table = metricTableRef.value
    if (!table) {
      syncingSelection = false
      return
    }
    table.clearSelection()
    const draftKeys = new Set(draft.items.map(i => i.metricKey))
    for (const row of registryStore.definitions) {
      if (draftKeys.has(row.metricKey)) table.toggleRowSelection(row, true)
    }
    syncingSelection = false
  })
}

// ---------- 第③步：逐项配置 ----------
const itemsTableRef = ref<any>(null)
const sortedDraftItems = computed(() => [...draft.items].sort((a, b) => a.sortOrder - b.sortOrder))

const removeItem = (metricKey: string) => {
  draft.items = draft.items.filter(i => i.metricKey !== metricKey)
  nextTick(syncTableSelection)
}

// 组件面板：点选即切换（数据模型不变，仅展示形态）
const pickWidget = (row: DraftItem, value: WidgetType) => {
  row.widget = value
}

const initItemsDrag = () => {
  const tableEl = itemsTableRef.value?.$el
  if (!tableEl) return
  const tbody = tableEl.querySelector('.el-table__body-wrapper tbody')
  if (!tbody) return
  Sortable.create(tbody as HTMLElement, {
    handle: '.drag-handle',
    animation: 150,
    onEnd: (evt: any) => {
      const { oldIndex, newIndex } = evt
      if (oldIndex == null || newIndex == null || oldIndex === newIndex) return
      const ordered = [...sortedDraftItems.value]
      const moved = ordered.splice(oldIndex, 1)[0]
      if (!moved) return
      ordered.splice(newIndex, 0, moved)
      ordered.forEach((item, idx) => {
        const target = draft.items.find(i => i.metricKey === item.metricKey)
        if (target) target.sortOrder = idx + 1
      })
    }
  })
}

// ---------- 指标平台：注册 / 编辑 / 删除指标定义 ----------
interface MetricDialogForm {
  metricKey: string
  displayName: string
  unit: string
  category: MainCategory
  subCategory: SubCategory
  valueType: ValueType
  valueDecimals: 1 | 2
  trendType: TrendType
  sourceSystem: string
}

const metricDialog = reactive({
  visible: false,
  mode: 'register' as 'register' | 'edit',
  templateId: '',
  form: {
    metricKey: '',
    displayName: '',
    unit: '',
    category: 'business' as MainCategory,
    subCategory: 'operation_volume' as SubCategory,
    valueType: 'decimal' as ValueType,
    valueDecimals: 1 as 1 | 2,
    trendType: 'positive' as TrendType,
    sourceSystem: ''
  }
})

const openRegister = () => {
  metricDialog.mode = 'register'
  metricDialog.templateId = ''
  Object.assign(metricDialog.form, {
    metricKey: '',
    displayName: '',
    unit: '',
    category: 'business',
    subCategory: 'operation_volume',
    valueType: 'decimal',
    valueDecimals: 1,
    trendType: 'positive',
    sourceSystem: ''
  })
  metricDialog.visible = true
}

const openEditDef = (row: { metricKey: string }) => {
  const def = registryStore.findByKey(row.metricKey)
  if (!def) return
  metricDialog.mode = 'edit'
  metricDialog.templateId = ''
  Object.assign(metricDialog.form, {
    metricKey: def.metricKey,
    displayName: def.displayName,
    unit: def.unit,
    category: def.category,
    subCategory: def.subCategory,
    valueType: def.valueType,
    valueDecimals: def.valueDecimals,
    trendType: def.trendType,
    sourceSystem: def.sourceSystem
  })
  metricDialog.visible = true
}

// ---------- 注册模板：一键套用 / 存为模板 ----------
const templateStore = useMetricTemplateStore()

const applyTemplate = (id: string) => {
  const tpl = templateStore.findById(id)
  if (!tpl) return
  Object.assign(metricDialog.form, tpl.preset)
  ElMessage.success(`已套用模板「${tpl.name}」，可继续调整`)
}

const currentTemplateDesc = computed(() =>
  templateStore.findById(metricDialog.templateId)?.description ?? ''
)

const saveAsTemplate = async () => {
  const f = metricDialog.form
  try {
    const { value } = await ElMessageBox.prompt(
      '模板将记住：单位、数值类型、小数位、趋势方向、默认分类归属。注册新指标时一键套用。',
      '保存为注册模板',
      {
        inputPlaceholder: '模板名称，如：温控比率类',
        confirmButtonText: '保存模板',
        cancelButtonText: '取消',
        inputValidator: (v: string) => (v && v.trim() ? true : '模板名称必填')
      }
    )
    const tpl = templateStore.saveTemplate({
      name: value,
      description: '来自注册表单的自定义模板',
      preset: {
        unit: f.unit,
        valueType: f.valueType,
        valueDecimals: f.valueDecimals,
        trendType: f.trendType,
        category: f.category,
        subCategory: f.subCategory
      }
    })
    metricDialog.templateId = tpl.id
    ElMessage.success(`模板「${tpl.name}」已保存，后续注册可直接套用`)
  } catch {
    // 用户取消
  }
}

// ---------- 注册表批量导出 / 导入（注册配置化） ----------
const importInputRef = ref<HTMLInputElement | null>(null)

const handleExport = () => {
  const blob = new Blob([JSON.stringify(registryStore.definitions, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `metric-registry-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success(`已导出 ${registryStore.definitions.length} 项指标定义`)
}

const triggerImport = () => {
  importInputRef.value?.click()
}

const onImportFile = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  let rawList: any[]
  try {
    const parsed = JSON.parse(await file.text())
    if (!Array.isArray(parsed)) throw new Error('顶层必须是数组')
    rawList = parsed
  } catch (err) {
    ElMessage.error(`导入失败：JSON 解析错误（${err instanceof Error ? err.message : String(err)}）`)
    return
  }

  // 冲突处理模式：确认=覆盖更新，取消=跳过已存在，关闭=放弃导入
  let mode: 'skip' | 'overwrite' | null = null
  try {
    await ElMessageBox.confirm(
      `文件包含 ${rawList.length} 项指标定义。已存在的指标键如何处理？`,
      '批量导入注册表',
      {
        distinguishCancelAndClose: true,
        confirmButtonText: '覆盖更新',
        cancelButtonText: '跳过已存在',
        closeOnClickModal: false,
        type: 'warning'
      }
    )
    mode = 'overwrite'
  } catch (action) {
    if (action === 'cancel') mode = 'skip'
  }
  if (!mode) return

  const summary = registryStore.importDefinitions(rawList, mode)
  const skipDetail = summary.skipped
    .slice(0, 5)
    .map(s => `${s.metricKey}（${s.reason}）`)
    .join('；')
  ElNotification({
    title: `批量导入完成（${mode === 'overwrite' ? '覆盖更新' : '跳过已存在'}）`,
    type: 'success',
    message: [
      `新增 ${summary.created} 项`,
      `更新 ${summary.updated} 项`,
      `跳过 ${summary.skipped.length} 项`,
      summary.skipped.length > 0 ? `跳过明细：${skipDetail}${summary.skipped.length > 5 ? ' …' : ''}` : ''
    ].filter(Boolean).join('<br/>'),
    dangerouslyUseHTMLString: true,
    duration: 6000
  })
}

const submitMetricDialog = () => {
  const f = metricDialog.form
  if (!f.metricKey.trim() || !f.displayName.trim()) {
    ElMessage.warning('指标键与显示名必填')
    return
  }
  const payload = {
    displayName: f.displayName.trim(),
    unit: f.unit.trim(),
    category: f.category,
    subCategory: f.subCategory,
    valueType: f.valueType,
    valueDecimals: f.valueType === 'int' ? 1 : (Number(f.valueDecimals) === 2 ? 2 : 1) as 1 | 2,
    trendType: f.trendType,
    sourceSystem: f.sourceSystem.trim() || '手工注册'
  }
  if (metricDialog.mode === 'register') {
    try {
      registryStore.register({ ...payload, metricKey: f.metricKey.trim() })
      ElMessage.success(`指标「${f.displayName.trim()}」已注册，可在看板中引用`)
    } catch (e: any) {
      if (e?.message === 'MTR_DUP_KEY') {
        ElMessage.warning(`指标键 ${f.metricKey.trim()} 已存在，请换一个键`)
        return
      }
      throw e
    }
  } else {
    registryStore.update(f.metricKey, payload)
    ElMessage.success(`指标「${payload.displayName}」定义已更新，各看板引用处联动生效`)
  }
  metricDialog.visible = false
}

const handleRemoveMetric = (row: { metricKey: string; displayName?: string }) => {
  ElMessageBox.confirm(
    `确定从指标平台删除「${row.displayName ?? row.metricKey}」吗？引用它的看板条目将标记为已下线（移动端不再展示），注册表操作全局生效。`,
    '删除指标',
    { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' }
  ).then(() => {
    registryStore.remove(row.metricKey)
    ElMessage.success(`指标 ${row.metricKey} 已删除`)
  }).catch(() => {})
}

// ---------- 校验与保存 ----------
const localValidation = computed(() => {
  const reasons: string[] = []
  if (!draft.name.trim()) reasons.push('看板名称必填')
  if (matchedOrgs.value.length === 0) reasons.push('维度范围未命中任何机构')
  const renderable = draft.items.filter(i => i.isVisible && isOnline(i.metricKey))
  if (renderable.length === 0) reasons.push('至少需要 1 个「可见且在线」的指标')
  return { ok: reasons.length === 0, reasons }
})

const flushDraftToStore = () => {
  dashboardStore.updateBoard(boardId.value, {
    name: draft.name.trim(),
    description: draft.description.trim() || undefined,
    dimensionScope: JSON.parse(JSON.stringify(draft.dimensionScope)),
    items: JSON.parse(JSON.stringify(draft.items))
  })
}

const handleSaveDraft = () => {
  flushDraftToStore()
  const b = dashboardStore.byId(boardId.value)
  if (b && b.status === 'enabled') {
    // 启用中看板编辑实时生效，但需保持可渲染
    dashboardStore.enableBoard(boardId.value)
  }
  ElMessage.success('草稿已保存')
}

const handleSaveAndEnable = () => {
  flushDraftToStore()
  try {
    dashboardStore.enableBoard(boardId.value)
    ElMessage.success(`「${draft.name.trim()}」已启用，移动端即时生效`)
    router.push('/control-tower/config')
  } catch (e: any) {
    const reasons: string[] = e?.reasons ?? [e?.message ?? '启用失败']
    ElNotification({
      title: '启用校验未通过',
      message: reasons.map((r, i) => `${i + 1}. ${r}`).join('<br/>'),
      dangerouslyUseHTMLString: true,
      type: 'warning'
    })
  }
}
</script>

<style scoped lang="scss">
.board-editor-container {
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

  .tpl-desc {
    font-size: 11px;
    color: #94a3b8;
    line-height: 16px;
    margin-top: 4px;
  }

  .step-card {
    border-radius: 8px;

    .scope-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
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
      border-radius: 8px;

      .preview-title {
        font-size: 13px;
        font-weight: 600;
        color: #0e8f8f;
        margin-bottom: 8px;
      }
      .preview-orgs {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
    }

    .metric-filter {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 14px;

      .sub-select {
        width: 160px;
      }
      .kw-input {
        width: 220px;
      }
      .selected-summary {
        margin-left: auto;
        font-size: 13px;
        color: #64748b;
      }
    }

    .key-tag {
      font-family: 'Consolas', monospace;
    }

    .item-name-cell {
      display: flex;
      align-items: center;
      gap: 6px;
      font-family: 'Consolas', monospace;
      font-size: 12px;
    }

    // 可视化组件磁贴（点击弹出面板切换）
    .widget-tile {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 5px 10px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      background: #f8fafc;
      cursor: pointer;
      transition: all 0.2s;

      &:hover {
        border-color: #0e8f8f;
        background: #f0fdfa;
      }

      .widget-tile-name {
        font-size: 12px;
        font-weight: 600;
        color: #334155;
        white-space: nowrap;
      }
    }

    .color-pair {
      display: inline-flex;
      gap: 4px;
    }

    .drag-handle {
      cursor: grab;
      color: #94a3b8;
      &:hover { color: #0e8f8f; }
      &:active { cursor: grabbing; }
    }

    .validation-box {
      margin-top: 12px;
      padding: 10px 14px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 8px;

      .reason-line {
        font-size: 12px;
        color: #92400e;
        line-height: 20px;
      }
    }

    .step-actions {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-top: 16px;
      padding-top: 12px;
      border-top: 1px solid #f1f5f9;

      .spacer {
        flex: 1;
      }
    }
  }
}
</style>

<style lang="scss">
/* 组件选择面板（teleport 至 body，经 popper-class 限定作用域） */
.widget-picker-popper {
  .widget-picker {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .wp-item {
    border: 1.5px solid #e2e8f0;
    border-radius: 10px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    cursor: pointer;
    transition: all 0.15s;

    &:hover {
      border-color: #0e8f8f;
      background: #f0fdfa;
    }

    &.is-active {
      border-color: #00bebe;
      background: #e6fffb;
      box-shadow: 0 0 0 1px #00bebe inset;
    }

    .wp-name {
      font-size: 13px;
      font-weight: 700;
      color: #1e293b;
    }

    .wp-desc {
      font-size: 11px;
      color: #94a3b8;
      line-height: 15px;
    }
  }
}
</style>
