import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mod } from './motion.js'
import { wheelbase } from './driver.js'
import { shadowMap } from './surfaces.js'

function displayPlate(mesh){
  const canvas=document.createElement('canvas')
  canvas.width=512
  canvas.height=156
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#17191c'
  ctx.fillRect(0,0,512,156)
  ctx.font='600 70px Arial'
  ctx.textAlign='center'
  ctx.fillStyle='#fafafa'
  ctx.fillText('Xiaomi SU7',256,103)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const p=mesh.geometry.attributes.position
  const uv=[]
  for(let i=0;i<p.count;i++){
    const front=p.getZ(i)<0
    uv.push(.5+p.getX(i)*(front?-1:1)/.428,(p.getY(i)-(front?.468:.425))/.13)
  }
  mesh.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  mesh.material=new T.MeshStandardMaterial({map,side:T.DoubleSide})
}

function shadow(truck=false){
  const geometry=new T.PlaneGeometry(truck?4.3:3.37,truck?10.75:7.57)
  geometry.rotateX(-Math.PI/2).translate(0,.043,0)
  const material=new T.MeshBasicMaterial({map:shadowMap,color:0x051931,opacity:.96,transparent:true,depthWrite:false})
  return {geometry,material}
}

export async function models() {
  const loader=new GLTFLoader()
  const [background,hero]=await Promise.all(['fleet','su7'].map(key=>loader.loadAsync('/models/'+key+'.glb')))
  const templates={su7:hero.scene}
  for(const root of background.scene.children) {
    root.position.set(0,0,0)
    root.updateMatrixWorld()
    const pieces=new Map()
    root.traverse(o=>{
      if(!o.isMesh) return
      const mat=o.material
      if(!pieces.has(mat)) pieces.set(mat,[])
      pieces.get(mat).push(o.geometry.clone().applyMatrix4(o.matrixWorld))
    })
    templates[root.name]=[]
    for(const [material,parts] of pieces){
      if(material.name==='Enamel') material.color.set(0xffffff)
      if(material.name==='Tail') material.emissive.set(0xf1161a)
      if(material.name==='Led') material.emissive.set(0xadcedb)
      if(material.name==='Panorama') material.envMapIntensity=.54
      templates[root.name].push({geometry:mergeGeometries(parts),material})
    }
  }
  return templates
}

// Use the existing outboard lamp surfaces for each turn signal.
function indicators(material,blink) {
  material.onBeforeCompile=shader=>{
    shader.uniforms.blink=blink
    shader.vertexShader='varying vec3 lamp;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nlamp=position;')
    shader.fragmentShader='uniform float blink; varying vec3 lamp;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\nif ((blink>1.5?abs(lamp.x):lamp.x*blink)>.56 && lamp.y>.6) totalEmissiveRadiance=vec3(4.,.72,.003);')
  }
}

function prepareSU7(model){
  const blink={value:0}
  const wheels=[]
  const rim=model.getObjectByName('Steering')
  const column=new T.Vector3(0,.39,.92).normalize()
  let tail,paint
  model.traverse(o=>{
    if(!o.isMesh) return
    const m=o.material
    if(m.name==='Car_body'){
      paint=m
      paint.envMapIntensity=1.12
    } else if(m.name==='Car_window'){
      m.depthWrite=false
      m.envMapIntensity=.75
    } else if(m.name==='M_BODY_black.004'){
      m.color.setHex(0x0f131a)
      m.roughness=.15
    } else if(m.name==='Car_lightglass'){
      m.depthWrite=false
    } else if(m.name==='Car_backlight'){
      tail=m
      tail.color.setHex(0x8f0010)
      indicators(m,blink)
    } else if(m.name==='Car_frontlight'){
      m.emissive.setHex(0xe5f4ff)
      indicators(m,blink)
    } else if(m.name==='M_ChePai.004') displayPlate(o)
    if(o.name.startsWith('Wheel')){
      wheels.push({wheel:o,caliper:model.getObjectByName('Caliper'+o.name.slice(-2))})
    }
    o.castShadow=o.receiveShadow=!m.transparent
  })
  const shade=shadow()
  model.add(new T.Mesh(shade.geometry,shade.material))
  const contact=new T.PlaneGeometry(.72,1.05).rotateX(-Math.PI/2)
  for(const {wheel} of wheels){
    const footprint=new T.Mesh(contact,shade.material)
    footprint.position.set(wheel.position.x,.045,wheel.position.z)
    model.add(footprint)
  }
  let lastDistance=0
  return (car,driver)=>{
    model.position.set(car.x,car.y,car.z)
    model.rotation.y=-car.h
    paint.color.setHex(car.paint)
    rim.quaternion.setFromAxisAngle(column,-driver.steer*13)
    blink.value=driver.indicatorLamp
    tail.emissiveIntensity=driver.acceleration<-.8||driver.v===0?2.6:.36
    const travel=driver.odometer-lastDistance
    lastDistance=driver.odometer
    const curvature=Math.tan(driver.steer)/wheelbase
    for(const {wheel:w,caliper} of wheels){
      const scale=1-w.position.x*curvature
      const yaw=w.position.z<0?Math.atan2(wheelbase*curvature,scale):0
      const spin=travel<0?0:mod(w.rotation.x-travel*scale/(w.position.y*Math.cos(yaw)),Math.PI*2)
      w.rotation.set(spin,-yaw,0,'YXZ')
      caliper.rotation.y=-yaw
    }
  }
}

export class Fleet {
  constructor(group,templates) {
    this.batches={}
    this.updateEgo=prepareSU7(templates.su7)
    group.add(templates.su7)
    for(const name of ['Cargo','Cross','Sedan','Pickup']) {
      this.batches[name]=[...templates[name],shadow(name==='Cargo')].map(({geometry,material})=>{
        const m=new T.InstancedMesh(geometry,material,256)
        if(material.name==='Tail'){
          geometry.setAttribute('signals',new T.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count*2),2))
          material.onBeforeCompile=shader=>{
            shader.vertexShader='attribute vec2 signals; varying vec3 lamps;\n'+shader.vertexShader.replace(
              '#include <begin_vertex>','#include <begin_vertex>\nlamps=vec3(signals,position.x);')
            shader.fragmentShader='varying vec3 lamps;\n'+shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',`#include <emissivemap_fragment>
                totalEmissiveRadiance*=lamps.x;
                if((lamps.y>1.5?abs(lamps.z):lamps.z*lamps.y)>.78)totalEmissiveRadiance=vec3(4.,.67,.002);`)
          }
        }
        m.frustumCulled=false
        m.receiveShadow=m.castShadow=!material.transparent
        m.count=0
        group.add(m)
        return m
      })
    }
  }
  update(cars,camera,driver,rear) {
    this.updateEgo(cars[0],driver)
    const pose=new T.Object3D(),color=new T.Color()
    for(const batch of Object.values(this.batches)) for(const mesh of batch) mesh.count=0
    const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const reflected=rear&&new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(rear.projectionMatrix,rear.matrixWorldInverse))
    const sphere=new T.Sphere(new T.Vector3(),10)
    for(let i=1;i<cars.length;i++){
      const {type,x,y,z,h,paint}=cars[i]
      pose.position.set(x,y,z)
      sphere.center.copy(pose.position)
      if((!frustum.intersectsSphere(sphere)&&!reflected?.intersectsSphere(sphere))||
        camera.position.distanceToSquared(pose.position)>(driver.flow?270:145)**2)continue
      pose.rotation.y=-h
      pose.scale.z=1-(cars[i].damage??0)
      pose.updateMatrix()
      for(const mesh of this.batches[type]){
        const index=mesh.count++
        mesh.setMatrixAt(index,pose.matrix)
        if(mesh.material.name==='Tail'){
          mesh.geometry.attributes.signals.setXY(index,cars[i].braking==null?1:cars[i].braking?3:.32,cars[i].indicator||0)
        }
        if(mesh.material.name==='Enamel') mesh.setColorAt(index,color.setHex(paint))
      }
    }
    for(const batch of Object.values(this.batches)) for(const mesh of batch){
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.geometry.attributes.signals)mesh.geometry.attributes.signals.needsUpdate=true
      if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true
    }
  }
}

// Sample the nearby road, barriers and traffic only when the paint fills the frame.
export function carReflections(model,scene,renderer,fx){
  const target=new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType})
  const probe=new T.CubeCamera(.2,125,target)
  const materials=new Set()
  model.traverse(o=>{
    if(o.material?.isMeshPhysicalMaterial || ['Car_window','M_BODY_black.004'].includes(o.material?.name)) materials.add(o.material)
  })
  let last=-Infinity,active=false
  return (now,camera)=>{
    const close=camera.position.distanceToSquared(model.position)<15*15
    if(close!==active){
      active=close
      for(const m of materials){
        m.envMap=close?target.texture:null
        m.needsUpdate=true
      }
      last=-Infinity
    }
    if(!close||now-last<80) return
    last=now
    probe.position.copy(model.position)
    probe.position.y+=1.2
    const {path,radar}=fx
    const saved=[path.visible,radar.visible,renderer.shadowMap.autoUpdate]
    model.visible=path.visible=radar.visible=renderer.shadowMap.autoUpdate=false
    probe.update(renderer,scene)
    model.visible=true
    ;[path.visible,radar.visible,renderer.shadowMap.autoUpdate]=saved
  }
}
