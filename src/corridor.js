import {clamp,local,mod} from './motion.js'

// Chainage is measured along -Z. Curved links have a longer arc length.
export const period=2040, width=3.82, avenue=64, entry=-24
export const junctions=[1310,1510,1710]
// Absolute stations within one period. Both the 3D deck and the in-car
// birds-eye display must keep the ramp alongside the through lanes.
export const ramps={mergeStart:20,mergeEnd:234,exitStart:735,exitEnd:990,taper:65,cityStart:1190,cityEnd:1836}
export const station=s=>mod(s+230,period)-230
export const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
export function road(s) {
  const k=station(s)
  const length=k<500?220:200
  const t=clamp(k<500?(ramps.mergeStart-k)/length:(k-ramps.exitEnd)/length,0,1)
  const slope=(k<500?-1:1)*avenue*6*t*(1-t)/length
  return {x:avenue*ease(t),z:-s,h:Math.atan(slope)}
}
export const corridor={at:(s,d=0)=>local(road(s),d)}

// Same vehicle slots are used for gap selection, braking and rendering.
// Positive offset is to the right. The outside lane contains slower heavy traffic.
export const streams=[
  [0,22,102,entry-6],[-width,26.5,102,entry+27],[-2*width,31,38,entry+35],
  [-12.6,-30,36,18],[-16.42,-26,41,41],[-20.24,-21,46,12]
]
export const commuterStreams=[
  [0,22,84,entry-6],[-width,26.5,82,-9],[-2*width,29,28,entry+35],
  [-12.6,-28,28,18],[-16.42,-25,26,41],[-20.24,-21,25,12]
]
export function neighbors(s,time,lane,flow=streams){
  const [,speed,pitch,start]=flow[lane]
  const back=Math.floor((s-start-speed*time)/pitch)
  const rear=start+speed*time+back*pitch-s
  return {rear,front:rear+pitch,speed}
}
export function openSlot({rear,front,speed},v,lead=0){
  // Require clearance now and during steering. Do not change lanes into a closing gap.
  return front>18+lead+Math.max(0,v-speed)*4 && -rear>16+Math.max(0,speed-v)*4
}

export function initTrip(d){
  d.track=corridor
  const city=d.scenario===4
  d.s=(city?1225:entry)-1.45
  d.v=city?12:15
  d.offset=d.intent=d.from=width
  d.trip=true
  d.phase='entry'
  d.lap=0
  d.queues=[]
}

function change(d,lane,phase){
  d.from=d.intent
  d.intent=lane
  d.phase=phase
  d.intentStart=d.t
}
function follow(d,gap,speed) {
  d.gap=clamp(gap,0,55)
  d.relative=gap<55?clamp(speed-d.v,-15,10):0
  d.distanceToObject=Math.max(0,gap)
}

function motorway(d,s){
  const outer=neighbors(d.distance,d.t,0,d.streams)
  const aligned=()=>Math.abs(d.intent-d.offset)<.28
  d.targetSpeed=27.78
  if(d.phase==='entry'){
    d.targetSpeed=s<0?16.5:19.5
    d.state=s<20?'匝道加速':'寻找汇入空隙'
    const clear=openSlot(outer,d.v)
    if(s>=26 && clear) change(d,0,'merge')
    else if(s>=26){
      d.distanceToObject=Math.max(0,Math.min(outer.front,-outer.rear)-6.11)
      if(s>98) d.targetSpeed=14
      if(s>145) d.stop=Math.max(0,211-s)
    }
  }
  if(d.phase==='merge'){
    d.state='汇入主路'
    d.targetSpeed=24
    if(aligned()&&d.t-d.intentStart>2) d.phase='cruise'
  }
  if(d.phase==='cruise'){
    const gap=outer.front-6.11
    d.state=gap<40?'主路跟车':'主路通行'
    if(s<385 && gap<36 && openSlot(neighbors(d.distance,d.t,1,d.streams),d.v,12)){
      change(d,-width,'pass')
    }else if(s>=780) change(d,width,'exit')
  }
  if(d.phase==='pass'){
    d.state=aligned()?'高架超车':'向左变道'
    const middle=neighbors(d.distance,d.t,1,d.streams)
    if(middle.front<36) follow(d,middle.front-5,middle.speed)
    if(aligned() && outer.rear< -24 && outer.front>(s>610?30:46) && openSlot(outer,d.v)) change(d,0,'return')
  }
  if(d.phase==='return'){
    d.state='驶回右道'
    if(aligned()) d.phase='cruise'
  }
  if(d.phase==='exit'){
    d.state=aligned()?'驶出高架':'进入减速车道'
    d.targetSpeed=clamp(16.5+(955-s)*.085,16.5,24)
    if(s>1060) d.targetSpeed=14
    if(s>1150) d.targetSpeed=12
  }
  if(Math.abs(d.offset)<2.35 || d.intent===0){
    follow(d,outer.front-6.11,outer.speed)
  }
}

export function runout(elapsed,top=10){
  const dt=Math.max(0,elapsed),rise=top/2
  return dt<rise?dt*dt:top*(dt-rise/2)
}

// Demand is sampled as we leave the elevated road, before the junction is
// visible. Keep that choice for cross traffic, the lights and the driver.
const demandWindow=9+2+3.2
export const crossPhase=(d,i)=>i!==1||d.link?.crossing==='cross'

function downtown(d,s,dt){
  if(d.link&&!d.link.crossing){
    const phase=Math.floor(d.t/demandWindow)%3
    d.link.crossing=d.lap?['pedestrian','clear','cross'][phase]:'pedestrian'
  }
  d.targetSpeed=12
  d.state='沿主干道行驶'
  d.phase='entry'
  d.queues=[]
  for(const [i,center] of junctions.entries()){
    const ahead=center-s
    if(ahead<110&&!d.crossings.has(i)) d.crossings.set(i,{start:d.t})
    const elapsed=d.t-(d.crossings.get(i)?.start??d.t)
    const since=d.t-(d.released.get(i)??d.t)
    if(crossPhase(d,i)){
      const queued=i===2
      const stop=center-15-2.4985-1.15-(queued?7.6:0)
      if(!d.released.has(i) && ahead>0 && ahead<110){
        d.stop=clamp(stop-s,0,50)
        d.distanceToObject=stop-s+(queued?2.8:1.15)
        d.state=d.v===0?'等候绿灯':queued?'排队减速':'红灯减速'
        if(!d.v && d.stop<.65) d.stopped+=dt
        if(d.stopped>2.6 && elapsed>10.5){
          d.released.set(i,d.t)
          d.stopped=0
        }
      }
      if(queued){
        const front=d.link?.front
        const lead=front?front.s-d.link.base:center-19+runout(since,15)
        d.queues.push({s:lead,x:width,type:'Sedan',n:5})
        if(since>0 && lead-s<46 && lead>s){
          follow(d,lead-s-4.93,front?.v??Math.min(15,since*2))
          d.state=d.v<5?'起步跟车':'城市跟车'
        }
      }
      if(i===0){
        // A slower car cuts in from the curb lane, then moves back before the next light.
        const nextRelease=d.t-(d.released.get(1)??d.t)
        const carS=Math.min(center+18+runout(since,9.5),junctions[1]-29+runout(nextRelease-1.75,11),junctions[2]-54+runout(d.t-(d.released.get(2)??d.t)-3.9,11))
        const u=ease((carS-center-36)/29)-ease((carS-center-91)/28)
        d.cutIn={s:carS,x:width*(2-u),heading:Math.atan(-width*(ease((carS-center-35)/29)-ease((carS-center-90)/28)-u))}
        if(u>.12 && carS>s){
          follow(d,carS-s-4.93,9.5)
          d.state=u>.95?'城市跟车':'礼让并线'
        }
      }
    }else if(d.link?.crossing==='clear'){
      if(ahead<80&&!d.released.has(i))d.released.set(i,d.t)
    }else{
      if(ahead<=39 && ahead>0 && d.lastPedestrian!==d.lap){
        d.lastPedestrian=d.lap
        d.pedestrian={start:d.t,station:center-12+d.lap*period}
      }
      const ped=d.pedestrian
      if(ped){
        ped.x=12.5-(d.t-ped.start)*2.5
        const eye=s+1.55
        const ratio=(center-15.99-eye)/(center-12-eye)
        ped.visible=eye>=center-15.99||(ped.x-width)*ratio<width-1.17
        if(ped.x<width-2.4&&!d.released.has(i)) d.released.set(i,d.t)
        if(ped.x< -13) d.pedestrian=null
        if(ped.visible&&ped.x>width-2.4&&ahead>12){
          d.hazard=true
          d.state=d.v?'行人急刹':'停车让行'
          d.distanceToObject=ahead-12-2.4985
        }
      }
      if(ahead>0 && ahead<80 && !d.released.has(i)){
        d.targetSpeed=7.5
        if(!d.hazard) d.state='遮挡区减速'
      }
    }
  }
}

// Keep the departure platoon in world coordinates across the road's lap
// boundary. A car taking the exit vacates its slot in the through stream.
function linkTraffic(d,dt){
  const [,speed,pitch,start]=d.streams[0]
  const base=d.lap*period
  const slot=j=>start+speed*d.t+j*pitch
  if(d.phase==='exit'&&!d.link){
    const id=Math.floor((d.distance-27-slot(0))/pitch)
    d.link={base,tail:[id,id-1].map(j=>{
      const first=Math.abs(j)===1
      const type=j===d.merged?'Sedan':first?'Cross':j%3===0?'Cargo':'Sedan'
      const n=j===d.merged?5:first?(j===1?3:1):j
      return {j,s:slot(j),v:speed,a:0,length:type==='Cargo'?7.22:4.84,type,n}
    })}
  }
  const link=d.link
  if(!link)return
  if(!link.front&&d.crossings.has(2)){
    // Pick an unoccupied main-road slot while it is still beyond the
    // render horizon, before the queue at the last light starts moving.
    const origin=base+junctions[2]-19
    const arrival=d.t+12.5
    const j=Math.round((origin-152-speed*arrival-start)/pitch)
    d.merged=j
    link.front={j,s:origin,origin,v:0,length:4.84,type:'Sedan',n:5}
  }
  const front=link.front
  if(front&&d.released.has(2))front.release=d.released.get(2)
  if(front?.release!=null){
    const age=d.t-front.release
    // Match position and velocity exactly at the end of a constant-
    // acceleration launch. Continue along the entry curve into this slot.
    const rise=2*(front.origin-slot(front.j)+age*speed)/speed
    const u=Math.min(age,rise)
    front.s=front.origin+speed*(u*u/(2*rise)+age-u)
    front.v=speed*u/rise
  }
  let lead={s:d.distance,v:d.v,length:4.997}
  for(const car of link.tail){
    const gap=lead.s-car.s-(lead.length+car.length)*.5
    const reserve=5.5*1.05
    const limit=Math.sqrt(reserve**2+lead.v**2+11*Math.max(0,gap-3.3))-reserve
    const station=car.s-link.base
    const goal=Math.min(limit,clamp(12+(1110-station)*.056,12,speed))
    car.a+=clamp(clamp(2.8*(goal-car.v),-6.4,2.2)-car.a,-12*dt,8*dt)
    const v=goal<.12&&car.v<.15?0:Math.max(0,car.v+car.a*dt)
    car.s+=(v+car.v)*.5*dt*Math.cos(road(car.s).h)
    car.v=v
    lead=car
  }
  // The two slower following vehicles leave the simulated region upstream.
  if(d.distance-link.base>period+230&&d.distance-link.tail[0].s>200)d.link=null
}

export function observeTrip(d,dt){
  const s=station(d.distance)
  const lap=Math.round((d.distance-s)/period)
  if(d.lap!==lap) {
    d.lap=lap
    d.phase='entry'
  }
  if(s>0 && s<20) {
    d.released.clear()
    d.crossings.clear()
    d.queues=[]
    d.cutIn=null
  }
  d.urban=s>1180
  if(d.urban) downtown(d,s,dt)
  else motorway(d,s)
  if(d.streams)linkTraffic(d,dt)
}
