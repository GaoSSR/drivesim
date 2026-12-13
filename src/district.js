import {loop,mod,rotate,local,clamp} from './motion.js'

// A clockwise heading is measured from north. The itinerary turns left at
// each outer corner and goes straight through the junction in each block.
export const district=loop(118,14,-1)
export const span=district.half+district.radius-2
const {half,quarter,length}=district
const width=3.45, line=17.55, turn=Math.PI/2
export const crossings=Array.from({length:9},(_,i)=>{
  if(i===8)return {x:0,z:0,h:0}
  const block=i>>1
  const bend=i%2===1
  const point=rotate({x:span,z:bend?-span:0,h:0},-block*turn)
  return {...point,bend,s:block*quarter+(bend?2*half+12:half)}
})
const paint=[0xa3abb3,0x2d4a67,0xe3e3dc,0x902d29,0x292e35,0xededea,0x38536e,0x53555a,0xceb8a0]
const typeOf=i=>i%11===0?'Cargo':i%3===0?'Cross':'Sedan'
function actor(id,s,type=typeOf(id),v=0){
  return {id,s,v,type,length:type==='Cargo'?7.22:4.84,goal:10+(id%6)*.67,paint:paint[id%paint.length],a:0}
}

// Traffic on the six avenues uses the same stop lines as the geometry. Two
// inside lanes turn together around the perimeter. The outside lane and the
// other avenues run straight across all three junctions.
function avenues(){
  const lanes=[]
  let serial=100
  for(let i=0;i<4;i++)for(const r of [span,0,-span]){
    const origin=rotate({x:r,z:0,h:0},-i*turn)
    const nodes=[-span,0,span].map(s=>{
      const p=local(origin,0,s)
      const id=crossings.findIndex(j=>Math.hypot(j.x-p.x,j.z-p.z)<1)
      return {s,id,side:mod(Math.round((p.h-crossings[id].h)/turn),4)}
    })
    for(let k=r===span?2:0;k<3;k++){
      const cars=[]
      for(const node of nodes){
        let s=node.s-line-1
        for(let n=0;n<(node.s===-span?6:3+(i+k+node.id)%2);n++){
          const c=actor(serial++,s)
          c.through=true
          s-=c.length*.5
          c.s=s
          cars.push(c)
          s-=c.length*.5+2+(n>1?3+(c.id*7)%15:.5)
        }
      }
      // Several cars have already cleared the far junction when we arrive.
      // Put them in motion between the signal queues, not across a stop line.
      if(r===-span)for(let j=0;j<2;j++){
        const c=actor(1000+i*6+k*2+j,-span+29+20*j+3*k,undefined,8+j)
        c.through=true
        cars.push(c)
      }
      lanes.push({origin:local(origin,2+k*width),nodes,cars:cars.sort((a,b)=>a.s-b.s)})
    }
  }
  return lanes
}

export function initDistrict(d){
  d.track=district
  d.s=district.straight-60-1.45
  d.v=10
  d.intent=d.offset=d.from=0
  d.phase='city'
  d.district={segment:1,lanes:avenues(),ring:[],signals:crossings.map((node,i)=>({
    phase:i===1?1:i%3,age:i===1?0:i*2.3%7,clear:0,bulbs:[0,0,0,0]
  }))}
  const {ring}=d.district
  for(const lane of [0,1]){
    const x=lane*width
    for(let block=0;block<4;block++){
      const stop=block*quarter+district.straight-5.55
      for(let j=0;j<(lane?3:1);j++){
        const car=actor(1+ring.length,stop-3.42-j*10,j===0?'Cross':'Sedan')
        if(!lane)car.goal=13.8
        ring.push({...car,x,lane})
      }
      if(lane&&block%2){
        ring.push({...actor(1+ring.length,block*quarter+half-line-4.66,'Cargo'),x,lane,screen:block*2})
      }
    }
    for(let i=1;i<=3;i++)ring.push({...actor(1+ring.length,d.distance-i*22,i===3?'Cargo':'Sedan',9),x,lane})
  }
  observeDistrict(d,0)
}

const serves=(phase,side)=>phase===1?side%2===1:phase===side

// An occupied intersection remains all-red until its last committed car exits.
function signals(d,dt){
  const city=d.district
  for(const [i,node] of city.signals.entries()){
    const focus=i===city.segment%8
    const protectedPed=focus&&city.blind
    const keep=focus&&node.phase===0&&city.distance> -10
    const green=focus&&node.phase!==0?5:9+(i%3)
    if(node.clear){
      node.clear+=dt
      if(node.clear>3.2&&!node.busy){
        node.phase=focus?0:(node.phase+1)%3
        node.age=node.clear=0
      }
    }else{
      node.age+=dt
      if(keep)node.age=Math.min(node.age,green-.1)
      if(node.age>=green+2){
        node.clear=dt
      }
    }
    for(let side=0;side<4;side++){
      node.bulbs[side]=node.clear||!serves(node.phase,side)?0:node.age>=green?1:2
    }
    node.busy=false
    if(protectedPed&&d.pedestrian)node.busy=true
  }
}

function redLight(city,c,approaches,s){
  for(const node of approaches){
    const signal=city.signals[node.id]
    const gap=node.s-line-s-c.length*.5
    if(gap<0&&node.s-s> -16-c.length*.5)signal.busy=true
    if(gap<0)continue
    const light=signal.bulbs[node.side]
    // The rightmost through lane also yields at the blind crossing.
    const crossing=city.blind&&!city.cleared&&node.id===city.segment%8&&node.side===0&&c.through
    if(!crossing&&(light===2||light===1&&gap<c.v*c.v/7+.6))continue
    return gap
  }
  return Infinity
}

// Bound next speed by the preceding vehicle's braking distance. The same
// calculation handles a stopped lead, a red light and the end of a queue.
function target(v,gap,speed,reaction){
  const reserve=4.4*reaction
  const safe=Math.sqrt(reserve*reserve+speed*speed+8.8*Math.max(0,gap))-reserve
  return Math.min(v,safe)
}
function advance(c,goal,dt){
  const a=clamp((goal-c.v)*3.5,-6,2.12)
  c.a+=clamp(a-c.a,-12*dt,9*dt)
  const v=Math.max(0,c.v+c.a*dt)
  const ds=(c.v+v)*.5*dt
  c.v=v<.05&&goal<.05?0:v
  return ds
}

function avenuesStep(city,dt){
  for(const lane of city.lanes){
    const {cars,nodes}=lane
    for(let i=0;i<cars.length;i++){
      const c=cars[i],ahead=cars[i+1]
      let goal=c.goal
      const stop=redLight(city,c,nodes,c.s)
      if(Number.isFinite(stop))goal=target(goal,stop-.92,0,.4)
      if(ahead){
        const gap=ahead.s-c.s-(ahead.length+c.length)/2
        goal=target(goal,gap-2.65,ahead.v,.97)
        // Keep the box free if the next link has no storage for this car.
        for(const node of nodes){
          const dist=node.s-line-c.s-c.length*.5
          if(dist>0&&dist<25&&ahead.s<node.s+24&&ahead.v<2&&ahead.s>node.s-line)
            goal=target(goal,dist-1,0,.45)
        }
      }
      c.s+=advance(c,goal,dt)
    }
    if(cars.at(-1).s>span+175){
      const c=cars.pop()
      c.s=Math.min(-span-175,cars[0].s-36)
      c.v=Math.min(c.goal,cars[0].v+3)
      c.a=0
      cars.unshift(c)
    }
  }
}

function aheadOf(city,c,lane){
  let gap=Infinity,lead
  for(const other of city.ring){
    if(c===other||other.lane!==lane&&other.change?.to!==lane)continue
    const ahead=mod(other.s-c.s,length)
    if(ahead>length/2)continue
    const distance=district.laneDistance(c.s+ahead,lane*width)-district.laneDistance(c.s,lane*width)
    const space=distance-(other.length+c.length)/2
    if(space<gap){gap=space;lead=other}
  }
  return {gap,lead}
}
function ringStep(d,dt){
  const city=d.district
  const ego=city.ego={s:d.distance,v:d.v,x:d.offset,lane:0,length:4.997}
  city.ring.push(ego)
  for(const c of city.ring){
    const s=mod(c.s,length)
    const block=Math.floor(s/quarter)
    const station=s-block*quarter
    const next=station<half+23?2*block:2*block+1
    const nodes=[{s:crossings[next].s,id:next,side:0}]
    if(station>district.straight-28)nodes.push({s:crossings[(next+1)%8].s+(next===7?length:0),id:(next+1)%8,side:0})
    const stop=redLight(city,c,nodes,s)
    const {lead,gap}=aheadOf(city,c,c.lane)
    const bend=Math.min(station-12,district.straight-station)
    let goal=bend<0?7.15:Math.min(c.goal??12,Math.sqrt(51+4*bend))
    if(stop<65)goal=target(goal,stop-1,0,.45)
    if(lead&&(!c.change||c.x>1.2))goal=target(goal,gap-2.75,lead.v,1.04)
    if(c===ego){
      city.lead=lead
      city.gap=gap
      city.stop=stop
      city.speed=goal
      continue
    }
    if(c.screen!==undefined){
      if(city.segment>c.screen||city.segment===c.screen&&city.cleared)c.screen=undefined
      else goal=0
    }
    if(city.blind&&city.segment%8===next&&c.lane===1&&station<half-line&&!city.cleared)
      goal=target(goal,half-line-1-c.length*.5-station,0,.42)
    if(c.change){
      const front=aheadOf(city,c,c.change.to)
      if(front.lead)goal=target(goal,front.gap-2.75,front.lead.v,.98)
    }
    c.next=goal
  }
  city.ring.pop()
  for(const c of city.ring){
    const ds=advance(c,c.next,dt)
    c.s=district.station(district.laneDistance(c.s,c.x)+ds,c.x)
    if(c.change){
      const u=clamp((c.s-c.change.start)/30,0,1)
      const from=width*c.lane
      const delta=width*c.change.to-from
      c.x=from+delta*u*u*(3-2*u)
      c.angle=Math.atan(delta*6*u*(1-u)/30)
      if(u===1){
        c.lane=c.change.to
        c.change=null
      }
    }
  }
}

function merge(d){
  const city=d.district
  if(city.request)city.request.signalling=false
  city.request=null
  // Cars that moved into the inside lane can return after the intersection.
  // A driver waiting for a new gap still occupies the original lane.
  for(const c of city.ring){
    if(!c.returning||c.change)continue
    const s=mod(c.s,quarter)
    if(s<half+18||s>district.straight-40)continue
    const open=city.ring.every(other=>{
      if(other.lane!==1&&other.change?.to!==1)return true
      const delta=mod(other.s-c.s+length*.5,length)-length*.5
      const closing=(other.v-c.v)*(delta<0?1:-1)
      return Math.abs(delta)>14+Math.max(0,closing)*3.5
    })
    if(open){
      c.change={start:c.s,to:1}
      c.returning=false
    }
  }
  if(city.joined||city.blind)return
  const ego=city.ego
  const along=mod(ego.s,quarter)
  const end=city.segment%2?district.straight:half
  if(along<end-half||along>end-42)return
  for(const c of city.ring){
    const delta=mod(c.s-ego.s,length)
    const s=mod(c.s,quarter)
    if(c.change||c.lane!==1||c.type==='Cargo'||s<end-half+12||s>end-42||delta>65||c.v<5)continue
    if(city.gap<delta+10+Math.max(0,c.v-(city.lead?.v??c.v))*2)continue
    if(delta<14+Math.max(0,d.v-c.v)*3){
      // A signalling car alongside gets space before it starts moving over.
      city.request=c
      c.signalling=true
      city.speed=Math.min(city.speed,Math.max(3,c.v-3))
      return
    }
    c.change={start:c.s,to:0}
    c.returning=true
    city.joined=c
    return
  }
}

function crossing(d){
  const city=d.district
  if(!city.blind||city.cleared)return
  const ahead=city.distance
  const m=city.segment%8
  const opening=city.lead?Math.max(0,city.lead.v-d.v):0
  if(ahead>39&&ahead<90&&city.gap+3*opening<30){
    // Leave space to see around the queue, including when the lead is
    // pulling away from a red light immediately before the crossing.
    city.speed=Math.min(city.speed,4.5,Math.sqrt(4*(ahead-39)))
  }
  if(ahead<82&&ahead>0&&city.signals[m].bulbs[0]===2){
    city.speed=Math.min(city.speed,7.45)
    d.state='遮挡区减速'
    if(ahead<42&&ahead>37&&!d.pedestrian&&city.gap>ahead-12){
      d.pedestrian={start:d.t,station:d.distance+ahead-14.6,x:11.2}
    }
  }
  const ped=d.pedestrian
  if(!ped&&ahead<=37)city.cleared=true
  if(!ped)return
  ped.x=11.2-(d.t-ped.start)*2.6
  const eye=d.distance+1.55
  const left=width-1.17
  ped.visible=eye>=ped.station-4||ped.x*(ped.station-4-eye)/(ped.station-eye)<left
  if(ped.visible&&ped.x> -2.4&&d.distance<ped.station){
    d.hazard=true
    d.state=d.v?'行人急刹':'停车让行'
    d.distanceToObject=ped.station-d.distance-2.5
  }
  if(ped.x< -2.4)city.cleared=true
}

export function observeDistrict(d,dt){
  const city=d.district
  const at=()=>crossings[city.segment%8].s+Math.floor(city.segment/8)*length
  if(d.distance>at()+16){
    city.segment++
    city.joined=null
    city.cleared=false
  }
  city.distance=at()-d.distance
  city.blind=city.segment%4===2
  signals(d,dt)
  avenuesStep(city,dt)
  ringStep(d,dt)
  merge(d)
  const along=mod(d.distance,quarter)
  d.state='沿主干道行驶'
  d.caution=false
  d.detected=null
  d.cutIn=null
  if(along>district.straight-4||along<2)d.state='路口左转'
  else if(city.stop<65){
    d.distanceToObject=city.stop
    d.state=d.v<.1?'等候绿灯':'红灯减速'
  }
  if(city.lead&&city.gap<Math.min(34,city.stop)){
    d.distanceToObject=city.gap
    if(city.lead.v<.15){
      const waiting=d.isGreen(city.segment%8)?'等待前车起步':'等候绿灯'
      d.state=d.v<.1?waiting:'排队减速'
    }else if(d.v<6)d.state='起步跟车'
    else if(d.state!=='路口左转')d.state='城市跟车'
  }
  if(city.request||city.lead?.change?.to===0&&city.gap<65){
    const car=city.request??city.lead
    d.state='礼让并线'
    d.distanceToObject=city.request?null:city.gap
    d.caution=true
    d.cutIn={heading:car.angle??0}
    d.detected=district.at(car.s,car.x)
    d.detected.h+=d.cutIn.heading
    if(!city.request)city.speed=Math.min(city.speed,car.v+Math.max(0,city.gap-14)*.13)
  }
  if(d.pedestrian){
    d.pedestrian.x=11.2-(d.t-d.pedestrian.start)*2.6
    if(d.pedestrian.x< -15)d.pedestrian=null
  }
  crossing(d)
  d.targetSpeed=city.speed
}

export function districtCars(d){
  const city=d.district
  const cars=[]
  const ego=d.pose
  function add(p,c){
    if(Math.abs(p.x-ego.x)>155||Math.abs(p.z-ego.z)>155)return
    cars.push({...p,y:0,type:c.type,paint:c.paint,id:c.id,braking:c.a<-.55||!c.v,
      indicator:d.t%.72<.38?(c.signalling?-1:c.change?Math.sign(c.change.to-c.lane):0):0})
  }
  for(const lane of city.lanes)for(const c of lane.cars)add(local(lane.origin,0,c.s),c)
  for(const c of city.ring){
    const p=district.at(c.s,c.x)
    p.h+=c.angle??0
    add(p,c)
  }
  return cars
}
