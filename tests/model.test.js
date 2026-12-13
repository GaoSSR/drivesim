import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {wheelbase} from '../src/driver.js'

const bytes=readFileSync(new URL('../public/models/su7.glb', import.meta.url))
const headerLength=bytes.readUInt32LE(12)
const data=JSON.parse(bytes.toString('utf8',20,20+headerLength))
const nodes=Object.fromEntries(data.nodes.map(node=>[node.name,node]))
function bounds(node) {
  // SU7 is exported with world-aligned mesh axes, only hubs have translations.
  assert(!node.rotation&&!node.matrix&&!node.scale&&!node.children)
  const primitive=data.meshes[node.mesh].primitives[0]
  const a=data.accessors[primitive.attributes.POSITION]
  const b=data.bufferViews[a.bufferView]
  assert.equal(a.componentType,5126)
  assert.equal(a.type,'VEC3')
  assert(!b.byteStride)
  const offset=28+headerLength+(b.byteOffset||0)+(a.byteOffset||0)
  const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x)
  for(let i=0;i<a.count*3;i++){
    const axis=i%3
    const p=bytes.readFloatLE(offset+i*4)+(node.translation?.[axis]||0)
    min[axis]=Math.min(min[axis],p)
    max[axis]=Math.max(max[axis],p)
  }
  return {min,max}
}
function check(actual,expected){
  assert(Math.abs(actual-expected)<.001,'expected '+expected+' m, got '+actual+' m')
}

test('the left-hand drive steering wheel turns around its own column',()=>{
  const rim=nodes.Steering
  const {min,max}=bounds(rim)
  check(rim.translation[0],-.398)
  check(rim.translation[1],.896)
  check(rim.translation[2],-.409)
  check(max[0]-min[0],.388)
  check((max[0]+min[0])/2,rim.translation[0])
  assert(max[1]<1.196&&max[2]<-.086)
})

test('SU7 Max bumper length, shell width without mirrors, ground to roof, wheelbase',()=>{
  const all=data.nodes.map(bounds)
  const extent=i=>Math.max(...all.map(b=>b.max[i]))-Math.min(...all.map(b=>b.min[i]))
  const body=bounds(nodes.Car_body_Object_18)
  check(extent(2),4.997)
  check(extent(1),1.440)
  check(body.max[0]-body.min[0],1.963)
  assert.equal(wheelbase,3)
  for(const side of ['L','R']){
    const front=nodes['WheelF'+side],rear=nodes['WheelR'+side]
    check(rear.translation[2]-front.translation[2],wheelbase)
    check(rear.translation[2],1.45)
    for(const wheel of [front,rear]){
      check(bounds(wheel).min[1],0)
      const caliper=nodes[wheel.name.replace('Wheel','Caliper')]
      assert.deepEqual(caliper.translation,wheel.translation)
      assert.notEqual(caliper.mesh,wheel.mesh)
      const {min,max}=bounds(caliper)
      assert(max[2]-min[2]>.1&&max[2]-min[2]<.15)
    }
  }
})

test('caliper pairs match in height and face the middle of the car',()=>{
  for(const axle of ['F','R']){
    const a=bounds(nodes['Caliper'+axle+'L'])
    const b=bounds(nodes['Caliper'+axle+'R'])
    for(const key of ['min','max']){
      check(a[key][1],b[key][1])
      check(a[key][2],b[key][2])
    }
    assert(axle==='F'?a.min[2]>-1.55:a.max[2]<1.45)
  }
})

test('silver metallic paint and clear coat survive Blender export',()=>{
  const m=data.materials.find(m=>m.name==='Car_body')
  const pbr=m.pbrMetallicRoughness
  assert(!pbr.metallicRoughnessTexture)
  assert(Math.abs(pbr.metallicFactor-.65)<1e-5)
  assert(Math.abs(pbr.roughnessFactor-.2)<1e-5)
  assert.equal(m.extensions.KHR_materials_clearcoat.clearcoatFactor,1)
  assert(m.occlusionTexture)
})

test('SU7 is self-contained and includes attribution, interior, glass, lights and 4 separate wheels',()=>{
  assert.equal(data.images.length,8)
  assert(data.images.every(i=>i.bufferView!=null&&!i.uri))
  assert.match(data.scenes[0].extras.credit,/s1657270997/)
  assert(data.nodes.some(n=>n.name.startsWith('interior')))
  for(const name of ['Car_body','Car_backlight','Car_frontlight','Car_window']){
    assert(data.materials.some(m=>m.name===name))
  }
  assert.equal(new Set(data.nodes.filter(n=>n.name.startsWith('Wheel')).map(n=>n.mesh)).size,4)
})
