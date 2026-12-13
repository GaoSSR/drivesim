import {width,ease} from './corridor.js'
import {startFollowers} from './incident-traffic.js'

// Simplified contact dynamics for the two traffic vehicles. The ego car never
// receives an animation path. All decisions operate on the current occupied area.
export const incidents=['前车追尾 · 紧急绕行','货物掉落 · 车道受阻','施工封道 · 借道通过','浓雾多车事故','强行加塞 · 侧后方来车','变道中止 · 后车提速']
const impactAt=4
const fence=438
export function startIncident(d){
  d.incident=d.scenario-5
  d.urban=false
  d.s=270-1.45
  d.offset=d.from=d.intent=0
  d.v=d.incident===3?18:d.incident>=4?22:24
  if(d.incident===4)d.offset=d.intent=d.from=-width
  d.phase='approach'
  startFollowers(d)
}

export function incidentActors(d){
  const actors=[]
  const age=d.t-impactAt-(d.incident===0?.17*d.variant:0)
  const add=(x,s,type,paint,h=0,damage=0)=>actors.push({x,z:-s,h,type,paint,y:0,damage})
  if(d.incident===4){
    // The red sedan dives in from the nearside. An SUV closes in on the far side.
    const u=(d.t-1.8-.13*d.variant)/1.85
    add(-width*ease(u),300+17.5*d.t,'Sedan',0xba3821,-Math.atan(width*(ease(u+.01)-ease(u))/.32375))
    add(-2*width,224+33*d.t,'Cross',0x25528b)
    add(0,232+21*d.t,'Cargo',0xffffff)
    add(-2*width,306+29*d.t,'Sedan',0xeceae5)
    return {actors}
  }
  if(d.incident===5){
    const t=Math.max(0,d.t-2.78-.14*d.variant)
    const v=Math.min(3,t)
    const speed=22+4.5*v
    add(0,318+17*d.t,'Cargo',0xffffff)
    add(-width,231+d.variant+22*d.t+2.25*v*v+13.5*(t-v),'Sedan',0xbf311e)
    add(-width,312+32*d.t,'Cross',0xc2c7cb)
    return {actors,speed}
  }
  // A platoon overtakes the SU7. It must clear the proposed path before departure.
  for(let i=0;i<(d.incident===2?2:6);i++){
    const s=321+25*d.t-i*39
    if(Math.abs(s-d.distance)<172) add(-width,s,i===3?'Cargo':'Sedan',[0xcfd5df,0x365186,0x812c23,0xdee6ec,0x182531,0xaaa8a3][i])
  }
  if(d.incident===0||d.incident===3){
    const hit=d.incident===3?1:Math.max(0,age)
    const displacement=7*(1-(1-Math.min(1,hit/1.4))**2)
    const skid=ease(hit/.92)
    const front=fence+displacement
    const rear=front-4.8+Math.min(0,age)*(d.incident===3?0:24)-skid*.25
    add(.74*skid,front,'Sedan',0x314e75,.37*skid,.06*skid)
    add(-.38*skid,rear,'Cross',0x992f26,-.19*skid,.1*skid)
    if(d.incident===3) add(.15,front+6.9,'Cargo',0xf7f7ef,.04)
    return {actors,blocked:age>=0||d.incident===3,start:rear-2.4,end:front+10,hit}
  }
  if(d.incident===1){
    const truck=338+23*d.t
    if(truck-d.distance<180) add(0,truck,'Cargo',0xe5e6e9)
    const t=Math.max(0,age)
    const box=426+15*(1-(1-Math.min(1,t/1.7))**2)
    return {actors,blocked:age>=0,start:box-.7,end:box+2,hit:t}
  }
  add(.2,460,'Cargo',0xf0b341)
  return {actors,blocked:true,start:411,end:476,hit:0}
}

function laneChange(d,x,phase){
  d.from=d.offset
  d.intent=x
  d.intentStart=d.t
  d.phase=phase
  if(d.incident<4){
    // Pick the independent variable once. A stopped car follows a spatial
    // path, while a rolling car can track a timed lane change.
    d.detour={from:d.from,to:x,start:d.t+.35,duration:2.65,
      startS:d.v===0?d.s:null}
  }
}

export {launchPath} from './motion.js'

function handleConflict(d,event){
  const [lead,closing]=event.actors
  const cut=d.incident===4
  const gap=-lead.z-d.distance-(cut?4.93:6.11)
  const rear=d.distance+closing.z
  const speed=cut?33:event.speed
  d.closingSpeed=speed
  const blocked=rear> -15&&rear<18+Math.max(0,speed-d.v)*3.8
  d.targetSpeed=24
  d.state='观察周边车流'
  d.caution=false
  d.detected=null
  if(cut){
    if(lead.x>-.22)return
    d.caution=blocked||gap<12
    d.detected=blocked?closing:lead
    d.state=blocked&&rear>0?'侧后有车 · 直线减速':gap<14?'加塞避让':'恢复安全车距'
    if(!blocked&&gap>14)d.phase='recover'
  }else{
    if(d.phase==='approach'&&gap<35&&!blocked)laneChange(d,-width,'depart')
    if(d.phase==='depart'&&blocked&&d.offset> -1.6)laneChange(d,0,'abort')
    if(d.phase==='abort'){
      d.caution=true
      d.detected=closing
      d.state=Math.abs(d.offset)>.18?'撤销变道 · 回正':'让行左后快车'
      if(!blocked&&rear< -18)laneChange(d,-width,'retry')
    }
    if(d.phase==='depart')d.state='准备超车'
    if(d.phase==='retry'){
      d.state='重新确认 · 左侧超车'
      if(gap< -28)laneChange(d,0,'recover')
    }
    if(d.phase==='recover')d.state='返回行驶车道'
    if(d.offset< -2.4 || gap<0)return
  }
  d.distanceToObject=d.phase==='abort'?Math.hypot(
    Math.max(0,Math.abs(rear)-4.9),Math.max(0,Math.abs(d.offset+width)-2.10)):gap
  d.gap=Math.max(0,Math.min(55,gap))
  d.relative=(cut?17.5:17)-d.v
  if(cut&&gap<12&&d.relative< -2)d.hazard=true
}

export function freeToPass(d,vehicles){
  // Test the whole departure interval, including a faster car closing from behind.
  return vehicles.concat(d.followers??[]).filter(c=>c.x===-width).every(c=>{
    const relative=-c.z-d.distance
    return relative>12 || relative< -(18+Math.max(0,(c.v??25)-d.v)*4)
  })
}
export function respond(d,dt){
  const event=incidentActors(d)
  if(d.incident>=4)return handleConflict(d,event)
  const range=event.start-d.distance-2.4985
  const fog=d.incident===3, works=d.incident===2
  const seen=event.blocked && range<(fog?53:135)
  const canPass=freeToPass(d,event.actors)
  d.targetSpeed=fog?14:24
  d.state=fog?'低能见度减速':d.incident===1?'跟随货车':'保持车距'
  if(d.phase==='approach'&&seen) d.phase=works?'slow':'brake'
  if(d.phase==='brake'||d.phase==='slow'){
    d.distanceToObject=Math.max(0,range)
    d.hazard=!works
    if(works){
      d.targetSpeed=12
      d.stop=Math.max(0,Math.min(50,range-32))
    }
    d.state=works?'施工区减速':d.incident===1?'落物急刹':'事故急刹'
    if(d.v===0){
      d.stopped+=dt
      d.state=canPass?'停车确认':'等待左侧车流'
    }
    if(canPass && (d.stopped>1.45 || (works && d.v<14 && range>48))){
      d.hazard=false
      d.stop=50
      laneChange(d,-width,'avoid')
    }
  }
  if(d.phase==='avoid'){
    d.state=d.offset> -3.35?'向左避障':'通过受阻路段'
    d.targetSpeed=works||fog?14:19.5
    if(d.distance>event.end+12){
      laneChange(d,0,'recover')
    }
  }
  if(d.phase==='recover'){
    d.targetSpeed=fog?14:24
    d.state=d.offset<-.32?'驶回右道':'恢复行驶'
  }
}
