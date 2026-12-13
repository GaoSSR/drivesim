import {width} from './corridor.js'
import {clamp} from './motion.js'
import {profile,speedLimit} from './freeway.js'

// Positions are vehicle centres on the straight part of the elevated roadway.
// Keep these actors alive while out of view, including when the ego is stopped.
function vehicle(s,x,v,type,paint){
  return {s,x,v,type,paint,goal:v,h:0,y:0,a:0,braking:false,
    get z(){return -this.s},length:type==='Cargo'?7.22:4.84}
}

export function startFollowers(d){
  const x=d.offset
  d.followers=[
    vehicle(d.distance-37,x,d.v,'Cross',0xf0f0ed),
    vehicle(d.distance-80,x,d.v,'Sedan',0x993227),
    vehicle(d.distance-127,x,d.v,'Cargo',0xbfc8d1)
  ]
  if(d.incident<4){
    // A break after the initial platoon allows the ego to join. The next
    // vehicles must respond to the slower car entering their lane.
    const start=d.incident===2?95:-110
    for(let i=0;i<3;i++)d.followers.push(vehicle(start-i*49,-width,25,i===1?'Cross':'Sedan',
      [0x365789,0xddddde,0x554e4c][i]))
  }
}

export function rearCar(d){
  if(d.event){
    const e=d.event
    const alongside=d.check?.back
    const fast=alongside&&alongside.v>speedLimit&&alongside.v>d.v&&d.check.rear>0
    const blocked=e.stage==='blocked'&&d.caution
    const following=blocked||e.stage==='approach'&&e.kind==='cargo'
    const passing=(e.stage==='pass'||e.stage==='clear')&&e.rearRisk
    // Keep the original follower in frame as we leave the lane, instead
    // of silently swapping it for the next car in our new lane.
    const back=following?d.behind:passing?e.rearRisk.car:fast?alongside:null
    if(!back||back.block)return
    const gap=d.distance-back.s-(4.997+back.length)/2
    if(gap<0||gap>115)return
    const car={...d.track.at(back.s,back.offset),v:back.v,braking:back.a<-.6,
      change:back.move&&Math.sign(back.move.to-back.move.from)}
    const side=following||passing?0:Math.sign(d.check.target-d.lane)
    return {car,gap,side,original:passing&&back.lane!==d.lane,
      pressure:blocked&&e.rearRisk?.margin<5&&back.v>d.v}
  }
  const car=d.followers?.[0]
  if(!car||car.s>d.distance||d.phase==='recover')return
  if(d.incident>=4&&Math.abs(d.offset-car.x)>2.3)return
  return {car,gap:d.distance-car.s-(4.997+car.length)/2}
}

// Cars behind a blockage move off in order. A car reserves both lanes from
// signalling through the end of its manoeuvre, without moving sideways at rest.
function tryBypass(d,c,event,all){
  if(!event.blocked||c.x!==0||c.change||(d.offset> -2.6&&d.phase!=='recover'))return
  const room=event.start-c.s
  if(room<17||room>75)return
  for(const other of all){
    if(c===other)continue
    const dx=other.s-c.s
    if(other.s>event.end)continue
    if(other.x===0&&!other.change){
      if(dx>0)return
      continue
    }
    const gap=Math.abs(dx)-(c.length+other.length)*.5
    // Leave the approaching vehicle its own following headway after the merge.
    const reserve=Math.max(14,3.8+1.08*other.v)
    if(gap<(dx>0?10:reserve+Math.max(0,other.v-c.v)*3.6))return
  }
  c.change={from:0,to:-width,start:c.s,duration:Math.min(room-5,Math.max(19,c.v*3.2))}
}

export function advanceFollowers(d,event,dt){
  const ego={s:d.distance,v:d.v,x:d.offset,length:4.997}
  const all=[ego,...d.followers]
  for(const c of d.followers){
    tryBypass(d,c,event,all)
    let gap=Infinity,speed=0
    // Reserve room for the next car to steer around the obstacle.
    if(event.blocked&&c.x===0&&!c.change)gap=event.start-c.s-c.length/2-16
    for(const lead of all){
      if(lead.s<=c.s)continue
      const entering=lead===ego?d.intent===-width:lead.change
      if(Math.abs(lead.x-c.x)>2.65&&!(entering&&c.x===-width)&&!(c.change&&lead.x<0))continue
      const net=lead.s-c.s-(lead.length+c.length)*.5
      if(net<gap){gap=net;speed=lead.v}
    }
    // In the two moving-conflict exercises, the truck or cut-in becomes
    // the new leader if the ego pulls out.
    if(d.incident>=4){
      const lead=event.actors[0]
      const net=-lead.z-c.s-c.length/2-(lead.type==='Cargo'?3.61:2.42)
      if(Math.abs(lead.x-c.x)<2.65&&net>0&&net<gap){
        gap=net
        speed=d.incident===4?17.5:17
      }
    }
    // Bound speed using stopping distance, time headway and the leader's
    // kinetic term. Integrate acceleration with a finite actuator slew rate.
    const brake=c.type==='Cargo'?5.4:6.6
    const reserve=brake*1.08
    const limit=Math.sqrt(reserve**2+speed**2+2*brake*Math.max(0,gap-3.8))-reserve
    // The quintic here is evaluated over distance. Cap traversal speed so
    // accelerating from rest cannot turn a short bypass into a violent swerve.
    const turnLimit=c.change?c.change.duration/2.65:Infinity
    const target=Math.min(c.goal,limit,turnLimit)
    // Stop applying traction below walking pace. Require the gap to open
    // again before releasing the brake so millimetre changes cannot cause creep.
    const hold=c.v===0&&target<.6
    const demand=hold?0:target<.3&&c.v<.65?-.8:clamp((target-c.v)*3,-brake,2.2)
    c.a+=clamp(demand-c.a,-12*dt,7*dt)
  }
  for(const c of d.followers){
    const next=Math.max(0,c.v+c.a*dt)
    c.s+=(next+c.v)*.5*dt*Math.cos(c.h)
    c.v=next
    c.braking=c.a<-.6||c.v===0
    if(c.change){
      const path=profile(c.change,c.s)
      c.x=path.x
      c.h=Math.atan(path.v)
      c.indicator=d.t%.72<.38?-1:0
      if(c.s>=c.change.start+c.change.duration){
        c.indicator=0
        c.change=null
      }
    }
  }
}
