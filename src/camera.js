import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { clamp, local } from './motion.js'

// Intersect the sight lines to the bonnet, cabin and tail with the oriented
// vehicle boxes. Leave space along a crossing truck's direction of travel.
export function blockedView(eye,car,cars){
  const box=new T.Box3(),ray=new T.Ray(),hit=new T.Vector3()
  for(const other of cars){
    if(other===car||other.y!==car.y)continue
    const truck=other.type==='Cargo'
    const height=truck?3.23:other.type==='Pickup'?2.15:other.type==='Cross'?1.78:1.49
    const cos=Math.cos(other.h),sin=Math.sin(other.h)
    const x=eye.x-other.x,z=eye.z-other.z
    ray.origin.set(x*cos+z*sin,eye.y,-x*sin+z*cos)
    for(const point of [-1.94,0,1.94]){
      const dx=car.x+point*Math.sin(car.h)-eye.x
      const dz=car.z-point*Math.cos(car.h)-eye.z
      ray.direction.set(dx*cos+dz*sin,.82-eye.y,-dx*sin+dz*cos)
      const length=ray.direction.lengthSq()
      ray.direction.normalize()
      const extent=(truck?3.61:2.42)+(truck?6:2)*Math.abs(ray.direction.x)
      box.min.set(truck?-1.17:-1,0,-extent)
      box.max.set(truck?1.17:1,height,extent)
      if(box.containsPoint(ray.origin)||
        (ray.intersectBox(box,hit)&&hit.distanceToSquared(ray.origin)<length))return true
    }
  }
  return false
}

export function rig(canvas,camera,changed) {
  const controls=new OrbitControls(camera,canvas)
  controls.minDistance=7.5
  controls.maxDistance=90
  controls.maxPolarAngle=1.31
  controls.screenSpacePanning=false
  const focus=new T.Vector3(),delta=new T.Vector3(),params=new T.Spherical()
  const baseOrbit=new T.Vector3(),lastCar=new T.Vector3(),leadOffset=new T.Vector3()
  let lift=0,hold=0,dragging=false,shownDistance=0
  let mode='follow',lastH=0,initialized=false,transition=null,zoomScale=1,bend=0,rearView=0
  const outerFov=camera.fov,outerNear=camera.near
  let look=0,pitch=0,pointer,bank=0,nod=0
  function faceRoad(){
    look=pitch=0
    zoomScale=1
  }
  function move(next,instant=false){
    const inside=next==='cockpit'
    if(mode==='cockpit'||inside){
      instant=true
      faceRoad()
      controls.enabled=!inside
      camera.near=inside?.045:outerNear
      camera.fov=outerFov
      camera.updateProjectionMatrix()
      pointer=null
      bank=nod=0
      dragging=false
    }
    mode=next
    changed(mode)
    zoomScale=1
    lift=hold=0
    if(instant){
      initialized=false
      transition=null
      return
    }
    const initial=new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
    // Store the pan relative to the car. The freeway can rebase the origin
    // by 960 m between this click and the first transition frame.
    transition={initial,t:0,pan:controls.target.clone().sub(lastCar)}
  }
  function update(car,d,dt,cars=[]){
    const {urban,offset,track,distance}=d
    if(mode==='cockpit'){
      const eye=local(car,-.398,-.086)
      const sway=clamp(d.v*d.v*Math.tan(d.steer)/3,-5,5)
      bank=T.MathUtils.damp(bank,sway*.003,5,dt)
      nod=T.MathUtils.damp(nod,d.acceleration*.004,5,dt)
      camera.position.set(eye.x,1.196,eye.z)
      camera.rotation.set(-.159+pitch+nod,-car.h-look,bank,'YXZ')
      const fov=clamp(106/Math.sqrt(camera.aspect*1.43),60,96)*zoomScale
      if(camera.fov!==fov){
        camera.fov=fov
        camera.updateProjectionMatrix()
      }
      camera.updateMatrixWorld()
      return
    }
    const tall=camera.aspect<.85
    // Look through the bend, raise the boom, then ease down along the exit tangent.
    const turn=track.at(distance+14).h-track.at(distance-4).h
    const maneuver=!d.flow&&Math.abs(d.intent-offset)>.3
    const overview=mode==='follow'?clamp(Math.max(Math.abs(turn)*1.8,maneuver?.56:0,
      d.phase==='entry'&&!urban?.7:0,d.hazard&&d.pedestrian?.72:0),0,1):0
    bend=initialized?T.MathUtils.damp(bend,overview,2.9,dt):overview
    const chase=mode==='follow'||mode==='rear'
    const watchRear=mode==='follow'&&d.incident>=4&&d.t>1.05&&d.t<(d.incident===4?4.5:6.2)
    if(!initialized) rearView=0
    const stoppedTraffic=d.incident<4
    let closeBy=0
    if(stoppedTraffic&&(d.phase==='brake'||d.phase==='avoid')){
      const distanceBehind=d.distance-d.followers[0].s
      closeBy=(1-T.MathUtils.smoothstep(distanceBehind,15,34))*(1-T.MathUtils.smoothstep(d.distance,424,450))
    }else if(d.flow&&d.check){
      closeBy=1-T.MathUtils.smoothstep(Math.min(d.check.front,d.check.rear),0,23)
    }
    const blocked=d.event?.stage==='blocked'&&d.caution
    if(blocked)closeBy=Math.max(closeBy,.64)
    rearView=T.MathUtils.damp(rearView,watchRear?1:mode==='follow'?closeBy:0,3.3,dt)
    const rearConflict=d.incident===5
    const approach=mode==='follow'&&d.incident<=3?1-T.MathUtils.smoothstep(distance,425,445):0
    const aim=local(car,0,chase?(d.flow?7.1-4*rearView:5.75-2.4*bend-(rearConflict?16:stoppedTraffic?2:10)*rearView)*Math.min(1,zoomScale):0)
    const next=new T.Vector3(aim.x,.59,aim.z)
    if(mode==='free'&&initialized){
      if(lift)delta.copy(baseOrbit)
      else delta.subVectors(camera.position,controls.target)
      // Remove the previous chase camera's look-ahead gradually after release.
      // Any extra pan supplied by the user remains in the orbit.
      const decay=dragging?1:Math.exp(-6*dt)
      controls.target.sub(focus).addScaledVector(leadOffset,decay-1).clampLength(0,52).add(next)
      leadOffset.multiplyScalar(decay)
      camera.position.copy(controls.target).add(delta)
    }else{
      const speed=clamp(d.v/27.8,0,1)
      const dist=(22+4*speed+10*bend+(d.flow?11:rearConflict?43:stoppedTraffic?45:33)*rearView)*(tall?1.35:1)
      const side=urban?-.86:1.72*T.MathUtils.smoothstep(offset,0,3.82)-.86
      const phi=d.flow?1.26-.19*rearView:1.175+.096*approach-(rearConflict?.052:stoppedTraffic?.36:.255)*rearView
      if(mode==='detail') params.set(Math.max(7.7,9.2/camera.aspect),1.135,side)
      else if(mode==='top') params.set((urban?32:39)*(tall?1.24:1),.00001,0)
      else params.set(dist,phi-(.39-.24*approach)*bend*(1-rearView),clamp(turn*.25,-.22,.22)*bend)
      params.radius=clamp(params.radius*zoomScale,controls.minDistance,controls.maxDistance)
      // Keep the road stable during a quick lane change so body yaw stays visible.
      const heading=(d.flow||d.detour)&&mode==='follow'?track.at(distance+7).h:car.h
      params.theta-=heading
      if(!initialized) lastH=heading
      const azimuth=lastH+Math.atan2(Math.sin(heading-lastH),Math.cos(heading-lastH))
      lastH=mode==='follow'?T.MathUtils.damp(lastH,azimuth,6,dt):heading
      params.theta+=heading-lastH
      if(transition){
        if(!transition.t)transition.pan.add(new T.Vector3(car.x,.59,car.z).sub(next))
        const {initial,pan}=transition
        transition.t=Math.min(1,transition.t+dt*1.95)
        const t=transition.t**2*(3-2*transition.t)
        const diff=params.theta-initial.theta
        params.set(T.MathUtils.lerp(initial.radius,params.radius,t),T.MathUtils.lerp(initial.phi,params.phi,t),
          initial.theta+t*Math.atan2(Math.sin(diff),Math.cos(diff)))
        controls.target.copy(next).addScaledVector(pan,1-t)
        if(t===1) transition=null
      }else controls.target.copy(next)
      camera.position.setFromSpherical(params).add(controls.target)
    }
    initialized=true
    lastCar.set(car.x,.59,car.z)
    focus.copy(next)
    // Test the original orbit even while looking down. Testing the raised
    // camera here would cause a lift/drop cycle while the truck is alongside.
    if(!dragging&&mode!=='top'&&mode!=='rear'&&!transition){
      baseOrbit.subVectors(camera.position,controls.target)
      if(blockedView(camera.position,car,cars))hold=.45
      else hold=Math.max(0,hold-dt)
      lift=T.MathUtils.damp(lift,hold?1:0,hold?14:4.5,dt)
      if(lift<.001)lift=0
      if(lift){
        params.setFromVector3(baseOrbit)
        params.phi=T.MathUtils.lerp(params.phi,Math.min(params.phi,.32),lift)
        params.radius=T.MathUtils.lerp(params.radius,Math.max(params.radius,18),lift)
        camera.position.setFromSpherical(params).add(controls.target)
      }
    }
    controls.update()
    shownDistance=controls.getDistance()
    camera.updateMatrixWorld()
  }
  function manual(){
    if(mode==='free')return
    leadOffset.subVectors(focus,lastCar)
    focus.copy(lastCar)
    mode='free'
    transition=null
    changed(mode)
  }
  controls.addEventListener('end',()=>{dragging=false})
  canvas.addEventListener('pointerdown',e=>{
    if(mode!=='cockpit')return
    canvas.setPointerCapture(e.pointerId)
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY,look,pitch}
  })
  canvas.addEventListener('lostpointercapture',()=>{pointer=null})
  canvas.addEventListener('pointermove',e=>{
    if(!e.buttons)return
    if(mode==='cockpit'){
      if(e.pointerId===pointer?.id){
        look=clamp(pointer.look+(pointer.x-e.clientX)*2/canvas.clientHeight,-1.33,1.33)
        pitch=clamp(pointer.pitch+(e.clientY-pointer.y)*1.5/canvas.clientHeight,-.53,.41)
      }
      return
    }
    dragging=true
    lift=hold=0
    manual()
  })
  canvas.addEventListener('wheel',e=>{
    if(mode==='cockpit')return zoom(Math.sign(e.deltaY)>0?1.06:1/1.06)
    // OrbitControls already applied the wheel delta to the displayed orbit.
    // Keep the same zoom ratio on the unobstructed orbit without losing its angle.
    if(lift&&shownDistance){
      const radius=controls.getDistance()
      baseOrbit.setLength(clamp(baseOrbit.length()*radius/shownDistance,controls.minDistance,controls.maxDistance))
      shownDistance=radius
    }
    manual()
  },{passive:true})
  function zoom(factor){
    if(mode==='cockpit'){
      zoomScale=clamp(zoomScale*factor,.6,1.25)
      return
    }
    const d=clamp(controls.getDistance()*factor,controls.minDistance,controls.maxDistance)
    if(mode!=='free')zoomScale*=d/controls.getDistance()
    else if(lift)baseOrbit.setLength(clamp(baseOrbit.length()*factor,controls.minDistance,controls.maxDistance))
    camera.position.sub(controls.target).setLength(d).add(controls.target)
    controls.update()
  }
  return {update,move,zoom,get mode(){return mode},relocate(){controls.target.copy(focus)},center(){
    if(mode==='cockpit')return faceRoad()
    leadOffset.set(0,0,0)
    camera.position.sub(controls.target).add(focus)
    controls.target.copy(focus)
  }}
}
