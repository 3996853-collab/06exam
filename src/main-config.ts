import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'

import ElementPlus from 'element-plus'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'
import 'element-plus/dist/index.css'

import App from './App.vue'
import DashboardConfig from '@/views/dashboard-config/index.vue'
import MobileDashboard from '@/views/mobile-dashboard/index.vue'
import MetricBreakdown from '@/views/mobile-dashboard/MetricBreakdown.vue'

// 独立版入口：仅包含"看板配置管理"与"移动看板"两个页面。
// 两页共用同一份 pinia 配置数据，配置页修改后移动看板实时联动；
// 移动看板页内"总部配置工具"按钮跳转 /dashboard-config；
// 总部点击指标数值跳转 /metric-breakdown 查看各中心指标列表。
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/dashboard-config' },
    {
      path: '/dashboard-config',
      name: 'DashboardConfig',
      component: DashboardConfig,
      meta: { title: '看板配置管理' }
    },
    {
      path: '/mobile-dashboard',
      name: 'MobileDashboard',
      component: MobileDashboard,
      meta: { title: '移动看板' }
    },
    {
      path: '/metric-breakdown',
      name: 'MetricBreakdown',
      component: MetricBreakdown,
      meta: { title: '各中心指标列表' }
    },
    { path: '/:pathMatch(.*)*', redirect: '/dashboard-config' }
  ]
})

const app = createApp(App)

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component)
}

app.use(createPinia())
app.use(ElementPlus)
app.use(router)

app.mount('#app')
