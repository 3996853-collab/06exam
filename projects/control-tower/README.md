# 物流控制塔 · 独立版

控制塔产品从 06exam 主应用（vue-admin）独立演进的子项目。同栈：Vue 3 + TypeScript + Vite + Element Plus + Pinia + ECharts。

## 与 06exam 的关系

| 阶段 | 说明 |
|---|---|
| 当前（骨架 v0.1.0） | 指标平台底座已迁入并解耦：注册表 / 维度注册 / 取数服务（Mock + Http Provider 预留），种子数据本地化（src/metrics-platform/seed.ts） |
| 下一步 | 迁移配置层（看板 CRUD + 三步编辑器 + 布局模板）与可视化层（移动看板 + widgets 组件） |
| 收尾 | HttpMetricsProvider 接真实指标后端，废弃 seed.ts 与 MockProvider |

设计文档与验收记录见主应用仓库：`docs/plans/2026-12-08-control-tower-design.md`（06exam）。

## 目录结构

```
projects/control-tower/
├── package.json / vite.config.ts / tsconfig.json / index.html
└── src/
    ├── main.ts / App.vue            # 入口 + 骨架首页（注册表/维度/取数冒烟）
    ├── utils/metricSeries.ts        # 种子随机序列工具
    └── metrics-platform/            # 指标平台底座（与主应用同构，已解耦）
        ├── types.ts                 # DTO 契约（= 未来 REST API 形状）
        ├── dimensions.ts            # 维度注册：机构树 / 大区
        ├── seed.ts                  # 独立版种子数据（接后端后废弃）
        ├── registry.ts              # 指标注册表（Pinia，localStorage v1）
        ├── query-service.ts         # 统一取数服务（响应式缓存）
        └── providers/               # Mock（本期）/ Http（预留）
```

## 脚本

```bash
cd projects/control-tower
npm install
npm run dev      # http://localhost:5275
npm run build
npm run preview
```

## 约定

- localStorage key 延续 `zto_*` 前缀，与主应用不冲突（同源部署时注意区分版本号）
- Provider 切换点：`src/metrics-platform/query-service.ts` 的 `createDefaultProvider()`
- 架构约束与核心原则见设计文档第三节（指标唯一来源 / 一机构一看板 / 定义与展示分离）
