/**
 * 看板配置层（中层）：DashboardConfig 的 CRUD / 生命周期 / 维度命中 / 渲染解析
 *
 * 存储：localStorage zto_dashboards_v1
 * 首次加载自动迁移：由存量指标配置生成默认看板「总部运营总览」
 * （source='legacy'：展示配置读穿 metricStore.configs，老配置工具保持可用，R4/验收5）
 *
 * 业务错误码：
 * - BD_ENABLE_CHECK_FAIL：启用校验不通过（原因见 validateForEnable）
 * - BD_REMOVE_ENABLED：启用中看板不可删除（先停用）
 *
 * 核心约束（方案第三节）：
 * - 看板只能引用指标注册表中的指标（渲染解析经 registry，引用丢失标记 isOnline=false）
 * - 一机构一看板原则：resolveBoard 取命中该机构维度的启用看板中 sortOrder 最小者
 * - 定义与展示分离：DashboardItem 只存展示覆盖，口径字段渲染时从注册表读取
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { DimensionScope, ValueType, TrendType, MainCategory, SubCategory, OrgType, WidgetType } from '@/metrics-platform/types'
import { ORG_LIST, ORG_TYPE_LABELS, matchDimension, findOrg } from '@/metrics-platform/dimensions'
import { useMetricRegistryStore } from '@/metrics-platform/registry'
import { useMetricConfigStore } from './metricConfig'

export type BoardStatus = 'draft' | 'enabled' | 'disabled'

/** 看板条目：只存展示覆盖（定义与展示分离原则） */
export interface DashboardItem {
  metricKey: string
  /** 覆盖注册表默认显示名 */
  displayName?: string
  unit?: string
  sortOrder: number
  isVisible: boolean
  /** 展示组件类型（缺省 = card 指标卡） */
  widget?: WidgetType
  targetValue?: number | null
  achievedColor?: string
  unachievedColor?: string
  dodRiseColor?: string
  dodFallColor?: string
  /** 策略层开关：auto=应用已启用策略（默认），off=本条目不参与策略着色 */
  policyMode?: 'auto' | 'off'
}

/** 看板：维度范围 × 指标集合（纯数据，零代码出看板） */
export interface DashboardConfig {
  id: string
  name: string
  description?: string
  status: BoardStatus
  /** 系统默认看板（总部运营总览），不可删除 */
  isSystem?: boolean
  /** legacy=展示配置读穿老配置工具；standalone=条目自带覆盖 */
  source: 'legacy' | 'standalone'
  sortOrder: number
  /** 三组均为空 = 不限（命中全部机构） */
  dimensionScope: DimensionScope
  /** 策略层总开关：auto=应用策略（默认），off=本看板不应用策略 */
  policyMode?: 'auto' | 'off'
  items: DashboardItem[]
  createdAt: string
  updatedAt: string
}

/** 渲染条目：看板覆盖 + 注册表定义 + legacy 读穿的合并结果（可视化层唯一消费形态） */
export interface RenderItem {
  id: string
  metricKey: string
  displayName: string
  unit: string
  valueType: ValueType
  valueDecimals: 1 | 2
  targetValue: number | null
  achievedColor?: string
  unachievedColor?: string
  dodRiseColor?: string
  dodFallColor?: string
  /** 策略层开关（已解析：条目 > 看板 > auto） */
  policyMode: 'auto' | 'off'
  trendType: TrendType
  category: MainCategory
  subCategory: SubCategory
  extra?: string
  isVisible: boolean
  sortOrder: number
  /** 展示组件类型（缺省 card） */
  widget: WidgetType
  /** 注册表 status=online；false 时移动端跳过该卡、编辑器标红 */
  isOnline: boolean
}

/**
 * 布局模板：组件清单 + 维度范围的快照，新建看板可一键引用（快速复制为草稿）
 */
export interface BoardTemplate {
  id: string
  name: string
  description?: string
  items: DashboardItem[]
  dimensionScope: DimensionScope
  createdAt: string
}

export const BOARDS_STORAGE_KEY = 'zto_dashboards_v1'
export const DEFAULT_BOARD_ID = 'bd-default-hq'
export const DEFAULT_BOARD_NAME = '总部运营总览'
export const TEMPLATES_STORAGE_KEY = 'zto_board_templates_v1'
export const DEFAULT_TEMPLATE_ID = 'tpl-classic-cards'
export const DEFAULT_TEMPLATE_NAME = '经典卡片流布局'

const today = () => new Date().toISOString().slice(0, 10)

export const useDashboardStore = defineStore('dashboardConfig', () => {
  const registryStore = useMetricRegistryStore()
  const metricStore = useMetricConfigStore()

  /** 由存量指标配置生成默认看板条目（仅 metricKey + 顺序，展示读穿 legacy） */
  function buildDefaultItems(): DashboardItem[] {
    return [...metricStore.configs]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(c => ({ metricKey: c.metricKey, sortOrder: c.sortOrder, isVisible: true }))
  }

  function createDefaultBoard(): DashboardConfig {
    return {
      id: DEFAULT_BOARD_ID,
      name: DEFAULT_BOARD_NAME,
      description: '由总部看板配置工具迁移的默认看板（全网视角）',
      status: 'enabled',
      isSystem: true,
      source: 'legacy',
      sortOrder: 1,
      dimensionScope: { orgTypes: [], regionIds: [], orgIds: [] },
      items: buildDefaultItems(),
      createdAt: today(),
      updatedAt: today()
    }
  }

  const boards = ref<DashboardConfig[]>(
    (() => {
      try {
        const saved = localStorage.getItem(BOARDS_STORAGE_KEY)
        if (saved) {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed) && parsed.length > 0) return parsed as DashboardConfig[]
        }
      } catch (e) {
        console.error('[dashboardStore] 读取看板失败，使用默认看板', e)
      }
      return [createDefaultBoard()]
    })()
  )

  const persist = () => {
    try {
      localStorage.setItem(BOARDS_STORAGE_KEY, JSON.stringify(boards.value))
    } catch (e) {
      console.error('[dashboardStore] localStorage 写入失败，配置未持久化', e)
    }
  }

  // ---------- 布局模板（快速引用） ----------

  /** 种子模板：当前默认布局（业务/基础两 Tab + 指标卡片流）的快照 */
  function buildSeedTemplate(): BoardTemplate {
    return {
      id: DEFAULT_TEMPLATE_ID,
      name: DEFAULT_TEMPLATE_NAME,
      description: '业务/基础信息双 Tab + 指标卡片流（现有移动看板默认布局）',
      items: buildDefaultItems().map(i => ({ ...i, widget: 'card' as WidgetType })),
      dimensionScope: { orgTypes: [], regionIds: [], orgIds: [] },
      createdAt: today()
    }
  }

  const templates = ref<BoardTemplate[]>(
    (() => {
      try {
        const saved = localStorage.getItem(TEMPLATES_STORAGE_KEY)
        if (saved) {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed) && parsed.length > 0) return parsed as BoardTemplate[]
        }
      } catch (e) {
        console.error('[dashboardStore] 读取模板失败，使用种子模板', e)
      }
      return [buildSeedTemplate()]
    })()
  )

  const persistTemplates = () => {
    try {
      localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(templates.value))
    } catch (e) {
      console.error('[dashboardStore] 模板写入失败，未持久化', e)
    }
  }

  /** 引用模板新建看板：深拷贝组件清单与维度范围为草稿（items 为空则套空白布局） */
  const createBoardFromTemplate = (input: { name: string; description?: string; templateId?: string }): DashboardConfig => {
    const tpl = input.templateId ? templates.value.find(t => t.id === input.templateId) : null
    const board = createBoard({ name: input.name, description: input.description })
    if (tpl) {
      board.dimensionScope = JSON.parse(JSON.stringify(tpl.dimensionScope))
      board.items = JSON.parse(JSON.stringify(tpl.items))
      touch(board)
    }
    return board
  }

  /** 把现有看板保存为布局模板（组件清单快照），供后续快速引用 */
  const saveAsTemplate = (boardId: string, name: string, description?: string): BoardTemplate | null => {
    const board = byId(boardId)
    if (!board) return null
    const tpl: BoardTemplate = {
      id: `tpl-${Date.now().toString(36)}`,
      name: name.trim() || `${board.name}布局`,
      description: description ?? `来自看板「${board.name}」的布局快照`,
      items: JSON.parse(JSON.stringify(board.items)),
      dimensionScope: JSON.parse(JSON.stringify(board.dimensionScope)),
      createdAt: today()
    }
    templates.value.push(tpl)
    persistTemplates()
    return tpl
  }

  const removeTemplate = (templateId: string) => {
    if (templateId === DEFAULT_TEMPLATE_ID) throw new Error('TPL_REMOVE_SEED')
    templates.value = templates.value.filter(t => t.id !== templateId)
    persistTemplates()
  }

  const byId = (id: string) => boards.value.find(b => b.id === id)

  const touch = (board: DashboardConfig) => {
    board.updatedAt = today()
    persist()
  }

  // ---------- CRUD ----------

  const createBoard = (input: { name: string; description?: string; dimensionScope?: DimensionScope }): DashboardConfig => {
    const maxOrder = boards.value.reduce((m, b) => Math.max(m, b.sortOrder), 0)
    const board: DashboardConfig = {
      id: `bd-${Date.now().toString(36)}`,
      name: input.name,
      description: input.description,
      status: 'draft',
      source: 'standalone',
      sortOrder: maxOrder + 1,
      dimensionScope: input.dimensionScope ?? { orgTypes: [], regionIds: [], orgIds: [] },
      items: [],
      createdAt: today(),
      updatedAt: today()
    }
    boards.value.push(board)
    persist()
    return board
  }

  const updateBoard = (id: string, partial: Partial<Pick<DashboardConfig, 'name' | 'description' | 'dimensionScope' | 'items' | 'sortOrder'>>) => {
    const board = byId(id)
    if (!board) return
    Object.assign(board, partial)
    touch(board)
  }

  /** 删除：仅 draft / disabled 可删；启用中抛 BD_REMOVE_ENABLED；系统默认看板不可删 */
  const removeBoard = (id: string) => {
    const board = byId(id)
    if (!board) return
    if (board.isSystem) throw new Error('BD_REMOVE_SYSTEM')
    if (board.status === 'enabled') throw new Error('BD_REMOVE_ENABLED')
    boards.value = boards.value.filter(b => b.id !== id)
    persist()
  }

  /** 复制：深拷贝为草稿，名称加「- 副本」，排序置末位 */
  const duplicateBoard = (id: string): DashboardConfig | null => {
    const src = byId(id)
    if (!src) return null
    const maxOrder = boards.value.reduce((m, b) => Math.max(m, b.sortOrder), 0)
    const copy: DashboardConfig = JSON.parse(JSON.stringify(src))
    copy.id = `bd-${Date.now().toString(36)}`
    copy.name = `${src.name} - 副本`
    copy.status = 'draft'
    copy.isSystem = false
    copy.sortOrder = maxOrder + 1
    copy.createdAt = today()
    copy.updatedAt = today()
    boards.value.push(copy)
    persist()
    return copy
  }

  // ---------- 生命周期（状态机：draft ⇄ enabled ⇄ disabled） ----------

  /** 启用校验：≥1 个可见且在线的指标；维度范围至少命中 1 家机构 */
  const validateForEnable = (id: string): { ok: boolean; reasons: string[] } => {
    const board = byId(id)
    if (!board) return { ok: false, reasons: ['看板不存在'] }
    const reasons: string[] = []
    const renderable = resolveItems(id).filter(i => i.isVisible && i.isOnline)
    if (renderable.length === 0) {
      reasons.push('至少需要 1 个「可见且在线」的指标（可见指标均已下线或看板为空）')
    }
    if (matchedOrgIds(board.dimensionScope).length === 0) {
      reasons.push('维度范围未命中任何机构')
    }
    return { ok: reasons.length === 0, reasons }
  }

  const enableBoard = (id: string): { ok: boolean; reasons: string[] } => {
    const check = validateForEnable(id)
    if (!check.ok) throw Object.assign(new Error('BD_ENABLE_CHECK_FAIL'), { reasons: check.reasons })
    const board = byId(id)
    if (board) {
      board.status = 'enabled'
      touch(board)
    }
    return check
  }

  const disableBoard = (id: string) => {
    const board = byId(id)
    if (board && board.status === 'enabled') {
      board.status = 'disabled'
      touch(board)
    }
  }

  // ---------- 维度命中（一机构一看板原则） ----------

  const matchedOrgIds = (scope: DimensionScope): string[] =>
    ORG_LIST.filter(o => matchDimension(scope, o.id)).map(o => o.id)

  /** 命中某机构的启用看板（按 sortOrder 升序） */
  const matchedBoards = (orgId: string): DashboardConfig[] =>
    boards.value
      .filter(b => b.status === 'enabled' && matchDimension(b.dimensionScope, orgId))
      .sort((a, b) => a.sortOrder - b.sortOrder)

  /**
   * 解析某机构应渲染的看板：
   * - 优先取命中该机构维度的「专属」启用看板（非系统默认，sortOrder 最小者）
   * - 无专属命中 → 回退系统默认看板（isFallback=true，移动端展示提示）
   *   （边界情况表第 10 行：仅当未命中专属看板时才回退）
   */
  const resolveBoard = (orgId: string): { board: DashboardConfig | null; isFallback: boolean } => {
    const dedicated = boards.value
      .filter(b => b.status === 'enabled' && !b.isSystem && matchDimension(b.dimensionScope, orgId))
      .sort((a, b) => a.sortOrder - b.sortOrder)
    if (dedicated.length > 0) return { board: dedicated[0], isFallback: false }
    const fallback = boards.value.find(b => b.isSystem && b.status === 'enabled') ?? null
    return { board: fallback, isFallback: fallback != null }
  }

  // ---------- 渲染解析（可视化层唯一消费形态） ----------

  /**
   * 看板条目 → 渲染条目：合并顺序 = 看板覆盖 > legacy 读穿（仅 legacy 看板）> 注册表定义
   * 注册表中已不存在的指标同样返回（isOnline=false），由上层决定跳过/标红
   */
  const resolveItems = (boardId: string): RenderItem[] => {
    const board = byId(boardId)
    if (!board) return []
    const legacyConfigs = board.source === 'legacy' ? metricStore.configs : []

    return [...board.items]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(item => {
        const def = registryStore.findByKey(item.metricKey)
        const legacy = legacyConfigs.find(c => c.metricKey === item.metricKey)
        return {
          id: item.metricKey,
          metricKey: item.metricKey,
          displayName: item.displayName ?? legacy?.displayName ?? def?.displayName ?? item.metricKey,
          unit: item.unit ?? legacy?.unit ?? def?.unit ?? '',
          valueType: legacy?.valueType ?? def?.valueType ?? 'decimal',
          valueDecimals: (legacy?.valueDecimals === 2 || def?.valueDecimals === 2 ? 2 : 1) as 1 | 2,
          targetValue: item.targetValue ?? legacy?.targetValue ?? null,
          achievedColor: item.achievedColor ?? legacy?.achievedColor,
          unachievedColor: item.unachievedColor ?? legacy?.unachievedColor,
          dodRiseColor: item.dodRiseColor ?? legacy?.dodRiseColor,
          dodFallColor: item.dodFallColor ?? legacy?.dodFallColor,
          policyMode: item.policyMode ?? board.policyMode ?? 'auto',
          trendType: def?.trendType ?? 'positive',
          category: def?.category ?? 'business',
          subCategory: def?.subCategory ?? 'operation_volume',
          extra: legacy?.extra,
          isVisible: board.source === 'legacy' ? (legacy?.isVisible ?? true) && item.isVisible !== false : item.isVisible,
          sortOrder: item.sortOrder,
          widget: item.widget ?? 'card',
          isOnline: def?.status === 'online'
        }
      })
  }

  // ---------- 展示辅助 ----------

  /** 维度范围摘要文本（看板卡片/编辑器预览用） */
  const describeScope = (scope: DimensionScope): string => {
    const parts: string[] = []
    if (scope.orgTypes.length > 0) {
      parts.push(scope.orgTypes.map(t => ORG_TYPE_LABELS[t as OrgType]).join('/'))
    }
    if (scope.regionIds.length > 0) parts.push(scope.regionIds.join('、'))
    if (scope.orgIds.length > 0) parts.push(`指定 ${scope.orgIds.length} 家机构`)
    return parts.length > 0 ? parts.join(' × ') : '全部机构'
  }

  return {
    boards,
    templates,
    byId,
    createBoard,
    createBoardFromTemplate,
    saveAsTemplate,
    removeTemplate,
    updateBoard,
    removeBoard,
    duplicateBoard,
    validateForEnable,
    enableBoard,
    disableBoard,
    matchedOrgIds,
    matchedBoards,
    resolveBoard,
    resolveItems,
    describeScope,
    persist
  }
})
