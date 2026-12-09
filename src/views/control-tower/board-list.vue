<template>
  <div class="board-list-container">
    <div class="page-header">
      <div class="header-left">
        <h2 class="title">控制塔看板配置</h2>
        <p class="subtitle">
          接入指标平台，按「维度范围 × 指标集合」配置移动端可视化看板；启用后移动端按机构视角自动命中渲染。
        </p>
      </div>
      <div class="header-right">
        <el-button :icon="Cellphone" @click="goMobile">查看移动看板</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreateDialog">新建看板</el-button>
      </div>
    </div>

    <div class="board-grid">
      <el-card
        v-for="board in sortedBoards"
        :key="board.id"
        class="board-card"
        :class="{ 'is-system': board.isSystem }"
        shadow="hover"
      >
        <template #header>
          <div class="bc-header">
            <div class="bc-title">
              <span class="name">{{ board.name }}</span>
              <el-tag v-if="board.isSystem" size="small" type="primary" effect="dark">默认</el-tag>
            </div>
            <el-tag
              size="small"
              effect="light"
              :type="board.status === 'enabled' ? 'success' : board.status === 'draft' ? 'info' : 'warning'"
            >
              {{ statusLabel(board.status) }}
            </el-tag>
          </div>
        </template>

        <div class="bc-body">
          <div class="bc-row">
            <span class="lbl">维度范围</span>
            <span class="val">{{ dashboardStore.describeScope(board.dimensionScope) }}</span>
          </div>
          <div class="bc-row">
            <span class="lbl">指标 / 命中机构</span>
            <span class="val">
              {{ resolveCount(board.id) }} 项指标 · 命中 {{ dashboardStore.matchedOrgIds(board.dimensionScope).length }} 家机构
            </span>
          </div>
          <div class="bc-row">
            <span class="lbl">更新时间</span>
            <span class="val">{{ board.updatedAt }}</span>
          </div>
        </div>

        <div class="bc-footer">
          <el-button link type="primary" :icon="Edit" @click="goEditor(board.id)">编辑</el-button>
          <el-button link :icon="CopyDocument" @click="handleDuplicate(board)">复制</el-button>
          <el-button link :icon="Files" @click="openSaveTemplateDialog(board)">存为模板</el-button>
          <el-button
            v-if="board.status !== 'enabled'"
            link
            type="success"
            :icon="VideoPlay"
            @click="handleEnable(board)"
          >启用</el-button>
          <el-button
            v-else
            link
            type="warning"
            :icon="VideoPause"
            @click="handleDisable(board)"
          >停用</el-button>
          <el-button
            link
            type="danger"
            :icon="Delete"
            :disabled="!!board.isSystem"
            @click="handleRemove(board)"
          >删除</el-button>
        </div>
      </el-card>
    </div>

    <div v-if="sortedBoards.length === 0" class="empty-tip">
      <el-empty description="暂无看板，点击右上角「新建看板」开始配置" />
    </div>

    <!-- 新建看板对话框：支持引用布局模板快速创建 -->
    <el-dialog v-model="createDialogVisible" title="新建看板" width="480px" destroy-on-close>
      <el-form label-width="90px">
        <el-form-item label="看板名称" required>
          <el-input v-model="createForm.name" placeholder="如：华南中心日管控" maxlength="30" show-word-limit />
        </el-form-item>
        <el-form-item label="布局模板">
          <el-select v-model="createForm.templateId" style="width: 100%" placeholder="选择布局模板（可留空）">
            <el-option label="空白看板（从头配置）" value="" />
            <el-option
              v-for="tpl in dashboardStore.templates"
              :key="tpl.id"
              :label="`${tpl.name}（${tpl.items.length} 个组件）`"
              :value="tpl.id"
            />
          </el-select>
          <div v-if="selectedTemplateDesc" class="tpl-desc">{{ selectedTemplateDesc }}</div>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="createForm.description" type="textarea" :rows="2" placeholder="看板用途说明（可选）" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!createForm.name.trim()" @click="handleCreate">创建并进入编辑器</el-button>
      </template>
    </el-dialog>

    <!-- 存为模板对话框 -->
    <el-dialog v-model="tplDialogVisible" title="保存为布局模板" width="440px" destroy-on-close>
      <el-form label-width="90px">
        <el-form-item label="模板名称" required>
          <el-input v-model="tplForm.name" placeholder="如：华南中心管控布局" maxlength="30" show-word-limit />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="tplForm.description" type="textarea" :rows="2" placeholder="模板用途说明（可选）" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="tplDialogVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!tplForm.name.trim()" @click="handleSaveTemplate">保存模板</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import { Plus, Edit, CopyDocument, Delete, VideoPlay, VideoPause, Cellphone, Files } from '@element-plus/icons-vue'
import { useDashboardStore, type DashboardConfig, type BoardStatus } from '@/store/modules/dashboardConfig'

const router = useRouter()
const dashboardStore = useDashboardStore()

const sortedBoards = computed(() =>
  [...dashboardStore.boards].sort((a, b) => a.sortOrder - b.sortOrder)
)

const statusLabel = (status: BoardStatus) =>
  status === 'enabled' ? '启用中' : status === 'draft' ? '草稿' : '已停用'

const resolveCount = (boardId: string) => dashboardStore.resolveItems(boardId).length

// ---------- 新建（支持引用布局模板） ----------
const createDialogVisible = ref(false)
const createForm = reactive({ name: '', description: '', templateId: '' })

const selectedTemplateDesc = computed(() => {
  if (!createForm.templateId) return ''
  const tpl = dashboardStore.templates.find(t => t.id === createForm.templateId)
  return tpl?.description ?? ''
})

const openCreateDialog = () => {
  createForm.name = ''
  createForm.description = ''
  createForm.templateId = ''
  createDialogVisible.value = true
}

const handleCreate = () => {
  const board = dashboardStore.createBoardFromTemplate({
    name: createForm.name.trim(),
    description: createForm.description.trim() || undefined,
    templateId: createForm.templateId || undefined
  })
  createDialogVisible.value = false
  ElMessage.success(
    createForm.templateId
      ? `已引用模板创建「${board.name}」（草稿，含 ${board.items.length} 个组件），进入编辑器`
      : '看板已创建（草稿），进入编辑器'
  )
  router.push(`/control-tower/config/${board.id}`)
}

// ---------- 存为模板 ----------
const tplDialogVisible = ref(false)
const tplForm = reactive({ boardId: '', name: '', description: '' })

const openSaveTemplateDialog = (board: DashboardConfig) => {
  tplForm.boardId = board.id
  tplForm.name = `${board.name}布局`
  tplForm.description = `来自看板「${board.name}」的布局快照`
  tplDialogVisible.value = true
}

const handleSaveTemplate = () => {
  const tpl = dashboardStore.saveAsTemplate(tplForm.boardId, tplForm.name, tplForm.description.trim() || undefined)
  if (tpl) {
    tplDialogVisible.value = false
    ElMessage.success(`布局模板「${tpl.name}」已保存，新建看板时可快速引用`)
  }
}

// ---------- 操作 ----------
const goEditor = (id: string) => router.push(`/control-tower/config/${id}`)
const goMobile = () => router.push('/mobile-dashboard')

const handleDuplicate = (board: DashboardConfig) => {
  const copy = dashboardStore.duplicateBoard(board.id)
  if (copy) ElMessage.success(`已复制为「${copy.name}」（草稿）`)
}

const handleEnable = (board: DashboardConfig) => {
  try {
    dashboardStore.enableBoard(board.id)
    ElMessage.success(`「${board.name}」已启用，移动端即时生效`)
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

const handleDisable = (board: DashboardConfig) => {
  dashboardStore.disableBoard(board.id)
  ElMessage.success(`「${board.name}」已停用`)
}

const handleRemove = (board: DashboardConfig) => {
  ElMessageBox.confirm(
    `确定删除看板「${board.name}」吗？删除后不可恢复。`,
    '删除确认',
    { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' }
  ).then(() => {
    try {
      dashboardStore.removeBoard(board.id)
      ElMessage.success('看板已删除')
    } catch (e: any) {
      const msg =
        e?.message === 'BD_REMOVE_ENABLED'
          ? '启用中的看板不可删除，请先停用'
          : '系统默认看板不可删除'
      ElMessage.warning(msg)
    }
  }).catch(() => {})
}
</script>

<style scoped lang="scss">
.board-list-container {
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

    .header-left {
      .title {
        font-size: 18px;
        font-weight: 600;
        color: rgba(0, 0, 0, 0.85);
        margin: 0 0 6px 0;
      }
      .subtitle {
        font-size: 13px;
        color: #909399;
        margin: 0;
      }
    }
    .header-right {
      display: flex;
      gap: 12px;
    }
  }

  .board-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
    gap: 16px;

    .board-card {
      border-radius: 10px;
      border: 1px solid #e2e8f0;

      &.is-system {
        border-color: rgba(0, 190, 190, 0.45);
      }

      :deep(.el-card__header) {
        padding: 12px 16px;
        background: #fafafa;
        border-radius: 10px 10px 0 0;
      }

      .bc-header {
        display: flex;
        justify-content: space-between;
        align-items: center;

        .bc-title {
          display: flex;
          align-items: center;
          gap: 8px;

          .name {
            font-size: 15px;
            font-weight: 700;
            color: #1e293b;
          }
        }
      }

      .bc-body {
        display: flex;
        flex-direction: column;
        gap: 8px;

        .bc-row {
          display: flex;
          gap: 10px;
          font-size: 13px;

          .lbl {
            flex: 0 0 92px;
            color: #94a3b8;
          }
          .val {
            color: #334155;
          }
        }
      }

      .bc-footer {
        display: flex;
        justify-content: flex-end;
        gap: 2px;
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid #f1f5f9;
      }
    }
  }

  .tpl-desc {
    font-size: 11px;
    color: #94a3b8;
    line-height: 16px;
    margin-top: 4px;
  }

  .empty-tip {
    background: #fff;
    border-radius: 8px;
    padding: 40px 0;
  }
}
</style>
