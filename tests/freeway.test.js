import test from 'node:test'
import assert from 'node:assert/strict'
import {Driver,stepTime,wheelbase} from '../src/driver.js'
import {laneCenter,highwayCase,profile,slot,speedLimit} from '../src/freeway.js'
import {traffic} from '../src/traffic.js'

function until(d,t){
  while(d.t<t)d.tick()
}

test('freeway runs across repeated world origin shifts without changing mode or teleporting',()=>{
  const d=new Driver(highwayCase)
  let last=d.pose,origin=0,passes=0,shifts=0,peak=0,slowed=false,clear=false,turning=false
  const states=new Set()
  for(let i=0;i<540/stepTime;i++){
    const v=d.v, lane=d.lane
    d.tick()
    assert(!d.complete&&!d.urban&&!d.trip&&d.v>=0&&d.v<=speedLimit)
    states.add(d.state)
    assert(Math.abs(d.acceleration)<=6.51)
    peak=Math.max(peak,Math.abs(d.v*d.v*Math.tan(d.steer)/wheelbase))
    if(d.v<29)slowed=true
    if(slowed&&d.v>33.2)clear=true
    if(lane>d.lane)passes++
    if(d.track.origin!==origin)shifts++
    const p=d.pose
    const travel=Math.hypot(p.x-last.x,(p.z-d.track.origin)-(last.z-origin))
    assert(Math.abs(travel-stepTime*(v+d.v)/2)<.001)
    if(!d.move)assert(Math.abs(d.offset-laneCenter(d.lane))<.08)
    if(d.detected)assert(Math.abs(d.detected.z-p.z)<200)
    if(d.state==='让行左后快车')assert(d.check.back.v>v)
    if(d.flow.vehicles.some(c=>c.move))turning=true
    last=p
    origin=d.track.origin
  }
  assert(passes>=5&&states.has('驶回右道')&&turning&&clear)
  assert(peak<4&&shifts>10)
})

test('lateral motion settles quickly in each direction with bounded steering',()=>{
  for(const index of [highwayCase,3,10]){
    const d=new Driver(index)
    let from=d.offset,to=d.intent,t10,changes=0
    while(d.t<(index===10?23:39)){
      d.tick()
      if(to!==d.intent){
        from=d.offset;to=d.intent;t10=null
      }
      if(Math.abs(to-from)<3)continue
      const progress=(d.offset-from)/(to-from)
      if(!t10&&progress>.1)t10=d.t
      if(progress>.9){
        assert(d.t-t10>1.25&&d.t-t10<1.65)
        from=to
        changes++
      }
    }
    assert(changes>=2)
  }
  const turn={from:0,to:-3.75,start:1,duration:2.8}
  for(const t of [0,4]){
    const ref=profile(turn,t)
    assert(ref.v===0&&ref.a===0)
  }
})

test('same distance, faster rear vehicle or a longer crossing can invalidate a gap',()=>{
  const car={v:23.91}
  const g={rear:54.45,front:100,back:{v:30.52}}
  assert(slot(car,g,3.58))
  assert(!slot(car,g,4.13))
  assert(!slot(car,{...g,back:{v:33.3}},3.58))
  assert(!slot(car,{...g,front:30,lead:{v:19}},3.58))
})

test('default traffic permits an early pass, then blocks the next gap until the overtaking car clears',()=>{
  const d=new Driver(highwayCase)
  let passed=false,frontBlocked=false,approaching,alongside=false,cleared=false
  while(d.t<150){
    d.tick()
    if(d.lane===0)passed=true
    if(passed&&d.state==='左前车距不足')frontBlocked=true
    if(frontBlocked&&!approaching&&d.state==='让行左后快车'){
      approaching=d.check.back
      assert(d.t<90&&approaching.v>d.v&&d.check.rear>0)
    }
    if(!approaching)continue
    if(d.state==='左侧有车并行'&&d.check.back===approaching&&d.check.rear<0)alongside=true
    if(d.indicator===-1){
      assert(alongside&&approaching.s>d.distance)
      assert(slot({v:d.v},d.check))
      cleared=true
      break
    }
    assert.equal(d.lane,1)
    assert(Math.abs(d.offset)<.08)
  }
  assert(cleared)
})

test('when a gap closes, cancel before departure or steer back after starting',()=>{
  for(const t of [1.5,2.4,2.66]){
    const d=new Driver(highwayCase)
    until(d,t)
    assert.equal(d.indicator,-1)
    const signalled=t===1.5
    assert.equal(d.move.start>d.t,signalled)
    const rear=d.flow.vehicles.find(c=>c.lane===0&&c.s<d.distance)
    // Inject a new observation. Position is never forced on the ego vehicle.
    rear.s=d.distance-17
    d.tick()
    if(signalled)assert(!d.move)
    else assert.equal(d.state,'变道中止 · 回正')
    let deepest=0
    for(let i=0;i<3.6/stepTime;i++){
      d.tick()
      assert.equal(d.lane,1)
      deepest=Math.max(deepest,Math.abs(d.offset))
    }
    assert(deepest<(signalled?.02:1.35))
    assert(Math.abs(d.offset)<.04)
  }
})

test('traffic uses the live simulation poses, including turn signals and brake lights',()=>{
  const d=new Driver(highwayCase)
  let indicators=false,brakes=false
  for(let k=0;k<240/stepTime;k++){
    d.tick()
    if(k%9)continue
    const cars=traffic(d)
    assert.equal(cars[0].type,'SU7')
    for(const [i,c] of d.flow.vehicles.entries()){
      const pos=d.track.at(c.s,c.offset)
      const car=cars[i+1]
      assert.equal(pos.x,car.x)
      assert.equal(pos.z,car.z)
      if(car.indicator)indicators=true
      if(car.braking)brakes=true
    }
  }
  assert(indicators&&brakes)
})
