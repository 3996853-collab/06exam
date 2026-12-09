<template>
  <div class="ct-shell">
    <header class="ct-header">
      <div class="brand">
        <span class="logo">CT</span>
        <div class="title-wrap">
          <h1 class="title">物流控制塔 · 独立版</h1>
          <p class="subtitle">指标平台底座已就绪 —— 注册表 / 维度注册 / 统一取数服务</p>
        </div>
      </div>
      <el-tag type="success" effect="dark">骨架 v0.1.0</el-tag>
    </header>

    <main class="ct-main">
      <!-- 取数冒烟：验证 Provider 链路 -->
      <el-card class="smoke-card" shadow="never">
        <template #header>
          <div class="card-head">
            <span>取数冒烟（MockProvider · 广州分拨中心 · 昨日）</span>
            <el-button size="small" type="primary" plain :icon="Refresh" @click="runSmoke">重新取数</el-button>
          </div>
        </template>
        <div v-if="smokeRows.length > 0" class="smoke-grid">
          <div v-for="row in smokeRows" :key="row.metricKey" class="smoke-item">
            <span class="smoke-name">{{ row.displayName }}</span>
            <span class="smoke-val">
              {{ row.value ?? '-' }} <span class="smoke-unit">{{ row.unit }}</span>
            </span>
            <span class="smoke-target">目标 {{ row.targetValue ?? '-' }}</span>
          </div>
        </div>
        <div v-else class="smoke-empty">点击「重新取数」验证查询链路</div>
      </el-card>

      <div class="grid-2">
        <!-- 指标注册表 -->
        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <span>指标注册表（{{ registryStore.definitions.length }}）</span>
              <el-tag size="small" effect="plain">zto_metric_registry_v1</el-tag>
            </div>
          </template>
          <el-table :data="registryStore.definitions" size="small" max-height="360">
            <el-table-column label="指标键" prop="metricKey" min-width="180" />
            <el-table-column label="显示名" prop="displayName" min-width="130" />
            <el-table-column label="单位" prop="unit" width="80" />
            <el-table-column label="分类" width="90">
              <template #default="{ row }">{{ row.category === 'business' ? '业务' : '基础' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="80" align="center">
              <template #default="{ row }">
                <el-tag size="small" :type="row.status === 'online' ? 'success' : 'danger'" effect="plain">
                  {{ row.status === 'online' ? '在线' : '下线' }}
                </el-tag>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <!-- 维度注册 -->
        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <span>维度注册 · 机构树（{{ ORG_LIST.length }}）</span>
              <el-tag size="small" effect="plain">dimensions.ts</el-tag>
            </div>
          </template>
          <el-table :data="ORG_LIST" size="small" max-height="360">
            <el-table-column label="机构" prop="name" min-width="140" />
            <el-table-column label="类型" width="100" align="center">
              <template #default="{ row }">{{ ORG_TYPE_LABELS[row.type] }}</template>
            </el-table-column>
            <el-table-column label="大区" prop="region" width="110" />
            <el-table-column label="量级锚点" prop="ratio" width="90" align="right" />
          </el-table>
        </el-card>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Refresh } from '@element-plus/icons-vue'
import { useMetricRegistryStore } from '@/metrics-platform/registry'
import { useMetricQueryStore } from '@/metrics-platform/query-service'
import { ORG_LIST, ORG_TYPE_LABELS } from '@/metrics-platform/dimensions'

const registryStore = useMetricRegistryStore()
const queryStore = useMetricQueryStore()

const smokeRows = ref<{ metricKey: string; displayName: string; unit: string; value: number | null; targetValue: number | null }[]>([])

const runSmoke = async () => {
  const keys = registryStore.listOnline().map(d => d.metricKey)
  const yd = new Date(Date.now() - 24 * 3600 * 1000)
  const date = `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, '0')}-${String(yd.getDate()).padStart(2, '0')}`
  await queryStore.ensureQuery(keys, 'gz-hub', date)
  smokeRows.value = keys.map(key => {
    const r = queryStore.getResult(key)
    const def = registryStore.findByKey(key)
    return {
      metricKey: key,
      displayName: def?.displayName ?? key,
      unit: def?.unit ?? '',
      value: r?.value ?? null,
      targetValue: r?.targetValue ?? null
    }
  })
}

onMounted(() => {
  runSmoke()
})
</script>

<style scoped lang="scss">
.ct-shell {
  min-height: 100vh;
  background: #f0f2f5;

  .ct-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #fff;
    padding: 16px 24px;
    border-bottom: 1px solid #e4e7ed;

    .brand {
      display: flex;
      align-items: center;
      gap: 12px;

      .logo {
        width: 42px;
        height: 42px;
        border-radius: 10px;
        background: linear-gradient(135deg, #00bebe, #0284c7);
        color: #fff;
        font-weight: 800;
        font-size: 16px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .title-wrap {
        .title {
          margin: 0;
          font-size: 18px;
          font-weight: 700;
          color: rgba(0, 0, 0, 0.85);
        }
        .subtitle {
          margin: 2px 0 0;
          font-size: 12px;
          color: #909399;
        }
      }
    }
  }

  .ct-main {
    padding: 20px 24px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 1200px;
    margin: 0 auto;
  }

  .smoke-card,
  .grid-2 .el-card {
    border-radius: 10px;
  }

  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-weight: 600;
    color: #1e293b;
  }

  .smoke-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 12px;

    .smoke-item {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 14px;
      display: flex;
      flex-direction: column;
      gap: 2px;

      .smoke-name {
        font-size: 12px;
        color: #64748b;
      }
      .smoke-val {
        font-size: 20px;
        font-weight: 700;
        color: #0f172a;
        font-variant-numeric: tabular-nums;

        .smoke-unit {
          font-size: 12px;
          font-weight: 400;
          color: #94a3b8;
          margin-left: 2px;
        }
      }
      .smoke-target {
        font-size: 11px;
        color: #94a3b8;
      }
    }
  }

  .smoke-empty {
    padding: 28px 0;
    text-align: center;
    color: #94a3b8;
    font-size: 13px;
  }

  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;

    @media (max-width: 960px) {
      grid-template-columns: 1fr;
    }
  }
}
</style>
