import {maxBrake} from './highway-gaps.js'

// Longitudinal impulses in road coordinates. One mass unit represents a
// passenger car. Cones mark a fixed work-zone boundary, not loose debris.
const mass=c=>c.type==='Cones'?Infinity:c.type==='Cargo'?3:c.type==='Box'?.05:1
const halfWidth=c=>c.type==='Cones'?1.875:c.type==='Cargo'?1.17:c.type==='Box'?.8:c.type==='SU7'?.9815:1

// Find the minimum longitudinal separation on the four axes of the two
// oriented footprints. The outer corner of a turning car can still be in
// the other lane after the rear axle has crossed the line.
function depth(a,b){
  const ds=b.s-a.s,dx=b.offset-a.offset
  const length=(a.length+b.length)*.5
  if(ds>length+.6)return 0
  const wa=halfWidth(a),wb=halfWidth(b)
  if(!a.angle&&!b.angle)return Math.abs(dx)<wa+wb?length-ds:0
  const cos=Math.abs(Math.cos(a.angle-b.angle)),sin=Math.abs(Math.sin(a.angle-b.angle))
  function along(car,w,other,ow){
    const c=Math.cos(car.angle),s=Math.sin(car.angle)
    const l=(car.length+other.length*cos)*.5+ow*sin
    const r=w+ow*cos+other.length*.5*sin
    if(Math.abs(dx*c-ds*s)>=r||Math.abs(ds*c+dx*s)>=l)return 0
    const side=Math.abs(s)<1e-8?Infinity:(r+Math.sign(s)*dx*c)/Math.abs(s)
    return Math.min((l-dx*s)/c,side)-ds
  }
  return Math.min(along(a,wa,b,wb),along(b,wb,a,wa))
}

export function slide(c,dt,metric){
  const v=Math.max(0,c.v-(c.type==='Box'?7:maxBrake)*dt)
  c.s+=(c.v+v)*.5*dt/metric
  c.a=(v-c.v)/dt
  c.v=v
}

// Join touching bodies for this step only. A subsequent impact with a
// stationary queue transfers momentum to the whole group. On the next
// step different braking rates allow the vehicles to separate again.
export function resolveContacts(d,ego){
  ego.s=d.distance
  ego.v=d.v
  ego.type='SU7'
  ego.angle=d.error
  ego.offset=d.offset+1.45*Math.sin(d.error)
  const cars=[ego,...d.flow.vehicles].sort((a,b)=>a.s-b.s)
  const longest=cars.reduce((n,c)=>Math.max(n,c.length),0)
  let groups,joined
  do{
    joined=false
    for(let i=0;i<cars.length-1;i++){
      const a=cars[i]
      for(let j=i+1;j<cars.length;j++){
        const b=cars[j]
        if(b.s-a.s>(a.length+longest)*.5+.6)break
        const overlap=depth(a,b)
        if(overlap<=1e-8)continue
        groups??=new Map()
        const rear=groups.get(a)??{members:[a],mass:mass(a)}
        const front=groups.get(b)??{members:[b],mass:mass(b)}
        if(rear===front)continue
        const total=rear.mass+front.mass
        const share=rear.mass===Infinity?1:rear.mass/total
        const common=Number.isFinite(total)?a.v*share+b.v*(1-share):0
        d.contact??={t:d.t,rear:a.id??'SU7',front:b.id??'SU7'}
        if(b===ego&&!d.collision){
          d.collision=d.rearImpact={id:a.id,t:d.t,front:b.v,rear:a.v,common}
        }else if(a===ego){
          const hit={t:d.t,front:a.v,load:b.v,pushing:rear.mass,common}
          if(d.collision)d.collision.secondary??=hit
          else d.collision=hit
        }
        for(const c of rear.members)c.s-=overlap*(1-share)
        for(const c of front.members)c.s+=overlap*share
        const cluster={members:[...rear.members,...front.members],mass:total}
        for(const c of cluster.members){
          groups.set(c,cluster)
          c.v=common
          if(c===ego||c.type==='Cones')continue
          c.move=c.strikes=null
          c.flashAt??=d.t
          c.fixed=c.crashed=true
        }
        joined=true
      }
    }
  }while(joined)
  if(!groups?.has(ego))return
  d.odometer+=ego.s-d.distance
  d.s+=ego.s-d.distance
  d.v=ego.v
  d.hazard=d.caution=true
  d.state=d.rearImpact?'后车追尾':'前方碰撞'
  d.move=null
}
