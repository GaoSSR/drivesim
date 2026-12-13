import * as T from 'three'
import {local,clamp} from './motion.js'
import {plannedOffset} from './guidance.js'
import {mapRoads} from './road-map.js'

// Mount the displays where the two original screens sit on the imported dash.
// Measurements below are in the vehicle's local GLB coordinates, in metres.
function screen(root,w,h,x,y,z,tilt,yaw,pixels){
  const c=document.createElement('canvas')
  c.width=pixels
  c.height=Math.round(pixels*h/w)
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const panel=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true}))
  panel.position.set(x,y,z)
  panel.rotation.set(tilt,yaw,0,'YXZ')
  root.add(panel)
  return {c,ctx:c.getContext('2d'),map}
}

const ink='#ebf4ff',mint='#55f5d1',amber='#ffb05d'
function text(ctx,value,x,y,size,color=ink,align='center'){
  ctx.fillStyle=color
  ctx.font='600 '+size+'px "Helvetica Neue", "PingFang SC", sans-serif'
  ctx.textAlign=align
  ctx.fillText(value,x,y)
}

function box(ctx,x,y,w,h,color,r=6){
  ctx.fillStyle=color
  ctx.beginPath()
  ctx.roundRect(x,y,w,h,r)
  ctx.fill()
}

export function adjacentCars(cars){
  const ego=cars[0],cos=Math.cos(ego.h),sin=Math.sin(ego.h)
  const sides=[false,false]
  for(const other of cars){
    if(other===ego||other.y!==ego.y||Math.cos(other.h-ego.h)<.7)continue
    const dx=other.x-ego.x,dz=other.z-ego.z
    const lateral=cos*dx+sin*dz
    const rear=cos*dz-sin*dx
    const half=other.type==='Cargo'?3.61:2.42
    if(Math.abs(lateral)>1.65&&Math.abs(lateral)<5.65&&rear> -half&&rear<8+half)
      sides[Number(lateral>0)]=true
  }
  return sides
}

function instruments({ctx,c,map},d,adjacent){
  const v=Math.round(d.v*3.6),warn=d.hazard||d.caution
  box(ctx,0,0,c.width,c.height,'#061021',0)
  text(ctx,v,384,144,132)
  text(ctx,'km/h',384,192,32,'#a7bbce')
  text(ctx,'D',150,124,66,mint)
  text(ctx,'L5',603,121,56,warn?amber:mint)
  const blink=d.indicatorLamp
  for(const sign of [-1,1]){
    text(ctx,sign<0?'←':'→',384+sign*241,57,56,blink===2||blink===sign?mint:'#23384c')
    if(adjacent[Number(sign>0)]){
      const x=384+sign*325
      box(ctx,x-17,75,34,65,amber,12)
      box(ctx,x-12,89,24,33,'#192536')
      box(ctx,x-sign*39,80,6,56,amber)
    }
  }
  box(ctx,64,213,640,9,'#253549')
  const bar=clamp(d.acceleration*58,-316,316)
  box(ctx,384+Math.min(bar,0),213,Math.abs(bar)+4,9,bar<0?amber:mint)
  map.needsUpdate=true
}

// Ego-relative bird's-eye view. Use the current path tangent and the same
// surrounding cars as the main camera, including cross traffic and followers.
function navigation({ctx,c,map},d,cars,label,english){
  const ego=cars[0],sin=Math.sin(ego.h),cos=Math.cos(ego.h)
  const x=p=>cos*(p.x-ego.x)+sin*(p.z-ego.z)
  const z=p=>-sin*(p.x-ego.x)+cos*(p.z-ego.z)
  const {width:w,height:h}=c
  const active=d.hazard||d.caution?amber:mint
  ctx.clearRect(0,0,w,h)
  box(ctx,0,0,w,h,'#0b1423',20)
  ctx.save()
  ctx.beginPath();ctx.rect(14,66,w-28,h-136);ctx.clip()
  ctx.translate(w*.5,h*.66)
  ctx.scale(9,6)
  ctx.lineCap='round'
  for(const {polygon,lines} of mapRoads(d)){
    ctx.beginPath()
    for(const p of polygon)ctx.lineTo(x(p),z(p))
    ctx.closePath()
    ctx.fillStyle='#172a3f'
    ctx.fill()
    for(const [i,line] of lines.entries()){
      const edge=i===0||i===lines.length-1
      ctx.beginPath()
      ctx.setLineDash(edge?[]:[3,4])
      for(const p of line)ctx.lineTo(x(p),z(p))
      ctx.strokeStyle=edge?'#7290a7':'#5f788c'
      ctx.lineWidth=edge?.2:.15
      ctx.stroke()
    }
  }
  ctx.setLineDash([])
  ctx.beginPath()
  for(let i=-30;i<75;i++){
    const p=d.track.at(d.distance+i,plannedOffset(d,i))
    ctx.lineTo(x(p),z(p))
  }
  ctx.lineWidth=3;ctx.strokeStyle='#086ea0';ctx.stroke()
  ctx.lineWidth=.52;ctx.strokeStyle='#53dafa';ctx.stroke()
  if(d.event?.obstacle){
    const obstacle=d.event.obstacle
    const p=d.track.at(obstacle.s,obstacle.offset)
    ctx.save()
    ctx.translate(x(p),z(p))
    ctx.rotate(p.h-ego.h)
    box(ctx,-1.3,-obstacle.length/2,2.6,obstacle.length,amber,.25)
    ctx.restore()
  }
  if(d.pedestrian?.visible&&d.pedestrian.station!=null){
    const p=d.track.at(d.pedestrian.station,d.pedestrian.x)
    ctx.beginPath();ctx.arc(x(p),z(p),1.18,0,2*Math.PI)
    ctx.fillStyle=amber;ctx.fill()
  }
  for(const car of cars){
    if(car.y!==0)continue
    const a=x(car),b=z(car)
    if(Math.abs(a)>44||b< -53||b>21)continue
    ctx.save()
    ctx.translate(a,b);ctx.rotate(car.h-ego.h)
    const l=car.type==='Cargo'?7:4.85
    const risk=d.detected&&Math.hypot(d.detected.x-car.x,d.detected.z-car.z)<1
    box(ctx,-1.14,-l/2,2.28,l,car===ego?mint:risk?'#ff704d':car.braking?amber:'#aabdd5',.48)
    box(ctx,-.88,-l/2+.95,1.76,l*.55,'#2e4258',.32)
    ctx.restore()
  }
  ctx.restore()
  text(ctx,english?'LIVE TRAFFIC':'实时路况',30,45,29,ink,'left')
  text(ctx,(d.odometer/1000).toFixed(2)+' km',w-30,45,30,'#afc5d7','right')
  text(ctx,'L5',57,h-23,34,active)
  text(ctx,label,113,h-23,33,ink,'left')
  map.needsUpdate=true
}

// The door mirrors crop a wide rear camera. The cluster shows a separate
// proximity warning for cars alongside that have left the mirror's view.
function glass(model,root,target){
  const material=new T.MeshBasicMaterial({map:target.texture})
  for(const id of [34,47]){
    const original=model.getObjectByName(T.PropertyBinding.sanitizeNodeName('M_IRON.004_Object_'+id))
    const g=original.geometry.clone()
    const p=g.attributes.position,uv=[]
    for(let j=0;j<p.count;j++){
      const a=p.getX(j),b=p.getY(j),sign=Math.sign(a)
      // Match the 3.5:1 rear buffer to the projected door-mirror aperture.
      uv.push(.5-sign*.222-(a-sign*.996)*1.96,.46+(b-1.016)*4.2)
    }
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.translate(0,.0002,.001)
    root.add(new T.Mesh(g,material))
  }
  const frame=new T.Shape()
  const hw=.132,hh=.0265,r=.009
  frame.moveTo(-hw+r,-hh)
  frame.lineTo(hw-r,-hh);frame.quadraticCurveTo(hw,-hh,hw,-hh+r)
  frame.lineTo(hw,hh-r);frame.quadraticCurveTo(hw,hh,hw-r,hh)
  frame.lineTo(-hw+r,hh);frame.quadraticCurveTo(-hw,hh,-hw,hh-r)
  frame.lineTo(-hw,-hh+r);frame.quadraticCurveTo(-hw,-hh,-hw+r,-hh)
  const g=new T.ShapeGeometry(frame)
  const p=g.attributes.position
  for(let j=0;j<p.count;j++)g.attributes.uv.setXY(j,.5-p.getX(j)*2,.53+p.getY(j)*6.6)
  const part=new T.Mesh(g,material)
  part.position.set(-.001,1.2458,-.36)
  part.rotation.x=.03
  root.add(part)
}

function wheelBadge(model){
  const emblem=new T.Group()
  emblem.rotation.x=-.402
  model.getObjectByName('Steering').add(emblem)
  const badge=screen(emblem,.044,.026,0,.003,.032,0,0,256)
  const ctx=badge.ctx
  const finish=ctx.createLinearGradient(0,15,0,140)
  finish.addColorStop(0,'#f6f9fb')
  finish.addColorStop(.55,'#99a0a6')
  finish.addColorStop(1,'#d4d8da')
  ctx.fillStyle=finish
  ctx.beginPath()
  ctx.moveTo(13,143);ctx.lineTo(13,7);ctx.lineTo(123,7)
  ctx.quadraticCurveTo(188,7,188,74)
  ctx.lineTo(188,143);ctx.lineTo(151,143);ctx.lineTo(151,76)
  ctx.quadraticCurveTo(151,42,118,42)
  ctx.lineTo(50,42);ctx.lineTo(50,143)
  ctx.fill()
  ctx.fillRect(82,67,36,76)
  ctx.fillRect(208,7,36,136)
  badge.map.needsUpdate=true
}

export function cockpit(renderer,scene,model){
  const root=new T.Group()
  model.add(root)
  root.visible=false
  const windows=[]
  model.traverse(o=>{if(o.material?.name==='Car_window')windows.push(o)})
  const cluster=screen(root,.263,.077,-.398,.9335,-.6545,-.211,0,768)
  const dash=screen(root,.369,.215,-.002,.922,-.561,-.14,-.066,768)
  const target=new T.WebGLRenderTarget(896,256)
  target.texture.colorSpace=T.SRGBColorSpace
  const camera=new T.PerspectiveCamera(32,3.5,.15,250)
  glass(model,root,target)
  wheelBadge(model)
  let previous=''
  return {
    update(enabled,d,cars,label,english){
      if(root.visible!==enabled){
        root.visible=enabled
        for(const pane of windows)pane.visible=!enabled
      }
      if(!enabled)return
      const key=[d.t,label,english].join()
      if(key!==previous){
        instruments(cluster,d,adjacentCars(cars))
        navigation(dash,d,cars,label,english)
        previous=key
      }
      const eye=local(cars[0],0,-2.36)
      camera.position.set(eye.x,1.18,eye.z)
      camera.rotation.set(-.058,-eye.h+Math.PI,0,'YXZ')
      camera.updateMatrixWorld()
      return camera
    },
    reflect(){
      const shadows=renderer.shadowMap.autoUpdate
      renderer.shadowMap.autoUpdate=false
      model.visible=false
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
      renderer.setRenderTarget(null)
      model.visible=true
      renderer.shadowMap.autoUpdate=shadows
    }
  }
}
