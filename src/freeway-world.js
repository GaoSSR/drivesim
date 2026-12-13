import * as T from 'three'
import {Builder} from './geometry.js'
import {randomSource} from './surfaces.js'
import {local,mod} from './motion.js'
import {roadFrame} from './freeway.js'

const size=240
const median=-7.7
const grey=0xb5bfc2
const field=[0xaaab6e,0x989c53,0x9ca665,0x789356,0xb3ad7d,0x839956]
function groundCover(){
  const rand=randomSource(608)
  const count=512
  const data=new Uint8Array(count*count*4)
  for(let i=0;i<count*count;i++){
    const x=i%count,y=i>>9
    const grain=208+60*(rand()-rand())+12*Math.sin(x*Math.PI/8)+6*Math.sin(y*Math.PI/64)
    data.set([grain-10,grain,grain-18,255].map(v=>Math.min(v,255)),i*4)
  }
  const texture=new T.DataTexture(data,count,count)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.generateMipmaps=true
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.anisotropy=4
  texture.needsUpdate=true
  return texture
}
const grass=groundCover()
const verge=new T.MeshLambertMaterial({color:0x8f9f62,map:grass,side:T.DoubleSide})
const hills=new T.MeshLambertMaterial({color:0x647e55,map:grass})
const plots=field.map(color=>new T.MeshLambertMaterial({color,map:grass,side:T.DoubleSide}))
const shared=new Set([verge,hills,...plots])
const vane=new T.ConeGeometry(.44,10,5)
const steel=new T.MeshStandardMaterial({color:0xe5e9ed})

function sign(b,p,limit,index){
  const c=document.createElement('canvas')
  c.width=limit?320:768
  c.height=320
  const ctx=c.getContext('2d')
  ctx.textAlign='center'
  if(limit){
    ctx.fillStyle='white'
    ctx.beginPath();ctx.arc(160,160,158,0,Math.PI*2);ctx.fill()
    ctx.strokeStyle='#d12221';ctx.lineWidth=26
    ctx.beginPath();ctx.arc(160,160,142,0,Math.PI*2);ctx.stroke()
    ctx.font='bold 132px Arial'
    ctx.fillStyle='#17191e'
    ctx.fillText('120',160,204)
  }else{
    ctx.fillStyle='#08744e'
    ctx.fillRect(0,0,768,320)
    ctx.strokeStyle=ctx.fillStyle='white';ctx.lineWidth=7
    ctx.strokeRect(10,10,748,300)
    const [label,sub]=[
      ['临 江 方 向','LINJIANG    ↑'],['保持车距','KEEP DISTANCE'],
      ['青 岚 方 向','QINGLAN    ↑'],['请勿占用应急车道','KEEP SHOULDER CLEAR']
    ][mod(index/4,4)]
    ctx.font='600 76px "PingFang SC",sans-serif'
    ctx.fillText(label,384,129,690)
    ctx.font='500 53px Arial'
    ctx.fillText(sub,384,237,680)
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  const panel=new T.Mesh(new T.PlaneGeometry(limit?1.64:6.72,limit?1.64:2.8),
    new T.MeshBasicMaterial({map,transparent:limit,alphaTest:limit?.4:0}))
  panel.position.set(p.x,limit?2.95:4.35,p.z)
  panel.rotation.y=-p.h
  panel.material.userData.ownTexture=true
  b.group.add(panel)
  for(const x of limit?[0]:[-2.15,2.15])b.add('pole',local(p,x,.14),1.88,.15,4.5,.15,grey)
  if(!limit)b.box(local(p,0,.085),4.35,6.73,2.82,.14,0x78878b)
}
function turbine(b,p,rotors){
  b.add('pole',p,11,1.4,29,1.4,0xdededa)
  b.box(p,25.5,1.65,1.5,3,0xf1f3f1)
  const blades=new T.Group()
  blades.position.set(p.x,25.5,p.z+1.62)
  for(let i=0;i<3;i++){
    const a=Math.PI*2*i/3
    const blade=new T.Mesh(vane,steel)
    blade.rotation.z=a
    blade.position.set(-5*Math.sin(a),5*Math.cos(a),0)
    blades.add(blade)
  }
  b.group.add(blades)
  rotors.push(blades)
}
function rail(b,fn,x,dir){
  for(const [a,z,h,k,m] of [[0,.07,.51,.64,b.edge],[.07,0,.64,.72,b.under],[0,.08,.72,.84,b.edge]]){
    b.strip(fn,0,size,x+a*dir,x+z*dir,h,m,k,4)
  }
  for(let s=0;s<size;s+=4){
    b.box(local(fn(s),x-dir*.08),.4,.13,.84,.15,0x78888d)
    if(s%12===0)b.box(local(fn(s),x+dir*.11),.81,.08,.14,.13,dir>0?0xf3b338:0xf8f9fa)
  }
}
function landscape(b,fn,dir,index,rotors){
  const x=dir===1?12.90:-28.30
  const slope=dir*x
  b.strip(fn,0,size,x,dir*(slope+5),-.04,b.verge,-1.4,4)
  b.strip(fn,0,size,dir*(slope+5),dir*340,-1.4,b.verge,-1.4,6)
  // Agricultural plots are broken up by cuttings, wind farms and acoustic screens.
  const district=mod(Math.floor(index/2)+(dir>0?0:2),5)
  for(let i=0;i<6;i++){
    const p=fn(20+i*40)
    for(let j=0;j<3;j++){
      const start=dir*(slope+6+j*32)
      const plot=plots[Math.floor(b.rand()*field.length)]
      b.strip(fn,i*40+.3,i*40+39.7,start,start+dir*31.7,-1.33,plot,-1.33,4)
    }
    const q=local(p,dir*(slope+135+45*b.rand()))
    const hill=new T.Mesh(new T.SphereGeometry(1,20,10),b.hills)
    hill.position.set(q.x,-5,q.z)
    hill.scale.set(49+21*b.rand(),18+b.rand()*33,64)
    b.group.add(hill)
    if(district===1&&i%2===0)turbine(b,local(p,dir*(slope+41)),rotors)
    if(district===3&&i%3===0){
      const farm=local(p,dir*(slope+34))
      b.box(farm,1.15,19,5,26,0xceccc1)
      b.box(farm,3.83,20,.48,27,0x6c889a)
      for(let k=-1;k<=1;k++) b.box(local(farm,-dir*9.55,k*7),.65,.13,4.1,5.4,0x6b8090)
    }
    if(district!==1&&b.rand()>.28)b.tree(local(p,dir*(slope+7+b.rand()*8)),.82+b.rand()*.38)
  }
  if(district===2)for(let s=0;s<size;s+=4){
    const p=local(fn(s+2),x+dir*.72)
    b.box(p,.62,.18,1.84,4.02,0x89a2ab)
    b.box(p,2.12,.13,1.22,4.02,0xa6c9d1)
    b.box(local(p,0,-2),1.29,.22,3.1,.14,0x5f727a)
    for(const y of [.53,1.51,2.72])b.box(p,y,.22,.066,4.06,0x5f727a)
  }
}

function segment(index,pier){
  const group=new T.Group(),rotors=[]
  const base=index*size
  const b=new Builder(group,-1.4,pier,index*18919)
  const fn=t=>roadFrame(base+t,base)
  b.verge=verge
  b.hills=hills
  const yellow=new T.MeshLambertMaterial({color:0xffc14b,side:T.DoubleSide})
  for(const dir of [1,-1]){
    const x=dx=>median+dir*(dx-median)
    const [l,r]=[x(-6.69),x(12.90)].sort((a,z)=>a-z)
    b.strip(fn,0,size,l,r,0,b.asphalt)
    b.strip(fn,0,size,x(-5.735),x(-5.54),.019,yellow)
    b.lane(fn,0,size,x(9.42),0)
    for(const dx of [-1.875,1.875,5.625]){
      for(let s=0;s<size;s+=15)b.strip(fn,s,s+6,x(dx)-.085,x(dx)+.085,.023,b.paint)
    }
    for(const dx of [-3.75,0,3.75,7.5])b.track(fn,0,size,x(dx),0)
    for(let s=0;s<size;s+=2)b.mark(local(fn(s),x(9.77)),.024,.19,.35,0xb7b8b5)
    rail(b,fn,x(12.72),-dir)
    rail(b,fn,x(-6.34),dir)
    landscape(b,fn,dir,index,rotors)
  }
  b.strip(fn,0,size,-8.72,-6.68,.02,b.verge)
  for(let s=0;s<size;s+=2){
    const p=local(fn(s),median)
    b.box(p,.65,.18,1.28,.22,0x647475)
    b.box(p,1.07,.62,.8,.12,s%10===0?0x397565:0x356355)
  }
  if(mod(index,3)===0)sign(b,local(fn(61),14.03),true)
  if(mod(index,4)===0)sign(b,local(fn(154),17.23),false,index)
  for(let s=0;s<size;s+=24){
    const p=local(fn(s),13.06)
    b.box(p,.49,.14,1.13,.14,0xf0eee4)
    b.box(p,.81,.15,.32,.16,0x303539)
    b.box(local(p,0,-.1),.81,.11,.14,.04,0xfaffff)
  }
  b.finish()
  return {group,rotors,base}
}

// Fixed-size working set. Dispose per-sector buffers when the next one arrives,
// keeping shared instanced units and pavement textures alive.
function release({group}){
  group.removeFromParent()
  const mats=new Set()
  group.traverse(obj=>{
    if(!obj.isMesh)return
    if(obj.isInstancedMesh){
      obj.dispose()
      if(obj.name==='tree')obj.geometry.dispose()
    }else if(obj.geometry!==vane)obj.geometry.dispose()
    if(obj.material!==steel&&!shared.has(obj.material))mats.add(obj.material)
  })
  for(const m of mats){
    if(m.userData.ownTexture)m.map.dispose()
    m.dispose()
  }
}
export function freewayWorld(pier){
  const group=new T.Group(),active=new Map()
  function prepare(center){
    for(const [n,chunk] of active)if(Math.abs(n-center)>2){
      release(chunk)
      active.delete(n)
    }
    for(let n=center-2;n<=center+2;n++){
      if(!active.has(n)){
        const chunk=segment(n,pier)
        active.set(n,chunk)
        group.add(chunk.group)
      }
    }
  }
  prepare(0)
  return {group,update(d){
    prepare(Math.floor(d.distance/size))
    for(const {base,group:obj,rotors} of active.values()){
      obj.position.z=d.track.origin-base
      for(const rotor of rotors)rotor.rotation.z=d.t*.81+rotor.position.x
    }
  }}
}
