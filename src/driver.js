import weights from './policy.json' with {type:'json'}
import { city, express, clamp, mod, local, signalOn } from './motion.js'
import {initTrip,observeTrip} from './corridor.js'
import {incidents,startIncident,respond,incidentActors,launchPath} from './incident.js'
import {advanceFollowers} from './incident-traffic.js'
import {observeDistrict} from './district.js'

import {highwayCase,initFreeway,tickFreeway,profile,changeTime} from './freeway.js'

const rearOffset=1.45
export const wheelbase=3
const halfLength=4.997/2
export const stepTime=1/90
const right=3.82
const left=0
const stopLine=city.straight-5.55
const crossing=city.straight-2.6
export const scenarios=['高架绕行与超车','红灯刹停与左转','鬼探头避让','高架合流与城区通行','城市干道与连续路口',...incidents,'高速公路']

export function policy(inputs) {
  let vector=inputs
  for(const layer of weights){
    const result=[]
    for(let j=0;j<layer.bias.length;j++) {
      let sum=layer.bias[j]
      const row=layer.weights[j]
      for(let k=0;k<row.length;k++) sum+=row[k]*vector[k]
      result.push(layer===weights.at(-1)?sum:Math.max(0,sum))
    }
    vector=result
  }
  return {acceleration:vector[0]*6,steer:vector[1]*.48}
}

export class Driver {
  constructor(scenario=0,variant=0) {
    this.variant=variant
    this.scenario=scenario
    this.urban=scenario!==0
    this.track=this.urban?city:express
    this.t=0
    this.s=(this.urban?27+(scenario===2?city.quarter:0):51)-rearOffset
    this.v=this.urban?7.5:15.5
    this.offset=this.intent=this.urban?left:right
    this.intentStart=-10
    this.error=0
    this.steer=0
    this.acceleration=0
    this.odometer=0
    this.stopped=0
    this.open=-1
    this.pedestrian=null
    this.state='自动驾驶'
    this.distanceToObject=null
    this.crossings=new Map()
    this.released=new Map()
    this.lastPedestrian=-1
    this.followTime=0
    if(scenario===highwayCase){
      initFreeway(this)
      return
    }
    if(scenario>=3) initTrip(this)
    if(scenario>=5) startIncident(this)
    this.observe()
  }

  get distance(){return this.s+rearOffset}
  get complete(){
    if(this.continuous||this.flow)return false
    if(this.scenario===9)return this.phase==='recover'&&this.t>10
    if(this.incident!=null)return this.phase==='recover'&&this.t-this.intentStart>5.6
    if(this.trip)return this.distance>1784
    if(this.urban)return this.distance>(this.scenario===2?2:1)*city.quarter+24
    return this.t>25&&this.intent===right&&Math.abs(this.offset-right)<.2
  }
  get pose(){
    const p=this.track.at(this.s,this.offset)
    p.h+=this.error
    return local(p,0,rearOffset)
  }
  isGreen(index) {
    if(this.district)return this.signal(index,0)===2
    return index%2===1||index===mod(this.open,4)
  }

  signal(index,side) {
    if(this.district)return this.district.signals[index].bulbs[side]
    if(side===0) return this.isGreen(index)?2:0
    if(side!==1||index%2) return 0
    const phase=this.crossings.get(index)
    if(!phase) return 0
    const elapsed=this.t-phase.start
    return elapsed<3.1?2:elapsed<5?1:0
  }

  highwayTraffic() {
    // Different speeds on the passing lane and the truck lane.
    return Array.from({length:6},(_,i)=>{
      const slow=i<4
      const speed=slow?10:20
      const offset=slow?right:left
      const origin=slow?82+i*express.quarter:48+(i-4)*2*express.quarter
      const length=express.laneDistance(express.length,offset)
      const travel=express.laneDistance(origin,offset)+speed*this.t
      const ego=express.laneDistance(this.distance,offset)
      const delta=mod(travel-ego+length/2,length)-length/2
      return {s:express.station(travel,offset),delta,offset,speed,truck:slow&&i%2===0}
    })
  }

  get indicator(){
    if(this.district)return mod(this.distance,this.track.quarter)>this.track.straight-38?-1:0
    if(this.flow)return this.move&&this.move.abort==null?Math.sign(this.move.to-this.move.from):0
    if(this.phase==='brake'&&this.v===0)return -1
    if(this.trip) return Math.abs(this.offset-this.intent)>.32?Math.sign(this.intent-this.offset):0
    if(this.urban) return mod(this.distance,city.quarter)>22?-1:0
    if(Math.abs(this.offset-this.intent)>.32) return this.intent===right?1:-1
    return 0
  }

  // Dashboard and exterior lights share the signal's actual start time.
  get indicatorLamp(){
    if(this.collision)return signalOn(this.t,this.collision.t)?2:0
    if(this.event?.stage==='blocked'&&this.caution&&!this.move)
      return signalOn(this.t,this.event.hit??this.event.start)?2:0
    return signalOn(this.t,this.move?.signalAt)?this.indicator:0
  }

  observe() {
    this.gap=55
    this.relative=0
    this.stop=50
    this.hazard=false
    this.distanceToObject=null
    if(this.district) observeDistrict(this,stepTime)
    else if(this.incident!=null) respond(this,stepTime)
    else if(this.trip) observeTrip(this,stepTime)
    else if(this.urban) this.observeStreet()
    else this.observeHighway()
  }

  observeStreet() {
    const segment=Math.floor(this.distance/city.quarter)
    const station=this.distance-segment*city.quarter
    const index=mod(segment,4)
    const red=!this.isGreen(index)
    // Replenish the queue once the camera is on the opposite side of the block.
    this.released.delete((index+2)%4)
    if(red&&station>=25&&this.crossings.get(index)?.segment!==segment) {
      this.crossings.set(index,{start:this.t,segment})
    }
    this.state='自动驾驶'
    if(red){
      this.stop=clamp(stopLine-halfLength-1.15-station,0,50)
      this.distanceToObject=Math.max(0,stopLine-halfLength-station)
      this.state=this.v===0?'等候绿灯':'红灯减速'
      if(this.v===0 && this.stop<.65) this.stopped+=stepTime
      if(this.stopped>2.6 && this.t-this.crossings.get(index).start>6) {
        this.open=segment
        this.released.set(index,this.t)
        this.stopped=0
      }
    } else if(station>city.straight-4) this.state='路口左转'
    if(segment%2===1 && station>=27 && this.lastPedestrian!==segment) {
      this.lastPedestrian=segment
      this.pedestrian={segment,start:this.t,x:10.35}
    }
    const ped=this.pedestrian
    if(!ped) return
    ped.x=10.35-(this.t-ped.start)*2.34
    if(ped.x< -2.4 && !this.released.has(mod(ped.segment,4))) {
      this.released.set(mod(ped.segment,4),this.t)
    }
    if(ped.x< -14) { this.pedestrian=null; return }
    if(ped.segment!==segment) return
    // Test sight from the front of the sedan past the delivery truck's left front corner.
    const eye=station+1.55
    const atTruck=ped.x*(55.76-eye)/(crossing-eye)
    ped.visible=eye>=55.76||atTruck<3.45-1.17
    this.hazard=ped.visible&&ped.x> -2.4&&station<crossing
    if(this.hazard){
      this.distanceToObject=crossing-halfLength-station
      this.state=this.v>0?'行人急刹':'停车让行'
    }
  }

  observeHighway(){
    const traffic=this.highwayTraffic()
    const next=traffic.filter(c=>c.offset===right&&c.delta>0).sort((a,b)=>a.delta-b.delta)[0]
    const gap=next.delta-halfLength-(next.truck?3.61:2.42)
    // Reserve the passing lane through the return, including the rear car's closing speed.
    const clear=traffic.filter(c=>c.offset===left).every(c=>
      c.delta>28||-c.delta>20+18*Math.max(0,c.speed-next.speed))
    if(this.intent===right && gap<21 && Math.abs(this.offset-right)<.33) {
      this.followTime+=stepTime
      if(this.followTime>1.6 && clear) {
        this.intentStart=this.t
        this.intent=left
        this.followTime=0
      }
    }
    if(this.intent===left&&Math.abs(this.offset)<.32 &&
       traffic.filter(c=>c.offset===right).every(c=>c.delta< -20||c.delta>46)) {
      this.intentStart=this.t
      this.intent=right
    }
    if(this.intent===right || this.offset>1.32){
      this.gap=clamp(gap,0,55)
      this.relative=gap<55?clamp(next.speed-this.v,-9,7):0
    }
    const merging=Math.abs(this.offset-this.intent)>.32
    this.state=merging?(this.intent===left?'向左变道':'驶回右道'):
      this.intent===left?'超车中':gap<34?'自动跟车':'沿规划路线行驶'
    if(this.state==='自动跟车') this.distanceToObject=gap
  }

  tick(){
    if(this.flow)return tickFreeway(this,stepTime)
    this.observe()
    if(this.followers)advanceFollowers(this,incidentActors(this),stepTime)
    const {track,s,offset,v}=this
    // Learn front wheel angle and acceleration. Road curvature is an input, not a pose command.
    const heading=track.at(s).h
    const metric=this.trip?1/Math.cos(heading):1
    const curvature=(track.at(s+1.4).h-track.at(s-1.4).h)/(2.8*metric)
    // Bound the rate of lateral demand so an intent change never steps the wheel angle.
    const u=clamp((this.t-this.intentStart)/2.6,0,1)
    const demand=this.intent+((this.from??(right-this.intent))-this.intent)*(1-u*u*(3-2*u))
    const action=policy([v/20,(this.targetSpeed??(this.urban?7.5:16.5))/20,this.gap/55,this.relative/10,
      this.hazard?0:this.stop/50,Number(this.hazard),(offset-demand)/4,this.error/.4,curvature/.08])
    let a=clamp(action.acceleration,-4,2.35)
    if(this.district){
      const desired=clamp((this.targetSpeed-v)*3.5,-5,2.35)
      a=this.acceleration+clamp(desired-this.acceleration,-14*stepTime,10*stepTime)
    }
    if(this.hazard) a=clamp(action.acceleration,-8,-7.4)
    else if(this.stop<18) {
      const braking=-v*v/(2*Math.max(this.stop,.01))
      if(braking< -2.15||this.stop<1) a=clamp(braking,-3.8,-.4)
    }
    if(this.gap<5) a=-6
    // Actuator limits and a rear-axle kinematic bicycle in lane coordinates.
    const limit=Math.min(.38,Math.atan(4.8*wheelbase/Math.max(1,v*v)))
    let steer=action.steer
    if(this.detour?.startS!=null){
      const ref=launchPath(this.detour,s)
      steer=Math.atan(wheelbase*(ref.curvature+.11*(ref.x-offset)+.65*(ref.heading-this.error)))
      if(!this.hazard&&this.gap>=5&&this.stop>=18){
        a=Math.min(3.8,this.targetSpeed-v,this.acceleration+stepTime*12)
      }
    }else if(this.detour||(this.trip&&!this.urban&&v>15&&Math.abs(this.intent-this.from)>3&&
       this.t-this.intentStart<4&&['merge','pass','cruise','return','exit','retry','recover'].includes(this.phase))){
      const ref=profile(this.detour??{from:this.from,to:this.intent,start:this.intentStart+.55,duration:changeTime},this.t)
      const lateral=ref.a+6*(ref.x-offset)+4.8*(ref.v-v*Math.sin(this.error))
      steer=Math.atan(wheelbase*(curvature+lateral/Math.max(1,v*v)))
    }
    this.steer+=clamp(clamp(steer,-limit,limit)-this.steer,-.85*stepTime,.85*stepTime)
    let speed=clamp(v+a*stepTime,0,this.district?13:this.trip?28:this.urban?7.65:16.8)
    if(this.district&&speed<.05&&this.targetSpeed<.05)speed=0
    this.acceleration=(speed-v)/stepTime
    const travel=(v+speed)*stepTime*.5
    const localCurvature=(track.at(s+.01).h-track.at(s-.01).h)/.02
    this.s+=travel*Math.cos(this.error)/(metric-offset*localCurvature)
    this.offset+=travel*Math.sin(this.error)
    this.error+=travel*Math.tan(this.steer)/wheelbase-(track.at(this.s).h-heading)
    this.v=speed
    this.odometer+=travel
    this.t+=stepTime
  }
}
