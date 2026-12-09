<template>
  <div class="mobile-dashboard-page">
    <!-- PC Top Navigation / Control Bar -->
    <div class="control-bar">
      <div class="bar-left">
        <el-icon class="icon"><Cellphone /></el-icon>
        <span class="title">小程序移动端指标看板</span>
        <el-tag size="small" type="success" effect="light" class="tag">T+1 跑批数据 (出站T-2)</el-tag>
      </div>

      <div class="bar-right">
        <!-- 看板切换器：全部启用看板，范围外加说明；清除回自动匹配 -->
        <el-select
          v-model="boardSelectValue"
          size="small"
          class="board-select"
          placeholder="自动匹配看板"
          clearable
        >
          <el-option v-for="b in selectableBoards" :key="b.id" :label="boardOptionLabel(b)" :value="b.id" />
        </el-select>

        <!-- 视图模式切换 -->
        <el-radio-group v-model="viewMode" size="small">
          <el-radio-button label="mobile">真机模拟 (390px)</el-radio-button>
          <el-radio-button label="responsive">响应式平铺</el-radio-button>
        </el-radio-group>

        <!-- 进入总部配置工具 -->
        <el-button size="small" type="primary" plain :icon="Setting" @click="goToConfig">
          总部配置工具
        </el-button>
      </div>
    </div>

    <!-- 无命中看板时的回退提示（一机构一看板原则的兜底） -->
    <div v-if="isFallbackBoard" class="fallback-banner">
      <el-tag size="small" type="info" effect="plain">默认看板</el-tag>
      <span>当前机构未命中专属看板，已回退渲染「{{ activeBoard.board?.name }}」</span>
    </div>

    <!-- Main Container -->
    <div class="content-wrapper" :class="{ 'is-mobile-frame': viewMode === 'mobile' }">
      <div class="phone-shell">
        <!-- 1. 小程序顶部状态栏 -->
        <div class="phone-status-bar">
          <span class="time">{{ currentClock }}</span>
          <div class="notch-camera"></div>
          <div class="status-icons">
            <span class="signal">5G</span>
            <span class="battery">100%</span>
          </div>
        </div>

        <!-- 2. 小程序原生导航栏带微信胶囊 -->
        <div class="mini-app-navbar">
          <div class="nav-title-area">
            <div class="org-badge-wrap" @click="showOrgDrawer = true">
              <span class="nav-title">{{ currentOrg.name }}</span>
              <el-icon class="arrow"><ArrowDown /></el-icon>
            </div>
            <span class="nav-subtitle">
              {{ currentOrg.region }} · 归档
              <span class="phone-date-wrap">
                <el-date-picker
                  v-model="selectedDate"
                  type="date"
                  size="small"
                  value-format="YYYY-MM-DD"
                  :clearable="false"
                  :disabled-date="disableOutOf31"
                  class="phone-date-picker"
                  placeholder="归档日期"
                />
              </span>
              (T-1)
            </span>
          </div>
          <div class="wechat-capsule">
            <span class="capsule-dots">•••</span>
            <span class="capsule-divider"></span>
            <span class="capsule-circle">○</span>
          </div>
        </div>

        <!-- 当前非总部机构时的提示 Banner -->
        <div v-if="!isHeadquarter" class="branch-view-banner">
          <div class="bb-left">
            <el-tag size="small" type="warning" effect="dark">分机构数据</el-tag>
            <span class="bb-txt">当前查看：<b>{{ currentOrg.name }}</b> 独立运营指标</span>
          </div>
          <el-button link size="small" type="primary" @click="metricStore.currentOrgId = 'hq'">
            返回总部视角
          </el-button>
        </div>

        <!-- 策略预警汇总条：命中预警及以上时提示，可只看异常 -->
        <div v-if="abnormalCount > 0" class="policy-alert-bar">
          <div class="pa-left">
            <span class="pa-dot"></span>
            <span class="pa-text">{{ abnormalCount }} 项指标触发预警</span>
          </div>
          <el-button link size="small" class="pa-action" @click="onlyAbnormal = !onlyAbnormal">
            {{ onlyAbnormal ? '显示全部' : '只看异常' }}
          </el-button>
        </div>

        <!-- 4. 顶部 2 栏切换：业务信息 vs 基础信息 -->
        <div class="top-segmented-bar">
          <div
            class="segment-item"
            :class="{ 'active': activeMainTab === 'business' }"
            @click="switchMainTab('business')"
          >
            <el-icon class="seg-icon"><DataAnalysis /></el-icon>
            <span>业务信息</span>
            <div v-if="activeMainTab === 'business'" class="active-indicator"></div>
          </div>
          <div
            class="segment-item"
            :class="{ 'active': activeMainTab === 'basic' }"
            @click="switchMainTab('basic')"
          >
            <el-icon class="seg-icon"><Files /></el-icon>
            <span>基础信息</span>
            <div v-if="activeMainTab === 'basic'" class="active-indicator"></div>
          </div>
        </div>

        <!-- 5. 可滚动卡片内容区 -->
        <div class="cards-scroll-body" ref="scrollContainer">
          <!-- 业务数据分类 -->
          <template v-if="activeMainTab === 'business'">
            <div class="category-header-banner">
              <div class="banner-title">
                <span class="dot"></span>
                <span>{{ currentSubCategoryTitle }}</span>
              </div>
            </div>

            <!-- 顶部固定趋势抽屉：点击任意指标卡在顶部显示该指标近30天走势（无动画） -->
            <div v-if="activeTrendKey" class="trend-drawer">
              <div class="trend-head">
                <div class="trend-title">
                  <span class="metric-name">{{ trendMetric?.displayName }}</span>
                  <span class="trend-range">近30天</span>
                </div>
                <span class="trend-close" role="button" aria-label="关闭趋势" @click="closeTrend">×</span>
              </div>
              <div class="trend-chart-box" ref="trendChartEl"></div>
            </div>

            <div v-if="currentMetricList.length === 0" class="empty-tip">
              <el-empty description="暂无该分类的指标数据" />
            </div>

            <!-- 看板条目：按组件类型渲染（趋势图 / 饼图 / 表格 / 默认紧凑指标卡） -->
            <template v-for="item in currentMetricList" :key="item.id">
              <!-- 趋势图组件 -->
              <div v-if="item.widget === 'trend'" class="metric-card widget-card">
                <div class="widget-head">
                  <span class="metric-name">{{ item.displayName }}</span>
                  <span class="widget-sub">近30天趋势 · 单位 {{ item.unit }}</span>
                  <MetricCaliber variant="inline" :metric-key="item.metricKey" :name="item.displayName" />
                </div>
                <TrendWidget :item="item" />
              </div>

              <!-- 饼图组件（各机构分布） -->
              <div v-else-if="item.widget === 'pie'" class="metric-card widget-card">
                <div class="widget-head">
                  <span class="metric-name">{{ item.displayName }}</span>
                  <span class="widget-sub">各机构分布 · 单位 {{ item.unit }}</span>
                  <MetricCaliber variant="inline" :metric-key="item.metricKey" :name="item.displayName" />
                </div>
                <PieWidget
                  v-if="(breakdownMap[item.metricKey] ?? []).length > 0"
                  :item="item"
                  :rows="breakdownMap[item.metricKey] ?? []"
                />
                <div v-else class="widget-empty">各机构分布加载中…</div>
              </div>

              <!-- 表格组件（各机构明细） -->
              <div v-else-if="item.widget === 'table'" class="metric-card widget-card">
                <div class="widget-head">
                  <span class="metric-name">{{ item.displayName }}</span>
                  <span class="widget-sub">各机构明细</span>
                  <MetricCaliber variant="inline" :metric-key="item.metricKey" :name="item.displayName" />
                </div>
                <TableWidget :item="item" :rows="breakdownMap[item.metricKey] ?? []" />
              </div>

              <!-- 默认紧凑指标卡：名称居左、数值居中、日环比居右；点击卡片本体展开/收起趋势 -->
              <div
                v-else
                class="metric-card"
                :class="{ 'trend-active': activeTrendKey === item.metricKey }"
                role="button"
                tabindex="0"
                :aria-expanded="activeTrendKey === item.metricKey ? 'true' : 'false'"
                :aria-label="`${item.displayName}，回车在顶部显示或收起趋势`"
                @click="toggleExpand(item.metricKey)"
                @keydown.enter.prevent="toggleExpand(item.metricKey)"
                @keydown.space.prevent="toggleExpand(item.metricKey)"
              >
                <div class="card-compact-row">
                  <div class="metric-name-group">
                    <span class="metric-name">{{ item.displayName }}</span>
                    <!-- 指标口径说明：名称右上角小问号（点击不冒泡） -->
                    <MetricCaliber :metric-key="item.metricKey" :name="item.displayName" />
                  </div>

                  <!-- 主数值：总部点击数值 → 跳转各中心指标列表页；点击卡片其余区域 → 出趋势 -->
                  <div
                    class="val-main-box"
                    :class="{ 'clickable': isHeadquarter }"
                    role="button"
                    :tabindex="isHeadquarter ? 0 : -1"
                    :title="valueTooltip(item)"
                    :aria-label="valueTooltip(item)"
                    @click.stop="goBreakdown(item)"
                    @keydown.enter.stop.prevent="goBreakdown(item)"
                    @keydown.space.stop.prevent="goBreakdown(item)"
                  >
                    <span class="main-val" :style="{ color: getMetricValueColor(item) }">
                      {{ formatValueByType(getScopedValue(item), item) }}
                    </span>
                    <span v-if="getScopedValue(item) == null" class="no-data-badge">暂无数据</span>
                  </div>

                  <!-- 日环比 (配置工具④字体颜色生效)：↑/↓ 符号表方向，差值按"数值类型"格式展示 -->
                  <div class="rate-badge" :style="getRateBadgeStyle(getDodDiff(item), item)">
                    <span class="rate-symbol">{{ getDodDiff(item) > 0 ? '↑' : getDodDiff(item) < 0 ? '↓' : '—' }}</span>
                    <span class="rate-val">{{ formatValueByType(Math.abs(getDodDiff(item)), item) }}</span>
                  </div>
                </div>

                <!-- 策略命中条：置于卡片底部第二行（不跟在指标名称后面），颜色随命中等级 -->
                <div
                  v-if="policyShowStrip(item)"
                  class="policy-strip"
                  :style="{ color: policyStripColor(item) }"
                  :title="policyTooltip(item)"
                >
                  <span class="strip-dot"></span>
                  <span class="strip-text">{{ policyLabelOf(item) }}</span>
                  <span class="strip-src">{{ policyHitOf(item).policySetName }}</span>
                </div>
              </div>
            </template>
          </template>

          <!-- 基础数据分类 -->
          <template v-else>
            <!-- 场地信息 (融合配置工具①的温控评级标准) -->
            <div v-if="activeSubTab === 'site_info'" class="basic-section">
              <!-- 中心地址卡片 -->
              <div class="site-hero-card">
                <div class="site-badge">
                  <el-icon><Location /></el-icon> {{ currentOrg.name }}
                </div>
                <div class="site-name">{{ currentOrg.name }} · 基础设施枢纽</div>
                <div class="site-addr">
                  <el-icon><OfficeBuilding /></el-icon>
                  <span>{{ currentOrg.region }}核心物流枢纽园区 · 标准冷链智慧立体仓储</span>
                </div>
                <div class="site-tags">
                  <span class="tag-item">现代化多温区</span>
                  <span class="tag-item">全封闭月台</span>
                  <span class="tag-item">24h温湿度智能传感</span>
                </div>
              </div>

              <!-- 月台与温控库房明细卡片 (由温控评级标准驱动) -->
              <div class="site-grid">
                <div
                  v-for="rule in metricStore.tempRatingRules"
                  :key="rule.id"
                  class="facility-card"
                >
                  <div class="fac-header">
                    <div class="fac-title">
                      <el-icon class="fac-icon" :style="{ color: rule.normalTextColor }">
                        <component :is="rule.code === 'dock' ? Van : rule.code === 'chilled' ? MostlyCloudy : Compass" />
                      </el-icon>
                      <span>{{ rule.zoneName }}</span>
                    </div>
                    <!-- 温控评级 -->
                    <el-tag
                      size="small"
                      effect="dark"
                      :style="{ backgroundColor: rule.normalTextColor, borderColor: rule.normalTextColor }"
                    >
                      {{ rule.currentRating }}
                    </el-tag>
                  </div>

                  <div class="fac-rule-tip">
                    <span class="rule-lbl">控温标准:</span>
                    <span class="rule-val">{{ rule.standardRange }}</span>
                    <span class="rule-desc">({{ rule.ratingCriteria }})</span>
                  </div>

                  <div class="fac-stats">
                    <div class="stat-col">
                      <div class="stat-num" :style="{ color: rule.normalTextColor }">
                        {{ rule.currentTemp }} <span class="u">℃</span>
                      </div>
                      <div class="stat-lbl">实时监控均温</div>
                    </div>
                    <div class="stat-col">
                      <div class="stat-num">
                        {{ rule.code === 'dock' ? '36个' : rule.code === 'chilled' ? '6,800㎡' : '5,200㎡' }}
                      </div>
                      <div class="stat-lbl">{{ rule.code === 'dock' ? '月台泊位数' : '温区总面积' }}</div>
                    </div>
                    <div class="stat-col">
                      <div class="stat-num" :style="{ color: rule.fallRateColor }">
                        -0.4℃
                      </div>
                      <div class="stat-lbl">24h环比温差</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- 物资信息 -->
            <div v-else-if="activeSubTab === 'material_info'" class="basic-section">
              <div class="material-banner">
                <div class="banner-title">
                  <el-icon><Box /></el-icon> {{ currentOrg.name }} - 冷链核心周转物资统计
                </div>
                <div class="banner-desc">实时监控在库物资库存、在途借调与完好状态</div>
              </div>

              <div class="materials-list">
                <div
                  v-for="mat in getMetricsBySub('material_info')"
                  :key="mat.id"
                  class="material-item-card"
                >
                  <div class="mat-left">
                    <div class="mat-name">{{ mat.displayName }}</div>
                    <div class="mat-extra">{{ mat.extra }}</div>
                  </div>
                  <div class="mat-right">
                    <div class="mat-val">
                      {{ formatNumber(getScopedValue(mat) ?? 0) }}
                      <span class="unit">{{ mat.unit }}</span>
                    </div>
                    <div class="mat-trend">
                      周环比: <span class="text-success">{{ getWowDiff(mat) >= 0 ? '+' : '' }}{{ getWowDiff(mat) }}%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- 服务网点 (点击交货网点数/提货网点数下钻展开) -->
            <div v-else-if="activeSubTab === 'service_outlet'" class="basic-section">
              <!-- 网点总量概览 -->
              <div class="outlet-hero-card">
                <div class="title-row">
                  <span class="title"><el-icon><Connection /></el-icon> {{ currentOrg.name }} - 服务网点总览</span>
                  <el-tag size="small" type="success">100% 数字化直连</el-tag>
                </div>
                <div class="outlet-main-stat">
                  <div class="huge-number">
                    {{ getOutletCount('total_outlets_count') }} <span class="unit">家</span>
                  </div>
                  <div class="sub-lbl">服务网点总数 (覆盖周边重点核心商圈及冷链集配网络)</div>
                </div>

                <!-- 进度条占比 -->
                <div class="progress-section">
                  <div class="prog-labels">
                    <span class="delivery-lbl">交货网点 {{ getOutletCount('delivery_outlets_count') }} 家 ({{ outletPct('delivery_outlets_count') }}%)</span>
                    <span class="pickup-lbl">提货网点 {{ getOutletCount('pickup_outlets_count') }} 家 ({{ outletPct('pickup_outlets_count') }}%)</span>
                  </div>
                  <div class="dual-progress-bar">
                    <div class="bar-delivery" :style="{ width: outletPct('delivery_outlets_count') + '%' }"></div>
                    <div class="bar-pickup" :style="{ width: outletPct('pickup_outlets_count') + '%' }"></div>
                  </div>
                </div>
              </div>

              <!-- 分类可点击卡片 -->
              <div class="outlet-cards-grid">
                <!-- 交货网点数 -->
                <div
                  class="outlet-detail-card clickable"
                  :class="{ 'is-active': expandedOutletType === 'delivery' }"
                  @click="toggleOutletExpand('delivery')"
                >
                  <div class="card-top-action">
                    <div class="card-icon delivery"><Van /></div>
                    <div class="drill-tip" :class="{ 'rotated': expandedOutletType === 'delivery' }">
                      <span>{{ expandedOutletType === 'delivery' ? '收起明细' : '下钻展开' }}</span>
                      <el-icon><ArrowDown /></el-icon>
                    </div>
                  </div>
                  <div class="card-info">
                    <div class="name">交货网点数</div>
                    <div class="val">{{ getOutletCount('delivery_outlets_count') }} <span class="u">家</span></div>
                    <div class="desc">截单时间 · 规划交货时间</div>
                  </div>
                </div>

                <!-- 提货网点数 -->
                <div
                  class="outlet-detail-card clickable"
                  :class="{ 'is-active': expandedOutletType === 'pickup' }"
                  @click="toggleOutletExpand('pickup')"
                >
                  <div class="card-top-action">
                    <div class="card-icon pickup"><Box /></div>
                    <div class="drill-tip" :class="{ 'rotated': expandedOutletType === 'pickup' }">
                      <span>{{ expandedOutletType === 'pickup' ? '收起明细' : '下钻展开' }}</span>
                      <el-icon><ArrowDown /></el-icon>
                    </div>
                  </div>
                  <div class="card-info">
                    <div class="name">提货网点数</div>
                    <div class="val">{{ getOutletCount('pickup_outlets_count') }} <span class="u">家</span></div>
                    <div class="desc">提货截单 · 打卡 · 规划发车</div>
                  </div>
                </div>
              </div>

              <!-- 下钻展开区域：交货网点明细 -->
              <transition name="drilldown">
                <div v-if="expandedOutletType === 'delivery'" class="outlet-drilldown-box delivery-box">
                  <div class="drilldown-header">
                    <div class="dh-title">
                      <el-icon class="text-delivery"><Van /></el-icon>
                      <span>交货网点排期明细</span>
                      <span class="count-tag">共 {{ getOutletCount('delivery_outlets_count') }} 家</span>
                    </div>
                    <span class="close-txt" @click="expandedOutletType = null">收起</span>
                  </div>

                  <div class="outlet-item-list">
                    <div v-for="item in deliveryOutletList" :key="item.id" class="outlet-row-card">
                      <div class="row-top">
                        <span class="outlet-title">{{ item.name }}</span>
                        <el-tag size="small" type="primary" effect="plain">{{ item.tag }}</el-tag>
                      </div>
                      <div class="schedule-grid delivery-schedule">
                        <div class="schedule-item">
                          <span class="lbl"><el-icon><Timer /></el-icon> 截单时间</span>
                          <span class="val highlight-orange">{{ item.cutoffTime }}</span>
                        </div>
                        <div class="schedule-item">
                          <span class="lbl"><el-icon><Clock /></el-icon> 规划交货时间</span>
                          <span class="val highlight-cyan">{{ item.plannedDeliveryTime }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </transition>

              <!-- 下钻展开区域：提货网点明细 -->
              <transition name="drilldown">
                <div v-if="expandedOutletType === 'pickup'" class="outlet-drilldown-box pickup-box">
                  <div class="drilldown-header">
                    <div class="dh-title">
                      <el-icon class="text-pickup"><Box /></el-icon>
                      <span>提货网点时效明细</span>
                      <span class="count-tag">共 {{ getOutletCount('pickup_outlets_count') }} 家</span>
                    </div>
                    <span class="close-txt" @click="expandedOutletType = null">收起</span>
                  </div>

                  <div class="outlet-item-list">
                    <div v-for="item in pickupOutletList" :key="item.id" class="outlet-row-card">
                      <div class="row-top">
                        <span class="outlet-title">{{ item.name }}</span>
                        <el-tag size="small" type="warning" effect="plain">{{ item.tag }}</el-tag>
                      </div>
                      <div class="schedule-grid pickup-schedule">
                        <div class="schedule-item">
                          <span class="lbl"><el-icon><Timer /></el-icon> 提货截单时间</span>
                          <span class="val highlight-orange">{{ item.pickupCutoffTime }}</span>
                        </div>
                        <div class="schedule-item">
                          <span class="lbl"><el-icon><User /></el-icon> 规划打卡时间</span>
                          <span class="val highlight-blue">{{ item.plannedClockInTime }}</span>
                        </div>
                        <div class="schedule-item">
                          <span class="lbl"><el-icon><Promotion /></el-icon> 规划发车时间</span>
                          <span class="val highlight-green">{{ item.plannedDepartureTime }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </transition>
            </div>
          </template>
        </div>

        <!-- 6. 小程序原生底部 TabBar -->
        <div class="phone-bottom-tabbar">
          <div
            v-for="tab in currentSubCategoryTabs"
            :key="tab.key"
            class="tab-bar-item"
            :class="{ 'active': activeSubTab === tab.key }"
            @click="activeSubTab = tab.key"
          >
            <el-icon class="tab-icon">
              <component :is="tab.icon" />
            </el-icon>
            <span class="tab-label">{{ tab.name }}</span>
            <span v-if="activeSubTab === tab.key" class="tab-dot"></span>
          </div>
        </div>

        <!-- 真机内机构切换抽屉（点击顶部机构名打开） -->
        <div v-if="showOrgDrawer" class="org-drawer-mask" @click="showOrgDrawer = false">
          <div class="org-drawer" @click.stop>
            <div class="org-drawer-head">
              <span class="org-drawer-title">切换查看机构</span>
              <el-icon class="org-drawer-close" @click="showOrgDrawer = false"><CircleClose /></el-icon>
            </div>
            <div
              v-for="org in metricStore.orgList"
              :key="org.id"
              class="org-drawer-item"
              :class="{ active: org.id === metricStore.currentOrgId }"
              @click="selectOrg(org.id)"
            >
              <span class="org-drawer-name">{{ org.name }}</span>
              <el-tag size="small" :type="org.type === 'headquarter' ? 'danger' : org.type === 'hub' ? 'primary' : 'info'">
                {{ org.type === 'headquarter' ? '总部' : org.type === 'hub' ? '分拨中心' : '集配站' }}
              </el-tag>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
// 按需引入 echarts，减小打包体积（仅折线图所需模块）
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])
import {
  Cellphone,
  Setting,
  ArrowDown,
  Top,
  Bottom,
  TrendCharts,
  DataAnalysis,
  Files,
  Box,
  Van,
  Odometer,
  OfficeBuilding,
  Location,
  Connection,
  MostlyCloudy,
  Compass,
  Timer,
  Clock,
  User,
  Promotion,
  Search,
  CircleClose,
  Histogram
} from '@element-plus/icons-vue'
import {
  useMetricConfigStore,
  MainCategory,
  OrgUnit
} from '@/store/modules/metricConfig'
import { useDashboardStore, type RenderItem } from '@/store/modules/dashboardConfig'
import { useMetricRegistryStore } from '@/metrics-platform/registry'
import { useMetricQueryStore } from '@/metrics-platform/query-service'
import { matchDimension } from '@/metrics-platform/dimensions'
import { usePolicyStore } from '@/policy-engine/store'
import { LEVEL_META, type PolicyHit } from '@/policy-engine/types'
import type { BreakdownRow } from '@/metrics-platform/types'
import TrendWidget from './widgets/TrendWidget.vue'
import PieWidget from './widgets/PieWidget.vue'
import TableWidget from './widgets/TableWidget.vue'
import MetricCaliber from './MetricCaliber.vue'

const router = useRouter()
const route = useRoute()
const metricStore = useMetricConfigStore()
const boardStore = useDashboardStore()
const registryStore = useMetricRegistryStore()
const queryStore = useMetricQueryStore()
const policyStore = usePolicyStore()

const viewMode = ref<'mobile' | 'responsive'>('mobile')
// 需求②: 当日默认展示 T-1 日数据（真实系统时间的昨天）
const yd = new Date(Date.now() - 24 * 3600 * 1000)
const selectedDate = ref(
  `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, '0')}-${String(yd.getDate()).padStart(2, '0')}`
)
const currentClock = ref('09:41')
const scrollContainer = ref<HTMLElement | null>(null)

const showOrgDrawer = ref(false)

// 归档日期限选最近31天（含今天，不可选未来）
const disableOutOf31 = (date: Date) => {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const min = today.getTime() - 30 * 24 * 3600 * 1000
  return date.getTime() > today.getTime() || date.getTime() < min
}

// 真机内选择机构
const selectOrg = (orgId: string) => {
  metricStore.currentOrgId = orgId
  showOrgDrawer.value = false
  onOrgChange()
}

// 当前选中的机构对象
const currentOrg = computed<OrgUnit>(() => {
  return metricStore.orgList.find(o => o.id === metricStore.currentOrgId) || metricStore.orgList[0]
})

const isHeadquarter = computed(() => currentOrg.value.type === 'headquarter')

// ================= 控制塔：看板解析（一机构一看板原则） =================
// 切换器列出全部「启用中」看板：范围外的标注说明、仍可手动选中预览；
// 自动命中优先专属看板（维度命中），无专属才回退默认看板
const selectableBoards = computed(() =>
  boardStore.boards
    .filter(b => b.status === 'enabled')
    .sort((a, b) => a.sortOrder - b.sortOrder)
)
const activeBoardId = ref<string | null>(null)

const activeBoard = computed(() => {
  const picked = activeBoardId.value
    ? selectableBoards.value.find(b => b.id === activeBoardId.value)
    : null
  if (picked) return { board: picked, isFallback: false }
  return boardStore.resolveBoard(metricStore.currentOrgId)
})

// 选择器显示当前实际渲染的看板；清除（×）回到自动匹配
const boardSelectValue = computed<string | null>({
  get: () => activeBoard.value.board?.id ?? null,
  set: v => {
    activeBoardId.value = v
  }
})

// 当前机构未命中任何专属看板 → 回退默认看板提示
const isFallbackBoard = computed(() => activeBoard.value.isFallback && !!activeBoard.value.board)

// 下拉选项文案：默认看板/范围外看板加说明
const boardOptionLabel = (b: { id: string; name: string; isSystem?: boolean; dimensionScope: { orgTypes: string[]; regionIds: string[]; orgIds: string[] } }) => {
  if (b.isSystem) return `${b.name}（默认）`
  return matchDimension(b.dimensionScope, metricStore.currentOrgId)
    ? b.name
    : `${b.name}（当前机构不在范围）`
}

// 渲染条目：看板覆盖 + 注册表定义 + legacy 读穿的合并结果
const renderItems = computed<RenderItem[]>(() =>
  activeBoard.value.board ? boardStore.resolveItems(activeBoard.value.board.id) : []
)

// 当前看板可见且在线的指标键集合 → 统一取数（机构/日期/键集变化时自动刷新）
const visibleKeys = computed(() =>
  renderItems.value.filter(i => i.isVisible && i.isOnline).map(i => i.metricKey)
)

// ---------- 策略层：命中解析（策略色优先于条目兜底色） ----------
const onlyAbnormal = ref(false)

const policyHitMap = computed<Record<string, PolicyHit[]>>(() => {
  const map: Record<string, PolicyHit[]> = {}
  const orgId = metricStore.currentOrgId
  for (const item of renderItems.value) {
    if (!item.isVisible || !item.isOnline || item.policyMode === 'off') continue
    const result = queryStore.getResult(item.metricKey)
    if (!result) continue
    const hits = policyStore.hitsFor(item.metricKey, orgId, result)
    if (hits.length > 0) map[item.metricKey] = hits
  }
  return map
})

const policyHitOf = (item: RenderItem): PolicyHit | null =>
  policyHitMap.value[item.metricKey]?.[0] ?? null

const policyLabelOf = (item: RenderItem): string => {
  const hit = policyHitOf(item)
  if (!hit) return ''
  return hit.label || LEVEL_META[hit.level].label
}

/** 策略命中条颜色：命中色优先，未参与着色（applyColor=false）时用等级固定色 */
const policyStripColor = (item: RenderItem): string => {
  const hit = policyHitOf(item)
  if (!hit) return '#64748b'
  return hit.color || LEVEL_META[hit.level].color
}

/** 仅在非「正常」命中时展示底部标签条：正常态由数值色表达，避免每张卡都挂一条绿标签 */
const policyShowStrip = (item: RenderItem): boolean => {
  const hit = policyHitOf(item)
  return !!hit && hit.level !== 'good'
}

const policyTooltip = (item: RenderItem): string => {
  const hits = policyHitMap.value[item.metricKey] ?? []
  if (hits.length === 0) return ''
  return hits
    .map(h => `${h.policySetName}：${h.ruleName}${h.label ? `（${h.label}）` : ''}`)
    .join('；')
}

/** 触发预警及以上（danger/critical）且计入汇总的指标 */
const abnormalHitItems = computed(() =>
  renderItems.value.filter(item => {
    if (!item.isVisible || !item.isOnline || item.policyMode === 'off') return false
    const hit = policyHitMap.value[item.metricKey]?.[0]
    return !!hit && hit.countInSummary && LEVEL_META[hit.level].severity >= 4
  })
)
const abnormalCount = computed(() => abnormalHitItems.value.length)

watch(
  [() => metricStore.currentOrgId, () => selectedDate.value, activeBoardId],
  () => {
    onlyAbnormal.value = false
  }
)

watch(
  [visibleKeys, () => metricStore.currentOrgId, () => selectedDate.value],
  ([keys, orgId, date]) => {
    queryStore.ensureQuery(keys, orgId, date)
  },
  { immediate: true }
)

// ---------- 组件化条目：饼图/表格需要各机构分布（breakdown）数据 ----------
const breakdownMap = ref<Record<string, BreakdownRow[]>>({})

const widgetMetricKeys = computed(() =>
  renderItems.value
    .filter(i => i.isVisible && i.isOnline && (i.widget === 'pie' || i.widget === 'table'))
    .map(i => i.metricKey)
)

watch(
  [widgetMetricKeys, () => metricStore.currentOrgId, () => selectedDate.value],
  async ([keys, orgId, date]) => {
    for (const key of keys) {
      breakdownMap.value[key] = await queryStore.queryBreakdown(key, orgId, date)
    }
  },
  { immediate: true }
)

// 深链：/mobile-dashboard?boardId=xxx（仅接受启用中的看板）
const applyBoardQueryParam = () => {
  const q = String(route.query.boardId || '')
  if (!q) return
  if (selectableBoards.value.some(b => b.id === q)) {
    activeBoardId.value = q
  }
}
watch(() => route.query.boardId, applyBoardQueryParam, { immediate: true })

// 所选看板被停用/删除后清除手动选择，回到自动匹配
watch(selectableBoards, list => {
  if (activeBoardId.value && !list.some(b => b.id === activeBoardId.value)) {
    activeBoardId.value = null
  }
})

const onOrgChange = () => {
  if (scrollContainer.value) {
    scrollContainer.value.scrollTop = 0
  }
}

// 1. 顶部主分类切换：业务数据 vs 基础数据
const activeMainTab = ref<MainCategory>('business')

// 2. 业务数据下的底部三项分类
const businessSubTabs = [
  { key: 'operation_volume', name: '操作量', icon: Box },
  { key: 'operation_quality', name: '操作质量', icon: Odometer },
  { key: 'transport_quality', name: '运输质量', icon: Van }
]

// 3. 基础数据下的底部三项分类
const basicSubTabs = [
  { key: 'site_info', name: '场地信息', icon: OfficeBuilding },
  { key: 'material_info', name: '物资信息', icon: Box },
  { key: 'service_outlet', name: '服务网点', icon: Connection }
]

// 当前子分类 Tab
const activeSubTab = ref<string>('operation_volume')

const currentSubCategoryTabs = computed(() => {
  return activeMainTab.value === 'business' ? businessSubTabs : basicSubTabs
})

const switchMainTab = (tab: MainCategory) => {
  activeMainTab.value = tab
  if (tab === 'business') {
    activeSubTab.value = 'operation_volume'
  } else {
    activeSubTab.value = 'site_info'
  }
  if (scrollContainer.value) {
    scrollContainer.value.scrollTop = 0
  }
}

watch(activeSubTab, () => {
  if (scrollContainer.value) {
    scrollContainer.value.scrollTop = 0
  }
})

const currentSubCategoryTitle = computed(() => {
  const allTabs = [...businessSubTabs, ...basicSubTabs]
  return allTabs.find(t => t.key === activeSubTab.value)?.name || '指标明细'
})

// 控制服务网点下钻展开 ('delivery' | 'pickup' | null)
const expandedOutletType = ref<'delivery' | 'pickup' | null>(null)

const toggleOutletExpand = (type: 'delivery' | 'pickup') => {
  if (expandedOutletType.value === type) {
    expandedOutletType.value = null
  } else {
    expandedOutletType.value = type
  }
}

// 需求④: 总部点击数值 → 跳转各中心指标列表页；非总部视角数值不可点击
const goBreakdown = (item: RenderItem) => {
  if (!isHeadquarter.value) return
  router.push({ path: '/metric-breakdown', query: { metric: item.metricKey } })
}

// 需求①: 指标数值统一来自指标平台取数服务（P0-1 修复：页面端禁止 ratio 缩放）
// value/target 为 null 表示当日无数据，卡片显示 "-"
const getScopedValue = (item: RenderItem): number | null => queryStore.valueOf(item.metricKey)

const getScopedTarget = (item: RenderItem): number | null =>
  queryStore.getResult(item.metricKey)?.targetValue ?? null

// 判定是否达成目标
const isTargetAchieved = (item: RenderItem) => {
  const val = getScopedValue(item)
  const target = getScopedTarget(item)
  if (typeof val !== 'number' || typeof target !== 'number') return true
  if (item.trendType === 'positive') {
    return val >= target
  } else {
    return val <= target
  }
}

// 获取完成值字体颜色（策略命中优先 > 条目兜底色(是否达成目标) > 默认）
const getMetricValueColor = (item: RenderItem) => {
  const hit = policyHitOf(item)
  if (hit?.color) return hit.color
  if (!getScopedTarget(item)) return '#0f172a'
  const achieved = isTargetAchieved(item)
  // #15803d 对白底 5.02:1，满足 WCAG AA（原 #16a34a 仅 3.30:1）
  return achieved ? (item.achievedColor || '#15803d') : (item.unachievedColor || '#dc2626')
}

// 获取环比徽章样式 (配置工具④字体颜色配置生效)
// 默认字色均按所在底色校准至 WCAG AA ≥4.5:1
const getRateBadgeStyle = (rate: number, item: RenderItem) => {
  if (rate === 0) return { color: '#475569', background: 'transparent' }
  const isUp = rate > 0
  const color = isUp ? (item.dodRiseColor || '#b91c1c') : (item.dodFallColor || '#166534')
  return {
    color,
    background: 'transparent'
  }
}

// 无障碍/悬停提示：卡片行不展示目标徽标，达标状态通过 title 与 aria-label 声明，
// 避免"仅靠颜色传达达标/未达标"
const valueTooltip = (item: RenderItem) => {
  const parts: string[] = [item.displayName]
  if (getScopedTarget(item)) {
    parts.push(isTargetAchieved(item) ? '已达标' : '未达标')
  }
  if (getScopedValue(item) == null) {
    parts.push('当日暂无数据')
  }
  const policyText = policyTooltip(item)
  if (policyText) parts.push(`触发策略：${policyText}`)
  if (isHeadquarter.value) {
    parts.push('点击查看各中心指标明细')
  }
  return parts.join(' · ')
}

// 过滤当前子分类下的指标列表（来自当前看板的渲染条目，已按 sortOrder 排序）
const getMetricsBySub = (subKey: string) => {
  return renderItems.value
    .filter(c => c.subCategory === subKey && c.isVisible && c.isOnline)
}

const currentMetricList = computed(() => {
  const list = getMetricsBySub(activeSubTab.value)
  if (!onlyAbnormal.value) return list
  return list.filter(item => {
    const hit = policyHitOf(item)
    return !!hit && LEVEL_META[hit.level].severity >= 3
  })
})

// 顶部固定趋势抽屉 (需求③: 点击任意指标卡，趋势图固定在列表顶部出现，无动画；
// 再次点击同一卡片或点 × 收起，数值通过 ECharts tooltip 悬停查看)
const activeTrendKey = ref<string | null>(null)
const trendChartEl = ref<HTMLElement | null>(null)
let trendChart: echarts.EChartsType | null = null

const trendMetric = computed(() => {
  if (!activeTrendKey.value) return null
  return renderItems.value.find(c => c.metricKey === activeTrendKey.value) || null
})

const formatNumber = (val: number | string) => {
  if (typeof val === 'number') {
    // 统一保留 1 位小数，保证多行数值位数纵向对齐（避免 864 与 864.2 混排错位）
    return Number(val.toFixed(1)).toLocaleString('zh-CN', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    })
  }
  return val
}

// 按配置工具的"数值类型"两级规则格式化：整数 / 小数(N位) / 百分比(N位，追加 % 号)
// val 为 null（当日无数据）时显示 "-"
const formatValueByType = (val: number | null | undefined, item?: RenderItem | null) => {
  if (val == null) return '-'
  const v = Number(val)
  if (Number.isNaN(v)) return val
  if (item?.valueType === 'int') {
    return Math.round(v).toLocaleString('zh-CN')
  }
  if (item?.valueType === 'percent') {
    const decimals = item?.valueDecimals ?? 1
    return `${v.toFixed(decimals)}%`
  }
  const decimals = item?.valueDecimals ?? 1
  return v.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

// 日环比：来自指标平台取数结果（与趋势序列同源，绝对差值，按"数值类型"格式展示）
const getDodDiff = (item: RenderItem): number => queryStore.getResult(item.metricKey)?.dod ?? 0

// 周同比差值（物资信息卡片用）
const getWowDiff = (item: RenderItem): number => queryStore.getResult(item.metricKey)?.wow ?? 0

// 服务网点卡片取数（交货/提货/网点总数均已注册为指标）
const getOutletCount = (metricKey: string): number => Math.round(queryStore.valueOf(metricKey) ?? 0)

// 交货/提货网点占比（以两者之和为分母）
const outletPct = (metricKey: string): string => {
  const delivery = queryStore.valueOf('delivery_outlets_count') ?? 0
  const pickup = queryStore.valueOf('pickup_outlets_count') ?? 0
  const total = delivery + pickup
  if (total <= 0) return '0.0'
  const part = metricKey === 'delivery_outlets_count' ? delivery : pickup
  return ((part / total) * 100).toFixed(1)
}

const toggleExpand = async (metricKey: string) => {
  if (activeTrendKey.value === metricKey) {
    closeTrend()
    return
  }
  activeTrendKey.value = metricKey
  await nextTick()
  setTimeout(() => {
    renderChart(metricKey)
  }, 60)
}

const closeTrend = () => {
  activeTrendKey.value = null
  if (trendChart) {
    trendChart.dispose()
    trendChart = null
  }
}

// 需求③: 渲染近 30 天 ECharts 走势，数值通过 tooltip 悬停查看
const renderChart = (metricKey: string) => {
  const dom = trendChartEl.value
  if (!dom) return

  if (trendChart) {
    trendChart.dispose()
    trendChart = null
  }

  const chart = echarts.init(dom)
  trendChart = chart

  const config = trendMetric.value

  // 走势序列来自指标平台取数结果（与卡片数值/日环比同源）
  const series = queryStore.getResult(metricKey)?.trendSeries ?? []
  const dates = series.map(p => p.date.slice(5))
  const values = series.map(p => p.value)

  const isPositive = config?.trendType === 'positive'
  // 折线为图形元素，需满足对白底 3:1；与徽标配色同源（#b91c1c 6.47:1 / #0e8f8f 3.15:1）
  const themeColor = isPositive ? (config?.dodRiseColor || '#b91c1c') : '#0e8f8f'
  const areaColor = isPositive ? 'rgba(185, 28, 28, 0.18)' : 'rgba(14, 143, 143, 0.18)'

  const option: echarts.EChartsCoreOption = {
    animation: false,
    grid: {
      left: 42,
      right: 14,
      top: 20,
      bottom: 24
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(0, 33, 64, 0.90)',
      borderColor: 'transparent',
      textStyle: { color: '#fff', fontSize: 11 },
      formatter: (params: any) => {
        const p = Array.isArray(params) ? params[0] : params
        return `<div style="font-family:sans-serif;">
          <div style="color:#94a3b8;font-size:10px;">${p.name}</div>
          <div style="font-size:13px;font-weight:bold;margin-top:2px;">完成值: ${p.value} ${config?.unit || ''}</div>
        </div>`
      }
    },
    xAxis: {
      type: 'category',
      data: dates,
      axisLine: { lineStyle: { color: '#e4e7ed' } },
      axisTick: { show: false },
      axisLabel: { color: '#6b7280', fontSize: 10, interval: 5 }
    },
    yAxis: {
      type: 'value',
      scale: true,
      splitLine: { show: false },
      axisLabel: { color: '#6b7280', fontSize: 10 }
    },
    series: [
      {
        name: config?.displayName || '完成值',
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: values,
        lineStyle: { width: 2, color: themeColor },
        itemStyle: { color: themeColor },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: areaColor },
            { offset: 1, color: 'rgba(255, 255, 255, 0)' }
          ])
        }
      }
    ]
  }

  chart.setOption(option)
}

// 机构切换重刷当前趋势；取数结果异步落地后再重绘一次，避免瞬时旧序列
watch(() => metricStore.currentOrgId, () => {
  if (activeTrendKey.value) {
    renderChart(activeTrendKey.value)
  }
})

watch(() => queryStore.results, () => {
  if (activeTrendKey.value) {
    renderChart(activeTrendKey.value)
  }
})

// 切换页签（操作量-操作质量-运输质量）或主分类（业务信息-基础信息）时，趋势抽屉不保留
watch([activeMainTab, activeSubTab], () => {
  closeTrend()
})

const goToConfig = () => {
  router.push('/dashboard-config')
}

// 服务网点数据源
const deliveryOutletList = [
  { id: 'd1', name: '上海青浦华新网点', cutoffTime: '17:00', plannedDeliveryTime: '次日 08:30', tag: '一级干线直达' },
  { id: 'd2', name: '苏州昆山花桥网点', cutoffTime: '17:30', plannedDeliveryTime: '次日 09:00', tag: '优先直送' },
  { id: 'd3', name: '杭州萧山钱江网点', cutoffTime: '16:45', plannedDeliveryTime: '次日 08:45', tag: '冷链专线' },
  { id: 'd4', name: '无锡新吴梅村网点', cutoffTime: '17:15', plannedDeliveryTime: '次日 09:15', tag: '标准配送' },
  { id: 'd5', name: '嘉兴秀洲高新网点', cutoffTime: '18:00', plannedDeliveryTime: '次日 09:30', tag: '定时达' },
  { id: 'd6', name: '南京江宁百家湖网点', cutoffTime: '16:30', plannedDeliveryTime: '次日 09:00', tag: '重点保供' }
]

const pickupOutletList = [
  { id: 'p1', name: '嘉兴南湖产地直采仓', pickupCutoffTime: '14:30', plannedClockInTime: '15:00', plannedDepartureTime: '15:30', tag: '源头产地仓' },
  { id: 'p2', name: '湖州德清生鲜集配仓', pickupCutoffTime: '14:00', plannedClockInTime: '14:30', plannedDepartureTime: '15:00', tag: '特色冷鲜仓' },
  { id: 'p3', name: '苏州阳澄湖特色前置仓', pickupCutoffTime: '15:00', plannedClockInTime: '15:30', plannedDepartureTime: '16:00', tag: '时令保鲜专仓' },
  { id: 'p4', name: '上海金山现代农业直采站', pickupCutoffTime: '15:30', plannedClockInTime: '16:00', plannedDepartureTime: '16:30', tag: '果蔬直发中心' },
  { id: 'p5', name: '南通海门禽蛋集约中心', pickupCutoffTime: '14:15', plannedClockInTime: '14:45', plannedDepartureTime: '15:15', tag: '恒温专用站' },
  { id: 'p6', name: '舟山定海海鲜直配中心', pickupCutoffTime: '13:30', plannedClockInTime: '14:00', plannedDepartureTime: '14:30', tag: '极速冷冻直发' }
]

// 紧凑卡片模式下默认全部收起，点击卡片查看趋势

</script>

<style scoped lang="scss">
.mobile-dashboard-page {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 84px);
  background-color: #eef2f7;

  // 顶部 PC 控制栏
  .control-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #fff;
    padding: 12px 24px;
    border-bottom: 1px solid #e4e7ed;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);
    z-index: 10;

    .bar-left {
      display: flex;
      align-items: center;
      gap: 8px;

      .icon {
        font-size: 20px;
        color: #00bebe;
      }
      .title {
        font-size: 16px;
        font-weight: 600;
        color: #1f2d3d;
      }
      .tag {
        margin-left: 4px;
      }
    }

    .bar-right {
      display: flex;
      align-items: center;
      gap: 14px;

      .board-select {
        width: 200px;
      }
    }
  }

  // 无命中看板时的回退提示
  .fallback-banner {
    display: flex;
    align-items: center;
    gap: 8px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 6px 14px;
    margin: 10px 24px 0;
    font-size: 12px;
    color: #64748b;
  }

  // 核心展示区域
  .content-wrapper {
    flex: 1;
    display: flex;
    justify-content: center;
    padding: 20px 16px 28px;

    &.is-mobile-frame {
  .phone-shell {
    position: relative;
    width: 395px;
    max-width: 100%;
    height: 820px;
    border-radius: 42px;
    border: 11px solid #1f2937;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
    overflow: hidden;
  }
}

    &:not(.is-mobile-frame) {
      .phone-shell {
        width: 100%;
        max-width: 960px;
        height: auto;
        min-height: 800px;
        border-radius: 14px;
        border: 1px solid #e5e7eb;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
      }
      .phone-status-bar,
      .wechat-capsule {
        display: none;
      }
    }
  }

  .phone-shell {
    background: #f8fafc;
    display: flex;
    flex-direction: column;
    position: relative;
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);

    // 1. 状态栏
    .phone-status-bar {
      height: 38px;
      background: #fff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0 24px;
      font-size: 12px;
      font-weight: 600;
      color: #1e293b;
      flex-shrink: 0;

      .notch-camera {
        width: 80px;
        height: 18px;
        background: #0f172a;
        border-radius: 12px;
      }
      .status-icons {
        display: flex;
        gap: 6px;
        font-size: 10px;
      }
    }

    // 2. 小程序导航条
    .mini-app-navbar {
      background: #fff;
      padding: 10px 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #f1f5f9;
      flex-shrink: 0;

      .nav-title-area {
        display: flex;
        flex-direction: column;

        .org-badge-wrap {
          display: flex;
          align-items: center;
          gap: 4px;
          cursor: pointer;

          .nav-title {
            font-size: 16px;
            font-weight: 700;
            color: #0f172a;
            letter-spacing: -0.2px;
          }

          .arrow {
            font-size: 12px;
            color: #64748b;
          }
        }

        .nav-subtitle {
          font-size: 11px;
          color: #64748b;
          margin-top: 1px;
          display: flex;
          align-items: center;
          gap: 2px;

          // 真机内的归档日期选择（限最近31天）：外层 span 走 scoped，内部用 :deep 穿透
          .phone-date-wrap {
            flex: 0 0 73px;
            width: 73px;

            :deep(.phone-date-picker) {
              width: 73px !important;
            }
            :deep(.el-input__wrapper) {
              padding: 0 4px;
              box-shadow: 0 0 0 1px #e2e8f0 inset;
              border-radius: 6px;
            }
            :deep(.el-input__inner) {
              font-size: 10px;
              height: 20px;
              color: #475569;
            }
            :deep(.el-input__prefix),
            :deep(.el-input__suffix) {
              display: none;
            }
          }
        }
      }

      .wechat-capsule {
        display: flex;
        align-items: center;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        border-radius: 16px;
        padding: 4px 10px;
        gap: 8px;
        font-size: 12px;
        color: #334155;

        .capsule-dots { font-weight: bold; font-size: 11px; }
        .capsule-divider { width: 1px; height: 12px; background: #cbd5e1; }
        .capsule-circle { font-size: 12px; font-weight: bold; }
      }
    }

    .branch-view-banner {
      background: #fefce8;
      border-bottom: 1px solid #fef08a;
      padding: 6px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-shrink: 0;

      .bb-left {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        color: #854d0e;
      }
    }

    // 策略预警汇总条
    .policy-alert-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 14px;
      background: #fef2f2;
      border-bottom: 1px solid #fecaca;
      flex-shrink: 0;

      .pa-left {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        font-weight: 500;
        color: #991b1b;
      }

      .pa-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #dc2626;
        flex-shrink: 0;
      }

      .pa-action {
        font-size: 11px;
        color: #991b1b;
      }
    }

    // 4. 顶部 2 栏切换
    .top-segmented-bar {
      display: flex;
      background: #fff;
      border-bottom: 1px solid #e2e8f0;
      flex-shrink: 0;

      .segment-item {
        flex: 1;
        text-align: center;
        padding: 12px 0;
        font-size: 14px;
        font-weight: 600;
        color: #64748b;
        cursor: pointer;
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: all 0.2s;

        .seg-icon {
          font-size: 16px;
        }

        &.active {
          color: #00bebe;
          background: rgba(0, 190, 190, 0.03);

          .active-indicator {
            position: absolute;
            bottom: 0;
            left: 20%;
            right: 20%;
            height: 3px;
            background: #00bebe;
            border-radius: 3px 3px 0 0;
          }
        }
      }
    }

    // 5. 滚动内容区
    .cards-scroll-body {
      flex: 1;
      overflow-y: auto;
      padding: 12px 14px 20px;
      display: flex;
      flex-direction: column;
      gap: 6px;

      .category-header-banner {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 4px 2px;

        .banner-title {
          font-size: 13px;
          font-weight: 700;
          color: #1e293b;
          display: flex;
          align-items: center;
          gap: 6px;

          .dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #00bebe;
          }
        }
      }

      // 指标卡片 (紧凑单行：名称居左、数值居右，一屏展示更多指标)
      .metric-card {
        position: relative;
        background: #fff;
        border-radius: 10px;
        padding: 7px 12px;
        border: 1px solid #f1f5f9;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
        transition: all 0.22s ease;
        cursor: pointer;

        // 策略命中条：卡片底部第二行
        .policy-strip {
          display: flex;
          align-items: center;
          gap: 5px;
          margin-top: 5px;
          padding-top: 5px;
          border-top: 1px dashed #f1f5f9;
          font-size: 10px;
          line-height: 14px;
          cursor: default;

          .strip-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: currentColor;
            flex-shrink: 0;
          }

          .strip-text {
            font-weight: 500;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .strip-src {
            margin-left: auto;
            color: #94a3b8;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 40%;
          }
        }

        &:hover {
          border-color: #cbd5e1;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
        }

        // 该指标趋势正在顶部展示时的高亮（参考附件交互的内嵌描边）
        &.trend-active {
          box-shadow: 0 0 0 2px #00a3a3 inset;
        }

        // 组件化条目（趋势图/饼图/表格）：多行卡片形态
        &.widget-card {
          padding: 10px 12px 8px;
          cursor: default;

          .widget-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 6px;

            .metric-name {
              font-size: 14px;
              font-weight: 600;
              color: #1e293b;
            }

            .widget-sub {
              font-size: 10px;
              color: #94a3b8;
              white-space: nowrap;
              margin-left: auto;
            }
          }

          .widget-empty {
            padding: 24px 0;
            text-align: center;
            font-size: 12px;
            color: #94a3b8;
          }
        }

        .card-compact-row {
          display: flex;
          align-items: center;

          // 左 50%：指标名称（完整展示、不截断）
          .metric-name-group {
            display: flex;
            align-items: center;
            gap: 5px;
            flex: 0 0 50%;
            width: 50%;
            min-width: 0;
            justify-content: flex-start;

            .metric-name {
              font-size: 14px;
              font-weight: 600;
              color: #475569;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
          }

          // 中 20%：指标数值居中（总部可点击进入各中心列表）
          .val-main-box {
            flex: 0 0 20%;
            width: 20%;
            display: flex;
            align-items: baseline;
            justify-content: center;
            gap: 3px;
            min-width: 0;

            .main-val {
              font-size: 14px;
              font-weight: 600;
              transition: color 0.2s;
            }

            // 当日无数据角标（边界情况：value=null 显示 "-"）
            .no-data-badge {
              font-size: 10px;
              color: #94a3b8;
              background: #f1f5f9;
              border-radius: 4px;
              padding: 1px 5px;
              white-space: nowrap;
            }

            &.clickable {
              cursor: pointer;

              &:hover .main-val {
                text-decoration: underline;
                text-underline-offset: 3px;
              }
            }
          }

          // 右 30%：日环比靠右对齐（↑/↓ 符号 + 数值，无底色）
          .rate-badge {
            flex: 0 0 30%;
            width: 30%;
            display: inline-flex;
            align-items: center;
            justify-content: flex-end;
            gap: 2px;
            font-size: 14px;
            font-weight: 600;

            .rate-symbol {
              font-size: 14px;
            }
            .rate-val {
              font-size: 14px;
            }
          }
        }
      }

      // 顶部固定趋势抽屉：点击指标卡出现（无动画），sticky 钉在列表顶部
      .trend-drawer {
        position: sticky;
        top: 0;
        z-index: 30;
        flex-shrink: 0;
        background: #fff;
        border-radius: 10px;
        box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
        overflow: hidden;

        .trend-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 12px 0;

          .trend-title {
            display: flex;
            align-items: baseline;
            gap: 6px;
            font-size: 14px;
            font-weight: 600;
            color: #1e293b;

            .trend-range {
              font-size: 11px;
              font-weight: 400;
              color: #94a3b8;
            }
          }

          .trend-close {
            font-size: 16px;
            line-height: 1;
            color: #94a3b8;
            padding: 2px 6px;
            cursor: pointer;

            &:hover {
              color: #475569;
            }
          }
        }

        .trend-chart-box {
          width: 100%;
          height: 200px;
        }
      }

      // 基础数据专有卡片
      .basic-section {
        display: flex;
        flex-direction: column;
        gap: 12px;

        .site-hero-card {
          background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
          color: #fff;
          border-radius: 16px;
          padding: 16px 18px;
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.15);

          .site-badge {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            font-size: 11px;
            background: rgba(0, 190, 190, 0.2);
            color: #00e5e5;
            padding: 2px 8px;
            border-radius: 12px;
            font-weight: 600;
            margin-bottom: 8px;
          }
          .site-name {
            font-size: 18px;
            font-weight: 800;
            letter-spacing: -0.3px;
          }
          .site-addr {
            display: flex;
            align-items: flex-start;
            gap: 6px;
            font-size: 12px;
            color: #94a3b8;
            margin-top: 6px;
            line-height: 1.4;
          }
          .site-tags {
            display: flex;
            gap: 6px;
            margin-top: 12px;
            flex-wrap: wrap;

            .tag-item {
              font-size: 10px;
              background: rgba(255, 255, 255, 0.1);
              padding: 2px 7px;
              border-radius: 4px;
              color: #cbd5e1;
            }
          }
        }

        .site-grid {
          display: flex;
          flex-direction: column;
          gap: 10px;

          .facility-card {
            background: #fff;
            border-radius: 14px;
            padding: 14px 16px;
            border: 1px solid #f1f5f9;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);

            .fac-header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 8px;

              .fac-title {
                display: flex;
                align-items: center;
                gap: 6px;
                font-size: 14px;
                font-weight: 700;
                color: #1e293b;
              }
            }

            .fac-rule-tip {
              font-size: 11px;
              color: #64748b;
              background: #f8fafc;
              padding: 4px 8px;
              border-radius: 6px;
              margin-bottom: 10px;
              display: flex;
              gap: 4px;

              .rule-lbl { color: #94a3b8; }
              .rule-val { font-weight: 600; color: #334155; }
              .rule-desc { color: #94a3b8; }
            }

            .fac-stats {
              display: flex;
              justify-content: space-between;
              background: #f8fafc;
              padding: 10px 14px;
              border-radius: 10px;

              .stat-col {
                display: flex;
                flex-direction: column;
                align-items: center;

                .stat-num {
                  font-size: 16px;
                  font-weight: 800;
                  color: #0f172a;

                  .u { font-size: 11px; font-weight: normal; color: #64748b; }
                }
                .stat-lbl {
                  font-size: 10px;
                  color: #64748b;
                  margin-top: 2px;
                }
              }
            }
          }
        }

        .material-banner {
          background: linear-gradient(135deg, #e0f2fe 0%, #f0fdf4 100%);
          padding: 12px 14px;
          border-radius: 12px;
          border: 1px solid #bae6fd;

          .banner-title {
            font-size: 13px;
            font-weight: 700;
            color: #0369a1;
            display: flex;
            align-items: center;
            gap: 6px;
          }
          .banner-desc {
            font-size: 11px;
            color: #0284c7;
            margin-top: 2px;
          }
        }

        .materials-list {
          display: flex;
          flex-direction: column;
          gap: 10px;

          .material-item-card {
            background: #fff;
            border-radius: 12px;
            padding: 12px 14px;
            border: 1px solid #f1f5f9;
            display: flex;
            justify-content: space-between;
            align-items: center;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);

            .mat-left {
              .mat-name { font-size: 13px; font-weight: 700; color: #1e293b; }
              .mat-extra { font-size: 11px; color: #64748b; margin-top: 3px; }
            }

            .mat-right {
              text-align: right;
              .mat-val {
                font-size: 18px;
                font-weight: 800;
                color: #0f172a;
                .unit { font-size: 11px; color: #64748b; font-weight: normal; }
              }
              .mat-trend {
                font-size: 10px;
                color: #64748b;
                margin-top: 2px;
                .text-success { color: #22c55e; font-weight: 600; }
              }
            }
          }
        }

        .outlet-hero-card {
          background: #fff;
          border-radius: 16px;
          padding: 16px 18px;
          border: 1px solid #f1f5f9;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);

          .title-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            .title { font-size: 14px; font-weight: 700; color: #0f172a; display: flex; align-items: center; gap: 6px; }
          }

          .outlet-main-stat {
            margin: 12px 0;
            .huge-number {
              font-size: 32px;
              font-weight: 900;
              color: #00bebe;
              font-family: 'Helvetica Neue', Arial, sans-serif;
              line-height: 1;
              .unit { font-size: 14px; font-weight: 600; color: #475569; }
            }
            .sub-lbl { font-size: 11px; color: #64748b; margin-top: 4px; }
          }

          .progress-section {
            margin-top: 14px;
            .prog-labels {
              display: flex;
              justify-content: space-between;
              font-size: 11px;
              margin-bottom: 6px;
              .delivery-lbl { color: #0284c7; font-weight: 600; }
              .pickup-lbl { color: #f59e0b; font-weight: 600; }
            }
            .dual-progress-bar {
              height: 8px;
              background: #f1f5f9;
              border-radius: 4px;
              overflow: hidden;
              display: flex;
              .bar-delivery { background: #0284c7; height: 100%; }
              .bar-pickup { background: #f59e0b; height: 100%; }
            }
          }
        }

        .outlet-cards-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;

          .outlet-detail-card {
            background: #fff;
            border-radius: 14px;
            padding: 13px 14px;
            border: 1px solid #f1f5f9;
            display: flex;
            flex-direction: column;
            gap: 8px;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
            cursor: pointer;
            transition: all 0.22s ease;

            &.clickable {
              &:hover { border-color: #cbd5e1; transform: translateY(-1px); }
              &.is-active { border-color: #00bebe; box-shadow: 0 4px 14px rgba(0, 190, 190, 0.12); }
            }

            .card-top-action {
              display: flex;
              justify-content: space-between;
              align-items: center;

              .drill-tip {
                display: flex;
                align-items: center;
                gap: 2px;
                font-size: 10px;
                color: #00bebe;
                font-weight: 600;
                .el-icon { transition: transform 0.22s ease; }
                &.rotated .el-icon { transform: rotate(180deg); }
              }
            }

            .card-icon {
              width: 32px;
              height: 32px;
              border-radius: 8px;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 16px;
              &.delivery { background: #e0f2fe; color: #0284c7; }
              &.pickup { background: #fef3c7; color: #d97706; }
            }

            .card-info {
              .name { font-size: 12px; color: #64748b; font-weight: 500; }
              .val {
                font-size: 20px;
                font-weight: 800;
                color: #0f172a;
                margin: 2px 0;
                .u { font-size: 11px; color: #94a3b8; font-weight: normal; }
              }
              .desc { font-size: 10px; color: #94a3b8; line-height: 1.3; }
            }
          }
        }

        .outlet-drilldown-box {
          background: #fff;
          border-radius: 14px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.05);
          overflow: hidden;
          padding: 12px 14px 14px;

          &.delivery-box { border-top: 3px solid #0284c7; }
          &.pickup-box { border-top: 3px solid #f59e0b; }

          .drilldown-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-bottom: 10px;
            border-bottom: 1px solid #f1f5f9;
            margin-bottom: 10px;

            .dh-title {
              display: flex;
              align-items: center;
              gap: 6px;
              font-size: 13px;
              font-weight: 700;
              color: #0f172a;
              .text-delivery { color: #0284c7; font-size: 15px; }
              .text-pickup { color: #f59e0b; font-size: 15px; }
              .count-tag { font-size: 10px; font-weight: normal; background: #f1f5f9; color: #64748b; padding: 1px 6px; border-radius: 10px; }
            }
            .close-txt { font-size: 11px; color: #94a3b8; cursor: pointer; &:hover { color: #64748b; } }
          }

          .outlet-item-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
            max-height: 380px;
            overflow-y: auto;

            .outlet-row-card {
              background: #f8fafc;
              border: 1px solid #f1f5f9;
              border-radius: 10px;
              padding: 10px 12px;
              display: flex;
              flex-direction: column;
              gap: 6px;

              .row-top {
                display: flex;
                justify-content: space-between;
                align-items: center;
                .outlet-title { font-size: 12px; font-weight: 700; color: #1e293b; }
              }

              .schedule-grid {
                display: grid;
                gap: 6px;
                margin-top: 2px;
                &.delivery-schedule { grid-template-columns: 1fr 1fr; }
                &.pickup-schedule { grid-template-columns: 1fr 1fr 1fr; }

                .schedule-item {
                  display: flex;
                  flex-direction: column;
                  gap: 1px;
                  .lbl { font-size: 10px; color: #94a3b8; display: flex; align-items: center; gap: 3px; }
                  .val {
                    font-size: 12px;
                    font-weight: 700;
                    font-family: 'Helvetica Neue', Arial, sans-serif;
                    &.highlight-orange { color: #ea580c; }
                    &.highlight-cyan { color: #0284c7; }
                    &.highlight-blue { color: #2563eb; }
                    &.highlight-green { color: #16a34a; }
                  }
                }
              }
            }
          }
        }
      }
    }

    // 6. 底部原生 TabBar
    // 真机内机构切换抽屉
    .org-drawer-mask {
      position: absolute;
      inset: 0;
      background: rgba(15, 23, 42, 0.45);
      z-index: 60;
      display: flex;
      align-items: flex-end;
    }

    .org-drawer {
      width: 100%;
      max-height: 65%;
      overflow-y: auto;
      background: #fff;
      border-radius: 16px 16px 0 0;
      padding: 10px 14px 16px;

      .org-drawer-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 8px;
        border-bottom: 1px solid #f1f5f9;

        .org-drawer-title {
          font-size: 13px;
          font-weight: 600;
          color: #1e293b;
        }
        .org-drawer-close {
          font-size: 16px;
          color: #94a3b8;
          cursor: pointer;
          &:hover {
            color: #475569;
          }
        }
      }

      .org-drawer-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 6px;
        border-bottom: 1px solid #f8fafc;
        cursor: pointer;
        border-radius: 8px;

        &:hover {
          background: #f0fdfa;
        }
        &.active {
          background: #f0fdfa;
          .org-drawer-name {
            color: #0e8f8f;
            font-weight: 700;
          }
        }

        .org-drawer-name {
          font-size: 13px;
          color: #0f172a;
        }
      }
    }

    .phone-bottom-tabbar {
      background: #ffffff;
      border-top: 1px solid #e2e8f0;
      padding: 6px 12px 10px;
      display: flex;
      justify-content: space-around;
      align-items: center;
      flex-shrink: 0;
      box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.03);

      .tab-bar-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        cursor: pointer;
        padding: 4px 16px;
        position: relative;
        color: #64748b;
        transition: all 0.2s;

        .tab-icon { font-size: 18px; transition: transform 0.2s; }
        .tab-label { font-size: 11px; font-weight: 500; }
        .tab-dot { position: absolute; bottom: -2px; width: 4px; height: 4px; border-radius: 50%; background: #00bebe; }

        &.active {
          color: #00bebe;
          .tab-icon { transform: scale(1.1); }
          .tab-label { font-weight: 700; }
        }
      }
    }
  }
}

.drilldown-enter-active,
.drilldown-leave-active {
  transition: all 0.24s ease-out;
}
.drilldown-enter-from,
.drilldown-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
