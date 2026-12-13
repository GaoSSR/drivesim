import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {rig} from '../src/camera.js'
import {Driver,stepTime} from '../src/driver.js'
import {incidentActors} from '../src/incident.js'
import {notices} from '../src/decisions.js'
import {journey} from '../src/journeys.js'
import {adjacentCars} from '../src/cockpit.js'
import {mapRoads} from '../src/road-map.js'
import {period,width} from '../src/corridor.js'
import {local} from '../src/motion.js'

test('cockpit map covers both sides of the SU7 on the ramps, link, avenue and next entry',()=>{
  const d=journey('viaduct')
  function inside(p,polygon){
    let ok=false,a=polygon.at(-1)
    for(const b of polygon){
      if((a.z>p.z)!==(b.z>p.z)&&p.x<a.x+(p.z-a.z)*(b.x-a.x)/(b.z-a.z))ok=!ok
      a=b
    }
    return ok
  }
  for(let k=0;k<175/stepTime;k++){
    d.tick()
    if(k%9)continue
    const roads=mapRoads(d)
    for(const x of [-.9815,0,.9815]){
      const p=local(d.pose,x)
      assert(roads.some(r=>inside(p,r.polygon)),`${d.t}: ${d.state}, x=${x}`)
    }
  }
})

test('the cockpit renders a single internal divider on the merge and exit lanes',()=>{
  for(const base of [0,period])for(const s of [124.43,823.55]){
    const distance=base+s
    const roads=mapRoads({trip:true,distance})
    const marks=[]
    for(const {lines} of roads)for(const [i,line] of lines.entries()){
      if(-line[0].z>distance||-line.at(-1).z<distance)continue
      if(line.every(p=>Math.abs(p.x-width/2)<.001))marks.push(i>0&&i<lines.length-1)
    }
    assert.deepEqual(marks,[true])
  }
})

test('a red-light message does not persist after the light turns green in a queue',()=>{
  const d=journey('city'),title={}
  let visible=false,seen=false
  const show=notices({
    classList:{toggle:(key,on)=>{if(key==='visible')visible=on}},
    querySelector:key=>key==='strong'?title:{}
  })
  while(d.t<140){
    d.tick()
    show(d,stepTime,'en')
    if(visible&&title.textContent==='Red light'){
      seen=true
      assert(!d.isGreen(d.district.segment%8))
    }
  }
  assert(seen)
})

test('red-light explanations appear once at each distinct stop including the next junction',()=>{
  const d=journey('viaduct')
  const fields={strong:{},p:{}}
  const times=[]
  let visible=false
  const show=notices({
    classList:{toggle:(key,on)=>{
      if(key!=='visible')return
      if(on&&!visible&&fields.strong.textContent==='Red light'&&d.lap===1)times.push(d.t)
      visible=on
    }},
    querySelector:key=>fields[key]
  })
  while(d.t<260){
    d.tick()
    show(d,stepTime,'en')
  }
  assert.equal(times.length,2)
})

test('conflict points project between upper navigation and lower control strip',()=>{
  const canvas={addEventListener(){},removeEventListener(){},style:{},getRootNode(){return this}}
  canvas.ownerDocument=canvas
  for(const scenario of [5,6,9,10]){
    const d=new Driver(scenario)
    const c=new PerspectiveCamera(38,1440/900,.18,350)
    c.position.set(-5,20,28)
    const camera=rig(canvas,c,()=>{})
    let elapsed=0,checks=0
    for(let f=0;f<60*7;f++){
      elapsed+=1/60
      while(elapsed>=stepTime){d.tick();elapsed-=stepTime}
      camera.update(d.pose,d,1/60)
      if(d.t<(scenario===9?2.6:scenario===10?3:4)||d.t>(scenario>=9?4.4:7))continue
      const scene=incidentActors(d)
      const actors=scenario===6?[{x:0,z:-scene.start}]:scenario===5?scene.actors.slice(-2):scene.actors.slice(0,2)
      for(const car of [d.pose,...actors]){
        const ndc=new Vector3(car.x,.73,car.z).project(c)
        const y=450*(1-ndc.y)
        assert(Math.abs(ndc.x)<1 && ndc.z<1 && y>90 && y<790,
          JSON.stringify({scenario,t:d.t,y,car}))
        checks++
      }
    }
    assert(checks>100)
  }
})

test('a decision flashes once, holds on pause, expires, and clears on scene change',()=>{
  const classes=new Set()
  const fields={strong:{},p:{}}
  const show=notices({
    classList:{toggle:(key,on)=>on?classes.add(key):classes.delete(key)},
    querySelector:key=>fields[key]
  })
  const d=new Driver(10)
  while(d.t<3.3)d.tick()
  show(d,.01)
  assert(classes.has('visible')&&classes.has('alert'))
  assert.equal(fields.strong.textContent,'中止变道')
  assert.match(fields.p.textContent,/速度差/)
  show(d,3.4)
  const zh=fields.p.textContent
  show(d,0,'en')
  assert.equal(fields.strong.textContent,'Lane change cancelled')
  assert(fields.p.textContent.includes(zh.match(/\d+ km/)[0]))
  show(d,0,'zh')
  assert.equal(fields.p.textContent,zh)
  assert(classes.has('visible'))
  show(d,.3)
  assert(!classes.has('visible'))
  show(d,.1)
  assert(!classes.has('visible'))
  while(d.t<7.4)d.tick()
  show(d,.01)
  assert.equal(fields.strong.textContent,'重新选择空隙')
  assert(classes.has('visible'))
  show(new Driver(10),.01)
  assert(!classes.has('visible'))
})

import {traffic} from '../src/traffic.js'
import {blockedView} from '../src/camera.js'

function orbitHarness(d){
  const canvas=Object.assign(new EventTarget(),{
    clientWidth:1440,clientHeight:900,style:{},getRootNode(){return this},
    setPointerCapture(){},releasePointerCapture(){}
  })
  canvas.ownerDocument=canvas
  const c=new PerspectiveCamera(38,1.6,.18,350)
  const view=rig(canvas,c,()=>{})
  const pointer=(type,x=700)=>canvas.dispatchEvent(Object.assign(new Event(type),
    {pointerType:'mouse',pointerId:1,buttons:type==='pointerup'?0:1,button:0,clientX:x,clientY:420}))
  const frame=(cars=traffic(d))=>view.update(cars[0],d,1/60,cars)
  frame()
  return {view,c,frame,pointer}
}

test('cockpit follows the left seat through a city turn, supports looking around and recenters',()=>{
  const d=journey('city')
  const {view,c,frame,pointer}=orbitHarness(d)
  view.move('cockpit')
  frame()
  const yaw=c.rotation.y,normal=c.fov
  assert.equal(c.near,.045)
  pointer('pointerdown')
  pointer('pointermove',470)
  pointer('pointerup',470)
  view.zoom(.78)
  frame()
  assert(Math.abs(c.rotation.y-yaw)>.4&&c.fov<normal)
  assert.equal(view.mode,'cockpit')
  view.center()
  frame()
  assert.equal(c.rotation.y,yaw)
  assert.equal(c.fov,normal)
  while(d.t<24){
    d.tick()
    if(Math.round(d.t/stepTime)%5)continue
    frame()
    const eye=local(d.pose,-.398,-.086)
    assert(c.position.distanceTo(new Vector3(eye.x,1.196,eye.z))<1e-6)
    assert(Math.abs(c.rotation.y+d.pose.h)<1e-6)
  }
  assert(Math.abs(c.rotation.y-yaw)>1.5)
  view.move('follow')
  frame()
  assert.equal(c.near,.18)
  assert.equal(c.fov,38)
  assert(c.position.y>3)
})

test('a 960 m origin shift on the first overhead transition frame keeps the car in view',()=>{
  const d=journey('highway')
  while(d.s<479.7)d.tick()
  const origin=d.track.origin
  const {view,c,frame}=orbitHarness(d)
  view.move('top')
  while(d.track.origin===origin)d.tick()
  assert.equal(d.track.origin-origin,960)
  for(let i=0;i<50;i++){
    frame()
    const p=new Vector3(d.pose.x,.59,d.pose.z)
    assert(c.position.distanceTo(p)<90)
    const q=p.project(c)
    assert(Math.abs(q.x)<1&&Math.abs(q.y)<1)
    d.tick()
  }
  assert(Math.abs(c.position.y-39.59)<.01)
})

test('blind zone indicators exclude oncoming traffic and roads below the car',()=>{
  const ego={x:3,z:5,h:Math.PI/2,y:0}
  const alongside=(x,z,y=0)=>({...local(ego,x,-z),type:'Sedan',y})
  const left=alongside(-3.75,5),right=alongside(3.75,2)
  assert.deepEqual(adjacentCars([ego,left,right]),[true,true])
  assert.deepEqual(adjacentCars([ego,{...left,h:ego.h+Math.PI},alongside(3.75,2,-7)]),[false,false])
  assert.deepEqual(adjacentCars([ego,alongside(-3.75,16),right]),[false,true])
})

test('an intervening truck raises the side orbit and a click does not replace the original angle',()=>{
  const d=new Driver(6)
  const {c,frame,pointer,view}=orbitHarness(d)
  const car=traffic(d)[0],other={x:3.82,z:car.z,h:0,y:0,type:'Cargo'}
  pointer('pointerdown')
  pointer('pointermove',699)
  const first=c.position.clone()
  frame([car])
  assert(first.distanceTo(c.position)<.01)
  pointer('pointermove',475)
  pointer('pointerup',475)
  for(let i=0;i<120;i++)frame([car])
  const eye=c.position.clone()
  assert.equal(view.mode,'free')
  assert(blockedView(eye,car,[other]))
  assert(!blockedView(eye,car,[{...other,y:-7}]))
  assert(!blockedView(eye,car,[{...other,x:-3.82}]))
  for(let i=0;i<40;i++)frame([car,other])
  assert(c.position.y>eye.y*2)
  assert(!blockedView(c.position,car,[other]))
  pointer('pointerdown')
  pointer('pointerup')
  for(let i=0;i<150;i++)frame([car])
  assert(c.position.distanceTo(eye)<.01)
})

test('2x cargo: box and rear SUV are on screen together during the stop',()=>{
  const d=new Driver(6)
  const {c,frame}=orbitHarness(d)
  let checks=0
  while(d.t<12){
    for(let i=0;i<3;i++)d.tick()
    frame()
    if(d.v>0||d.distance-d.followers[0].s>14)continue
    for(const p of [d.pose,d.followers[0],{x:0,z:-incidentActors(d).start}]){
      const point=new Vector3(p.x,.76,p.z).project(c)
      const y=450*(1-point.y)
      assert(point.z<1&&Math.abs(point.x)<1&&y>90&&y<790)
    }
    checks++
  }
  assert(checks>60)
})
