import test from 'node:test'
import assert from 'node:assert/strict'
import {replay} from '../qa/rear-sweep.mjs'
import {journey} from '../src/journeys.js'
import {rearCar} from '../src/incident-traffic.js'
import {explanation} from '../src/decisions.js'
import {freewayCars,laneCenter,speedLimit} from '../src/freeway.js'

const median=a=>a.sort((a,b)=>a-b)[a.length>>1]

test('a continuous highway drive has a nearby lead and faster traffic arriving from behind',()=>{
  const d=journey('highway'),fast=new Set(),opening=[],normal=[]
  let passed=false,peak=0
  while(d.t<255){
    d.tick()
    assert(d.v<=speedLimit)
    if(d.flow.frame%9)continue
    let gap=Infinity
    for(const car of d.flow.vehicles){
      if(car.block)continue
      const delta=car.s-d.distance
      if(Math.abs(car.offset-d.offset)<1.9&&delta>0)
        gap=Math.min(gap,delta-(car.length+4.997)/2)
      if(Math.abs(delta)>120)continue
      peak=Math.max(peak,car.v*3.6)
      if(car.offset<d.offset-2.5){
        if(car.v*3.6>=150&&delta< -5)fast.add(car.id)
        if(delta>5&&fast.has(car.id))passed=true
      }
    }
    if(d.v<60/3.6||d.move||d.hazard||d.event.stage==='blocked')continue
    if(d.lane===0&&d.t<30)opening.push(gap)
    normal.push(gap)
  }
  assert(median(opening)<60,'first pass had no nearby lead')
  assert(median(normal)<65,'prolonged empty lane')
  assert(passed&&peak<=160.001&&peak>159.5,'no fast approach and pass')
})

test('react to falling cargo while rolling, reject a fast left rear and take a clear right instead',()=>{
  for(const [left,lane] of [[[],0],[[[-42,160/3.6]],2]]){
    const {d,back,box}=replay({left})
    let minSpeed=d.v
    while(d.distance<125&&d.t<9){
      d.tick()
      minSpeed=Math.min(minSpeed,d.v)
      if(Math.abs(d.offset)<2.3)assert(back.s+6.11<d.distance)
      if(Math.abs(box.s-d.distance)<3.4)assert(Math.abs(d.offset)>2)
      if(d.move)assert.equal(d.move.target,lane)
    }
    assert.equal(d.lane,lane)
    assert(minSpeed>12,'unnecessary stop with an open escape lane')
  }
})

test('default cargo encounter keeps moving and the following truck reacts without hitting the box',()=>{
  const d=journey('highway')
  let truck,box,minimum=Infinity
  while(d.t<95){
    d.tick()
    if(d.event.kind==='cargo'&&d.event.obstacle){
      box=d.event.obstacle
      truck??=d.behind
      if(d.distance<box.s+5)minimum=Math.min(minimum,d.v)
    }
    if(truck&&Math.abs(truck.offset)<2.3&&Math.abs(d.offset)<2.3)
      assert(d.distance-truck.s>(truck.length+4.997)/2)
    if(truck&&truck.s>box.s+6)break
  }
  assert(box&&truck)
  assert(minimum>5,'forced full stop for the box')
  assert(truck.s>box.s+6&&truck.lane!==box.lane)
})

const convoy=Array.from({length:10},(_,i)=>[8-34*i,25])
function trapped(rear,backSpeed=25){
  const {d,back,box}=replay({left:convoy,right:convoy,rear,backSpeed})
  let risk,brakes,stopped,minGap=Infinity,halt
  while(d.t<13){
    d.tick()
    const e=d.event
    risk??=e.rearRisk
    if(back.a<-.1)brakes??=d.t
    if(!d.v)stopped??=d.t
    if(d.t<2)assert(!d.move)
    if(d.t>=2)halt??=d.distance
    if(Math.abs(back.offset-d.offset)<2.3)minGap=Math.min(minGap,d.distance-back.s-6.11)
    if(Math.abs(d.offset)<2.3)assert(box.s-d.distance>3.3)
  }
  return {d,back,risk,brakes,stopped,minGap,halt}
}

test('two occupied neighbours force braking, and a close truck changes the stop before it reaches us',()=>{
  const normal=trapped(55),close=trapped(14,29.5)
  assert(normal.risk.margin>0&&close.risk.margin<0)
  assert(close.halt>normal.halt+.2,'braking must use the rear forecast')
  for(const run of [normal,close]){
    assert(run.brakes>0&&run.stopped>0&&run.minGap>0)
    assert(run.d.v>0,'recover when the convoy has passed')
  }
})

test('an unrecoverable rear impact transfers momentum instead of passing through the SU7',()=>{
  const {d,back,box}=replay({left:convoy,right:convoy,rear:5,backSpeed:160/3.6})
  while(d.t<1&&!d.rearImpact){
    d.tick()
    assert(d.distance-back.s>6.1,'truck passed through the rear bumper')
  }
  const hit=d.rearImpact
  assert(hit&&hit.id===back.id)
  assert(hit.front<hit.common&&hit.common<hit.rear)
  assert(Math.abs(hit.common*4-hit.front-3*hit.rear)<1e-8)
  assert(4*hit.common**2<hit.front**2+3*hit.rear**2)
  assert.equal(back.v,d.v)
  let prior=back.s
  const lamps=new Set()
  while(d.t<12){
    d.tick()
    if(d.t<1.5)lamps.add(freewayCars(d).find(c=>c.id===back.id).indicator)
    assert(back.s>=prior-1e-6)
    prior=back.s
    assert(d.distance-back.s>6.1)
    assert(box.s-d.distance>=3.29849,'secondary contact passed through cargo')
    assert.equal(d.state,'后车追尾')
    assert(d.hazard)
  }
  assert.deepEqual(lamps,new Set([0,2]))
  assert(hit.secondary&&hit.secondary.t>hit.t)
  const {pushing,front,load,common}=hit.secondary
  assert(Math.abs((pushing+.05)*common-pushing*front-.05*load)<1e-8)
  assert(box.s>103&&back.v===0&&d.v===0&&box.v===0)
})

test('the impact response continues into a stalled vehicle and a work zone without tunnelling',()=>{
  for(const kind of ['disabled','works']){
    const {d,back,box}=replay({left:convoy,right:convoy,rear:5,backSpeed:160/3.6})
    const lead=d.event.group[0]
    Object.assign(lead,{s:103,v:0,goal:0,fixed:true,emergency:true})
    if(kind==='disabled'){
      d.flow.vehicles=d.flow.vehicles.filter(c=>c!==box)
      Object.assign(d.event,{kind,edge:100.58,end:105.42,obstacle:null})
    }else{
      Object.assign(box,{type:'Cones',s:150,v:0,length:66})
      Object.assign(d.event,{kind,edge:117,end:183})
    }
    while(d.t<16){
      d.tick()
      assert(lead.s-d.distance>=4.91849)
      assert(d.distance-back.s>=6.10849)
      if(kind==='works')assert(lead.s+2.42<=117.00001)
    }
    assert(d.rearImpact?.secondary&&lead.s>103)
    if(kind==='works')assert(Math.abs(lead.s+2.42-117)<1e-6)
    assert(!lead.v&&!back.v&&!d.v)
  }
})

test('a fast-closing truck triggers an earlier signal and the rear corner clears in time',()=>{
  for(const rear of [27.5,29.9,30.1,40]){
    const {d,box,back}=replay({rear,backSpeed:160/3.6})
    back.available=0
    d.tick()
    assert.equal(d.move?.target,0)
    assert(d.move.start>=.35)
    assert(d.move.duration>=2.55)
    while(d.t<9){
      d.tick()
      assert(!d.contact)
      const center=d.offset+1.45*Math.sin(d.error)
      const half=.9815*Math.abs(Math.cos(d.error))+2.4985*Math.abs(Math.sin(d.error))
      assert(center-half>=-5.625)
      assert(Math.abs(d.v*d.v*Math.tan(d.steer)/3)<4)
    }
    assert(back.lane===2&&d.distance>box.s&&back.s>box.s)
  }
})

test('a rear corner impact cannot steer the SU7 back into a blocked lane after crossing',()=>{
  for(const lane of [0,2])for(const rear of [21,26.9]){
    const {d,back,box}=replay({left:lane===2?convoy:[],rear,backSpeed:160/3.6})
    while(d.t<4&&!d.rearImpact)d.tick()
    assert(d.rearImpact?.id===back.id)
    assert.equal(Math.abs(d.offset)>1.875,rear===26.9)
    assert(Math.abs(d.error)>.01)
    while(d.t<9){
      d.tick()
      const x=d.offset+1.45*Math.sin(d.error)
      const half=.9815*Math.abs(Math.cos(d.error))+2.4985*Math.abs(Math.sin(d.error))
      assert(Math.abs(x)+half<5.625)
    }
    assert(!d.rearImpact.secondary&&d.lane===lane&&!d.v)
    assert(box.crashed&&back.crashed,'the truck still strikes the load')
  }
})

test('urgent signals light up immediately even at the dark phase of the previous cycle',()=>{
  for(const t of [0,34/90,.6]){
    const {d,back}=replay({rear:30,backSpeed:160/3.6})
    d.t=d.event.hit=t
    back.available=0
    let lamps=0
    for(let i=0;i<31;i++){
      d.tick()
      assert.equal(d.indicatorLamp,-1)
      if(back.move){
        assert.equal(freewayCars(d).find(c=>c.id===back.id).indicator,1)
        lamps++
      }
    }
    assert(lamps>0)
    while(d.t<t+.43)d.tick()
    assert.equal(d.indicatorLamp,0)
  }
})

test('a fast truck can take the other exit or strike the loose load independently',()=>{
  for(const available of [0,99]){
    const {d,box,back}=replay({rear:40,backSpeed:160/3.6})
    back.available=available
    while(d.t<15){
      d.tick()
      if(Math.abs(back.offset-box.offset)<1.8)assert(box.s-back.s>=4.40999)
    }
    assert(d.distance>box.s&&!d.rearImpact)
    if(!available)assert(back.lane===2&&back.s>box.s&&!d.contact)
    else assert(d.contact&&back.crashed&&box.crashed&&!back.v&&!box.v)
  }
})

test('an off-camera work zone reserves its full length at either traffic boundary',()=>{
  for(const sign of [-1,1]){
    const {d,box}=replay()
    Object.assign(box,{type:'Cones',s:sign*340,lane:3,offset:laneCenter(3),length:66,v:0})
    d.flow.vehicles=[box]
    d.flow.random=()=>.5
    d.event={kind:'cutin',stage:'prepare',start:0,at:1e4}
    d.tick()
    const beyond=d.flow.vehicles.filter(c=>c.lane===3&&sign*(c.s-box.s)>0)
    assert(beyond.length&&!d.contact)
    for(const c of beyond)assert(Math.abs(c.s-box.s)>(c.length+box.length)/2)
  }
})

test('aborting an evasive move restores braking in the original lane on the same tick',()=>{
  let returned=false
  for(const s of [-21.4,-21.5]){
    const {d,box}=replay({left:[[s,20]],right:convoy,rear:55})
    const car=d.flow.vehicles[3]
    car.a=2.25
    car.goal=160/3.6
    while(d.t<18){
      d.tick()
      if(d.move?.abort!=null){
        returned=true
        assert.equal(d.event.stage,'blocked')
        assert(d.hazard&&d.acceleration<0)
      }
      if(Math.abs(d.offset)<2.1)assert(Math.abs(box.s-d.distance)>3.3)
    }
    assert(d.distance>box.s+10&&!d.rearImpact)
  }
  assert(returned)
})

test('a stopped queue beyond a gap rules out that exit, even after braking to rest',()=>{
  for(const s of [96,102,110,120]){
    const {d,box}=replay({left:[[s,0]],right:s===120?[]:convoy,rear:55})
    const lead=d.flow.vehicles[3]
    while(d.t<25){
      d.tick()
      assert.equal(lead.s,s)
      if(Math.abs(d.offset-lead.offset)<2.1)assert(Math.abs(lead.s-d.distance)>4.92)
      if(Math.abs(box.s-d.distance)<3.4)assert(d.offset>2.1)
    }
    assert(d.distance>box.s+18&&!d.rearImpact)
  }
})

test('a speeding driver still brakes for their own slower leader',()=>{
  const d=journey('highway')
  const fast=d.event.rear,lead=d.flow.vehicles[1]
  lead.s=fast.s+27
  while(d.t<5){
    d.tick()
    if(Math.abs(lead.offset-fast.offset)<2.1)assert(lead.s-fast.s>(lead.length+fast.length)/2)
  }
})

test('pulling past a stationary queue checks the turning arc and keeps tracking the new lane',()=>{
  for(const space of [8,10,11,13,18]){
    const {d,box}=replay()
    d.v=0
    const lead=d.flow.vehicles[1]
    lead.s=space+(4.997+lead.length)/2
    lead.goal=lead.v=0
    Object.assign(box,{type:'Cones',s:93,v:0,length:66})
    Object.assign(d.event,{kind:'works',edge:60,end:126})
    d.flow.vehicles=[lead,box]
    while(d.t<9){
      d.tick()
      const gap=lead.s-d.distance-(4.997+lead.length)/2
      if(gap<.5&&gap> -10)assert(Math.abs(d.offset)>2.2)
    }
    if(space<10)assert(!d.move&&!d.v)
    else assert(d.distance>lead.s+10&&d.lane===0)
  }
})

test('hard braking into a late opening uses a spatial turn without swinging into the median',()=>{
  for(const speed of [8,10.4,12,14,16]){
    const {d}=replay()
    d.v=speed
    d.acceleration=-6.3
    const stalled=d.event.group[0]
    stalled.s=36+speed*speed/13
    stalled.v=stalled.goal=0
    stalled.fixed=stalled.emergency=true
    d.flow.vehicles=[stalled]
    Object.assign(d.event,{kind:'disabled',hit:-1,edge:stalled.s-2.42,end:stalled.s+2.42,obstacle:null})
    let spatial=false
    while(d.t<12){
      d.tick()
      if(d.move?.startS!=null)spatial=true
      const center=d.offset+1.45*Math.sin(d.error)
      const radius=.9815*Math.abs(Math.cos(d.error))+2.4985*Math.abs(Math.sin(d.error))
      assert(center-radius> -5.625,'left road markings crossed')
      if(Math.abs(d.distance-stalled.s)<5)assert(center+radius< -1)
    }
    assert(spatial&&d.distance>stalled.s+10)
  }
})

test('a leader braking after pull-out starts can still slow the SU7 and release it again',()=>{
  const {d,box}=replay({left:[[17.2,8]]})
  const lead=d.flow.vehicles[3]
  d.v=0
  Object.assign(box,{type:'Cones',s:51,v:0,length:66})
  Object.assign(d.event,{kind:'works',edge:18,end:84})
  d.flow.vehicles=[box,lead]
  let reacted=false
  while(d.t<18){
    if(d.t>.3&&d.t<8){
      lead.emergency=true
      lead.goal=0
    }else if(d.t>=8){
      lead.emergency=false
      lead.goal=25
    }
    d.tick()
    if(d.t<.3)assert.equal(d.move?.target,0)
    if(!lead.v&&d.acceleration<-.5)reacted=true
    assert(lead.s-d.distance>(lead.length+4.997)/2)
  }
  assert(reacted&&d.lane===0&&d.v>10)
})

test('a stopped car with a clear neighbouring lane can pull out before a closed lane',()=>{
  const {d,box}=replay()
  d.event={kind:'cutin',stage:'prepare',at:1e4,start:0}
  d.lane=2
  d.offset=d.intent=laneCenter(2)
  d.v=20
  const car=d.flow.vehicles[0]
  car.s=48
  car.available=0
  car.v=0
  car.goal=21
  box.s=car.s+17.2+(box.length+car.length)*.5
  box.v=0
  d.flow.vehicles=[car,box]
  while(d.t<8)d.tick()
  assert(car.s>box.s+5&&car.lane!==box.lane)
})

test('rear feed identifies the closing quick car and keeps the original follower in view during the detour',()=>{
  const d=journey('highway')
  let peak=0,following,detour
  while(d.t<51){
    d.tick()
    const mirror=rearCar(d)
    if(mirror?.side===-1)peak=Math.max(peak,mirror.car.v*3.6)
    const e=d.event
    if(e.kind!=='cargo'||!e.obstacle)continue
    following??=d.behind
    assert.equal(mirror?.car.v,following.v)
    assert(Math.abs(mirror.gap-(d.distance-following.s-(following.length+4.997)/2))<.001)
    if(d.move?.evasive&&!detour){
      detour=explanation(d)
      assert.match(detour.join(''),/货/)
      assert.match(detour.join(''),/左/)
      assert.match(detour.join(''),/右/)
      assert.match(explanation(d,'en').join(''),/right/i)
    }
  }
  assert(peak>159&&detour)
})
