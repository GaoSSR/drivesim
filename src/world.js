import * as T from 'three'
import { axis, lower, tangent, corner } from './traffic.js'
import { Builder } from './geometry.js'
import {frontage} from './blocks.js'
import { block, express, local, rotate } from './motion.js'
import {crossings,span} from './district.js'

function foot(b,p,width,height,scaleX,scaleZ=1) {
  if(Math.abs(Math.abs(p.x)-48)<7.5+width) return
  b.add('pier',p,b.ground,scaleX,height/13.8,scaleZ)
}

function expressway(b,fn,y,joined) {
  const [a,z]=[-270,270], extent=13.3
  b.strip(fn,a,z,-extent,extent,y,b.asphalt)
  b.strip(fn,a,z,-extent,extent,y-1.2,b.under)
  for(const sign of [-1,1]) {
    b.barrier(fn,a,z,sign*.12,y,sign)
    b.lane(fn,a,z,sign*.92,y)
    b.lane(fn,a,z,sign*12.32,y)
    for(const x of [4.72,8.52]) b.lane(fn,a,z,sign*x,y,true)
    for(const x of [2.82,6.62,10.42]) {
      b.track(fn,a,z,sign*x,y)
      for(let t=-221;t<240;t+=57){
        const p=local(fn(t),sign*x)
        b.arrow({...p,h:p.h+(sign===1?0:Math.PI)},y)
      }
    }
    const sections=joined&&sign===1?[[a,-48],[48,z]]:[[a,z]]
    for(const [start,end] of sections) {
      b.barrier(fn,start,end,sign*extent,y,-sign)
      for(let t=start+10;t<end;t+=36){
        if(y<0&&Math.abs(Math.abs(t)-102.8)<extent+.4)continue
        b.lamp(local(fn(t),sign*(extent-.1)),y,-sign)
      }
    }
    for(let t=-240;t<=240;t+=24) {
      if(joined && (Math.abs(Math.abs(t)-102.8)<17 || Math.abs(t-(fn(0).x<0?19:-19))<15)) continue
      foot(b,local(fn(t),sign*6.7),2,y-1.2-b.ground,1.45)
    }
  }
}

// Fill the tapered painted area between the through lanes and the elevated ramp.
function gore(b,i,sign) {
  const base = tangent(i,sign*express.half)
  for(let k=0;k<18;k+=.25) {
    const w=59.5-Math.sqrt(59.5**2-(k+.25)**2)
    b.mark(local(base,13.29+w/2,sign*(k+.125)), -.014,w+.08,.265,0x8d8e90)
  }
  for(let t=-6;t<18;t+=2) {
    const width=1.54+(t>0 ? 59.5-Math.sqrt(59.5**2-t*t) : 0)
    for(const side of [-1,1]){
      const p=local(base,12.51+width*(side===1?.75:.25),sign*t)
      b.mark({...p,h:p.h-sign*side*.42},.034,width*.553,.14)
    }
  }
  const tip=local(base,14.49,sign*18)
  b.box(tip,.36,2.97,1.1,.59,0xc2cbd1)
  for(const offset of [-1,-.5,0,.5,1]) b.box(local(tip,offset,-sign*.304),.52,.23,.55,.04,0xefb446)
}

function ramp(b) {
  const {at,length,quarter,straight}=express
  b.strip(at,0,length,-2.5,6.55,0,b.asphalt)
  b.strip(at,0,length,-2.5,6.55,-1.2,b.under)
  b.barrier(at,0,length,6.55,0,-1)
  for(const x of [-1.93,1.91,5.72]) b.lane(at,0,length,x,0,x===1.91)
  for(const x of [0,3.82]) b.track(at,0,length,x,0)
  const cut=express.radius*Math.asin(18/59.5)
  for(let i=0;i<4;i++){
    const t=i*quarter
    if(i%2===0) {
      b.barrier(at,t+straight+cut,t+quarter-cut,-2.5,0,1)
      gore(b,i,1)
      gore(b,i,-1)
    } else b.barrier(at,t-cut,t+quarter-cut,-2.5,0,1)
    for(const s of [21,80,128]) for(const x of [0,3.82]) b.arrow(at(t+s,x),0)
    for(let s=0;s<quarter;s+=quarter/4) b.lamp(at(t+s+6,6.42),0,-1)
    for(let j=0;j<7;j++){
      const p=at(t+j*quarter/7,2)
      if(Math.abs(p.z+19)<12) continue
      foot(b,p,1.85,13.8,1)
    }
  }
}

function highway(b) {
  b.groundPlane(new T.MeshLambertMaterial({color:0xbec5c9}))
  for(let i=0;i<4;i++) expressway(b,t=>tangent(i,t),i%2?-7:0,i%2===0)
  ramp(b)
  b.strip(lower,-250,250,-8.75,8.75,-7,b.asphalt)
  b.strip(lower,-250,250,-8.75,8.75,-8.2,b.under)
  for(const sign of [-1,1]) {
    b.barrier(lower,-250,250,sign*8.75,-7,-sign)
    b.lane(lower,-250,250,sign*7.95,-7)
    b.lane(lower,-250,250,sign*4.13,-7,true)
    b.lane(lower,-250,250,sign*.22,-7)
  }
  for(let i=-219;i<220;i+=25) foot(b,lower(i),1,6.8,1.66)
  for(const x of [-48,48]) {
    const fn=t=>axis(x,-t)
    b.strip(fn,-240,240,-7.4,7.4,-14.97,b.asphalt)
    for(const k of [-1,1]){
      b.lane(fn,-240,240,3.48*k,-14.97,true)
      b.lane(fn,-240,240,.14*k,-14.97)
      b.box(axis(x+8.5*k),-14.96,2.2,.09,480,0xd5d6d3)
      for(let z=-165;z<170;z+=26){
        if(Math.abs(Math.abs(z)-102.8)>14&&Math.abs(z+19)>9)b.lamp(axis(x+7.85*k,z),-15,-k)
      }
    }
  }
  for(const dir of [-1,1]){
    for(const [j,z] of [-60,4,33,62].entries()){
      frontage(b,dir*27,-z,-dir,24,6+(j*3)%7,j)
    }
    for(let z=-74;z<76;z+=17){
      if(Math.abs(z+19)<14)continue
      b.tree(axis(dir*38,z),.93)
      b.tree(axis(dir*59,z),.82)
    }
    for(const z of [-59,6,47])frontage(b,dir*132,-z,dir,32,8+Math.floor(6*b.rand()),2)
  }
  for(let i=0;i<4;i++) {
    for(let j=-5;j<=5;j++) {
      const p=rotate(axis(159+17*b.rand(),j*31),i*Math.PI/2)
      if(Math.abs(Math.abs(p.x)-102.8)<29||Math.abs(Math.abs(p.z)-102.8)<29||
         Math.abs(Math.abs(p.x)-48)<23||Math.abs(p.z+19)<23) continue
      b.building(p,22,18+9*b.rand(),18+47*b.rand())
    }
  }
}

function plaza(b,x,z,w,d) {
  const radius=6.5, shape=new T.Shape()
  shape.moveTo(-w/2+radius,-d/2)
  for(let i=0;i<4;i++) {
    const dx=(i===0||i===1?1:-1)*(w/2-radius), dz=(i<2?-1:1)*(d/2-radius)
    shape.absarc(dx,dz,radius,(i-1)*Math.PI/2,i*Math.PI/2,false)
  }
  const g=new T.ExtrudeGeometry(shape,{depth:.14,bevelThickness:.022,bevelSize:.035,bevelSegments:2})
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color:0xcfd3d5}))
  mesh.rotation.x=-Math.PI/2
  mesh.position.set(x,0,z)
  mesh.receiveShadow=true
  b.group.add(mesh)
  for(let a=-w/2+8;a<w/2-6;a+=8) {
    b.mark(axis(x+a,z),.165,.036,d-.5,0xadb1b3)
    for(const sign of [-1,1]){
      const p=axis(x+a,z+sign*(d/2-3))
      b.box(p,.166,2,.03,2,0x707b6a)
      b.tree(p,.67+.28*b.rand())
    }
  }
  for(let a=-d/2+8;a<d/2-6;a+=8) {
    b.mark(axis(x,z+a),.165,w-.5,.036,0xadb1b3)
    for(const sign of [-1,1]) {
      const p=axis(x+sign*(w/2-3),z+a)
      b.box(p,.166,2,.03,2,0x707b6a)
      b.tree(p,.64+.28*b.rand())
    }
  }
  if(x||z) {
    for(const off of [-1,1]) b.building(axis(x+w*.215*off,z),w*.38,d*.68,12+b.rand()*23)
  } else {
    b.box(axis(0),.24,47,.22,47,0x87977b)
    for(let j=0;j<25;j++) b.tree(axis(b.rand()*40-20,b.rand()*40-20),.86)
  }
}

function streets(b,grid){
  const reach=grid?span+205:260
  b.strip(t=>axis(0,-t),-reach,reach,-reach,reach,0,b.asphalt,0,26)
  if(grid){
    const cells=[-span-99,-span/2,span/2,span+99]
    const size=x=>Math.abs(x)>span?175.6:span-22.4
    for(const x of cells)for(const z of cells)plaza(b,x,z,size(x),size(z))
  }else for(const x of [-120,0,120]) for(const z of [-120,0,120])plaza(b,x,z,x?131.6:63.6,z?131.6:63.6)
  const lights=[]
  for(let i=0;i<(grid?crossings.length:4);i++) {
    const point=grid?crossings[i]:corner(i)
    for(let side=0;side<4;side++) {
      const origin={...point,h:point.h+side*Math.PI/2}
      const edge=local(origin,0,-span)
      const inside=grid?Math.max(Math.abs(edge.x),Math.abs(edge.z))<span+1:side===0||side===1
      const stop=inside?(grid?span/2:block):184
      const fn=t=>local(origin,0,t)
      for(const k of [-1,1]){
        b.mark(local(origin,k*.14,-(stop+17)/2),.015,.115,stop-17,0xf3be45)
        b.lane(fn,-stop,-17,k*10.59,0)
        for(const x of [3.68,7.12]) b.lane(fn,-stop,-17,k*x,0,true)
      }
      b.mark(local(origin,5.48,-17.55),.027,10.16,.41)
      for(let j=-10;j<=10;j++) b.mark(local(origin,j,-14.6),.022,.52,3.68)
      const left=side===0?(grid?(point.bend?2:0):1):0
      for(let j=left;j<3;j++) b.arrow(local(origin,2+j*3.45,-25.5),0)
      for(let j=0;j<left;j++) {
        const turn=local(origin,j*3.45)
        b.mark(local(turn,2,-25.6),.038,.26,3.2)
        b.mark(local(turn,1.52,-24.13),.038,1.17,.26)
        b.triangle(local(turn,1.21,-23.61),local(turn,1.21,-24.65),local(turn,.36,-24.13),.038)
      }
      const post=local(origin,11.76,-18.6)
      b.add('pole',post,2.91,.176,5.8,.176,0x515b64)
      b.box(local(post,-3.99),5.74,8.02,.164,.164,0x56616b)
      const pos=local(post,-6.55)
      b.box(pos,5.35,2.15,.68,.32,0x182431)
      for(let k=0;k<3;k++) {
        const p=local(pos,(k-1)*.64,-.162)
        const bulb=new T.Mesh(new T.SphereGeometry(.208,12,8),new T.MeshBasicMaterial())
        bulb.position.set(p.x,5.35,p.z)
        lights.push({i,side,k,bulb})
        b.group.add(bulb)
      }
      b.lamp(local(origin,11.8,-34),.17,-1)
    }
  }
  return driver=>{
    for(const {i,side,k,bulb} of lights) {
      const light=driver.signal(i,side)
      bulb.material.color.setHex(k===light?[0xff3527,0xffb215,0x41ff9e][k]:0x34414a)
    }
  }
}

export function buildWorld(isCity,pier,grid=false) {
  const group=new T.Group()
  const builder=new Builder(group,isCity?0:-15,pier)
  const update=isCity?streets(builder,grid):highway(builder)
  builder.finish()
  return {group,update}
}
