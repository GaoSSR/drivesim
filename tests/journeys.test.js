import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {journey,segmentName,routeFrom} from '../src/journeys.js'
import {traffic} from '../src/traffic.js'
import {obstacles} from '../src/obstacles.js'
import {local} from '../src/motion.js'
import {stepTime} from '../src/driver.js'
import {translate} from '../src/locale.js'
import {explanation} from '../src/decisions.js'
import {rearCar} from '../src/incident-traffic.js'
import {avenue,junctions,station,width} from '../src/corridor.js'

test('cargo is carried from the start and slides off the same moving pickup without a jump',()=>{
  const d=journey('highway'),scene=new Scene(),update=obstacles(scene)
  const loads=new Set(d.flow.vehicles.filter(c=>c.type==='Pickup'&&c.loaded))
  let previous,carrier,landed=false
  for(let k=0;k<60/stepTime;k++){
    d.tick()
    const e=d.event
    if(e.kind!=='cargo'||!e.group)continue
    carrier??=e.group[0]
    assert(loads.has(carrier)&&carrier===e.group[0])
    assert.equal(carrier.loaded,!e.obstacle)
    update(d)
    const deck=local(d.track.at(carrier.s,carrier.offset),0,.62-carrier.length/2)
    const near=new Vector3(deck.x,1.52,deck.z)
    const visible=[]
    scene.traverseVisible(obj=>{
      if(obj.geometry?.parameters.width===1.24)visible.push(obj.getWorldPosition(new Vector3()))
    })
    const reference=previous??near
    const [box]=visible.filter(p=>reference.distanceTo(p)<.5)
    assert(box,'load disappeared or jumped')
    if(!e.obstacle)assert(near.distanceTo(box)<.01)
    previous=box
    if(e.obstacle&&d.t-e.hit>2){
      assert(Math.abs(box.y-.62)<.01)
      assert(near.distanceTo(box)>3)
      landed=true
      break
    }
  }
  assert(landed)
})

test('one highway selection includes moving conflicts and physical recoveries from obstructions',()=>{
  const d=journey('highway'),states=new Set(),titles=new Set(),near=[]
  let slow=false,recoveries=0,cutIn=false,followingTruck,box,maxFog=0
  const impacts=new Set()
  for(let k=0;k<255/stepTime;k++){
    const last=d.odometer
    d.tick()
    assert(!d.complete&&d.flow&&d.road==='highway')
    assert(d.odometer>=last&&d.odometer-last<.38)
    assert(!d.rearImpact)
    if(d.v<3)slow=true
    if(slow&&d.v>10){recoveries++;slow=false}
    const e=d.event
    maxFog=Math.max(maxFog,d.fog)
    if(!cutIn&&d.state==='侧后有车 · 直线减速'){
      assert.equal(e.car.lane,d.lane+1)
      assert.equal(e.car.move.target,d.lane)
      assert.equal(e.closing.lane,d.lane-1)
      assert(e.closing.s<d.distance&&e.closing.v>d.v)
      cutIn=true
    }
    if(d.state==='事故急刹'){
      assert(e.group.some(c=>c.hit!=null))
      impacts.add(e.kind)
    }
    if(!followingTruck&&e.kind==='cargo'&&e.obstacle){
      assert(rearCar(d).gap>0&&d.v>0)
      followingTruck=d.behind
      box=e.obstacle
    }
    if(followingTruck&&followingTruck.s>box.s+6&&!states.has('后车完成绕行')){
      assert(followingTruck.s<d.distance)
      assert.notEqual(followingTruck.lane,box.lane)
      assert(followingTruck.v>0)
      states.add('后车完成绕行')
    }
    states.add(d.state)
    titles.add(segmentName(d))
    if(k%45)continue
    const [ego,...cars]=traffic(d)
    near.push(cars.filter(o=>Math.hypot(o.x-ego.x,o.z-ego.z)<120&&Math.cos(o.h-ego.h)>.66).length)
  }
  assert(near.sort((a,b)=>a-b)[near.length>>1]>=11)
  for(const s of ['变道中止 · 回正','向左变道','侧后有车 · 直线减速','前方急刹','事故急刹','落物减速','施工区减速','向左避障'])assert(states.has(s),s)
  assert(titles.has('浓雾多车事故'))
  assert(cutIn&&maxFog>.9)
  assert.deepEqual([...impacts],['crash','fog'])
  assert(states.has('后车完成绕行'))
  // A clear exit permits a rolling pull-out. The blocked-lane test checks
  // for a full stop and recovery when neither adjacent lane is available.
  assert(recoveries>=2)
})

test('elevated road traffic follows the exit queue and accelerates into the next on-ramp',()=>{
  const d=journey('viaduct'),stops=new Set()
  let front,prev,didMerge=false
  for(let k=0;k<340/stepTime;k++){
    d.tick()
    const s=station(d.distance)
    if(d.urban&&!d.v){
      const i=junctions.findIndex(center=>center>s&&center-s<40)
      assert(i>=0)
      const back=d.link.tail[0],gap=d.distance-back.s
      assert(gap>6&&gap<100)
      assert(back.a<0||back.v<.5)
      stops.add(i)
    }
    if(d.t>124&&d.t<150){
      const lead=d.link.front
      if(front){
        assert.equal(lead,front)
        assert(lead.s>=prev&&lead.s-prev<.26)
      }
      front=lead
      prev=lead.s
      if(d.t>135.65)assert(lead.s>1826)
    }
    if(front&&front.j===d.merged)didMerge=true
  }
  assert.equal(stops.size,3)
  assert(didMerge&&d.lap>=2)
})

test('successive exits encounter a pedestrian, moving cross traffic and a clear road without a reset',()=>{
  const d=journey('viaduct'),stops=[],speeds=[],crossing=new Set()
  for(let k=0;k<415/stepTime;k++){
    d.tick()
    const s=station(d.distance),lap=d.lap
    const ahead=junctions[1]-s
    if(ahead>110||ahead<0)continue
    if(!d.v)stops[lap]=d.state
    speeds[lap]=Math.min(speeds[lap]??Infinity,d.v)
    if(k%18)continue
    for(const c of traffic(d)){
      const inRoad=Math.abs(c.x-avenue+width/2)<13&&Math.abs(c.z+d.distance+ahead)<10
      if(inRoad&&Math.abs(Math.cos(c.h))<.05){
        assert(!d.released.has(1))
        crossing.add(lap)
      }
    }
  }
  assert.deepEqual(stops,['停车让行','等候绿灯'])
  assert.deepEqual([...crossing],[1])
  assert(speeds[2]>10)
})

test('city follows physical stop lines, yields to a crossing pedestrian and re-enters traffic',()=>{
  const d=journey('city')
  let stopCount=0,blind=false,stopped=false,resumed=false
  for(let k=0;k<205/stepTime;k++){
    const s=d.distance
    d.tick()
    const city=d.district,index=city.segment%8
    const line=city.distance-17.55-4.997/2
    if(line>=0&&line<d.distance-s){
      assert(d.isGreen(index))
      stopCount++
    }
    if(d.pedestrian&&!d.pedestrian.visible)blind=true
    if(d.state==='停车让行'){
      assert(d.pedestrian.visible&&d.v===0&&d.distanceToObject>0)
      stopped=true
    }
    if(stopped&&!d.pedestrian&&d.v>5)resumed=true
  }
  assert(stopCount>=8&&blind&&stopped&&resumed)
})

test('three roads run independently with live translated labels and explanations',()=>{
  for(const mode of ['highway','viaduct','city']){
    assert.equal(routeFrom(new URLSearchParams({mode})).mode,mode)
    const d=journey(mode)
    const states=new Set()
    for(let k=0;k<185/stepTime;k++){
      d.tick()
      if(k%6)continue
      assert.equal(d.road,mode)
      assert(!d.complete)
      states.add(d.state)
      for(const s of [translate(segmentName(d),'en'),translate(d.state,'en'),...explanation(d,'en')??[]]){
        assert(!/[\u4e00-\u9fff]/.test(s),s)
      }
    }
    if(mode==='viaduct')for(const s of ['汇入主路','高架超车','驶出高架'])assert(states.has(s),s)
    if(mode==='city')for(const s of ['路口左转','起步跟车','礼让并线','行人急刹','停车让行'])assert(states.has(s),s)
  }
})
