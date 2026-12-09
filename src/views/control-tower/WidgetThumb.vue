<template>
  <svg viewBox="0 0 48 28" class="wt-svg" aria-hidden="true">
    <!-- 指标卡：圆角框 + 数值 + 环比箭头 -->
    <template v-if="type === 'card'">
      <rect x="2" y="4" width="44" height="20" rx="3" class="wt-box" />
      <text x="20" y="19" text-anchor="middle" class="wt-num">86.4</text>
      <path d="M36 16 l4 -5 l4 5" class="wt-arrow" fill="none" />
    </template>

    <!-- 趋势图：折线 -->
    <template v-else-if="type === 'trend'">
      <polyline points="3,22 11,14 19,18 27,8 35,12 45,4" class="wt-stroke" />
    </template>

    <!-- 饼图：环形占比 -->
    <template v-else-if="type === 'pie'">
      <circle cx="24" cy="14" r="10" class="wt-pie-a" />
      <path d="M24 14 L24 4 A10 10 0 0 1 33.5 17.5 Z" class="wt-pie-b" />
    </template>

    <!-- 表格：网格 -->
    <template v-else>
      <rect x="2" y="4" width="44" height="20" rx="2" class="wt-grid-box" />
      <line x1="2" y1="11" x2="46" y2="11" class="wt-grid-line" />
      <line x1="17" y1="4" x2="17" y2="24" class="wt-grid-line" />
      <line x1="32" y1="4" x2="32" y2="24" class="wt-grid-line" />
    </template>
  </svg>
</template>

<script setup lang="ts">
defineProps<{ type: string }>()
</script>

<style scoped lang="scss">
.wt-svg {
  width: 48px;
  height: 28px;
  display: block;

  .wt-box, .wt-grid-box {
    fill: #f0fdfa;
    stroke: #99f6e4;
    stroke-width: 1.5;
  }
  .wt-num {
    font-size: 9px;
    font-weight: 700;
    fill: #0f766e;
  }
  .wt-arrow {
    stroke: #dc2626;
    stroke-width: 2;
  }
  .wt-stroke {
    fill: none;
    stroke: #0e8f8f;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .wt-pie-a {
    fill: #99f6e4;
  }
  .wt-pie-b {
    fill: #0284c7;
  }
  .wt-grid-line {
    stroke: #99f6e4;
    stroke-width: 1.2;
  }
}
</style>
