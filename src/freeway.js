import {gaps,occupied,trafficLimit,brakeRate,releaseRate,opening,escapeLane,launchGap,launchDistance,stoppingTravel,changeTime,clearTime} from './highway-gaps.js'
export {gaps,changeTime}
import {encounter,drivingState,eventThrottle,otherThrottle,impact} from './encounters.js'
import {resolveContacts,slide} from './highway-contacts.js'
import {clamp,local,mod,launchPath,signalOn} from './motion.js'

export const highwayCase=11
export const laneWidth=3.75
export const speedLimit=120/3.6
export const laneCenter=lane=>(lane-1)*laneWidth
const signalTime=.78
const tau=Math.PI*2/5760
const colours=[0x304864,0xdbe0e3,0xc7ccd1,0x803c32,0x243141,0x959ca6,0xf8f8f6,0x405b70]

// Longitudinal coordinate is projected onto -Z. Account for both the slope and
// curvature when converting real travelled metres into longitudinal progress.
export function roadFrame(s,origin=0){
  const a=s*tau
  const slope=tau*(104*Math.cos(4*a)+26*Math.cos(2*a))
  const metric=Math.hypot(1,slope)
  const dh=-tau*tau*(416*Math.sin(4*a)+52*Math.sin(2*a))/(metric*metric)
  return {x:26*Math.sin(4*a)+13*Math.sin(2*a),z:origin-s,h:Math.atan(slope),metric,dh}
}
export function profile(move,t){
  const u=clamp((t-move.start)/move.duration,0,1)
  const delta=move.to-move.from
  const q=u*u*u*(10+u*(-15+6*u))
  return {
    x:move.from+delta*q,
    v:30*delta*u*u*(1-u)**2/move.duration,
    a:60*delta*u*(1-u)*(1-2*u)/(move.duration**2)
  }
}

// Synthetic passing-lane mix. The road limit remains the SU7's target.
// Sample one value per car so speed, not the placement RNG, changes in a replay.
function passingSpeed(flow){
  const u=flow.random()
  if(flow.busy&&(u>.94||u<.22))return trafficLimit
  if(flow.busy&&u>.82)return 35
  return 31.6+u*1.73
}

function car(flow,lane,s,speed,type){
  const rand=flow.random
  const truck=type?type==='Cargo':lane===3?rand()<.72:lane===2?rand()<.6:lane===1&&rand()<.22
  const goal=speed??(lane===3?18.5+rand()*4:truck?21+rand()*3:lane===2?24+rand()*4:lane===1?27+rand()*4:passingSpeed(flow))
  const vehicle={id:++flow.serial,lane,s,v:goal,goal,offset:laneCenter(lane),length:truck?7.22:4.84,
    type:type??(truck?'Cargo':rand()<.36?'Cross':'Sedan'),paint:colours[Math.floor(rand()*colours.length)],
    a:0,angle:0,available:3+rand()*6}
  if(type==='Pickup'||flow.busy&&!type&&!truck&&lane>0&&vehicle.id%13===0){
    vehicle.type='Pickup'
    vehicle.loaded=true
  }
  return vehicle
}
export function initFreeway(d){
  let seed=(42981+d.variant*7919)>>>0
  const flow=d.flow={serial:0,vehicles:[],frame:0,
    random:()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)}
  d.track={origin:0,at(s,x=0){return local(roadFrame(s,this.origin),x)}}
  d.lane=1
  d.urban=false
  d.s=-1.45
  d.v=speedLimit
  d.offset=d.intent=0
  d.available=0
  d.phase='drive'
  d.state='高速通行'
  for(const [lane,s,v,type] of [
    [0,-95,33.2],[0,92,32],[0,289,32.8],
    [1,-66,28.4],[1,128,23,'Cargo'],[1,294,29.8],
    [2,-32,23.5],[2,36,22,'Cargo'],[2,115,23],[2,201,24.4],[2,320,21,'Cargo']
  ])flow.vehicles.push(car(flow,lane,s,v,type))
  refill(d)
}
// The live drive mixes platoons with passing gaps. The test links still have
// fixed initial conditions for one-off comparisons.
export function busyFreeway(d){
  const f=d.flow
  f.busy=true
  f.vehicles=[]
  const start=[
    [[-90,41],[90,26.5], [127,32.5],[182,33]],
    [[-47,30], [73,21.8,'Cargo'],[122,25],[171,27]],
    [[-21,23], [21,22,'Cargo'],[61,23],[104,24],[166,24,'Pickup']],
    [[-13,20],[18,20,'Cargo'],[51,20],[84,20],[116,21,'Cargo']]
  ]
  d.v=30.5
  for(const [lane,starts] of start.entries()){
    for(const [s,v,type] of starts)f.vehicles.push(car(f,lane,s,v,type))
    for(const dir of [-1,1]){
      let s=starts.at(dir<0?0:-1)[0]-(lane===0&&dir<0?55:0)
      while(Math.abs(s)<395){
        s+=dir*pitch(f,lane)
        f.vehicles.push(car(f,lane,s))
      }
    }
  }
  for(const c of f.vehicles)if(c.lane===1&&c.s<0)c.available=12
  d.event={kind:'rear',stage:'watch',start:0,rear:f.vehicles[0]}
  f.vehicles.find(c=>c.lane===1&&c.type==='Cargo').afterPass=24
  d.round=0
}

function pitch(f,lane){
  return [44,37,31,28][lane]+f.random()*10+(f.random()<.13?31:0)
}
function refill(d){
  const flow=d.flow
  flow.vehicles=flow.vehicles.filter(c=>c.reserved||Math.abs(c.s-d.distance)<730)
  if(flow.busy){
    // Restock platoons upstream and downstream after a queue has dispersed.
    // Never inject a car in sight or within another driver's stopping range.
    for(let lane=0;lane<4;lane++)for(const dir of [-1,1]){
      const ring=flow.vehicles.filter(c=>occupied(c,lane)).sort((a,b)=>a.s-b.s)
      const s=d.distance+dir*328
      if(dir>0&&d.event?.lane===lane&&s<d.event.group.at(-1).s+55)continue
      const lead=ring.find(c=>c.s>=s),back=ring.findLast(c=>c.s<s)
      if(lead&&lead.s-s<Math.max(50,114-lead.v*2.5)+lead.length*.5)continue
      if(back&&s-back.s<Math.max(56,back.v*1.9)+back.length*.5)continue
      if(lead?.block)continue
      const added=car(flow,lane,s)
      if(lead)added.v=Math.min(added.v,lead.v+3)
      flow.vehicles.push(added)
    }
  }
  // Insert outside the visible range only. Existing traffic keeps its identity.
  for(let lane=0;lane<(flow.busy?4:3);lane++){
    let lo=d.distance,hi=d.distance
    for(const c of flow.vehicles)if(occupied(c,lane)){
      // A work zone spans 66 m. Measure the next platoon's pitch from
      // its edge, even while the whole road segment is out of sight.
      const extent=c.block?c.length*.5:0
      lo=Math.min(lo,c.s-extent)
      hi=Math.max(hi,c.s+extent)
    }
    for(const dir of [-1,1]){
      let s=dir===1?hi:lo
      while((s-d.distance)*dir<385){
        s+=dir*(flow.busy?pitch(flow,lane):(lane===0?185:lane===1?115:77)+flow.random()*(lane===0?155:85))
        if((s-d.distance)*dir>310){
          const added=car(flow,lane,s)
          if(flow.busy&&dir<0){
            const ahead=flow.vehicles.filter(c=>occupied(c,lane)&&c.s>s).sort((a,b)=>a.s-b.s)[0]
            if(ahead)added.v=Math.min(added.v,ahead.v+1.5)
          }
          flow.vehicles.push(added)
        }
      }
    }
  }
}

export function slot(c,g,seconds=signalTime+changeTime){
  const chase=Math.max(0,c.v-(g.lead?.v??c.v))
  const closing=Math.max(0,(g.back?.v??0)-c.v)
  return g.front>Math.max(14,c.v*1.12)+chase*seconds &&
    g.rear>Math.max(14,(g.back?.v??0)*.93)+closing*seconds
}

function choose(c,all,t,ego,busy){
  const here=gaps(c,c.lane,all)
  const diff=c.v-(here.lead?.v??c.v)
  if(c.move||t<c.available)return
  const desire=here.lead&&c.goal-here.lead.v>1.42&&
    here.front<Math.max(c.v*1.65,42)+Math.max(0,diff)*5.3
  const fill=busy&&!ego&&here.lead&&here.front<c.v*3&&c.goal>here.lead.v
  const left=c.lane>0&&(desire||fill)
  const returnLane=c.lane<(ego?1:c.home)
  if(!left&&!returnLane)return
  const target=c.lane+(left?-1:1)
  const g=gaps(c,target,all)
  if(ego)c.check={...g,target}
  if(left&&!desire&&g.front<here.front+30)return
  const duration=ego?changeTime:3.35
  if(!slot(c,g,signalTime+duration))return
  if(left&&g.front<here.front+8&&g.lead.v<here.lead.v+1.6)return
  if(!left&&!(ego&&c.busy)&&g.front<c.v*1.8+Math.max(0,c.v-(g.lead?.v??c.v))*8.5)return
  c.move={from:laneCenter(c.lane),to:laneCenter(target),target,start:t+signalTime,duration}
}

function following(c,g,busy){
  if(!g.lead)return Infinity
  const closing=c.v-g.lead.v
  const headway=!busy?1.52:c.lane===0&&c.id!=null?.94:1.17
  const margin=g.front-3-headway*c.v
  // Ramp into braking before the nominal headway is consumed.
  return Math.min(margin*.225-.94*closing,
    g.front<5+Math.max(0,closing)*1.3?-6:Infinity)
}
// Keep checking while signalling. Once steering has started we can still
// retreat early, before the car crosses the line. Later conflicts require braking.
function recheck(c,all,t){
  const m=c.move
  if(!m||m.forced||m.abort!=null||m.startS!=null)return
  const elapsed=t-m.start
  const g=gaps(c,m.target,all)
  const remaining=m.duration-elapsed
  if(elapsed<0){
    if(!(m.evasive?opening(c,g,remaining):slot(c,g,remaining))){
      c.move=null
      c.check={...g,target:m.target}
      c.available=t+.4
    }
  }else if(elapsed<m.duration*.25){
    const projectedFront=g.front+((g.lead?.v??c.v)-c.v)*remaining
    const projectedRear=g.rear+(c.v-(g.back?.v??c.v))*remaining
    if(Math.min(projectedFront,projectedRear)<.63*c.v ||
      (c.busy&&g.back?.a>1.5&&projectedRear<.93*g.back.v+g.back.a*remaining*remaining*.5)){
      c.move={from:c.offset,to:laneCenter(c.lane),target:c.lane,start:t,duration:2.1,abort:m.target}
    }
  }
}
function throttle(c,all,d){
  // A surge raises free acceleration only. Following and clearance checks
  // remain in force even for the fastest driver and during a pull-out.
  const surge=d.event?.rear===c&&!d.round&&d.t>.81&&d.t<2.5
  const limit=surge?3.1:c.busy&&c.move?.startS!=null?3.8:2.25
  let a=surge?limit:(c.goal-c.v)*1.1
  for(const lane of c.move?[c.lane,c.move.target]:[c.lane]){
    const g=gaps(c,lane,all)
    // The sliding load has a known deceleration. Brake for its projected
    // rest position in eventThrottle, not as a constant-speed lead car.
    if(c.busy&&d.event.kind==='cargo'&&g.lead===d.event.obstacle&&g.lead)continue
    if(lane===c.lane&&c.move){
      if(Math.abs(c.offset-laneCenter(c.lane))>2.35)continue
      if(c.move.startS!=null&&(g.lead?.fixed||c.s+g.front>=c.move.clearS))continue
      if(c.move.evasive&&(g.lead?.fixed||g.lead===d.event?.obstacle)&&
        (d.t>=c.move.start||g.front>stoppingTravel(c)+6))continue
    }
    a=Math.min(a,following(c,g,d.flow.busy))
    if(d.flow.busy&&c.id!=null&&g.clearance<220){
      if(g.clearance<stoppingTravel(c)+17)a=-6.5
      else if(g.clearance<Math.max(45,c.v*5))
        a=Math.min(a,g.clearance<18?-6.5:-c.v*c.v/(2*(g.clearance-17)))
    }
  }
  return clamp(a,-6.5,limit)
}
function slew(a,target,dt){
  const rate=target< -4.5?brakeRate:releaseRate
  return a+clamp(target-a,-rate*dt,rate*dt)
}
function finishMove(c,t){
  if(!c.move)return
  if(c.move.startS!=null){
    if(c.s-c.move.startS<launchDistance)return
  }else if(t<c.move.start+c.move.duration)return
  c.lane=c.move.target
  c.move=null
  c.available=t+1.9
}
// The trailing driver still sees the obstruction when it drops out of
// the SU7's forward view. Each driver makes their own gap decision.
function bypass(c,all,t){
  if(c.move||c.reserved||c.fixed||c.hold!=null||t<c.available)return
  const here=gaps(c,c.lane,all)
  // As the lead begins to turn out, its indicator and the obstruction
  // beyond it are visible before its rear fully clears the lane.
  const departing=here.lead?.move?.evasive
  const obstacle=departing?gaps(here.lead,c.lane,all).lead:here.lead
  if(!obstacle?.fixed)return
  const distance=obstacle.s-c.s-(obstacle.length+c.length)*.5
  if(distance>Math.max(85,7*c.v))return
  const preferred=c.lane===0?1:c.lane-1
  const signal=.4,duration=3
  const time=obstacle.type==='Box'?Math.min(clearTime(signal,duration),obstacle.v/7):0
  const room=distance+time*(obstacle.v-3.5*time)
  const target=escapeLane(c,all,room,preferred,signal,duration)
  if(target!=null){
    c.move={from:c.offset,to:laneCenter(target),target,start:t+signal,duration,evasive:true}
    return
  }
  for(const lane of [preferred,2*c.lane-preferred]){
    if(lane<0||lane>3)continue
    const g=gaps(c,lane,all)
    const {front,rear,back}=g
    if(front<Math.max(12,c.v)||back?.fixed||back?.move)continue
    if(c.v<8&&distance>=15+.35*c.v&&launchGap(c,g)){
      c.move={from:c.offset,to:laneCenter(lane),target:lane,start:t,startS:c.s+.35*c.v}
      return
    }
    // Ask for cooperation only if the closing driver has room to slow
    // gradually. A fast arrival has priority and passes first.
    if(c.v<8&&distance<15||!back||rear<7+Math.max(0,back.v-c.v)**2/6)continue
    c.request=lane
    back.yieldTo=c
    return
  }
}

function describe(d,ego,all){
  d.caution=false
  d.detected=d.blocker=null
  d.distanceToObject=null
  d.intent=ego.move?.to??laneCenter(ego.lane)
  d.lane=ego.lane
  d.move=ego.move
  const here=gaps(ego,ego.lane,all)
  d.gap=here.front
  d.lead=here.lead
  d.behind=here.back
  d.check=ego.check
  if(ego.move?.abort!=null){
    const target=ego.move.abort
    const g=gaps(ego,target,all)
    d.check={...g,target}
    d.caution=true
    d.blocker=g.front<g.rear?g.lead:g.back
    d.state='变道中止 · 回正'
  }else if(ego.move){
    const left=ego.move.target<ego.lane
    const g=gaps(ego,ego.move.target,all)
    d.check={...g,target:ego.move.target}
    d.state=d.t<ego.move.start?(left?'左转向灯 · 确认空隙':'右转向灯 · 确认空隙'):
      left?'向左变道':'驶回右道'
  }else if(ego.check&&!slot(ego,ego.check)&&ego.check.target<ego.lane){
    const g=ego.check
    const behind=g.rear<Math.max(14,(g.back?.v??0)*.93)+Math.max(0,(g.back?.v??0)-ego.v)*(signalTime+changeTime)
    const alongside=g.front<0||g.rear<0
    const blocker=g.front<0?g.lead:behind?g.back:g.lead
    d.state=alongside?'左侧有车并行':behind?(blocker.v>ego.v+.2?'让行左后快车':'左后车距不足'):'左前车距不足'
    d.caution=true
    if(blocker)d.blocker=blocker
  }else if(ego.a<-.55)d.state='车流减速 · 跟车'
  else if(ego.lane===0)d.state='超车中'
  else d.state=ego.v<speedLimit-1?'恢复车速':'高速通行'
  if(here.front<155&&!ego.move)d.distanceToObject=here.front
}

export function tickFreeway(d,dt){
  const flow=d.flow,t=d.t
  if(flow.frame++%18===0)refill(d)
  const ego={s:d.distance,offset:d.offset,lane:d.lane,goal:speedLimit,v:d.v,length:4.997,
    move:d.move,available:d.available,a:d.acceleration}
  ego.busy=flow.busy
  const all=[ego,...flow.vehicles]
  // An impact ends the planned manoeuvre, but the car still has its actual
  // yaw and lateral velocity. Brake in the lane its body physically enters.
  if(d.collision)ego.lane=clamp(1+Math.round((d.offset+1.45*Math.sin(d.error))/laneWidth),0,3)
  finishMove(ego,t)
  if(d.event)encounter(d,ego,all,laneCenter)
  recheck(ego,all,t)
  // During an abort the car is still in the obstructed lane. Do not wait
  // until the steering has settled to bring back the braking constraint.
  if(d.event?.stage==='pass'&&ego.lane===d.event.lane&&(!ego.move||ego.move.abort!=null))
    d.event.stage='blocked'
  d.available=ego.available
  if(!d.collision&&(d.event?.stage==='clear'||!d.event||d.event.kind==='rear'||(d.event.stage==='prepare'&&
     (d.event.kind==='cutin'||ego.lane===0||ego.lane>1))))choose(ego,all,t,true)
  if(ego.move)ego.move.signalAt??=t
  describe(d,ego,all)
  if(d.event)drivingState(d,ego,all,gaps)
  // Commit intentions in order before integrating anyone, so simultaneous
  // requests for one gap cannot both win it.
  for(const c of flow.vehicles){
    if(flow.frame%9===c.id%9)c.request=null
    if(c.afterPass&&ego.s>c.s){
      c.goal=c.afterPass
      c.afterPass=0
    }
    // Ordinary cars return from the passing lane when a gap opens.
    c.home??=flow.busy&&c.lane===0&&c.goal<=speedLimit?1:c.lane
    finishMove(c,t)
    if(flow.busy&&flow.frame%9===c.id%9)bypass(c,all,t)
    if(c.move&&c.move.start>t)recheck(c,all,t)
    const nearIncident=d.event?.group&&d.event.stage!=='clear'&&c.s>ego.s-175&&
      c.s<Math.max(d.event.group.at(-1).s,d.event.end??0)+80
    if(flow.frame%9===c.id%9&&c.v>8&&c.type!=='Cargo'&&!c.fixed&&!c.reserved&&c.hold==null&&!nearIncident)choose(c,all,t,false,flow.busy)
    if(c.move)c.move.signalAt??=t
    if(c.emergency)c.flashAt??=t
  }
  let desired=throttle(ego,all,d)
  if(d.event)desired=eventThrottle(d,ego,desired)
  for(const c of flow.vehicles){
    // A driver trying to beat the indicator still reacts to traffic in
    // their own lane. Once our car approaches the line they must brake too.
    const rushing=d.event?.kind==='rear'&&(!d.round||d.event.surge)&&c===d.event.rear&&ego.move?.target===c.lane&&
      Math.abs(ego.offset-laneCenter(ego.lane))<.95
    const next=throttle(c,rushing?flow.vehicles:all,d)
    c.command=d.event?otherThrottle(d,c,next):next
    if(c.move?.startS!=null)c.command=Math.min(c.command,8.5-c.v)
    const applicant=c.yieldTo
    if(applicant){
      if(applicant.request!==c.lane||applicant.move||applicant.s<c.s)c.yieldTo=null
      else c.command=Math.min(c.command,clamp(applicant.v-3-c.v,-2.5,0))
    }
  }
  for(const c of flow.vehicles){
    if(c.fixed){
      if(c.crashed&&c.v>0)slide(c,dt,roadFrame(c.s).metric)
      continue
    }
    c.a=slew(c.a,clamp(c.command,-6.5,3.1),dt)
    const v=clamp(c.v+c.a*dt,0,flow.busy?trafficLimit:speedLimit)
    const frame=roadFrame(c.s)
    if(c.move?.startS!=null){
      const path=launchPath(c.move,c.s)
      c.s+=(c.v+v)*.5*Math.cos(path.heading)*dt/(frame.metric-frame.dh*c.offset)
      c.offset=path.x
      c.angle=path.heading
      c.v=v
      continue
    }
    const motion=c.move?profile(c.move,t+dt):{x:laneCenter(c.lane),v:0}
    const along=Math.sqrt(Math.max(0,((c.v+v)*.5)**2-motion.v**2))
    c.s+=along*dt/(frame.metric-frame.dh*c.offset)
    c.offset=motion.x
    c.angle=Math.atan2(motion.v,along)
    c.v=v
  }
  const group=d.event?.group
  if(group)for(let i=group.length-1;i>=0;i--)impact(group[i],t)
  const f=roadFrame(d.s)
  const launch=d.move?.startS!=null
  const accel=launch?Math.min(d.acceleration+12*dt,desired):slew(d.acceleration,desired,dt)
  const v=clamp(d.v+accel*dt,0,Math.max(speedLimit,d.v))
  d.acceleration=(v-d.v)/dt
  const factor=f.metric-d.offset*f.dh
  let angle
  if(launch){
    const path=launchPath(d.move,d.s)
    const curvature=path.curvature+.11*(path.x-d.offset)+.65*(path.heading-d.error)+f.dh/factor
    angle=Math.atan(3*curvature)
  }else{
    const ref=d.move?profile(d.move,t):{x:d.intent,v:0,a:0}
    const lateral=ref.a+6*(ref.x-d.offset)+4.8*(ref.v-d.v*Math.sin(d.error))
    const yawAcceleration=clamp(lateral+d.v*d.v*f.dh/factor,-3.95,3.95)
    angle=Math.atan2(3*yawAcceleration,Math.max(1,d.v*d.v))
  }
  const rate=launch?.85:Math.min(.4,3*15/Math.max(1,v*v))
  d.steer+=clamp(clamp(angle,-.38,.38)-d.steer,-rate*dt,rate*dt)
  const travel=(d.v+v)*.5*dt
  const yaw=travel*Math.tan(d.steer)/3
  d.s+=travel*Math.cos(d.error)/factor
  const rotation=yaw-(roadFrame(d.s).h-f.h)
  d.offset+=travel*Math.sin(d.error+rotation*.5)
  d.error+=rotation
  d.odometer+=travel
  d.v=v
  if(flow.busy)resolveContacts(d,ego)
  d.t+=dt
  d.track.origin=960*Math.floor((d.s+480)/960)
  if(d.blocker){
    d.detected=d.track.at(d.blocker.s,d.blocker.offset)
    d.detected.h+=d.blocker.angle
  }
}

export function freewayCars(d){
  const cars=[]
  for(const c of d.flow.vehicles){
    if(c.type==='Cones'){
      cars.push({...d.track.at(c.s+14,c.offset),y:0,paint:0xf0a741,type:'Cargo',braking:true})
    }
    if(c.block)continue
    const p=d.track.at(c.s,c.offset)
    const indicator=c.crashed||c.hit!=null||c.emergency?(signalOn(d.t,c.flashAt??c.hit)?2:0):
      c.move&&signalOn(d.t,c.move.signalAt)?Math.sign(c.move.to-c.move.from):
      c.request!=null&&signalOn(d.t)?Math.sign(c.request-c.lane):0
    const skid=c.hit==null?0:clamp((d.t-c.hit)/.94,0,1)
    cars.push({...p,h:p.h+c.angle+(c.emergency?.22:-.16)*skid,id:c.id,y:0,paint:c.paint,type:c.type,
      braking:c.a<-.75||c.v<.1,indicator,damage:.09*skid})
  }
  for(let lane=0;lane<(d.flow.busy?4:3);lane++){
    const speed=[32,28,23,20][lane]
    const pitch=d.flow.busy?[42,36,32,31][lane]:[112,87,72][lane]
    const mid=Math.round((d.distance+d.t*speed)/pitch)
    const radius=d.flow.busy?Math.ceil(310/pitch):5
    for(let j=mid-radius;j<=mid+radius;j++){
      const s=j*pitch-d.t*speed+(d.flow.busy?7:15)*Math.sin(1.4*j+lane*2.1)
      const p=d.track.at(s,-11.65-lane*laneWidth)
      cars.push({...p,h:p.h+Math.PI,y:0,paint:colours[mod(j+3*lane,8)],
        type:lane>=2&&j%3===0?'Cargo':j%4===0?'Cross':'Sedan'})
    }
  }
  return cars
}
