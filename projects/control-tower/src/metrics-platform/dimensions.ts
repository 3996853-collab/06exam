/**
 * 维度注册（底层）：机构树 + 大区
 *
 * 本期为前端静态注册；接真实后端时替换为 GET /api/dimensions/orgs。
 * 注意：ratio 仅作为 Mock 取数的量级锚点（见 providers/mock.ts），
 * 页面端禁止再用 ratio 缩放指标值（P0-1 修复约束）。
 */
import type { OrgUnit, Region } from './types'

export const ORG_LIST: OrgUnit[] = [
  { id: 'hq', name: '总部', type: 'headquarter', region: '全国', ratio: 1.0 },
  { id: 'gz-hub', name: '广州分拨中心', type: 'hub', region: '华南大区', ratio: 0.25 },
  { id: 'jjj-hub', name: '京津冀转运中心', type: 'hub', region: '华北大区', ratio: 0.23 },
  { id: 'cd-hub', name: '成都分拨中心', type: 'hub', region: '西南大区', ratio: 0.19 },
  { id: 'sh-hub', name: '上海分拨中心', type: 'hub', region: '华东大区', ratio: 0.18 },
  { id: 'wh-hub', name: '武汉分拨中心', type: 'hub', region: '华中大区', ratio: 0.15 },
  { id: 'py-sta', name: '广州番禺集配站', type: 'station', region: '华南大区', ratio: 0.08 },
  { id: 'sy-sta', name: '北京顺义集配站', type: 'station', region: '华北大区', ratio: 0.07 },
  { id: 'sl-sta', name: '成都双流集配站', type: 'station', region: '西南大区', ratio: 0.06 }
]

/** 大区维度（由机构树归并，顺序稳定） */
export const REGION_LIST: Region[] = (() => {
  const seen = new Map<string, string>()
  for (const org of ORG_LIST) {
    if (org.region !== '全国' && !seen.has(org.region)) {
      seen.set(org.region, org.region)
    }
  }
  return [...seen.keys()].map(name => ({ id: name, name }))
})()

export const ORG_TYPE_LABELS: Record<OrgUnit['type'], string> = {
  headquarter: '总部',
  hub: '分拨中心',
  station: '集配站'
}

export const findOrg = (orgId: string): OrgUnit | undefined =>
  ORG_LIST.find(o => o.id === orgId)

/**
 * 维度命中判定：看板维度范围是否覆盖某机构
 * 三组条件均为"空 = 不限"，多组之间取交集
 */
export function matchDimension(
  scope: { orgTypes: string[]; regionIds: string[]; orgIds: string[] },
  orgId: string
): boolean {
  const org = findOrg(orgId)
  if (!org) return false
  if (scope.orgTypes.length > 0 && !scope.orgTypes.includes(org.type)) return false
  if (scope.regionIds.length > 0 && !scope.regionIds.includes(org.region)) return false
  if (scope.orgIds.length > 0 && !scope.orgIds.includes(org.id)) return false
  return true
}
