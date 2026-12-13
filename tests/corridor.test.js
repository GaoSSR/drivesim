import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'

// Only geometry is sampled here. No browser or texture upload is needed.
test('the elevated deck covers the gore until both barriers begin',async t=>{
  const ctx=new Proxy({
    createImageData:()=>({data:{set(){}}}),
    createRadialGradient:()=>({addColorStop(){}})
  },{get:(target,key)=>target[key]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  t.after(()=>{delete globalThis.document})
  const {corridorWorld}=await import('../src/corridor-world.js')
  const world=corridorWorld(new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial()))
  for(const [s,limit] of [[1014,3.7],[-5,3.45]]){
    world.update({distance:s,t:0,crossings:new Map(),released:new Map()})
    world.group.updateMatrixWorld(true)
    const pavement=[]
    world.group.traverseVisible(obj=>{
      if(obj.isMesh&&!obj.isInstancedMesh&&obj.material.map)pavement.push(obj)
    })
    for(let x=2.75;x<=limit;x+=.075){
      const ray=new T.Raycaster(new T.Vector3(x,2,-s),new T.Vector3(0,-1,0))
      const hit=ray.intersectObjects(pavement,false)[0]
      assert(hit&&hit.point.y>-.05,`s=${s}, x=${x}, road y=${hit?.point.y}`)
    }
  }
})
