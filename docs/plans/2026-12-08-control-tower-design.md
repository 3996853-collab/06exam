# 物流控制塔产品方案（指标平台 - 配置层 - 移动可视化）

| 项目 | 内容 |
|---|---|
| 文档版本 | v1.6（迭代增补：策略层——指标监控策略，详见独立文档 [2026-12-09-strategy-layer-design.md](./2026-12-09-strategy-layer-design.md)） |
| 编写日期 | 2026-12-08 |
| 需求来源 | 用户原话：「规划一个控制塔产品，底层是指标平台，然后是配置层，最顶层是可视化层。配置层支持接入指标平台，然后按维度+指标配置出移动端的可视化看板」；参考文件：钉盘 dashboard-config(4).html，与项目根目录 dashboard-config.html 逐字节一致（MD5 C9347F5D9721BF992F29B6B1B15A8BAA，2,133,602 字节） |
| 状态 | 方案阶段，未开发 |

**贯穿全文的数字例子**：广州分拨中心 2026-12-07「操作量-进港」完成值 528.6 万件、目标值 560 万件、完成率 94.4%、环比 +2.3%。后文所有模型、接口、边界情况都回到这组数字演算。

---

## 一、需求拆解

| 编号 | 需求 | 说明 |
|---|---|---|
| R1 | 底层：指标平台 | 统一的指标注册表（定义、口径、单位、分类、数值类型、趋势方向）+ 维度注册（机构树、归档日期）+ 统一取数服务。指标「是什么、从哪来」只在这一层定义一次 |
| R2 | 中层：配置层 | 接入指标平台：新建并管理多个「移动看板」。每个看板 = 维度范围 × 指标集合 × 逐项展示配置（排序、目标值、达标/环比颜色、可见性等），即「按维度+指标配置出移动端看板」 |
| R3 | 顶层：可视化层 | 移动端按配置渲染看板：多看板切换、机构视角切换、归档日期、近30天趋势抽屉、指标下钻明细全部保留 |
| R4 | 存量迁移 | 现有「总部看板配置工具」的全局配置升级为默认看板，老入口不作废 |

### 本期非目标（明确不做，避免范围蔓延）

1. 不接真实后端/数仓：项目约束为纯前端（见 AGENTS.md「纯前端项目，无后端依赖」），指标平台本期为前端模块，接口形状预留 API 迁移能力。
2. 不做权限体系改造：沿用现有 permission store，控制塔配置页暂不做细粒度权限。
3. 不做 PC 端拖拽自由布局设计器：移动端保持现有卡片流布局。
4. 不做图表自由搭建：参考原型中的 20+ 种 ECharts 图表类型（桑基图、旭日图等）不在本期移动端范围，理由见风险 R-3。（v1.3 迭代已引入趋势图/饼图/表格三种标准组件，见第十一节；自由拖拽搭建仍不在范围）

### 需求轨与顺序

R1 是 R2、R3 的前置底座，必须先做；R2、R3 依赖 R1 后可并行开发；R4 随 R2 收尾。建议交付顺序：R1 → R2+R3 → R4。

---

## 二、现状盘点与可复用资产

### 核心代码资产

| 资产 | 位置 | 关键内容 |
|---|---|---|
| 指标与机构数据模型 | [metricConfig.ts](file:///C:/Users/ZTOCC/.zcode/workspace/3a8e5f01-0433-4812-b3a6-e3e9606454a1/06exam/src/store/modules/metricConfig.ts) | MetricConfigItem（L9-31，含 metricKey/displayName/unit/category/subCategory/valueType/targetValue/达标与环比颜色/isVisible/sortOrder）；TempRatingRule（L34-49，温控评级）；OrgUnit + ORG_LIST（L52-70，9 个机构：总部 + 5 分拨中心 + 3 集配站，覆盖华南/华北/西南/华东/华中 5 大区，含 ratio 权重）；defineStore（L1051 起），localStorage 持久化 key：zto_metric_configs_v3、zto_temp_rating_rules |
| 配置层雏形 | [index.vue（配置工具）](file:///C:/Users/ZTOCC/.zcode/workspace/3a8e5f01-0433-4812-b3a6-e3e9606454a1/06exam/src/views/dashboard-config/index.vue)（739 行） | 「总部看板配置工具」：指标项展示配置表格（拖拽排序、行内编辑、编辑弹窗）+ 温控评级标准卡片；顶部按钮跳转 /mobile-dashboard |
| 可视化层雏形 | [index.vue（移动看板）](file:///C:/Users/ZTOCC/.zcode/workspace/3a8e5f01-0433-4812-b3a6-e3e9606454a1/06exam/src/views/mobile-dashboard/index.vue)（1623 行） | 小程序风格移动看板：真机模拟/响应式双模式、机构切换（总部/分机构视角）、T-1 归档日期（近 31 天限制）、业务/基础两 Tab、6 个子分类分组、指标卡 + 近 30 天趋势抽屉 |
| 下钻明细页 | [MetricBreakdown.vue](file:///C:/Users/ZTOCC/.zcode/workspace/3a8e5f01-0433-4812-b3a6-e3e9606454a1/06exam/src/views/mobile-dashboard/MetricBreakdown.vue)（467 行） | 各中心指标列表下钻 |
| 路由入口 | [routes.ts](file:///C:/Users/ZTOCC/.zcode/workspace/3a8e5f01-0433-4812-b3a6-e3e9606454a1/06exam/src/router/routes.ts) | 菜单内：/data-analysis/data-dashboard（移动看板，L172-176）、/system-management/dashboard-config（看板配置管理，L213-217）；独立入口：/mobile-dashboard（L311-321）、/metric-breakdown（L323-333）、/dashboard-config（L335-343） |
| 单文件构建 | [vite.config.standalone.ts](file:///C:/Users/ZTOCC/.zcode/workspace/3a8e5f01-0433-4812-b3a6-e3e9606454a1/06exam/vite.config.standalone.ts) | vite-plugin-singlefile 将配置页构建为可离线打开的单 HTML（即参考原型的产出方式） |
| 参考交互原型 | [dashboard-config.html](file:///C:/Users/ZTOCC/.zcode/workspace/3a8e5f01-0433-4812-b3a6-e3e9606454a1/06exam/dashboard-config.html)（项目根） | 与钉盘参考文件相同，含「看板配置管理、各中心指标列表、移动看板、视角切换、下钻展开」等交互定义 |

### 关键链路（现有）

配置写入 Pinia（updateConfig/updateSortOrder）→ localStorage 持久化 → 移动端按 category/subCategory/isVisible/sortOrder 过滤渲染指标卡；机构切换时数值按「总部值 × org.ratio」缩放（index.vue L623、L629：`(item.value * currentOrg.ratio).toFixed(1)`）；趋势为近 30 天 mock 序列。

### P0 现状缺陷（新方案不建立在缺陷之上，P1 修复）

| 编号 | 缺陷 | 证据 |
|---|---|---|
| P0-1 | 假聚合取数：机构数值 = 总部值 × ratio，非真实机构数据。例：广州分拨中心操作量永远等于总部值 × 0.25，与真实 528.6 万件无关 | index.vue L623/L629 |
| P0-2 | 指标定义与展示配置耦合：一个 MetricConfigItem 同时承载「指标是什么」（口径、单位）和「怎么展示」（颜色、排序、可见性），无法支撑多看板共享同一指标 | metricConfig.ts L9-31 |
| P0-3 | 全局仅一份配置，无「看板」实体，「维度」只有机构切换这一个动作，没有维度模型 | dashboard-config/index.vue 全文单配置表 |

### 复用/不动清单

- 直接复用：主题样式体系（主题样式.md）、指标卡片流布局、趋势抽屉、MetricBreakdown 下钻、温控评级标准配置、Sortable 拖拽排序、Element Plus + ECharts + Pinia 技术栈、单文件构建链路。
- 绝不改动：现有 /cold-chain-dashboard、/data-analysis/province-flow-dashboard 等其他页面；permission store；现有路由路径（只增不改）。

---

## 三、总体设计

### 角色与端架构

| 人 | 是谁 | 他要什么 | 系统给他什么 |
|---|---|---|---|
| 总部管理员 | 运营/IT 管理员 | 维护指标口径，按大区/中心搭建不同看板 | 控制塔配置工具（看板列表 + 编辑器） |
| 中心管理者 | 分拨中心/集配站负责人 | 每天看本机构指标完成情况 | 移动端本机构视角看板（如广州分拨中心 528.6 万件） |
| 总部运营 | 总部职能 | 看全网大盘并下钻定位问题中心 | 移动端总部视角 + 各中心指标列表下钻 |

### 三层架构全貌

```
┌───────────────────────────────────────────────────────┐
│ 可视化层（顶层）  /mobile-dashboard?boardId=xxx          │
│  多看板切换 │ 机构视角 │ 归档日期 │ 趋势抽屉 │ 下钻明细     │
└──────────────────────▲────────────────────────────────┘
                       │ 按 DashboardConfig 纯配置渲染
┌──────────────────────┴────────────────────────────────┐
│ 配置层（中层）  /control-tower/config                    │
│  看板列表（新建/复制/启停/排序）                           │
│  看板编辑器：① 选维度范围 ② 从指标平台选指标 ③ 逐项展示配置 │
└──────────────────────▲────────────────────────────────┘
                       │ 只能引用已注册指标（核心约束）
┌──────────────────────┴────────────────────────────────┐
│ 指标平台（底层）  src/metrics-platform/                  │
│  MetricRegistry 指标注册表（口径/单位/类型/分类/状态）      │
│  DimensionRegistry 维度注册（机构树/归档日期）             │
│  MetricQueryService 取数服务 → MockProvider（API 预留）  │
└───────────────────────────────────────────────────────┘
```

### 关键技术决策

| 编号 | 决策 | 为什么 |
|---|---|---|
| D1 | 指标平台本期实现为前端模块（src/metrics-platform/），不引后端 | AGENTS.md 明确「纯前端项目，无后端依赖」；注册表与查询接口的 TS 类型即未来 REST API 的 DTO 形状，接真实后端时只替换 Provider 实现，上层零改动 |
| D2 | 看板是纯数据（JSON 配置），不是页面代码 | 参考原型即数据驱动（配置工具副标题「修改后秒级同步至各端」）；新增一个看板零代码，才是「配置层」的本意 |
| D3 | 维度模型本期 = 机构树（总部/分拨中心/集配站 × 5 大区）+ 归档日期；温区不作为看板维度 | 现有真实数据只有机构（ORG_LIST）和日期两个维度；温控数据挂在「场地信息」子类的指标与 TempRatingRule 下，做温区维度需要新数据源，留到有数据时再扩 |
| D4 | 机构取数统一收口 MetricQueryService，移动端删除 ×ratio 逻辑 | 修复 P0-1；聚合/缩放规则只允许一处实现，例：query('operation_in', 'gz-hub', '2026-12-07') 返回 528.6，不再由页面自行计算 |
| D5 | 存量配置迁移为默认看板「总部运营总览」，老配置工具保留并降级为其编辑器入口 | 用户已有配置资产（localStorage zto_metric_configs_v3）不作废；老页面 739 行能力（拖拽排序、行内编辑）正是新编辑器第③步的现成骨架 |

### 模块结构

```
src/
  metrics-platform/          # R1 新增（底层）
    types.ts                 # MetricDefinition / MetricQuery / Provider 接口
    registry.ts              # MetricRegistry + DimensionRegistry（Pinia store）
    query-service.ts         # MetricQueryService（Provider 路由 + 缓存）
    providers/mock.ts        # MockProvider（由现有 ORG_LIST/默认指标数据迁移）
    providers/http.ts        # HttpProvider（预留，形状 = REST，本期不启用）
  store/modules/
    dashboardConfig.ts       # R2 新增（中层）：DashboardConfig CRUD store
  views/
    control-tower/
      board-list.vue         # 看板列表页
      board-editor.vue       # 看板编辑器（三步）
    mobile-dashboard/        # R3 改造（顶层）：读 query-service + 看板切换
    dashboard-config/        # R4 改造：头部加迁移入口，保留为默认看板编辑器
```

### 端到端主流程

```
管理员                          指标平台                移动端用户
  │ 1.注册指标(口径/单位/类型) ──▶ MetricRegistry      │
  │ 2.建看板：选维度范围         │                      │
  │ 3.勾选指标(仅注册表内)       │                      │
  │ 4.逐项配置(目标/颜色/排序)   │                      │
  │ 5.启用看板 ─────────────────┼──▶ DashboardConfig   │
  │                            │                      │
  │                            │    6.打开看板 ───────▶│
  │                            │◀───7.query(指标,机构,日期)
  │                            │    8.返回 528.6/+2.3%─▶渲染指标卡
  │                            │    9.点卡片 ──▶趋势抽屉/下钻明细
```

### 核心约束

- **指标唯一来源原则**：看板只能引用指标平台已注册且 status=online 的指标，任何页面不得私造指标（堵死 P0-2 的土壤）。
- **一机构一看板原则**：同一机构视角同一时刻只渲染一个启用看板——优先取命中该机构维度的「专属」启用看板中 sortOrder 最小者；无专属命中时回退系统默认看板（isFallback 提示）；其余看板仍在切换器中可选。（实施期修正：默认看板不参与专属优先级竞争，保证边界情况表第 10 行语义成立）
- **定义与展示分离原则**：指标定义（口径、单位、数值类型）只存指标平台；看板条目只存展示覆盖（显示名、目标值、颜色、排序、可见性），不重复存口径字段。

---

## 四、核心流程设计

### 看板生命周期状态机

```
            创建                启用(校验通过)             停用
  (空壳) ────────▶ [草稿 draft] ────────────▶ [启用 enabled] ────────▶ [停用 disabled]
                      ▲                                               │
                      └─────────────────── 重新启用(再校验) ◀───────────┘
  删除：仅 draft / disabled 可删；enabled 删除被拒绝（提示先停用）
```

| 状态 | 移动端可见 | 可编辑 | 可删除 |
|---|---|---|---|
| draft | 否 | 是 | 是 |
| enabled | 是（命中维度时） | 是（实时生效） | 否 |
| disabled | 否 | 是 | 是 |

启用校验：至少 1 个 isVisible 指标；引用的指标全部存在且 online；维度范围至少命中 1 个机构。

### 主流程（正常路径）

1. 管理员在 /control-tower/config 新建看板「华南中心日管控」。
2. 第①步选维度：机构类型勾选「分拨中心」、大区勾选「华南大区」→ 预览命中：广州分拨中心（1 家）。
3. 第②步选指标：从注册表「业务数据-操作量」勾选「操作量-进港」等 8 项。
4. 第③步逐项配置：操作量-进港目标值 560、达标色绿/未达色红、环比升红/降绿、拖拽排到第 1 位。
5. 启用 → 广州分拨中心的负责人打开移动端，机构切换器默认命中该看板，操作量-进港卡片显示 528.6 万件、完成率 94.4%（红）、环比 +2.3%（红）。
6. 点卡片 → 近 30 天趋势抽屉；点「查看明细」→ MetricBreakdown 各中心列表。

### 边界情况表

| 如果…… | 那么系统…… | 谁看到什么 |
|---|---|---|
| 看板引用的指标在平台被下线（offline） | 看板仍保存；移动端跳过该指标卡；编辑器第②步该项标红「指标已下线」 | 管理员在编辑器看到红标；移动端用户看不到该卡 |
| 机构在当日无数据 | query 返回 value=null；指标卡数值显示「-」，附「暂无数据」角标，目标/环比不渲染 | 移动端用户看到「-」卡，不误读为 0 |
| 多个启用看板命中同一机构 | 按 sortOrder 取最小者为默认渲染，其余进入看板切换器 | 用户默认看到排序最前的看板，可手动切换 |
| 管理员保存配置时用户正在浏览 | Pinia 响应式更新，当前页立即重渲染 | 用户无感知，看到最新配置 |
| 删除 enabled 看板 | 拒绝执行，提示「先停用再删除」 | 管理员收到阻止提示 |
| 注册 metricKey 与现有重复 | 注册表拒绝，提示已有指标键 | 管理员收到冲突提示，含现有指标链接 |
| localStorage 写入失败/超容 | 降级为内存态配置并 toast 告警「配置未持久化」 | 管理员被告知；功能不中断 |
| 日期选择超出近 31 天 | 沿用现有 disabled-date 规则禁止选择 | 移动端用户 |
| 启用校验不通过（0 指标/维度未命中） | 启用按钮置灰并逐条列出原因 | 管理员看到具体原因清单 |
| 当前机构不被任何启用看板命中（新机构/范围漏配） | 回退渲染默认看板「总部运营总览」 | 用户看到默认看板，顶部提示「当前机构未配置专属看板」 |
| 复制看板 | 深拷贝配置，name 追加「- 副本」，状态置 draft，sortOrder 置末位 | 管理员得到可编辑副本 |

---

## 五、数据模型设计

### 模型清单总览

| 模型 | 用途 | 存储（本期 localStorage） | 未来 API 对应 |
|---|---|---|---|
| MetricDefinition | 指标注册表条目 | zto_metric_registry_v1 | GET/POST/PUT /api/metrics |
| MetricQuery（返回值） | 一次取数结果 | 不持久化 | GET /api/metrics/query |
| DashboardConfig + DashboardItem | 看板配置 | zto_dashboards_v1 | GET/POST/PUT /api/dashboards |
| OrgUnit / 大区 | 维度注册 | 复用 ORG_LIST（迁移入 DimensionRegistry） | GET /api/dimensions/orgs |

### MetricDefinition（指标平台）

| 字段 | 类型 | 说明 | 例 |
|---|---|---|---|
| id | string | 主键 | m-op-in |
| metricKey | string | 全局唯一键 | operation_in |
| displayName | string | 默认显示名 | 操作量-进港 |
| unit | string | 单位 | 万件 |
| category | 'business' \| 'basic' | 主分类 | business |
| subCategory | 6 枚举 | 操作量/操作质量/运输质量/场地信息/物资信息/服务网点 | operation_volume |
| valueType | 'int' \| 'decimal' \| 'percent' | 数值类型 | decimal |
| valueDecimals | 1 \| 2 | 小数位 | 1 |
| trendType | 'positive' \| 'negative' | 趋势方向 | positive |
| sourceSystem | string | 来源系统描述 | T-1 跑批（出站 T-2） |
| status | 'online' \| 'offline' | 上下线状态 | online |
| createdAt / updatedAt | string | 时间戳 | 2026-12-08 |

注意：MetricDefinition 不含 targetValue、颜色——它们属于看板条目（定义与展示分离原则）。

### MetricQuery（取数返回）

| 字段 | 类型 | 说明 | 例 |
|---|---|---|---|
| metricKey | string | 指标键 | operation_in |
| orgId | string | 机构 | gz-hub |
| date | string | 归档日期 | 2026-12-07 |
| value | number \| null | 完成值，null=无数据 | 528.6 |
| targetValue | number \| null | 当日目标 | 560 |
| dod | number \| null | 日环比 % | 2.3 |
| wow | number \| null | 周同比 % | -1.1 |
| trendSeries | {date,value}[] ≤30 | 近 30 天趋势 | [...] |
| breakdown | {orgId,value}[] | 下钻序列（总部视角用） | 各中心值 |

### DashboardConfig / DashboardItem（配置层）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | string | 主键，如 bd-20261208-01 |
| name / description | string | 名称/描述 |
| status | 'draft' \| 'enabled' \| 'disabled' | 生命周期状态 |
| sortOrder | number | 命中机构时的默认渲染优先级 |
| dimensionScope.orgTypes | ('headquarter' \| 'hub' \| 'station')[] | 机构类型范围 |
| dimensionScope.regionIds | string[] | 大区范围（华南/华北/西南/华东/华中） |
| dimensionScope.orgIds | string[] | 具体机构白名单（可空=不限） |
| items | DashboardItem[] | 指标条目，按 sortOrder 排列 |

DashboardItem 字段：metricKey（引用注册表）、displayName（可覆盖）、unit（可覆盖）、sortOrder、isVisible、targetValue、achievedColor、unachievedColor、dodRiseColor、dodFallColor。**不含** category/subCategory/valueType——渲染时从 MetricDefinition 读取。

例：「华南中心日管控」items[0] = { metricKey: 'operation_in', targetValue: 560, achievedColor: '#15803d', ... }，value 528.6 < 560 → 渲染红色。

### 公共约定

- localStorage key 一律 zto_前缀 + 域名 + _v1；迁移启动时检测旧 key（zto_metric_configs_v3）并一次性转换，转换后保留旧 key 不删（回滚安全）。
- 时间戳统一 YYYY-MM-DD HH:mm 字符串；日期统一 YYYY-MM-DD。
- 所有 id 前缀：m-（指标）/ bd-（看板）/ org 沿用现值。

---

## 六、接口设计（本期为前端服务接口）

### MetricRegistry（注册表，管理员用）

| 方法 | 签名 | 说明 |
|---|---|---|
| register | (def: MetricDefinition) → void | metricKey 唯一，重复抛冲突 |
| update / offline / online | (id, patch) → void | 下线后看板引用标红 |
| list | (filter?: {category?, subCategory?, keyword?, status?}) → MetricDefinition[] | 编辑器第②步数据源 |

### MetricQueryService（取数，移动端用）

| 方法 | 签名 | 说明 |
|---|---|---|
| query | (metricKeys: string[], orgId: string, date: string) → MetricQuery[] | 唯一取数入口；内部路由到 Provider |
| queryTrend / queryBreakdown | (metricKey, orgId, date) → 序列 | 趋势抽屉与下钻页数据源 |

### Provider 接口（可替换）

| 实现 | 状态 | 说明 |
|---|---|---|
| MockMetricsProvider | 本期启用 | 数据源 = 迁移自现有 store 的默认指标数据 + ORG_LIST |
| HttpMetricsProvider | 预留不启用 | 形状 = REST（GET /api/metrics/query），接后端时仅改 Provider 注册 |

### DashboardService（配置层）

| 方法 | 签名 | 说明 |
|---|---|---|
| create / update / remove | (config) → void | remove 仅 draft/disabled |
| enable / disable | (id) → ValidationResult | enable 走第四节校验 |
| list | () → DashboardConfig[] | 列表页 |
| resolveBoard | (orgId) → DashboardConfig | 一机构一看板原则的实现点 |

无定时任务、无消息通知（纯前端）。错误处理统一为服务内抛业务错误码（MTR_DUP_KEY、BD_ENABLE_CHECK_FAIL 等前缀 MTR_/BD_），页面捕获转 toast。

---

## 七、前端设计

### 新增页面

| 页面 | 路由 | 内容 |
|---|---|---|
| 看板列表 | /control-tower/config | 看板卡片列表：名称、状态、维度范围摘要（如「分拨中心 × 华南」）、指标数、命中机构数、启停开关、复制/删除/编辑；顶部「新建看板」 |
| 看板编辑器 | /control-tower/config/:id | el-steps 三步：① 选维度（orgTypes/regionIds/orgIds 三级多选 + 实时「命中 N 家机构」预览）② 选指标（左侧注册表筛选树：主分类/子分类/搜索，与现有筛选交互一致；右侧已选清单）③ 逐项配置（复用 dashboard-config 现有表格列与拖拽排序，Sortable 骨架照搬） |

### 改造点

| 页面 | 改动 |
|---|---|
| mobile-dashboard/index.vue | 机构切换器旁新增看板切换器（列出全部启用看板：范围外加「当前机构不在范围」标注、仍可手动选中预览；选择器显示当前实际渲染的看板名，清除回自动匹配）；自动命中 = 专属看板优先、无专属回退默认看板；取数改走 MetricQueryService.query，删除 ×ratio；支持路由参数 boardId 深链；其余布局/趋势/下钻不动 |
| dashboard-config/index.vue | 头部加「升级为控制塔看板」按钮：一次性将当前全局配置迁移为默认看板「总部运营总览」并跳转编辑器；原两个 Tab 保留为该默认看板的快速编辑入口 |
| MetricBreakdown.vue | 不动（数据源经 query 收口后自动受益） |
| routes.ts | 新增 /control-tower/config、/control-tower/config/:id（hidden）；新增一级菜单「控制塔」（icon: Monitor）含两个子项：看板配置（control-tower/config）、移动看板（复用 mobile-dashboard）；按 AGENTS.md 流程同步 Sidebar.vue 与 handleMegaItemClick |
| dashboard-config.entry.html + vite.config.standalone.ts | 单文件构建入口同步新编辑器（保持「可离线打开」能力） |

### 字典与权限

- 复用现有枚举：MainCategory/SubCategory（dashboard-config/index.vue L447-454 的 subCategoryMap 迁入 metrics-platform/types.ts 统一维护，原处改为引用）。
- 权限：本期沿用现有菜单可见性，控制塔配置页不设按钮级权限（待确认问题 Q4）。

---

## 八、安全与合规

- 纯前端演示项目：localStorage 数据仅存于本机浏览器，无传输与存储合规风险；指标数值均为 mock，不含真实客户个人信息。
- 温控数据沿用现有展示逻辑，不新增敏感字段。
- 若未来接 HttpMetricsProvider：Provider 层统一注入鉴权头，页面层不持有凭证（本期仅作接口形状预留，不实现）。

---

## 九、实施计划（分期，细化在评审通过后进行）

| 期 | 内容 | 关键任务 |
|---|---|---|
| P1 底座（R1） | metrics-platform 模块 + P0 修复 | types/registry/query-service/MockProvider；迁移 MetricConfigItem 中定义类字段入注册表；移动端取数改走 query 并删除 ×ratio（修 P0-1）；localStorage 新 key 建立与旧 key 迁移 |
| P2 配置层（R2+R4） | 多看板管理 | dashboardConfig store；board-list / board-editor 两页；「升级为控制塔看板」迁移；路由与菜单挂接 |
| P3 可视化层（R3） | 移动端多看板 | 看板切换器；boardId 深链；resolveBoard 回退默认看板；边界情况表全量落地；单文件构建同步 |

### 里程碑验收清单（关键用例）

1. 广州分拨中心视角：操作量-进港卡片值 = query('operation_in','gz-hub','2026-12-07') 返回值 528.6，与总部值无固定倍数关系（验收 P0-1 修复）。
2. 全程无代码新建看板「华南中心日管控」→ 启用 → 广州机构移动端默认渲染该看板（验收 R2→R3 链路）。
3. 下线指标后：看板保存不报错、移动端该卡消失、编辑器标红（验收边界 1）。
4. 删除 enabled 看板被拒绝；draft 可删（验收状态机）。
5. 旧配置（localStorage v3）一键迁移后，原配置项（含颜色/目标值/顺序）逐项一致（验收 R4）。
6. 无命中看板的机构回退默认看板并有提示（验收边界 10）。
7. npm run build 与 npx vite build -c vite.config.standalone.ts 均成功（验收构建链路）。

---

## 十、风险与待确认问题

### 迭代增补 v1.3：组件化与布局模板（2026-12-08）

| 项 | 设计 |
|---|---|
| 组件类型 | DashboardItem.widget：card（指标卡，默认）/ trend（趋势图）/ pie（饼图）/ table（表格）；均绑定单指标——trend 用取数结果 trendSeries，pie/table 用 queryBreakdown 各机构分布，不新增数据源 |
| 组件实现 | src/views/mobile-dashboard/widgets/：TrendWidget（ECharts 折线）、PieWidget（ECharts 环形饼图）、TableWidget（纯 CSS 明细表：机构/完成值/环比/达标） |
| 渲染位置 | 移动端保持子分类卡片流；组件条目按 sortOrder 在流内展开为多行组件卡（widget-card），紧凑指标卡形态不变 |
| 拖拽 | 编辑器第③步拖拽排序沿用 Sortable——组件与指标卡同一列表混排，拖动即调整布局顺序 |
| 布局模板 | BoardTemplate（zto_board_templates_v1）：种子模板「经典卡片流布局」= 现有默认布局快照（52 组件）；新建看板对话框可引用模板（深拷贝 items + dimensionScope 为草稿）；任意看板可「存为模板」复用；种子模板不可删（TPL_REMOVE_SEED） |
| 边界 | site_info / material_info / service_outlet 三个子分类仍为定制区块（温控/物资/网点），其内指标暂不支持切换组件类型 |
| 验收 | 真机验证全过：模板选项展示、存为模板 toast、编辑器切换三组件后移动端渲染（趋势 canvas / 表格 8 行 / 饼图 canvas）、引用模板创建 52 组件草稿后清理；npm run build exit 0 |

### 迭代增补 v1.4：指标增删改全链路 + 维度变化健壮性（2026-12-08）

**能力增补**（编辑器第②步）：

| 操作 | 入口 | 行为 |
|---|---|---|
| 增（注册） | 「注册新指标」对话框 | registry.register，metricKey 唯一校验（MTR_DUP_KEY）；新指标无总部量级锚点 → 取数 value=null → 移动端显示「-」+暂无数据；breakdown 返回空（0 值行误导已修复） |
| 改（编辑定义） | 行内「编辑」对话框 | 编辑态指标键锁定；改名/单位/数值类型/趋势方向保存后，无覆盖的看板引用处即时联动（覆盖 > legacy 读穿 > 注册表定义 的合并顺序） |
| 删（硬删除） | 行内「删除」+确认 | registry.remove；看板中已引用条目变悬空引用（isOnline=false）→ 编辑器标红、移动端跳过，看板本身不受阻 |

**维度变化健壮性**（模拟新增「深圳分拨中心」（分拨中心×华南大区）后真机验证，已回滚）：

- 饼图/表格 breakdown 自动多一行（9 机构），看板配置零改动
- 新机构维度命中既有看板维度范围 → 自动被专属看板覆盖（零配置上线）
- 不命中任何专属看板的机构 → 回退默认看板 + 「已回退渲染」提示
- 看板 dimensionScope 存 orgTypes/regionIds/orgIds 而非机构快照 → 机构增删无需迁移看板数据

**已知限制**（后续维度管理的注意点）：

1. dimensionScope.regionIds 以大区名作为标识，大区改名会使该筛选条件孤儿化（该条件匹配不到机构；若成全部条件孤儿 → 看板命中 0 → 自动回退默认看板，不会白屏）。后续做维度管理 UI 时应改为稳定 id。
2. 维度（机构/大区）注册目前是静态代码（dimensions.ts），增删改需改代码重启；指标维度管理 UI 是后续独立迭代范围。
3. 硬删除指标不清理看板条目（保留悬空引用供恢复参考），编辑器「已选」摘要会计入「已下线」。

### 迭代增补 v1.5：指标注册模板（2026-12-09）

| 项 | 设计 |
|---|---|
| 定位 | 注册配置化的第一步：把「单位/数值类型/小数位/趋势方向/默认分类」按口径类型预制成模板，注册时一键套用，降低注册成本、减少口径误配 |
| 内置模板 | 数量类（万件·整数·正向）/ 比率类（%·1位·正向）/ 效率类（件/h·整数·正向）/ 时效类（h·1位·逆向）/ 温控类（℃·1位·逆向）/ 金额类（万元·2位·正向）；代码内固定、不可删除 |
| 自定义模板 | 注册对话框「存为模板」→ 命名保存（zto_metric_templates_v1），同名覆盖更新；内置/自定义分组展示于模板下拉 |
| 作用范围 | 套用仅预填表单，不锁死字段，保存前可继续调整；注册与编辑对话框均可套用 |
| 实现 | src/metrics-platform/metric-templates.ts（内置种子 + Pinia store + localStorage 持久化）；board-editor 注册对话框接入 |
| 验收 | 真机验证：模板下拉 6 内置项、套用「比率类」后表单预填正确（%/百分比/正向/业务-操作质量）、注册成功、存为模板后持久化并出现在下拉自定义分组；测试指标已清理 |
| 迁移 | 独立版子项目迁配置层时随 metric-templates.ts 一并迁入 |

### 迭代增补 v1.6：注册表批量导入/导出（2026-12-09）

| 项 | 设计 |
|---|---|
| 导出 | 编辑器第②步「导出」→ 下载 metric-registry-YYYY-MM-DD.json（全部指标定义，含状态/来源/时间戳） |
| 导入 | 「导入」选择 JSON → 预检条数 → 冲突模式二选一：「跳过已存在」（cancel）/「覆盖更新」（confirm）/关闭放弃；宽松校验字段归一（非法条目计入跳过明细，不阻塞整批） |
| 实现 | registry.importDefinitions（normalizeDefinition 校验归一 + ImportSummary 摘要）；board-editor 触发（Download/Upload 按钮 + 隐藏 file input + FileChooser） |
| 验收 | 真机全过：导出 52 项 JSON；同文件跳过模式 → 新增0/更新0/跳过52（含逐条明细）；覆盖模式 → 更新52；坏 JSON → 「导入失败：JSON 解析错误」toast；注册表数量终态不变 |
| 迁移 | registry.importDefinitions 随 metrics-platform 模块迁入独立版 |

**环境备注**（本次验证暴露）：本项目 Vite dev watcher 偶发漏侦测 .ts 文件变更 + 长寿命 SPA 会话（hash 路由 goto 不重载文档）叠加，会出现「页面跑旧模块」的假性 bug——排查手段：curl 服务端模块 URL 确认内容、页面 reload 强制刷新。构建产物不受影响。

### 迭代增补 v1.6：策略层（2026-12-09，S1+S2 已实施）

完整方案与实施记录见 [2026-12-09-strategy-layer-design.md](./2026-12-09-strategy-layer-design.md)。与本文的接口约定：

- 位置：指标平台与配置层之间新增策略层，只消费 `MetricQueryResult`，不取数、不改口径（实现：`src/policy-engine/`）。
- 模型：`PolicySet` = 监控对象（指标 × 机构范围）+ `PolicyRule[]`（口径 value/rate/gap/chgPct/dev7Abs/streakUnmet/isNull 等 + 比较符 + 阈值 + 等级 + 标签）；内置 6 个策略模板一键创建草稿。
- 输出：等级（critical/danger/warn/watch/good/muted）→ 固定色板 + 文本标签；看板级命中汇总条 +「只看异常」。
- 优先级：策略命中 > 条目兜底色（原 achievedColor/unachievedColor 语义不变）；同指标多命中取最严重。
- 开关：`DashboardConfig/Item.policyMode: 'auto' | 'off'`，共享策略按「指标 × 机构范围」自动命中，无命中回退现状（零迁移）。
- 页面：`/control-tower/strategy` 列表 + 三步编辑器（选对象 → 编规则 → 预览）；看板编辑器第③步加「策略」列；移动端数值色/徽章/预警条、表格与下钻同步。


### 迭代增补 v1.7：可视化组件面板（2026-12-09，已实施）

编辑器第③步的组件选择从下拉升级为**可视化组件面板**：条目行内显示组件磁贴（SVG 缩略示意 + 名称），点击弹出 2×2 面板（指标卡/趋势图/饼图/表格，各带缩略示意 + 名称 + 一句话说明，当前项高亮），点选即切换，数据模型不变（DashboardItem.widget）。

- 实现：`src/views/control-tower/widget-meta.ts`（组件元数据）+ `WidgetThumb.vue`（SVG 缩略）+ board-editor 第③步磁贴/弹层（popper-class 作用域样式）
- 验收：真机验证磁贴渲染（缩略 SVG）、面板 4 卡与当前项高亮、点选切换磁贴更新、保存后持久化 widget=pie、临时看板已清理


### 风险与应对

| 编号 | 风险 | 应对口径 |
|---|---|---|
| R-1 | localStorage 容量有限、无法多端同步 | Provider 抽象已隔离数据源，切 HttpProvider 即解决；本期明确为演示边界 |
| R-2 | 未来真实指标平台口径/维度更复杂（多时间粒度、复合维度） | MetricQuery 契约已含 dod/wow/trendSeries/breakdown；维度注册表留 regionIds/orgIds/orgTypes 三级，扩展点在 DimensionRegistry 而非看板模型 |
| R-3 | 参考原型含 20+ ECharts 图表能力，用户预期可能高于本方案 | 已列为非目标并在评审时确认；移动端保持卡片流（现有 1623 行页面已验证该形态成立） |

### 待确认问题（附建议拍板口径）

| 编号 | 问题 | 建议口径 |
|---|---|---|
| Q1 | 同一看板内不同指标是否允许不同机构范围（指标级维度）？ | 拍「否」：维度是看板级属性，理由是配置与理解成本最低，指标级维度等真实场景出现再加 |
| Q2 | 老配置工具的「温控评级标准」Tab 去留？ | 拍「保留」：作为默认看板编辑器的专属 Tab，温控数据未来接入时再评估升维 |
| Q3 | 「控制塔」菜单位置？ | 拍「独立一级菜单」：与用户「控制塔产品」定位一致，数据分析菜单下旧「移动看板」入口保留并加深链 |
| Q4 | 控制塔配置页是否需要按钮级权限？ | 拍「本期不做」：纯前端无真实权限后端，先在 permission store 预留 meta.permission 字段 |

---

## 附录

### 现状核实命令记录

- 钉盘参考文件：dws doc info/read 证实 nodeType=file、extension=html，经 drive 下载 2,133,602 字节，与本地 dashboard-config.html MD5 一致（C9347F5D9721BF992F29B6B1B15A8BAA）。
- 行数核实：dashboard-config/index.vue 739 行、mobile-dashboard/index.vue 1623 行、MetricBreakdown.vue 467 行、routes.ts 343 行、metricConfig.ts defineStore 位于 L1051。
