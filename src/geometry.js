import * as T from 'three'
import { local } from './motion.js'
import { asphalt, canopy, facade, randomSource, shadowMap } from './surfaces.js'

const concrete = 0xd0d6dc
const trim = 0x909da8
const unit = new T.BoxGeometry()
const pole = new T.CylinderGeometry(.5,.5,1,10)
const flat = new T.PlaneGeometry().rotateX(-Math.PI/2)
const identity=new T.Object3D()

// In a close orbit a lamp can pass between the viewer and the car. Fade only
// those foreground poles. Their shadow and their reflection remain intact.
function lampMaterial(){
  const mat=new T.MeshStandardMaterial({transparent:true})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying float lampOpacity;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
      vec4 center=modelViewMatrix*instanceMatrix[3];
      float edge=smoothstep(.32,.64,abs(center.x)/max(.01,-center.z));
      lampOpacity=projectionMatrix[1][1]>2.0 ? max(edge,smoothstep(7.,13.,-center.z)) : 1.;`)
    shader.fragmentShader='varying float lampOpacity;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>','diffuseColor.a*=lampOpacity; if (diffuseColor.a < .01) discard;\n#include <opaque_fragment>')
  }
  return mat
}

export class Builder {
  constructor(group, ground, pier, seed=0) {
    this.group=group
    this.ground=ground
    this.rand=randomSource(62918+seed)
    this.ribbons=new Map()
    this.batches=new Map()
    this.batch('box',unit,new T.MeshStandardMaterial(),true)
    this.batch('pole',pole,lampMaterial(),true)
    this.batch('arm',unit,lampMaterial(),true)
    const glazing=new T.MeshStandardMaterial({map:facade,roughness:.32,metalness:.19})
    // Keep storeys and glass panes at metre scale on differently sized towers.
    glazing.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
        float span = length(instanceMatrix[abs(normal.x)>.5 ? 2 : 0].xyz);
        vMapUv *= max(vec2(1.),round(vec2(span/1.7,length(instanceMatrix[1].xyz)/3.36)))/vec2(16.,8.);`)
    }
    this.batch('building',unit,glazing,true)
    this.batch('mark',flat,new T.MeshLambertMaterial(),false)
    this.batch('pier',pier.geometry,pier.material,true)
    this.batch('shade',flat,new T.MeshBasicMaterial({map:shadowMap,transparent:true,opacity:.42,depthWrite:false}),false)
    const {g,m}=canopy()
    this.batch('tree',g,m,true)
    this.asphalt=new T.MeshStandardMaterial({map:asphalt,color:0xddd9d4,roughness:.82,side:T.DoubleSide})
    this.paint=new T.MeshLambertMaterial({color:0xfffef4,side:T.DoubleSide})
    this.edge=new T.MeshLambertMaterial({color:concrete,side:T.DoubleSide})
    this.under=new T.MeshLambertMaterial({color:trim,side:T.DoubleSide})
    this.wear=new T.MeshBasicMaterial({color:0x293241,transparent:true,opacity:.056,depthWrite:false,side:T.DoubleSide})
  }
  batch(name,g,m,cast) {
    this.batches.set(name,{g,m,cast,items:[]})
  }
  add(name,p,y,w,h,d,color=0xffffff) {
    identity.position.set(p.x,y,p.z)
    identity.rotation.set(0,-p.h,0)
    identity.scale.set(w,h,d)
    identity.updateMatrix()
    this.batches.get(name).items.push([identity.matrix.clone(),new T.Color(color)])
  }
  box(...args) {this.add('box',...args)}
  mark(p,y,w,d,color=0xfffef5) {this.add('mark',p,y,w,1,d,color)}
  shade(p,y,w,d) {this.add('shade',p,y,w,1,d,0x0c2032)}
  groundPlane(mat) {
    const g = new T.PlaneGeometry(800,800).rotateX(-Math.PI/2)
    const mesh = new T.Mesh(g,mat)
    mesh.position.y=this.ground
    mesh.receiveShadow=true
    this.group.add(mesh)
  }
  tree(p,scale) {
    const s=scale ?? .8+this.rand()*.56
    const pos={...p,h:this.rand()*6.28}
    const hue=[0x6c9b47,0x5b854a,0x8ca94f,0x598451,0x96b463,0x709854][Math.floor(this.rand()*6)]
    this.add('tree',pos,this.ground,s,s*(.87+this.rand()*.26),s,hue)
    this.add('pole',pos,this.ground+2.1*s,.29*s,4.2*s,.29*s,0x625644)
    this.shade(p,this.ground+.04,10*s,10*s)
  }
  building(p,w,d,h){
    const y=this.ground
    this.add('building',p,y+h/2,w,h,d,0xe6ecf2)
    this.box(p,y+h,w+.6,.65,d+.6,0xc8d3dc)
    this.box(p,y+h+1,w*.41,2,d*.43,0xb0bcc6)
    for(let i=3;i<h;i+=9) this.box(p,y+i,w+.25,.32,d+.25,0xe6eaed)
    this.shade(p,y+.03,w*1.85,d*1.85)
  }
  lamp(p,y,sign=1) {
    this.add('pole',p,y+3.9,.122,7.8,.122,trim)
    this.add('pole',p,y+.38,.26,.76,.26,0x72818e)
    this.add('arm',local(p,sign*.91),y+7.77,1.9,.105,.105,trim)
    this.add('arm',local(p,sign*2),y+7.75,1.14,.16,.38,0x6d7884)
    this.add('arm',local(p,sign*2),y+7.66,1.01,.03,.31,0xfaffee)
  }
  // A ribbon can represent either a horizontal surface or an extruded vertical profile.
  strip(fn,start,end,left,right,y,material,other=y,step=1.2) {
    if(!this.ribbons.has(material)) this.ribbons.set(material,{v:[],uv:[],f:[]})
    const {v,uv,f}=this.ribbons.get(material)
    const count=Math.ceil((end-start)/step)
    for(let i=0;i<=count;i++){
      const t=start+(end-start)*i/count, p=fn(t), a=local(p,left), b=local(p,right)
      const k=v.length/3
      v.push(a.x,y,a.z,b.x,other,b.z)
      uv.push(left/11,t/11,right/11,t/11)
      if(i>0) f.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  barrier(fn,a,b,x,y,dir) {
    const profile=[[0,-1.18],[0,.96],[.27,.96],[.27,.81],[.30,.19],[.5,.16],[.5,-.1]]
    for(let i=1;i<profile.length;i++) {
      const [l,z]=profile[i-1], [r,u]=profile[i]
      this.strip(fn,a,b,x+l*dir,x+r*dir,y+z,i===4||i===1?this.under:this.edge,y+u)
    }
    this.strip(fn,a,b,x+.5*dir,x+.82*dir,y+.01,this.wear)
    for(let t=a+3;t<b;t+=7.5) this.box(local(fn(t),x+.3*dir),y+.68,.06,.11,.24,0xf2bd58)
  }
  lane(fn,a,b,x,y,dashed=false) {
    for(let i=a;i<b;i+=dashed?7.5:b-a) this.strip(fn,i,dashed?Math.min(i+3.7,b):b,x-.079,x+.079,y+.025,this.paint)
  }
  track(fn,a,b,x,y){
    for(const k of [-.8,.8]) this.strip(fn,a,b,x+k-.32,x+k+.32,y+.012,this.wear)
  }
  triangle(a,b,c,y){
    if(!this.ribbons.has(this.paint)) this.ribbons.set(this.paint,{v:[],uv:[],f:[]})
    const {v,uv,f}=this.ribbons.get(this.paint)
    const k=v.length/3
    v.push(a.x,y,a.z,b.x,y,b.z,c.x,y,c.z)
    uv.push(0,0,1,0,.5,1)
    f.push(k,k+1,k+2)
  }
  arrow(p,y){
    this.mark(local(p,0,-.56),y+.034,.26,2.6)
    this.triangle(local(p,-.64,.63),local(p,.64,.63),local(p,0,1.81),y+.034)
  }
  finish(){
    for(const [m,{v,uv,f}] of this.ribbons){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(v,3))
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      g.setIndex(f)
      g.computeVertexNormals()
      const mesh=new T.Mesh(g,m)
      mesh.receiveShadow=true
      mesh.castShadow=(m===this.edge||m===this.asphalt)
      this.group.add(mesh)
    }
    for(const [name,{g,m,cast,items}] of this.batches) {
      if(!items.length) continue
      const mesh=new T.InstancedMesh(g,m,items.length)
      mesh.name=name
      items.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color)})
      mesh.castShadow=cast
      mesh.receiveShadow=name!=='tree' && name!=='shade'
      this.group.add(mesh)
    }
  }
}
