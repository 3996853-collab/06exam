<template>
  <div class="strategy-list-container">
    <div class="page-header">
      <div class="header-left">
        <h1 class="page-title">策略层 · 指标监控策略</h1>
        <span class="page-subtitle">选择指标 → 配置阈值 → 输出等级色 / 标签 / 看板预警</span>
      </div>
      <div class="header-right">
        <el-button :icon="Collection" @click="presetDialogVisible = true">从模板创建</el-button>
        <el-button type="primary" :icon="Plus" @click="handleCreate">新建策略</el-button>
      </div>
    </div>

    <el-alert type="info" :closable="false" show-icon class="scope-alert">
      <template #title>
        策略是共享资产：按「指标 + 机构范围」自动命中所有看板；看板可整体关闭策略。命中时优先于条目兜底色，无命中回退现状。
      </template>
    </el-alert>

    <el-card shadow="never" class="table-card">
      <el-table v-if="policies.length > 0" :data="policies" row-key="id" stripe>
        <el-table-column label="策略名称" min-width="200">
          <template #default="{ row }">
            <div class="name-cell">
              <span class="policy-name">{{ row.name }}</span>
              <el-tag v-if="row.presetId" size="small" type="info" effect="plain">模板</el-tag>
            </div>
            <div v-if="row.description" class="policy-desc">{{ row.description }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="130" align="center">
          <template #default="{ row }">
            <el-switch
              :model-value="row.status === 'enabled'"
              inline-prompt
              active-text="启用"
              inactive-text="停用"
              @change="(val: any) => handleToggle(row, !!val)"
            />
            <el-tag
              v-if="row.status === 'draft'"
              size="small"
              type="info"
              effect="plain"
              class="draft-tag"
            >
              草稿
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="监控指标" width="100" align="center">
          <template #default="{ row }">{{ row.metricKeys.length }} 项</template>
        </el-table-column>
        <el-table-column label="规则" width="90" align="center">
          <template #default="{ row }">
            {{ row.rules.filter((r: PolicyRule) => r.isActive).length }} /
            {{ row.rules.length }}
          </template>
        </el-table-column>
        <el-table-column label="机构范围" min-width="150">
          <template #default="{ row }">{{ policyStore.describeScope(row.orgScope) }}</template>
        </el-table-column>
        <el-table-column label="优先级" width="85" align="center" prop="priority" />
        <el-table-column label="更新时间" width="115" prop="updatedAt" />
        <el-table-column label="操作" width="210" align="center">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="goEdit(row.id)">编辑</el-button>
            <el-button link type="primary" size="small" @click="handleDuplicate(row.id)">复制</el-button>
            <el-button link type="danger" size="small" @click="handleRemove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-empty v-else description="还没有策略。可以新建，或从模板快速创建">
        <el-button type="primary" :icon="Plus" @click="handleCreate">新建策略</el-button>
        <el-button :icon="Collection" @click="presetDialogVisible = true">从模板创建</el-button>
      </el-empty>
    </el-card>

    <el-dialog v-model="presetDialogVisible" title="从模板创建策略" width="760px">
      <div class="preset-grid">
        <div v-for="preset in policyStore.presets" :key="preset.id" class="preset-card">
          <div class="preset-head">
            <span class="preset-name">{{ preset.name }}</span>
            <el-tag size="small" type="info" effect="plain">{{ preset.rules.length }} 条规则</el-tag>
          </div>
          <p class="preset-desc">{{ preset.description }}</p>
          <p class="preset-scope">适用：{{ preset.metricFilterLabel }}</p>
          <el-button size="small" type="primary" plain @click="handleCreateFromPreset(preset.id)">创建草稿</el-button>
        </div>
      </div>
      <template #footer>
        <el-button @click="presetDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import { Collection, Plus } from '@element-plus/icons-vue'
import { usePolicyStore } from '@/policy-engine/store'
import type { PolicyRule, PolicySet } from '@/policy-engine/types'

const router = useRouter()
const policyStore = usePolicyStore()

const policies = policyStore.policies
const presetDialogVisible = ref(false)

const goEdit = (id: string) => router.push(`/control-tower/strategy/${id}`)

const handleCreate = () => {
  const policy = policyStore.create({ name: '未命名策略' })
  goEdit(policy.id)
}

const handleCreateFromPreset = (presetId: string) => {
  try {
    const policy = policyStore.createFromPreset(presetId)
    presetDialogVisible.value = false
    ElMessage.success(`已从模板创建「${policy.name}」，请确认阈值后启用`)
    goEdit(policy.id)
  } catch (e: any) {
    if (e?.message === 'POL_PRESET_NO_METRIC') {
      ElMessage.warning('当前注册表中没有符合该模板适用范围的在线指标')
      return
    }
    ElMessage.error('模板创建失败')
  }
}

const showEnableReasons = (reasons: string[]) => {
  ElNotification({
    title: '启用校验未通过',
    message: reasons.map((r, i) => `${i + 1}. ${r}`).join('<br/>'),
    dangerouslyUseHTMLString: true,
    type: 'warning'
  })
}

const handleToggle = (policy: PolicySet, enable: boolean) => {
  try {
    policyStore.setStatus(policy.id, enable ? 'enabled' : 'disabled')
    ElMessage.success(enable ? '策略已启用，看板即时生效' : '策略已停用')
  } catch (e: any) {
    showEnableReasons(e?.reasons ?? ['启用失败'])
  }
}

const handleDuplicate = (id: string) => {
  const copy = policyStore.duplicate(id)
  if (copy) ElMessage.success(`已复制为草稿「${copy.name}」`)
}

const handleRemove = (policy: PolicySet) => {
  ElMessageBox.confirm(
    `确定删除策略「${policy.name}」吗？删除后相关指标回退条目兜底色。`,
    '删除策略',
    { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' }
  )
    .then(() => {
      policyStore.remove(policy.id)
      ElMessage.success('策略已删除')
    })
    .catch((e: any) => {
      if (e?.message === 'POL_REMOVE_ENABLED') {
        ElMessage.warning('启用中的策略不可删除，请先停用')
      }
    })
}
</script>

<style scoped lang="scss">
.strategy-list-container {
  padding: 20px 24px;
  background-color: #f0f2f5;
  min-height: calc(100vh - 84px);

  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #fff;
    padding: 16px 20px;
    border-radius: 8px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
    margin-bottom: 16px;

    .page-title {
      margin: 0 0 4px;
      font-size: 16px;
      font-weight: 600;
      color: rgba(0, 0, 0, 0.8);
    }

    .page-subtitle {
      font-size: 12px;
      color: #64748b;
    }

    .header-right {
      display: flex;
      gap: 12px;
    }
  }

  .scope-alert {
    margin-bottom: 16px;
  }

  .table-card {
    border-radius: 8px;
  }

  .name-cell {
    display: flex;
    align-items: center;
    gap: 8px;

    .policy-name {
      font-weight: 500;
      color: rgba(0, 0, 0, 0.8);
    }
  }

  .policy-desc {
    margin-top: 4px;
    font-size: 12px;
    color: #64748b;
    line-height: 18px;
  }

  .draft-tag {
    margin-left: 6px;
  }

  .preset-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 14px;

    .preset-card {
      border: 1px solid rgb(235, 238, 245);
      border-radius: 8px;
      padding: 14px 16px;
      background: #fbfcfd;

      .preset-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 8px;

        .preset-name {
          font-size: 14px;
          font-weight: 600;
          color: rgba(0, 0, 0, 0.8);
        }
      }

      .preset-desc {
        margin: 0 0 6px;
        font-size: 12px;
        color: #475569;
        line-height: 18px;
      }

      .preset-scope {
        margin: 0 0 12px;
        font-size: 12px;
        color: #64748b;
      }
    }
  }
}
</style>
