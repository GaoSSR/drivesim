import {eventTitles} from './encounters.js'
import {Driver,scenarios} from './driver.js'
import {highwayCase,busyFreeway} from './freeway.js'
import {initDistrict} from './district.js'
import {commuterStreams} from './corridor.js'

export const routes={highway:highwayCase,viaduct:3,city:1}
const cases=['viaduct','turn','pedestrian','merge','city','crash','cargo','works','fog','cutin','rear']

// Old links remain useful for reproducing a particular traffic conflict.
// After it clears, continue on the corresponding road.
export function routeFrom(params){
  const index=cases.indexOf(params.get('case'))
  if(index>=0)return {mode:[1,2,4].includes(index)?'city':'viaduct',index}
  const mode=params.get('mode')
  return {mode:Object.hasOwn(routes,mode)?mode:'highway'}
}

export function journey(mode,variant=0){
  const d=new Driver(routes[mode],variant)
  d.continuous=true
  d.road=mode
  if(d.flow)busyFreeway(d)
  if(mode==='city')initDistrict(d)
  if(mode==='viaduct')d.streams=commuterStreams
  return d
}

export function segmentName(d){
  if(!d.road)return scenarios[d.scenario]
  if(d.road==='city')return d.pedestrian||d.state==='遮挡区减速'?'鬼探头避让':
    d.district.segment%2?'红灯刹停与左转':'城市干道与连续路口'
  if(d.road==='viaduct')return d.urban?'城市干道与连续路口':d.phase==='entry'||d.phase==='merge'?'高架合流与城区通行':'高架绕行与超车'
  const e=d.event
  if(!e||e.stage==='prepare'||e.stage==='clear'||e.stage==='approach'||
    e.kind==='rear'&&!e.aborted||e.kind==='works'&&e.edge-d.distance>210)return '高速公路'
  if((e.kind==='crash'||e.kind==='fog')&&!e.collision)return '前方急刹'
  if(e.kind==='cutin'&&!e.closing)return '邻车切入'
  return eventTitles[e.kind]
}
