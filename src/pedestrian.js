import * as T from 'three'
import {city} from './motion.js'

// The two-link limbs move at opposite phases. A pedestrian emerges from the truck's far side.
export function pedestrian(scene){
  const root=new T.Group()
  const skin=0xe2b18d
  const fabric=0x243650
  function part(parent,geo,color,x,y,z){
    const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.69}))
    mesh.castShadow=true
    mesh.position.set(x,y,z)
    parent.add(mesh)
    return mesh
  }
  const torso=part(root,new T.CapsuleGeometry(.196,.235,6,12),0xf59b2e,0,1.2,0)
  torso.scale.z=.77
  torso.rotation.x=-.17
  part(root,new T.SphereGeometry(.145,16,12),skin,0,1.64,-.088)
  part(root,new T.SphereGeometry(.153,16,12),0x2c2422,0,1.694,-.06)
  const limbs=[]
  for(const s of [-1,1]){
    const thigh=new T.Group(),shin=new T.Group(),arm=new T.Group()
    root.add(thigh,arm)
    thigh.position.set(s*.094,.931,0)
    thigh.add(shin)
    shin.position.y=-.416
    arm.position.set(s*.222,1.37,-.03)
    part(thigh,new T.CapsuleGeometry(.087,.32,5,8),fabric,0,-.21,0)
    part(shin,new T.CapsuleGeometry(.067,.33,5,8),fabric,0,-.219,0)
    part(shin,new T.BoxGeometry(.14,.11,.264),0xeceee8,0,-.432,-.057)
    part(arm,new T.CapsuleGeometry(.064,.25,5,8),0xef9022,0,-.135,0)
    part(arm,new T.CapsuleGeometry(.05,.22,5,8),skin,0,-.395,-.105).rotation.x=.8
    limbs.push({s,thigh,shin,arm})
  }
  scene.add(root)
  return driver=>{
    const ped=driver.pedestrian
    root.visible=!!ped
    if(!ped) return
    const p=ped.station!==undefined?driver.track.at(ped.station,ped.x):city.at(ped.segment*city.quarter+city.straight-2.6,ped.x)
    const phase=(driver.t-ped.start)*10
    root.position.set(p.x,.017+.038*Math.cos(phase*2),p.z)
    root.rotation.y=Math.PI/2-p.h
    for(const {s,thigh,shin,arm} of limbs) {
      thigh.rotation.x=.21+s*Math.sin(phase)*.65
      shin.rotation.x=-.3-Math.max(s*Math.cos(phase),0)*.86
      arm.rotation.x=-.32-s*Math.sin(phase)*.68
    }
  }
}
