import test from 'node:test'
import assert from 'node:assert/strict'
import {Driver,stepTime} from '../src/driver.js'
import {incidentActors} from '../src/incident.js'
import {rearCar} from '../src/incident-traffic.js'
import {traffic} from '../src/traffic.js'

test('cargo: closing SUV brakes, stops once behind SU7 and then steers around the box',()=>{
  const d=new Driver(6)
  const suv=d.followers[0]
  let stops=0,closing=false,passed=false,signalled=false
  const brakingOrder=new Set()
  while(!d.complete&&d.t<32){
    const last=suv.v
    d.tick()
    if(d.phase!=='recover'){
      const rear=rearCar(d)
      assert.equal(rear.car,suv)
      assert(rear.gap>3)
      if(!d.v&&suv.v>5)closing=true
      if(!suv.v&&last){
        assert.equal(d.v,0)
        assert(rear.gap<6)
        stops++
      }
    }
    for(const car of d.followers.slice(0,3))if(car.braking)brakingOrder.add(car.type)
    if(suv.indicator===-1)signalled=true
    if(suv.s>incidentActors(d).end+3)passed=true
    if(suv.braking)assert(traffic(d).includes(suv))
  }
  assert.deepEqual([...brakingOrder],['Cross','Sedan','Cargo'])
  assert.equal(stops,1)
  assert(d.complete&&closing&&signalled&&passed)
})

test('followers react to lead speed and to a smaller gap in passing traffic',()=>{
  const normal=new Driver(6),slow=new Driver(6),blocked=new Driver(6)
  slow.v-=8
  for(let n=0;n<.6/stepTime;n++){normal.tick();slow.tick()}
  assert(slow.followers[0].braking&&!normal.followers[0].braking)
  for(const car of blocked.followers.slice(3))car.s+=49
  for(const d of [normal,blocked])while(d.t<19.3)d.tick()
  assert(normal.followers[0].x< -3.5)
  assert.equal(blocked.followers[0].x,0)
  assert(blocked.followers[0].braking)
})

test('incident queues preserve forward travel, bounded lateral acceleration and obstacle clearance',()=>{
  for(const scenario of [5,6,7,8,9,10]){
    const d=new Driver(scenario)
    while(!d.complete&&d.t<35){
      const prev=d.followers.map(c=>[c.s,c.v,c.h])
      d.tick()
      const {blocked,start,end}=incidentActors(d)
      for(const [i,c] of d.followers.entries()){
        const [s,v,h]=prev[i]
        assert(c.v>=0&&c.s>=s)
        assert(Math.abs(c.v-v)/stepTime<6.61)
        assert(Math.abs(c.h-h)*c.v/stepTime<4)
        if(blocked&&c.s+c.length/2>start&&c.s-c.length/2<end)assert(c.x< -3)
      }
    }
    assert(d.complete)
  }
})

test('a clear detour uses seconds to change lanes, then settles before reaching the blockage',()=>{
  for(const index of [5,6,7,8])for(const variant of index===5?[-1,0,1]:[0]){
    const d=new Driver(index,variant)
    const timings=new Map()
    let atRest=false,first29=false
    while(!d.complete&&d.t<30){
      const last=d.steer
      d.tick()
      if(!d.v)atRest=true
      if(!d.detour)continue
      const {from,to}=d.detour
      const progress=(d.pose.x-from)/(to-from)
      const t=d.t-d.intentStart
      if(!timings.has(d.phase))timings.set(d.phase,{})
      const row=timings.get(d.phase)
      if(progress>=.1)row.ten??=t
      if(progress>=.9)row.ninety??=t
      if(progress>=.98&&Math.abs(d.error)<.03)row.settled??=t
      if(d.phase==='avoid'&&index===6&&!first29&&Math.round(d.v*3.6)===29){
        first29=true
        assert(progress>.6)
      }
      if(d.phase==='avoid'&&d.distance>=incidentActors(d).start-2.5)assert(row.settled)
      assert(Math.abs(d.steer-last)<=.85*stepTime+1e-9)
      assert(Math.abs(d.v*d.v*Math.tan(d.steer)/3)<4.8)
      assert(progress<1.04)
    }
    assert(d.complete&&timings.size===2)
    assert.equal(atRest,index!==7)
    if(index===6)assert(first29)
    for(const row of timings.values()){
      assert(row.ninety-row.ten<2&&row.ninety-row.ten>1)
      assert(row.ninety<3.3&&row.settled<3.6)
    }
  }
})
