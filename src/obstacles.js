import * as T from 'three'
import {incidentActors} from './incident.js'
import {local,clamp} from './motion.js'

export function obstacles(scene){
  const root=new T.Group()
  scene.add(root)
  function mesh(parent,geometry,hex,x,y,s){
    const part=new T.Mesh(geometry,new T.MeshStandardMaterial({color:hex,roughness:.68}))
    part.position.set(x,y,-s)
    part.castShadow=part.receiveShadow=true
    parent.add(part)
    return part
  }
  const works=new T.Group(),caseBox=new T.Group(),crash=new T.Group()
  root.add(works,caseBox,crash)
  for(let i=0;i<19;i++){
    const s=411+i*3.5
    const x=-1.73+Math.max(0,6-i)*.57
    mesh(works,new T.BoxGeometry(.53,.085,.53),0x292c33,x,.05,s)
    mesh(works,new T.CylinderGeometry(.055,.23,.79,12),0xfb5911,x,.465,s)
    mesh(works,new T.CylinderGeometry(.095,.129,.15,12),0xfffcef,x,.614,s)
    if(i>=7&&i<=11){
      mesh(works,new T.BoxGeometry(.61,.9,3.36),i%2?0xff6331:0xeae8da,-1.13,.45,s)
    }
  }
  for(let j=0;j<7;j++)mesh(works,new T.BoxGeometry(.46,.58,.25),j%2?0xf05d10:0xf9f9ec,(j-3)*.46,.63,435)
  for(const sign of [-1,1]) mesh(works,new T.BoxGeometry(.12,.65,.12),0x3c4445,sign*1.29,.326,435)
  mesh(caseBox,new T.BoxGeometry(1.24,1.24,1.24),0xbb8041,0,0,0)
  for(const x of [-.38,.38]){
    mesh(caseBox,new T.BoxGeometry(.097,1.25,1.25),0x352a23,x,0,0)
    mesh(caseBox,new T.BoxGeometry(1.25,1.25,.097),0xb38e5b,0,0,x)
  }
  const loads=new T.Group()
  root.add(loads)
  function cargoOnDeck(d){
    let count=0
    for(const c of d.flow.vehicles){
      if(!c.loaded||Math.abs(c.s-d.distance)>270)continue
      if(count===loads.children.length)loads.add(caseBox.clone())
      const load=loads.children[count++]
      const p=d.track.at(c.s,c.offset)
      p.h+=c.angle
      const center=local(p,0,.62-c.length*.5)
      load.visible=true
      load.position.set(center.x,1.52,center.z)
      const e=d.event
      const loose=e.kind==='cargo'&&e.group?.[0]===c
      const u=loose?clamp((d.t-e.start)/2.5,0,1):0
      // The same load that triggers a longer headway rocks on the bed
      // before sliding off. Finish level so the release is continuous.
      load.rotation.set(0,-center.h,.1*Math.sin(6*Math.PI*u)*Math.sin(Math.PI*u),'YXZ')
    }
    for(let i=count;i<loads.children.length;i++)loads.children[i].visible=false
  }
  const shards=Array.from({length:22},(_,i)=>mesh(crash,new T.BoxGeometry(.09+(i%5)*.055,.05,.18),[0x36404b,0x73191a,0xb6c7d7][i%3],0,0,0))
  const lamps=[-1,1].map(x=>mesh(root,new T.SphereGeometry(.113,10,8),0xff8300,x*.7,.72,0))
  const anchor=(object,pose,offset=0)=>{
    const point=local(pose,0,-offset)
    object.position.set(point.x,0,point.z)
    object.rotation.y=-point.h
  }
  function live(d){
    const e=d.event
    const first=e.group?.[0]
    const {vehicles}=d.flow
    const cones=vehicles.find(c=>c.type==='Cones'&&Math.abs(c.s-d.distance)<310)
    const box=vehicles.find(c=>c.type==='Box'&&Math.abs(c.s-d.distance)<305)
    cargoOnDeck(d)
    const wreck=first?.hit!=null?first:null
    const disabled=e.kind==='disabled'&&first?.emergency
    works.visible=!!cones
    crash.visible=!!wreck
    caseBox.visible=!!box
    if(cones){
      anchor(works,d.track.at(cones.s,cones.offset),444)
      works.scale.x=cones.lane===0?-1:1
    }
    if(caseBox.visible){
      const age=box===e.obstacle?d.t-e.hit:3
      const slide=clamp(age/.56,0,1)
      const flight=Math.max(0,age-.34)
      const dropTime=Math.sqrt(.90/4.9)
      const bounce=flight<dropTime?.90-4.9*flight*flight:Math.max(0,1.72*(flight-dropTime)-4.9*(flight-dropTime)**2)
      const tilt=-Math.PI*2*clamp(flight/1.65,0,1)
      const s=box.s+1.74*(1-slide*slide*(3-2*slide))
      const p=d.track.at(s,box.offset)
      caseBox.position.set(p.x,.62*(Math.abs(Math.sin(tilt))+Math.abs(Math.cos(tilt)))+bounce,p.z)
      caseBox.rotation.set(tilt,-p.h+.4*clamp(flight,0,1),0,'YXZ')
    }
    if(wreck)anchor(crash,d.track.at(wreck.s,wreck.offset),0)
    const flash=disabled?first:wreck??cones
    if(flash){
      const pose=d.track.at(flash.s+(wreck||disabled?-flash.length*.5:11),flash.offset)
      for(const [i,lamp] of lamps.entries()){
        const p=local(pose,i?.73:-.73)
        lamp.position.set(p.x,wreck||disabled?(flash.type==='Cargo'?.59:.82):3.23,p.z)
      }
    }
    return {hit:wreck?d.t-wreck.hit:0,start:0}
  }
  return d=>{
    loads.visible=!!d.event
    root.visible=!!d.event||d.incident!=null&&d.incident<4
    if(!root.visible)return
    const {hit,start,blocked,actors}=d.event?live(d):incidentActors(d)
    if(!d.event){
      works.position.set(0,0,0)
      works.rotation.y=0
      works.scale.x=1
      crash.position.set(0,0,0)
      crash.rotation.y=0
      works.visible=d.incident===2
      caseBox.visible=blocked&&d.incident===1
      crash.visible=blocked&&(d.incident===0||d.incident===3)
    }
    if(!d.event&&caseBox.visible){
      const bounce=hit<.5?1.23-4.9*hit*hit:Math.max(0,1.65*(hit-.5)-4.9*(hit-.5)**2)
      const spin=-Math.PI*2*Math.min(1,hit/1.42)
      const extent=.62*(Math.abs(Math.sin(spin))+Math.abs(Math.cos(spin)))
      caseBox.position.set(.32*Math.sin(hit*2)*Math.max(0,1-hit),extent+bounce,-start-.7)
      caseBox.rotation.set(spin,.43,0,'YXZ')
    }
    if(crash.visible){
      for(const [i,p] of shards.entries()){
        const u=Math.min(1,hit*(1.6+i%4*.17))
        p.position.set(Math.sin(i*4.5)*(1+i%4*.24)*u,.05+u*(1-u)*(i%5),-start-5+Math.cos(i)*u*3)
        p.rotation.y=u*i*11
      }
    }
    for(const [i,p] of lamps.entries()){
      p.visible=crash.visible||works.visible||d.event?.kind==='disabled'&&d.event.group[0].emergency===true
      if(!p.visible)continue
      p.material.emissive.setHex(d.t%.78<.4?0xffa900:0x291002)
      if(d.event)continue
      const rear=actors.at(d.incident===3?-2:-1)
      const dx=(i?1:-1)*.73
      p.position.set(rear.x+dx*Math.cos(rear.h)-2.22*Math.sin(rear.h),works.visible?3.23:.82,
        rear.z+dx*Math.sin(rear.h)+(works.visible?2.5:2.19)*Math.cos(rear.h))
    }
  }
}
