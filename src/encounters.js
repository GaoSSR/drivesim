import {trafficLimit,gaps,escapeLane,exitClear,launchGap,rearRisk,stoppingTravel,reaction,maxBrake,changeTime,clearTime} from './highway-gaps.js'
import {clamp} from './motion.js'

// Events attach to vehicles already in the flow. The state machine directs
// the other drivers. Steering, clearance checks and braking stay in freeway.js.
const order=['rear','cutin','cargo','crash','works','fog']
export const eventTitles={rear:'变道中止 · 后车提速',cutin:'强行加塞 · 侧后方来车',
  cargo:'货物掉落 · 车道受阻',crash:'前车追尾 · 紧急绕行',works:'施工封道 · 借道通过',fog:'浓雾多车事故',
  disabled:'前车故障 · 占道停车'}

function next(d){
  const previous=d.event
  if(previous.yielding)previous.yielding.hold=null
  if(previous.group)for(const car of previous.group)car.reserved=false
  if(previous.slow)previous.slow.reserved=false
  if(previous.rear)previous.rear.reserved=false
  // Vary subsequent rounds, preserving a mix of moving and stationary hazards.
  if(!d.upcoming?.length){
    const list=order.slice(d.round?0:1)
    if(d.round)for(let k=list.length-1;k>0;k--){
      const j=Math.floor(d.flow.random()*(k+1))
      ;[list[j],list[k]]=[list[k],list[j]]
    }
    if(previous.kind===list[0])list.reverse()
    d.upcoming=list
    d.round++
  }
  d.event={kind:d.upcoming.shift(),stage:'prepare',start:d.t,at:d.distance+(previous.group?760:145)+d.flow.random()*105}
}

function overtake(d,ego,all){
  const e=d.event
  if(!d.round){
    if(d.t>.81)e.rear.goal=trafficLimit
    if(ego.lane===0||d.t>24)next(d)
    return
  }
  // In subsequent platoons a driver initially leaves room, then speeds
  // up as the SU7 starts a pass. Decision and abort thresholds are shared
  // with ordinary passes. The manoeuvre may also complete successfully.
  if(!ego.move&&(d.t-e.start>36||e.slow&&ego.lane===0)){
    next(d)
    return
  }
  if(!e.slow&&ego.lane===1&&!ego.move&&ego.v>21){
    const slow=all.filter(c=>c.lane===1&&c.s>ego.s&&c.s<ego.s+140).sort((a,b)=>a.s-b.s)[0]
    const back=all.filter(c=>c.lane===0&&c.s<ego.s&&c.s>ego.s-78).sort((a,b)=>b.s-a.s)[0]
    if(!slow||!back||slow.fixed||slow.move||back.move||back.fixed)return
    e.slow=slow
    e.rear=back
    slow.reserved=back.reserved=true
    e.stage='watch'
  }
  if(e.rear&&ego.move?.target===0&&d.t>=ego.move.start-.5)e.surge??=d.t
}

function cutIn(d,ego,all,laneCenter){
  const e=d.event
  if(e.stage==='active'){
    if(d.t-e.start>6.8)next(d)
    return
  }
  // The first cut-in is a compound conflict. Leave room to finish the
  // overtake, then wait until a faster car is actually closing on the left.
  const rear=all.find(c=>c.lane===ego.lane-1&&c.s<ego.s&&ego.s-c.s<34&&c.v>ego.v+3)
  if(!rear&&d.t-e.start<32)return
  const lead=all.filter(c=>c!==ego&&(c.lane===ego.lane||c.move?.target===ego.lane)&&c.s>ego.s).sort((a,b)=>a.s-b.s)[0]
  const near=all.filter(c=>Math.abs(c.lane-ego.lane)===1&&!c.move&&!c.fixed&&c.type!=='Cargo')
  const driver=near.filter(c=>{
    if(rear&&c.lane<ego.lane)return false
    const delta=c.s-ego.s
    if(delta<18+Math.max(0,ego.v-c.v)*1.95||delta>53)return false
    return !lead||lead.s-c.s>17+Math.max(0,c.v-lead.v)*3
  }).sort((a,b)=>a.s-b.s)[0]
  if(!driver)return
  e.stage='active'
  e.start=d.t
  e.car=driver
  e.closing=rear
  driver.move={from:driver.offset,to:laneCenter(ego.lane),target:ego.lane,start:d.t+.1,duration:2.4,forced:true}
  driver.available=d.t+7
}

function requestGap(d,ego,all){
  const e=d.event
  const opposite=2*e.lane-e.target
  if(opposite>=0&&opposite<=3&&!exitClear(ego,gaps(ego,e.target,all),e.end+18)&&
    exitClear(ego,gaps(ego,opposite,all),e.end+18))e.target=opposite
  // Re-read both sides at standstill. A car invited to yield can
  // itself be forced onward by a queue, so never wait on a stale ID.
  if(e.yielding&&(e.yielding.s>ego.s-15||e.yielding.lane!==e.target)){
    e.yielding.hold=null
    e.yielding=null
  }
  for(const lane of [e.target,2*e.lane-e.target]){
    if(lane<0||lane>3)continue
    if(!launchGap(ego,gaps(ego,lane,all),e.end+18))continue
    if(e.yielding&&lane!==e.target)e.yielding.hold=null
    e.target=lane
    return true
  }
  if(!e.yielding&&ego.v<.01){
    const before=all.filter(c=>c.lane===e.target&&!c.move&&!c.fixed&&
      ego.s-c.s>stoppingTravel(c,reaction(c))+24).sort((a,b)=>b.s-a.s)
    if(before.length){
      e.yielding=before[0]
      e.yielding.hold=ego.s-21
    }
  }
  return false
}

function barrier(d,kind,s,lane,length,laneCenter){
  const f=d.flow
  const obstacle={s,lane,offset:laneCenter(lane),v:0,goal:0,length,type:kind,
    id:++f.serial,angle:0,a:0,fixed:true,block:true}
  f.vehicles.push(obstacle)
  return obstacle
}

function prepare(d,ego,all,laneCenter){
  const e=d.event
  // Do not force a cut-in when platoons are too tight for a safe approach.
  // Let a different encounter run and retry after the traffic rearranges.
  if(e.kind==='cutin'&&d.t-e.start>60){
    if(d.upcoming.length)d.upcoming.push(e.kind)
    next(d)
    return
  }
  if(d.distance<e.at||ego.move||ego.v<15)return
  if(e.kind==='cutin'){
    cutIn(d,ego,all,laneCenter)
    return
  }
  const lane=ego.lane
  const ahead=all.filter(c=>c.lane===lane&&c.s>ego.s).sort((a,b)=>a.s-b.s)
  const num=e.kind==='fog'?3:e.kind==='crash'?2:1
  const group=ahead.slice(0,num)
  if(group.length<num||group.some(c=>c.move||c.v<15||c.fixed))return
  if(all.some(c=>c.move?.target===lane&&c.s>ego.s-5&&c.s<group.at(-1).s+10))return
  // Only a vehicle that entered the road with a load can lose it.
  if(e.kind==='cargo'&&!group[0].loaded)e.kind='disabled'
  e.stage='approach'
  e.start=d.t
  e.lane=lane
  e.target=lane===0?1:lane-1
  e.group=group
  // A work zone reserves the cones. The drivers queuing in front must be
  // free to leave independently, including the first car ahead of the SU7.
  if(e.kind!=='works')for(const c of group)c.reserved=true
  if(e.kind==='works'){
    // Reserve space in the unloaded sector; no actor in the camera or rear
    // feeds is removed. Vehicles upstream can slow down before the taper.
    const s=ego.s+450
    d.flow.vehicles=d.flow.vehicles.filter(c=>
      !(c.lane===lane||c.move?.target===lane)||c.s<s-145||c.s>s+80)
    e.obstacle=barrier(d,'Cones',s+33,lane,66,laneCenter)
    e.edge=s
    e.end=s+66
    e.stage='blocked'
  }
}

function incident(d,ego,all,laneCenter){
  const e=d.event
  const first=e.group[0],last=e.group.at(-1)
  if(e.stage==='approach'){
    const gap=first.s-ego.s-(first.length+ego.length)*.5
    const cargo=e.kind==='cargo'
    if(e.kind==='fog'&&gap<160)e.fog=true
    // Let an already distant lead slow with the queue before reaching it.
    if(gap>92||(!cargo&&last.s-first.s>95)||d.t-e.start<(cargo?2.5:e.kind==='fog'?4:1.6))return
    if(cargo){
      const stop=first.v**2/14
      if(gap+stop<ego.v**2/12.5+22)return
      first.loaded=false
      e.drop=first.s-first.length*.5-1.12
      e.release=first.v
      e.edge=e.drop+stop-.8
      e.end=e.edge+1.6
      e.obstacle=barrier(d,'Box',e.drop,e.lane,1.6,laneCenter)
    }else{
      // A hard stop starts at the front. The following cars react late.
      last.emergency=true
      e.end=last.s+last.v**2/13+last.length*.5
      e.edge=e.end-e.group.reduce((n,c)=>n+c.length,0)
      for(let i=0;i<e.group.length-1;i++)e.group[i].strikes=e.group[i+1]
    }
    e.hit=d.t
    e.stage='blocked'
  }
  // A box keeps sliding after the steering decision. Wrecks can also
  // continue to move, so update their footprint independently of our plan.
  if(e.kind==='cargo'&&e.obstacle&&!e.obstacle.crashed){
    const age=Math.min(d.t-e.hit,e.release/7)
    e.obstacle.s=e.drop+age*(e.release-3.5*age)
    e.obstacle.v=e.release-7*age
  }
  if(last.emergency){
    if(!e.collision&&e.group.some(car=>car.hit!=null))e.collision=d.t
    if(first.fixed){
      e.edge=first.s-first.length*.5
      e.end=last.s+last.length*.5
    }
  }
  if(d.collision)return
  if(e.stage==='blocked'){
    const here=gaps(ego,ego.lane,all)
    const room=e.edge-ego.s-ego.length*.5
    e.rearRisk=rearRisk(ego,here,room-22)
    // Latch the extra stopping room. The margin improves as soon as
    // the rear driver responds, but its stopping distance isn't zero.
    const relief=clamp(5-(e.rearRisk?.margin??Infinity),0,7)
    e.reserve=Math.min(e.reserve??22,22-relief)
    if(ego.a<-.75)e.lamps??=d.t
    if(ego.move)return
    const works=e.kind==='works'
    const ahead=works?Math.min(room,here.front):room
    const signal=works?.5:.35
    // If the follower would catch our rear corner, signal while checking
    // the falling load. Still recheck both gaps before committing to steer.
    const urgent=e.kind==='cargo'&&e.rearRisk?.ttc<clearTime(signal,changeTime)
    const duration=urgent?2.55:changeTime
    const ready=works?room<210:(urgent||d.t-e.hit>.25)&&(!last.emergency||first.fixed)
    if(ready){
      const target=escapeLane(ego,all,ahead,e.target,signal,duration,e.end+18)
      if(target!=null){
        const rejected=target===e.target?null:gaps(ego,e.target,all)
        e.sideApproach=rejected?.back&&rejected.back.v>ego.v&&rejected.rear<ego.v*3?
          {lane:e.target,kmh:Math.round(rejected.back.v*3.6)}:null
        e.target=target
        ego.move={from:ego.offset,to:laneCenter(target),target,start:d.t+signal,duration,evasive:true}
        e.stage='pass'
        return
      }
    }
    if(ego.v>3||!ready)return
    if(ego.v<.01)e.stopped??=d.t
    // After 10 m along the slow pull-out the rear axle is 2.58 m across.
    // Keep checking the origin lane up to this point, not indefinitely.
    const runIn=ego.v*signal
    const clearS=ego.s+runIn+10
    if(here.front<runIn+10||!requestGap(d,ego,all))return
    ego.move={from:ego.offset,to:laneCenter(e.target),target:e.target,start:d.t,startS:d.s+runIn,clearS,duration:2.65}
    e.stage='pass'
  }
  if(e.stage==='pass'&&e.yielding&&(!ego.move||Math.abs(ego.offset-ego.move.to)<.35))
    e.yielding.hold=null
  if(e.stage==='pass'&&!ego.move&&ego.s>e.end+18){
    e.stage='clear'
    e.at=ego.s
  }
  if(e.stage==='clear'&&ego.s>e.at+120)next(d)
}

export function encounter(d,ego,all,laneCenter){
  const e=d.event
  if(e.kind==='rear')overtake(d,ego,all)
  else if(e.stage==='prepare')prepare(d,ego,all,laneCenter)
  else if(e.kind==='cutin')cutIn(d,ego,all,laneCenter)
  else incident(d,ego,all,laneCenter)
  d.fog=clamp((d.fog??0)+(e.fog&&e.stage!=='clear'?1:-1)/360,0,1)
}

export function drivingState(d,ego,all,gaps){
  const e=d.event
  d.hazard=false
  if(d.collision){
    d.hazard=d.caution=true
    d.state=d.rearImpact?'后车追尾':'前方碰撞'
    return
  }
  if(e.kind==='rear'&&ego.move?.abort!=null)e.aborted=true
  if(e.kind==='cutin'&&e.stage==='active'){
    d.caution=d.t-e.start<3.5
    d.blocker=e.car
    if(e.closing)d.check={...gaps(ego,ego.lane-1,all),target:ego.lane-1}
    d.state=d.caution?(e.closing?'侧后有车 · 直线减速':'加塞避让'):'恢复安全车距'
    return
  }
  if(e.kind==='rear'||e.stage==='prepare'||e.stage==='clear')return
  if(e.stage==='approach'){
    if(e.fog)d.state='低能见度减速'
    if(e.kind==='cargo')d.state='货箱松动 · 拉开车距'
    return
  }
  if(e.stage==='pass'){
    d.state=ego.move?(e.target<e.lane?'向左避障':'向右避障'):'通过受阻路段'
    return
  }
  if(e.edge-ego.s>200&&e.kind==='works')return
  const lead=gaps(ego,ego.lane,all)
  d.distanceToObject=Math.max(0,Math.min(e.edge-ego.s-ego.length*.5,lead.front))
  d.hazard=e.kind!=='works'
  d.caution=true
  if(ego.move?.abort!=null)return
  d.state=e.kind==='works'?'施工区减速':e.kind==='cargo'?(ego.a< -4.5?'落物急刹':'落物减速'):
    e.kind==='disabled'?'前车故障减速':e.collision?'事故急刹':'前方急刹'
  if(ego.v<.1){
    d.check={...gaps(ego,e.target,all),target:e.target}
    d.state=e.target<e.lane?'等待左侧车流':'等待右侧车流'
  }
}

export function eventThrottle(d,ego,desired){
  const e=d.event
  if(d.collision)return -maxBrake
  if(e.stage==='approach'){
    if(e.fog)return Math.min(desired,Math.max(-3.5,(21-ego.v)*.9))
    if(e.kind==='cargo'){
      const lead=e.group[0]
      const gap=lead.s-ego.s
      if(gap<62)return Math.min(desired,lead.v-ego.v+(gap-62)*.19)
    }
  }
  if(e.stage==='blocked'&&e.kind!=='cutin'){
    // Spend part of the departure space on gentler braking only when
    // the rear vehicle has too little room. Keep clearance to turn out.
    const room=Math.min(e.edge-ego.s-ego.length*.5-(e.reserve??22),e.kind==='works'&&d.lead?.v<6?d.gap-18:Infinity)
    if(room<=.4||ego.v<.2)return -6.5
    if(e.kind==='works'&&room>ego.v**2/5+ego.v+14)return desired
    const brake=clamp(ego.v*ego.v/(2*room),.6,6.5)
    return Math.min(desired,-brake)
  }
  if(e.stage==='pass'){
    if(ego.move?.startS!=null)return Math.min(desired,18-ego.v)
    if(ego.move?.evasive)return Math.min(desired,d.t<ego.move.start+.25*ego.move.duration?0:.5)
    return Math.min(desired,Math.max(-2,25-ego.v))
  }
  return desired
}

export function otherThrottle(d,c,desired){
  const e=d.event
  if(c.fixed)return 0
  // Following responds to closing speed independently. The additional
  // brake-light response propagates only after this driver's latency.
  if(e.stage==='blocked'&&c===e.rearRisk?.car&&d.t-e.lamps>=reaction(c)){
    const room=e.edge-e.reserve-4.997-c.s-c.length*.5-4
    return Math.min(desired,room>0?-c.v*c.v/(2*room):-6.5)
  }
  if(e.stage==='approach'&&e.group?.at(-1)===c){
    const speed=e.kind==='fog'?14:e.kind==='cargo'?24:18
    return Math.min(desired,(speed-c.v)*.78)
  }
  if(e.slow&&!e.surge){
    if(c===e.slow)return Math.min(desired,(22-c.v)*.55)
    if(c===e.rear){
      const space=d.distance-c.s-(c.length+4.997)*.5
      const match=d.v+clamp((space-d.v)*.34,-4,5)
      return Math.min(desired,(match-c.v)*1.35)
    }
  }
  if(c.emergency)return -6.5
  if(c.strikes){
    const lead=c.strikes
    const gap=lead.s-c.s-(c.length+lead.length)*.5
    const closing=Math.max(0,c.v-lead.v)
    return closing>6&&gap<(closing*closing-36)/10? -5:clamp(6-closing,0,2)
  }
  if(c.hold!=null){
    const room=c.hold-c.s
    return Math.min(desired,room>1?-Math.max(.6,c.v*c.v/(2*room)):-6)
  }
  return desired
}

export function impact(c,t){
  if(c.emergency&&!c.v){
    c.fixed=true
    c.a=0
  }
  if(!c.strikes)return
  const lead=c.strikes
  const stop=lead.s-(c.length+lead.length)*.5
  if(c.s<stop)return
  c.s=stop
  c.v=lead.v
  c.hit??=t
  lead.hit??=t
  if(lead.fixed){
    c.fixed=true
    c.a=0
    c.strikes=null
  }
}
