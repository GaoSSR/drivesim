import * as T from 'three'
import {Builder} from './geometry.js'
import {axis} from './traffic.js'
import {corridor,road,avenue,period,width,junctions,ease,crossPhase,ramps} from './corridor.js'
import {underpasses,serviceRoads} from './trip-traffic.js'
import {local} from './motion.js'
import {roadside} from './blocks.js'

const main=s=>axis(0,-s)
const lane=s=>corridor.at(s,width)
const concrete=0xb9c1c8
const yellow=0xffc040

// Build each sign from a local canvas so labels remain crisp at approach distance.
function sign(b,s,x,text,caption,green=true){
  const c=document.createElement('canvas')
  c.width=768;c.height=300
  const ctx=c.getContext('2d')
  ctx.fillStyle=green?'#087553':'#1b5eab'
  ctx.fillRect(0,0,768,300)
  ctx.lineWidth=6
  ctx.strokeStyle=ctx.fillStyle='#fff'
  ctx.strokeRect(10,10,748,280)
  ctx.textAlign='center'
  ctx.font='600 85px "PingFang SC",sans-serif'
  ctx.fillText(text,384,134,697)
  ctx.font='500 54px Arial'
  ctx.fillText(caption,384,232,680)
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const panel=new T.Mesh(new T.PlaneGeometry(6.4,2.5),new T.MeshBasicMaterial({map,transparent:true}))
  panel.position.set(x,6.27,-s+.13)
  const board=new T.Mesh(new T.BoxGeometry(6.52,2.62,.21),new T.MeshStandardMaterial({color:0x54616b,transparent:true}))
  board.position.set(x,6.27,-s)
  const beam=new T.Mesh(new T.BoxGeometry(7.4,.25,.24),new T.MeshStandardMaterial({color:0x8693a2,transparent:true}))
  beam.position.set(x,6.36,-s-.25)
  b.group.add(panel,board,beam)
  b.signs.push({s,parts:[panel,board,beam]})
  b.add('pole',axis(x+3.63,-s-.25),3.3,.24,6.6,.24,0x8894a2)
}

function motorway(b,a,end){
  b.strip(main,a,end,-22.98,2.73,0,b.asphalt)
  b.strip(main,a,end,-22.98,2.73,-1.17,b.under)
  for(const [x,dir] of [[-22.98,1],[-10.63,-1],[-9.61,1]]) b.barrier(main,a,end,x,0,dir)
  b.strip(main,a,end,-10.63,-9.61,.27,b.edge)
  for(const x of [-22.15,-11.01,-9.2]) b.lane(main,a,end,x,0)
  for(const x of [-18.33,-14.51,-5.73,-1.91]) b.lane(main,a,end,x,0,true)
  for(const x of [0,-width,-width*2,-12.6,-16.42,-20.24]){
    b.track(main,a,end,x,0)
    for(let s=a+39;s<end;s+=85) b.arrow(axis(x,-s,x< -10?Math.PI:0),0)
  }
  for(let s=a+16;s<end;s+=32){
    if(!underpasses.some(p=>Math.abs(s-p)<13)){
      for(const x of [-16.7,-3.6])b.add('pier',axis(x,-s),-14,1.65,12.85/13.8,1.3)
    }
    b.lamp(axis(-10.12,-s),.23,1)
    b.lamp(axis(-22.81,-s),0,1)
    b.box(axis(-10.12,-s),7.98,4.7,.12,.35,0x89939c)
  }
  for(let s=a+2;s<end;s+=4)b.box(axis(-10.12,-s),1.15,.17,1.05,.43,0x456056)
}

function link(b,from,to){
  b.strip(lane,from,to,-2.65,2.73,-.004,b.asphalt)
  b.strip(lane,from,to,-2.65,2.73,-1.17,b.under)
  b.barrier(lane,from,to,2.73,0,-1)
  b.lane(lane,from,to,1.91,0)
  b.track(lane,from,to,0,0)
  for(let s=from+14;s<to;s+=36){
    b.lamp(local(lane(s),2.56),0,-1)
    const p=lane(s)
    if(underpasses.some(center=>Math.abs(-p.z-center)<13))continue
    const roadBelow=serviceRoads.find(([x])=>Math.abs(p.x-x)<5.6)
    if(roadBelow){
      const [x]=roadBelow
      for(const dir of [-1,1])b.add('pier',axis(x+dir*6,p.z),-14,.64,12.1/13.8,1)
      b.box(axis(x,p.z),-1.54,14,.76,1.96,concrete)
    }else b.add('pier',p,-14,.7,12.83/13.8,1)
  }
  for(let s=from+22;s<to;s+=54)b.arrow(lane(s),0)
}

function taper(b,start,dir){
  const fn=s=>axis(0,-(start+dir*s),dir<0?Math.PI:0)
  const edge=t=>axis(2.73+width*(1-ease(t/ramps.taper)),-(start+dir*t),dir<0?Math.PI:0)
  for(let i=0;i<ramps.taper;i++){
    const x=2.73+width*(1-ease(i/ramps.taper))
    b.mark(axis((x+2.66)*.5,-(start+dir*(i+.5))),-.006,x-2.64,1.02,0x838589)
  }
  b.barrier(edge,0,ramps.taper,0,0,-dir)
  b.lane(edge,0,ramps.taper,-dir*.82,0)
  for(let i=2;i<55;i+=4) b.mark(local(fn(i),dir*2.04),.032,.21,1.9)
}

function underpass(b,s){
  const fn=x=>axis(x,-s,Math.PI/2)
  b.strip(fn,-240,240,-8.5,8.5,-7,b.asphalt)
  b.strip(fn,-240,240,-8.5,8.5,-8.17,b.under)
  for(const k of [-1,1]){
    b.barrier(fn,-240,240,k*8.5,-7,-k)
    for(const x of [.18,4.14,7.74]) b.lane(fn,-240,240,k*x,-7,x===4.14)
    for(let x=-202;x<220;x+=31) {
      if((x< -26||x>7)&&Math.abs(x-lane(s-k*8.35).x)>8)b.lamp(local(fn(x),k*8.35),-7,-k)
    }
    for(const x of [-202,-171,-140,-109,-78,-47,-25.6,5.1,19.4,46,77,108,139,170,201]){
      b.add('pier',local(fn(x),4*k),-14,1,5.83/13.8,1)
    }
  }
}

// Cross streets have independent signal phases and actual stop bars.
function intersection(b,s,i,lights){
  for(const dir of [-1,1]){
    const edge=avenue-1.91
    const f=x=>axis(edge+dir*x,-s,dir*Math.PI/2)
    const end=dir===1?149:49
    b.strip(f,13.4,end,-8.3,8.3,0,b.asphalt)
    if(dir===-1){
      b.box(axis(21,-s),5.4,16,.9,18,concrete)
      for(const side of [-1,1])b.box(axis(21,-s+8.6*side),2.6,16,5.2,.65,concrete)
      b.box(axis(13,-s),2.6,.25,5.2,17,0x2c3643)
    }
    for(const k of [-1,1]){
      b.lane(f,15,end,k*3.92,0,true)
      b.lane(f,15,end,k*7.65,0)
      b.mark(local(f((end+15)/2),k*.12),.018,.13,end-15,0xf9bf3c)
    }
    for(let j=-7;j<=7;j++)b.mark(local(f(13.5),j),.027,.55,3.1)
    b.mark(local(f(15.5),-4),.032,7.55,.34)
    for(let j=-11;j<=11;j++) b.mark(axis(edge+j,-s+12*dir),.03,.55,3.7)
    b.mark(axis(edge+dir*5.9,-s+dir*15),.036,11.2,.4)
    for(let k=0;k<3;k++)b.arrow(axis(edge+dir*(k+.5)*width,-s+dir*27,dir>0?0:Math.PI),0)
    for(const [base,cross] of [[axis(edge,-s+16*dir,dir>0?0:Math.PI),false],[axis(edge-16*dir,-s,dir*Math.PI/2),true]]){
      const x=cross?8.75:12.4
      b.add('pole',local(base,x),2.92,.19,5.84,.19,0x505965)
      b.box(local(base,x-4.35),5.76,8.83,.16,.16,0x505965)
      const box=local(base,x-6.95)
      b.box(box,5.29,2.33,.87,.33,0x132028)
      for(let j=0;j<3;j++){
        const p=local(box,(j-1)*.69,-.17)
        const lamp=new T.Mesh(new T.SphereGeometry(.232,14,8),new T.MeshBasicMaterial())
        lamp.position.set(p.x,5.28,p.z)
        lights.push({i,cross,j,lamp})
        b.group.add(lamp)
      }
    }
  }
}

function cityBlock(b,lights){
  const x=avenue-1.91
  b.box(axis(120,-1510),-.74,185,1.39,646,0xc7ced1)
  b.strip(s=>axis(x,-s),ramps.cityStart,ramps.cityEnd,-13.6,13.6,0,b.asphalt)
  for(const [a,z] of [[1190,1295],[1325,1495],[1525,1695],[1725,1836]]){
    for(const dir of [-1,1]){
      b.mark(axis(x+dir*.13,-(a+z)*.5),.017,.135,z-a,0xfbb639)
      const fn=t=>axis(x,-t)
      for(let k=1;k<=3;k++) b.lane(fn,a,z,k*width*dir,0,k!==3)
      b.box(axis(x+dir*16.38,-(a+z)*.5),.062,7.6,.17,z-a+10,0xd6d6d4)
      b.box(axis(x+dir*12.7,-(a+z)*.5),.133,.23,.22,z-a+10,0xb0b4ba)
      for(let j=a+5;j<z-2;j+=9){
        const p=axis(x+dir*14.29,-j)
        b.box(p,.15,2.1,.043,2.1,0x717966)
        b.tree(p,.86+.25*b.rand())
      }
      for(let j=a+12;j<z;j+=33)b.lamp(axis(x+dir*13.14,-j),.15,-dir)
      for(let j=a+17;j<z-6;j+=33){
        const base=axis(x+dir*27.6,-j)
        b.building(base,14,26,12+35*b.rand())
        b.box(axis(x+dir*20.15,-j),3.77,2.4,.45,25,dir>0?0x3f687a:0xbd7250)
        for(let n=-9;n<=9;n+=4)b.box(axis(x+dir*20,-j+n),1.84,.4,3.68,.4,concrete)
        if(dir>0) b.building(axis(x+59,-j),31,29,32+39*b.rand())
      }
    }
  }
  for(const [i,s] of junctions.entries()) intersection(b,s,i,lights)
  sign(b,1247,avenue+7.84,'滨河大道','BINHE AVE  ↑',false)
  sign(b,1612,avenue+7.84,'科创路口','KECHUANG RD  ↑',false)
}

export function corridorWorld(pier){
  const group=new T.Group(),chunks=[],lights=[]
  function chunk(mid,span,ground,build){
    const sub=new T.Group()
    const b=new Builder(sub,ground,pier,Math.round(mid*10))
    b.signs=[]
    build(b)
    b.finish()
    group.add(sub)
    chunks.push({mid,span,sub,signs:b.signs})
  }
  for(let i=0;i<8;i++){
    const a=i*255
    chunk(a+127.5,128,-14,b=>{
      motorway(b,a,a+255)
      roadside(b,a)
      for(const p of underpasses) if(p>=a&&p<a+255)underpass(b,p)
    })
  }
  chunk(118,146,-14,b=>{
    link(b,0,ramps.mergeEnd)
    b.lane(main,ramps.mergeStart,ramps.mergeEnd,1.91,0,true)
    taper(b,ramps.mergeEnd,1)
    sign(b,96,2.63,'主路合流','←  MERGE')
    for(let j=105;j<218;j+=52) b.arrow(axis(3.82,-j,-.48),0)
  })
  chunk(499,250,-14,b=>{
    b.barrier(main,299,670,2.73,0,-1)
    b.lane(main,280,682,1.91,0)
    taper(b,ramps.exitStart,-1)
    sign(b,532,-1.13,'市区方向','CITY  500 m ↗')
    for(let j=311;j<682;j+=31)b.lamp(axis(2.58,-j),0,-1)
  })
  chunk(965,234,-14,b=>{
    link(b,ramps.exitStart,ramps.cityStart)
    b.lane(main,ramps.exitStart,ramps.exitEnd,1.91,0,true)
    b.lane(lane,ramps.exitEnd,ramps.cityStart,-1.91,0)
    b.barrier(lane,1016,1190,-2.65,0,1)
    sign(b,803,2.63,'出口  18','EXIT  ↗')
    sign(b,1100,lane(1100).x-.43,'前方城区','CITY  200 m',false)
  })
  chunk(1510,535,-14,b=>{
    // Join the two overlapping deck edges up to the start of each nose barrier.
    for(const [from,to] of [[1006,1016],[2034,2040]]){
      b.strip(main,from,to,2.69,4.95,-.008,b.asphalt)
      b.strip(main,from,to,2.69,4.95,-1.16,b.under)
      for(let s=from+1;s<to;s+=2){
        const span=lane(s).x-4.82
        if(span>.3)b.mark(axis(1.91+span*.5,-s,s<1500?-.57:.57),.033,span,.16)
      }
    }
    b.barrier(main,1016,2034,2.73,0,-1)
    b.lane(main,990,2059,1.91,0)
    for(let j=1030;j<2030;j+=34)b.lamp(axis(2.56,-j),0,-1)
  })
  chunk(1510,331,0,b=>cityBlock(b,lights))
  chunk(1938,111,-14,b=>{
    link(b,ramps.cityEnd,period)
    b.barrier(lane,ramps.cityEnd,2034,-2.65,0,1)
    b.lane(lane,ramps.cityEnd,2059,-1.91,0)
    sign(b,1955,lane(1955).x-.43,'高架入口','EXPRESSWAY  ↑')
  })
  return {group,update(d){
    for(const {sub,mid,span,signs} of chunks){
      const offset=Math.round((d.distance-mid)/period)*period
      sub.position.z=-offset
      sub.visible=Math.abs(mid+offset-d.distance)<span+245
      for(const {s,parts} of signs){
        const delta=d.distance-s-offset
        const alpha=1-T.MathUtils.smoothstep(delta,-1,3)+T.MathUtils.smoothstep(delta,30,40)
        for(const part of parts){
          part.visible=alpha>.01
          part.material.opacity=alpha
        }
      }
    }
    for(const {i,cross,j,lamp} of lights){
      const elapsed=d.t-(d.crossings.get(i)?.start??d.t)
      const green=!crossPhase(d,i)||d.released.has(i)
      const active=cross?(green?0:elapsed<4?2:elapsed<6?1:0):green?2:0
      lamp.material.color.setHex(active===j?[0xff3225,0xffae1e,0x37ff9c][j]:0x343e46)
    }
  }}
}
