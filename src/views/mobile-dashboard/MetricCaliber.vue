<template>
  <el-popover placement="bottom-end" trigger="click" :width="290" popper-class="caliber-popper">
    <template #reference>
      <span
        :class="['caliber-btn', variant === 'inline' ? 'is-inline' : 'is-sup']"
        role="button"
        tabindex="0"
        :aria-label="`${name} 口径说明`"
        :title="`${name} 口径说明（点按查看）`"
        @click.stop
        @keydown.enter.stop.prevent="openByKeyboard"
        @keydown.space.stop.prevent="openByKeyboard"
      >
        <el-icon><QuestionFilled /></el-icon>
      </span>
    </template>

    <div class="caliber-body">
      <div class="caliber-title">{{ name }}</div>
      <div v-for="row in rows" :key="row.k" class="caliber-row">
        <span class="row-k">{{ row.k }}</span>
        <span class="row-v" :class="{ 'is-mono': row.mono }">{{ row.v }}</span>
      </div>
      <div v-if="!def" class="caliber-missing">该指标在指标平台中不存在（可能已被删除）</div>
    </div>
  </el-popover>
</template>

<script setup lang="ts">
/**
 * 指标口径说明：卡片右上角「?」，点按弹出指标平台注册的口径信息。
 * 点击不冒泡，避免触发卡片本身的趋势展开。
 */
import { computed } from 'vue'
import { QuestionFilled } from '@element-plus/icons-vue'
import { useMetricRegistryStore } from '@/metrics-platform/registry'

const props = withDefaults(
  defineProps<{ metricKey: string; name: string; /** sup=名称右上角上标；inline=组件卡片头部行内 */ variant?: 'sup' | 'inline' }>(),
  { variant: 'sup' }
)

const registryStore = useMetricRegistryStore()
const def = computed(() => registryStore.findByKey(props.metricKey))

const SUB_LABELS: Record<string, string> = {
  operation_volume: '操作量',
  operation_quality: '操作质量',
  transport_quality: '运输质量',
  site_info: '场地信息',
  material_info: '物资信息',
  service_outlet: '服务网点'
}

const rows = computed(() => {
  const d = def.value
  if (!d) return []
  const vt =
    d.valueType === 'percent'
      ? '百分比'
      : d.valueType === 'int'
        ? '整数'
        : `小数（${d.valueDecimals} 位）`
  return [
    { k: '指标键', v: d.metricKey, mono: true },
    { k: '单位', v: d.unit || '-' },
    { k: '数值类型', v: vt },
    { k: '趋势方向', v: d.trendType === 'negative' ? '逆向（减少为好）' : '正向（增加为好）' },
    { k: '数据口径', v: d.sourceSystem || '-' },
    {
      k: '所属分类',
      v: `${d.category === 'basic' ? '基础数据' : '业务数据'} · ${SUB_LABELS[d.subCategory] ?? d.subCategory}`
    },
    { k: '注册状态', v: d.status === 'online' ? '在线' : '已下线' }
  ]
})

const openByKeyboard = (e: Event) => {
  const el = e.currentTarget as HTMLElement | null
  el?.click()
}
</script>

<style scoped lang="scss">
.caliber-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  color: #94a3b8;
  cursor: pointer;
  transition: color 0.2s;

  &.is-sup {
    align-self: flex-start;
    flex-shrink: 0;
    margin-top: -2px;
    font-size: 11px;
  }

  &.is-inline {
    flex-shrink: 0;
    align-self: center;
    font-size: 13px;
  }

  &:hover {
    color: #0e8f8f;
  }

  &:focus-visible {
    outline: 2px solid #0e8f8f;
    outline-offset: 1px;
    border-radius: 2px;
  }
}

.caliber-body {
  .caliber-title {
    font-size: 13px;
    font-weight: 600;
    color: rgba(0, 0, 0, 0.8);
    margin-bottom: 8px;
  }

  .caliber-row {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 12px;
    line-height: 20px;

    & + .caliber-row {
      border-top: 1px solid #f1f5f9;
    }

    .row-k {
      flex: 0 0 64px;
      color: #94a3b8;
    }

    .row-v {
      flex: 1;
      color: #334155;
      word-break: break-all;

      &.is-mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
      }
    }
  }

  .caliber-missing {
    margin-top: 8px;
    font-size: 12px;
    color: #dc2626;
  }
}
</style>
