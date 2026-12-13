import test from 'node:test'
import assert from 'node:assert/strict'
import {Driver,stepTime,policy} from '../src/driver.js'
import {express,city,mod} from '../src/motion.js'
import {traffic} from '../src/traffic.js'

function run(caseIndex,seconds,inspect){
  const d=new Driver(caseIndex)
  const states=new Set()
  for(let step=0;step<seconds/stepTime;step++) {
    d.tick()
    states.add(d.state)
    const {x,z,h}=d.pose
    assert([x,z,h,d.v,d.acceleration,d.steer].every(Number.isFinite))
    assert(d.v>=0&&Math.abs(d.steer)<=.38)
    inspect(d,step)
  }
  return states
}

test('loop boundary tangents and positions stay continuous',()=>{
  for(const track of [express,city]){
    for(let k=-4;k<9;k++) for(const turn of [0,track.straight]){
      const a=track.at(k*track.quarter+turn-1e-6), b=track.at(k*track.quarter+turn+1e-6)
      assert(Math.hypot(a.x-b.x,a.z-b.z)<3e-6 && Math.abs(a.h-b.h)<1e-5)
    }
  }
})

test('policy responds to pedestrian, range and lateral displacement',()=>{
  const predict=(gap,hazard,x)=>policy([.66,.825,gap,0,hazard?0:1,hazard,x,0,0])
  const free=predict(1,0,0)
  assert(free.acceleration>0)
  assert(predict(.16,0,0).acceleration<0)
  assert(predict(1,1,0).acceleration< -6)
  assert(predict(1,0,1).steer<0&&predict(1,0,-1).steer>0)
})

test('faster car in the adjacent lane inhibits departure',()=>{
  const d=new Driver(0)
  d.highwayTraffic=()=>[{offset:0,delta:-9,speed:20},{offset:3.82,delta:20,speed:10,truck:true}]
  for(let i=0;i<6/stepTime;i++) d.tick()
  assert.equal(d.intent,3.82)
  assert.equal(d.state,'自动跟车')
  assert(d.v<11)
})

test('1,200 s expressway following, passing and return, longitudinal clearance',()=>{
  let passes=0,prev
  const states=run(0,1200,d=>{
    assert(d.offset>-.25 && d.offset<4.15)
    assert(d.v*d.v*Math.abs(Math.tan(d.steer)) / 3 < 4.81)
    if(d.state==='驶回右道'&&prev!==d.state) passes++
    prev=d.state
    for(const c of d.highwayTraffic()){
      if(Math.abs(d.offset-c.offset)<2.4) assert(Math.abs(c.delta)>(c.truck?6.2:5.1))
    }
  })
  for(const s of ['自动跟车','向左变道','超车中','驶回右道','沿规划路线行驶']) assert(states.has(s))
  assert(passes>=10)
})

test('signals, no red light crossing, actual stops and pedestrian reveal before yielding',()=>{
  let redStops=0,brakes=0,go=0,hidden=false,lastV=1
  const states=run(1,240,d=>{
    const i=Math.floor(d.distance/city.quarter)%4
    const station=mod(d.distance,city.quarter)
    const margin=city.straight-5.55-station-2.4985
    assert(!(d.signal(i,0)===2 && d.signal(i,1)!==0))
    if(!d.isGreen(i)) {
      assert(margin>0)
      if(!d.v && lastV){assert(margin>1&&margin<1.3);redStops++}
    }
    if(d.pedestrian&&!d.pedestrian.visible) {hidden=true;assert(!d.hazard)}
    if(d.hazard){
      assert(hidden&&d.pedestrian.visible)
      assert(d.distanceToObject>0)
      if(!d.v&&lastV) brakes++
    }
    if(!lastV&&d.v>0) go++
    lastV=d.v
  })
  assert(redStops>=6&&brakes>=6&&go>=12)
  assert(states.has('行人急刹')&&states.has('停车让行')&&states.has('路口左转'))
})

// Project the rigid body footprints onto both cars' axes (separating axis theorem).
function overlaps(a,b) {
  const dx=a.x-b.x,dz=a.z-b.z
  if(Math.abs(a.y-b.y)>3.5||dx*dx+dz*dz>70) return false
  function radius(car,h){
    const [w,l]=car.type==='Cargo'?[1.17,3.61]:car.type==='SU7'?[1.099,2.499]:[1,2.42]
    return Math.abs(w*Math.cos(car.h-h))+Math.abs(l*Math.sin(car.h-h))
  }
  return [a.h,b.h,a.h+Math.PI/2,b.h+Math.PI/2].every(h=>
    Math.abs(dx*Math.cos(h)+dz*Math.sin(h))<radius(a,h)+radius(b,h))
}

test('rendered traffic does not intersect ego at 30 Hz sample points',()=>{
  for(const scenario of [0,1,2]) run(scenario,90,(d,step)=>{
    if(step%3) return
    const [ego,...others]=traffic(d)
    for(const other of others) if(overlaps(ego,other)) assert.fail(JSON.stringify({scenario,t:d.t,ego,other}))
  })
})

test('offset lane metres preserve speed on bends and across the seam',()=>{
  for(const x of [0,3.82]){
    for(const station of [0,50,82,145,express.length-1e-4]){
      const d=express.laneDistance(station,x)
      const a=express.at(station,x)
      const b=express.at(express.station(d+.01,x),x)
      assert(Math.abs(Math.hypot(a.x-b.x,a.z-b.z)/.001-10)<.001)
    }
  }
})

test('pedestrian emerges once from the sidewalk and the queue moves after the conflict',()=>{
  const d=new Driver(2)
  const truck=()=>traffic(d).find(c=>c.type==='Cargo'&&Math.hypot(c.x-d.pose.x,c.z-d.pose.z)<36)
  const initial=truck()
  assert(d.pedestrian.x>9)
  for(let k=0;k<4.4/stepTime;k++) d.tick()
  assert(d.hazard && !d.v && d.pedestrian.visible)
  assert.equal(initial.x,truck().x)
  for(let k=0;k<4/stepTime;k++) d.tick()
  assert(d.v>0&&!d.hazard)
  assert(Math.hypot(initial.x-truck().x,initial.z-truck().z)>3)
})

test('urban traffic vehicles do not intersect during crossing release and queue restart',()=>{
  run(1,145,(d,step)=>{
    if(step%6) return
    const vehicles=traffic(d)
    for(let i=0;i<vehicles.length;i++)for(let j=0;j<i;j++){
      if(overlaps(vehicles[i],vehicles[j])) assert.fail(JSON.stringify({t:d.t,a:vehicles[i],b:vehicles[j]}))
    }
  })
})

import {openSlot,road,width,period} from '../src/corridor.js'
import {freeToPass,incidentActors} from '../src/incident.js'
import {explanation} from '../src/decisions.js'

test('through route has a continuous heading and a closing car invalidates a merge',()=>{
  for(const knot of [-200,20,990,1190,period-230]){
    const a=road(knot-1e-5),b=road(knot+1e-5)
    assert(Math.abs(a.x-b.x)<.00001&&Math.abs(a.h-b.h)<.00001)
  }
  const lane={front:31,rear:-24,speed:20}
  assert(openSlot(lane,20))
  assert(!openSlot({...lane,speed:25},20))
  const approaching=[{x:-width,z:-231}]
  assert(!freeToPass({distance:270,v:0},approaching))
  assert(freeToPass({distance:270,v:22},approaching))
})

test('ramp, motorway pass and exit, three city stops, queue restart in one trip',()=>{
  const d=new Driver(3)
  const states=new Set(),stops=[]
  let prev=0,passed=false
  while(!d.complete&&d.t<160){
    d.tick()
    states.add(d.state)
    if(!d.v&&prev)stops.push(d.distance)
    prev=d.v
    if(d.distance<26)assert(d.offset>3.5)
    if(d.distance>170&&d.distance<230)assert(Math.abs(d.offset)<.3)
    if(d.distance>900&&d.distance<1180)assert(Math.abs(d.offset-width)<.3)
    // Original right-lane truck starts six metres behind, passes before the merge.
    const truck=-30+22*d.t
    if(d.distance>truck+20&&d.offset< -3.5&&d.v>27)passed=true
    if(d.phase==='return')assert(passed)
    if(d.hazard)assert(d.pedestrian.visible&&d.distanceToObject>0)
  }
  assert(passed&&d.complete&&d.urban)
  assert.equal(stops.length,3)
  assert(stops[0]>1290&&stops[0]<1292&&stops[1]>1480&&stops[1]<1495&&stops[2]>1680&&stops[2]<1686)
  for(const s of ['寻找汇入空隙','汇入主路','主路跟车','高架超车','驶回右道','驶出高架',
    '红灯减速','礼让并线','遮挡区减速','行人急刹','排队减速','起步跟车'])assert(states.has(s),s)
})

test('abort an active lane change, yield, re-check and pass only after rear clears',()=>{
  for(const variant of [-1,0,1]){
    const d=new Driver(10,variant)
    const phases=new Set(),notes=new Set()
    let centered=false,passed=false
    while(!d.complete&&d.t<30){
      d.tick()
      const [truck,rear]=incidentActors(d).actors
      if(d.phase==='abort'){
        if(!phases.has('abort'))assert(d.offset<-.3&&d.closingSpeed>d.v)
        if(Math.abs(d.offset)<.15)centered=true
        assert(d.offset> -1.4&&d.distanceToObject>1)
      }
      if(d.phase==='retry'){
        assert(centered&&-rear.z-d.distance>18)
        if(d.offset< -3.5&&d.distance+truck.z>20)passed=true
      }
      const tip=explanation(d)
      if(tip)notes.add(tip[0])
      phases.add(d.phase)
    }
    assert.deepEqual([...phases],['approach','depart','abort','retry','recover'])
    assert(d.complete&&passed&&Math.abs(d.offset)<.2)
    assert.deepEqual([...notes],['中止变道','重新选择空隙'])
  }
})

test('cut-in while adjacent vehicle closes: brake without swerving',()=>{
  for(const variant of [-1,0,1]){
    const d=new Driver(9,variant)
    let alerted=false,min=25
    while(!d.complete&&d.t<12){
      d.tick()
      if(d.caution&&explanation(d)?.[0]==='保留制动空间')alerted=true
      assert(Math.abs(d.offset+width)<.1)
      if(d.distanceToObject!=null)assert(d.distanceToObject>8)
      min=Math.min(min,d.v)
    }
    assert(d.complete&&alerted&&min<16&&d.v>min)
  }
})

test('avoid impact, rolling cargo, roadworks and fog pile-up, then return',()=>{
  for(const index of [5,6,7,8])for(const variant of index===5?[-1,0,1]:[0]){
    const d=new Driver(index,variant)
    let stopped=false,passed=false
    while(!d.complete&&d.t<35){
      d.tick()
      const {start,end,blocked}=incidentActors(d)
      if(d.v===0)stopped=true
      if(blocked&&d.distance>start-2.5&&d.distance<end+2.5){
        assert(d.offset< -2.9)
        passed=true
      }
      if(d.phase==='recover')assert(d.distance>end+10)
    }
    assert(d.complete&&passed&&Math.abs(d.offset)<.25)
    if(index!==7)assert(stopped)
  }
})

test('30 Hz vehicle footprint check on all corridor scenarios and timing variants',()=>{
  for(let index=3;index<=10;index++)for(const variant of [5,9,10].includes(index)?[-1,0,1]:[0]){
    const d=new Driver(index,variant)
    let contact=false
    for(let step=0;!d.complete&&d.t<160;step++){
      d.tick()
      if(step%3)continue
      const cars=traffic(d)
      for(let i=1;i<cars.length;i++)for(let j=0;j<i;j++){
        const a=cars[i],b=cars[j]
        if(!overlaps(a,b))continue
        const t=d.t-4-.17*variant
        if(index===5 && j>0 && a.type==='Cross'&&b.type==='Sedan' &&
          Math.abs(a.x)<1&&Math.abs(b.x)<1&&t>-.02&&t<.85){contact=true;continue}
        assert.fail(JSON.stringify({index,variant,t:d.t,a,b}))
      }
    }
    assert.equal(contact,index===5)
    assert(d.complete)
  }
})
