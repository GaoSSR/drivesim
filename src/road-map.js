import {corridor,period,avenue,junctions,ramps,width,ease} from './corridor.js'
import {laneWidth} from './freeway.js'
import {span} from './district.js'
import {block} from './motion.js'
import {tangent} from './traffic.js'

const straight=(s,x)=>({x,z:-s})
const across=(s,z)=>({x:s,z})

// Map geometry stays in the same metre coordinates as the traffic. A fixed
// number of lanes projected along the SU7 path loses the through road when
// the car takes a ramp and puts vehicles on the wrong side of junctions.
export function mapRoads(d){
  const roads=[]
  const from=d.distance-34,to=d.distance+76
  function road(at,a,b,x,lanes,w,steps=1){
    if(a>=b)return
    const lines=[]
    for(let i=0;i<=lanes;i++){
      const line=[]
      for(let j=0;j<=steps;j++)line.push(at(a+(b-a)*j/steps,x+(i-.5)*w))
      lines.push(line)
    }
    roads.push({lines,polygon:lines[0].concat(lines.at(-1).slice().reverse())})
  }
  if(d.flow){
    road(d.track.at.bind(d.track),from,to,-laneWidth,4,laneWidth,28)
    road(d.track.at.bind(d.track),from,to,-11.65,4,-laneWidth,28)
  }else if(d.district||d.urban&&!d.trip){
    for(const mid of d.district?[-span,0,span]:[-block,block]){
      for(const axis of [straight,across]){
        if(Math.abs(mid-(axis===straight?d.pose.x:d.pose.z))>85)continue
        for(const dir of [-1,1])road(axis,-span-150,span+150,mid+dir*2,3,dir*3.45)
      }
    }
  }else if(d.trip){
    road(straight,from,to,-12.6,3,-width)
    const {mergeStart,mergeEnd,exitStart,exitEnd,taper,cityStart,cityEnd}=ramps
    for(let base=Math.floor(from/period)*period;base<to;base+=period){
      // Paint the dashed merge/exit divider just once as an interior lane.
      let startS=base
      for(const endS of [mergeStart,mergeEnd,exitStart,exitEnd,period]){
        const n=endS===mergeEnd||endS===exitEnd?4:3
        road(straight,Math.max(from,startS),Math.min(to,base+endS),-2*width,n,width)
        startS=base+endS
      }
      for(const [a,b] of [[0,mergeStart],[exitEnd,cityStart],[cityEnd,period]]){
        const start=Math.max(from,base+a),end=Math.min(to,base+b)
        road(corridor.at,start,end,width,1,width,Math.ceil((end-start)/3))
      }
      for(const [s,dir] of [[mergeEnd,1],[exitStart,-1]]){
        const start=base+s
        if(start<from-taper||start>to+taper)continue
        const edge=(u,x)=>straight(start+dir*u,width*.5+(x-width*.5)*(1-ease(u/taper)))
        road(edge,0,taper,width,1,width,22)
      }
      const start=Math.max(from,base+cityStart),end=Math.min(to,base+cityEnd)
      for(const dir of [-1,1])road(straight,start,end,avenue+(dir-1)*width/2,3,dir*width)
      for(const junction of junctions){
        const s=base+junction
        if(s>=from&&s<=to)road(across,avenue-66,avenue+66,-s-6,4,4)
      }
    }
  }else{
    for(const i of [0,2])for(const dir of [-1,1]){
      road(straight,-240,240,tangent(i,0).x+dir*2.82,3,dir*3.8)
    }
    road(d.track.at,from,to,0,2,width,50)
  }
  return roads
}
