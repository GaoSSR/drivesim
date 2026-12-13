import {avenue,period,junctions,streams,width,runout,ease,corridor,crossPhase} from './corridor.js'
import {mod} from './motion.js'
import {incidentActors} from './incident.js'

export const serviceRoads=[[-31,-1],[12,1]]
export const underpasses=[182,425,695,1014,2015]
const colors=[0x42648e,0xe2e6eb,0x949aa6,0x262933,0x9b3c2b,0xd3d6da,0x415568,0xebe6dd]
export function corridorTraffic(d){
  const cars=[]
  const {t,distance}=d
  function add(x,s,type,n,h=0,y=0,braking,indicator=0){
    if(Math.abs(s-distance)<190)
      cars.push({x,z:-s,h,y,type,paint:type==='Cargo'?0xe5e6e9:colors[mod(n,8)],braking,indicator})
  }
  const {tail,front,base}=d.link??{}
  const joining=front&&front.s<base+period+158
  for(const [i,[x,v,step,initial]] of (d.streams??streams).entries()){
    if(d.incident!=null&&i<(d.incident===4?3:2))continue
    const center=Math.round((distance-v*t-initial)/step)
    const radius=Math.ceil(190/step)
    for(let j=center-radius;j<=center+radius;j++){
      if(i===0&&tail&&(tail.some(c=>c.j===j)||joining&&front.j===j))continue
      const s=initial+step*j+v*t
      if(i===0&&j===d.merged){
        add(x,s,'Sedan',5)
        continue
      }
      if(d.streams&&i===0&&(j===1||j===-1)){
        // Two cars take the same on-ramp. They join their own slots on the
        // through road before the SU7 reaches them on the passing lane.
        const ahead=j===1
        const k=s+(ahead?-60:56)*(1-ease(t/12.5))
        const merge=z=>width*(1-ease((z-(ahead?42:112))/77))
        const p=k<20?corridor.at(k,merge(k)):{x:merge(k),z:-k,h:0}
        add(p.x,-p.z,'Cross',ahead?3:1,
          p.h+Math.atan(merge(k+.5)-merge(k-.5)))
        continue
      }
      const truck=(i===0 || i===5) && j%3===0
      const drift=i===2||i>=3?Math.sin(2.4*j+i)*5:0
      const merging=!d.streams&&i===0&&j===1
      const shift=z=>merging?width*(1-ease((z-63)/72)):0
      add(x+shift(s),s+drift,truck?'Cargo':(i+j)%3===0?'Cross':'Sedan',j+3*i,
        v<0?Math.PI:Math.atan(shift(s+.5)-shift(s-.5)))
    }
  }
  if(tail){
    const ramp=(c,x,angle,blink)=>{
      const p=corridor.at(c.s,x)
      add(p.x,-p.z,c.type,c.n,p.h+angle,0,c.v<.1||c.a<-.5,t%.72<.38?blink:0)
    }
    if(joining){
      const shift=s=>width*(1-ease((s-base-period-53)/89))
      const x=shift(front.s)
      ramp(front,x,Math.atan(shift(front.s+.5)-shift(front.s-.5)),x>0&&x<width?-1:0)
    }
    for(const c of tail){
      const shift=s=>width*ease((s-base-762)/77)
      const x=shift(c.s)
      ramp(c,x,Math.atan(shift(c.s+.5)-shift(c.s-.5)),x>0&&x<width?1:0)
    }
  }
  if(d.incident!=null) cars.push(...incidentActors(d).actors,...d.followers)
  for(const [x,dir] of serviceRoads)for(const lane of [-1,1]){
    const advance=t*dir*(lane===1?11:14)+lane*19
    const spacing=d.streams?25:46
    const radius=Math.ceil(190/spacing)
    const nearest=Math.round((distance-advance)/spacing)
    for(let n=nearest-radius;n<=nearest+radius;n++){
      add(x+dir*lane*1.86,advance+n*spacing,n%7?'Sedan':'Cross',n+lane,dir===1?0:Math.PI,-13.982)
    }
  }
  for(const center of underpasses){
    const mid=center+period*Math.round((distance-center)/period)
    if(Math.abs(mid-distance)>186) continue
    const count=d.streams?15:9
    for(const dir of [-1,1]) for(let j=0;j<2;j++) for(let k=0;k<count;k++){
      const x=mod(k*378/count+dir*(t*(16-2*j)+30)+j*15,378)-189
      add(x,mid-dir*(2.25+j*3.75),k===2?'Cargo':k%3?'Sedan':'Cross',k+j,dir*Math.PI/2,-7)
    }
  }

  // Side streets feed the avenue in both directions on the cross phase.
  for(const [i,center] of junctions.entries()){
    const mid=center+period*Math.round((distance-center)/period)
    if(Math.abs(mid-distance)>200)continue
    const age=t-(d.crossings.get(i)?.start??t)
    for(const dir of [-1,1]){
      for(let lane=0;lane<2;lane++){
        for(let k=0;k<3;k++){
          const open=crossPhase(d,i)&&k<2
          const progress=open?runout(age-.42*k-lane*.38,12):0
          const x=avenue-1.91+dir*(-19-8*k+progress)
          if(x>17&&x<204)
            add(x,mid-dir*(2.1+lane*3.65),k===2&&lane===0?'Cargo':k?'Cross':'Sedan',
              i+lane*3+k+dir,dir*Math.PI/2,0,progress===0)
        }
      }
    }
  }
  // Transfer through-traffic into the next queue instead of deleting cars beside the SU7.
  const elapsed=i=>t-(d.released.get(i)??t)
  const origin=Math.round((distance-1510)/period)*period
  if(Math.abs(distance-origin-1510)>528)return cars
  for(let lane=0;lane<3;lane++){
    let previous=1204
    for(let i=0;i<3;i++)for(let k=0;k<3;k++){
      const start=junctions[i]+19+9*k+lane*.5
      previous=Math.max(previous+8,start-runout(elapsed(i)-lane*.4-k*.9,11))
      add(avenue-width*(lane+1),origin+previous,k===1?'Cross':'Sedan',lane*3+k+i,Math.PI,0,previous===start||previous>1780)
    }
  }
  for(const lane of [0,2]){
    let previous=1836
    for(let i=2;i>=0;i--){
      const truck=i===1&&lane===2
      if(i===0&&lane===2&&d.cutIn){
        previous=d.cutIn.s
        add(avenue+d.cutIn.x,origin+previous,'Cross',4,d.cutIn.heading)
      }
      for(let j=0;j<(truck?1:3);j++){
        const start=junctions[i]-(truck?19.6:18.8)-j*8
        previous=Math.min(previous-8,start+runout(elapsed(i)-.48*lane-j*.9,12))
        add(avenue+lane*width,origin+previous,truck?'Cargo':j?'Sedan':'Cross',j+i+lane,0,0,previous===start||previous>=1800)
      }
    }
  }
  if(!front)for(const car of d.queues){
    add(avenue+car.x,car.s+origin,car.type,car.n,car.heading,0,!d.released.has(2))
  }
  return cars
}
