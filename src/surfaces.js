import * as T from 'three'

export function randomSource(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
}
const rand = randomSource(372)

function texture(size, draw) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return map
}

export const asphalt = texture(1024, (ctx,n) => {
  const image = ctx.createImageData(n,n)
  for (let i = 0; i < n*n; i++) {
    const x = (i % n) / n, y = Math.floor(i/n) / n
    const grain = (rand()+rand()-1)*39
    const mottling = 3*Math.sin(x*25.13 + Math.cos(12.56*y)) + 2*Math.cos(31.4*y+Math.sin(31.4*x))
    const g = 142 + grain + mottling
    image.data.set([g-2,g,g+3,255],4*i)
  }
  ctx.putImageData(image,0,0)
  for(let i=0;i<4700;i++) {
    ctx.fillStyle = rand() > .5 ? '#ffffff12' : '#1c1f2514'
    ctx.fillRect(rand()*n,rand()*n,rand()*2.2,rand()*2.2)
  }
})

export const facade = texture(512,(ctx,n)=>{
  ctx.fillStyle='#deE4e8'
  ctx.fillRect(0,0,n,n)
  for(let i=0;i<8;i++) for(let j=0;j<16;j++) {
    const x=j*32,y=i*64
    ctx.fillStyle='#8495a0'
    ctx.fillRect(x,y,32,51)
    ctx.fillStyle=['#6a8397','#81a0b8','#7391a6','#abc1d2','#b8c9d3'][Math.floor(rand()*5)]
    ctx.fillRect(x+1,y+1,30,46)
    ctx.fillStyle='#3145556b'
    ctx.fillRect(x,y,32,5)
    ctx.fillStyle='#ffffff70'
    ctx.fillRect(x,y+51,32,3)
    ctx.fillRect(x,y,2,54)
  }
})

export const shadowMap = texture(128, (ctx,n)=>{
  const g = ctx.createRadialGradient(n/2,n/2,0,n/2,n/2,n/2)
  g.addColorStop(0,'#000f')
  g.addColorStop(.5,'#000b')
  g.addColorStop(.81,'#0003')
  g.addColorStop(1,'#0000')
  ctx.fillStyle=g
  ctx.fillRect(0,0,n,n)
})

const leaf = texture(256,(ctx,n)=>{
  for (let i=0;i<32;i++){
    const a=rand()*6.28, r=rand()**.65*.387*n
    const x=n*.5+Math.cos(a)*r, y=n*.5+Math.sin(a)*r
    for(let j=0;j<39;j++){
      const phi=rand()*6.28, rad=rand()**.5*34
      const l= 44+rand()*45-(Math.sin(phi)*rad)*.36
      ctx.fillStyle='hsl(70, 15%, '+l+'%)'
      ctx.beginPath()
      ctx.ellipse(x+Math.cos(phi)*rad,y+Math.sin(phi)*rad,2+rand()*5,1.5+rand()*2.5,rand()*3.14,0,Math.PI*2)
      ctx.fill()
    }
  }
})
leaf.wrapS=leaf.wrapT=T.ClampToEdgeWrapping

// Crossed clusters with outward normals keep the crowns volumetric at bird's-eye angles.
export function canopy() {
  const points=[],normals=[],colors=[],index=[],uv=[]
  for(let k=0;k<58;k++) {
    const theta=k*2.4, y=2*(k+.5)/58-1, r=Math.sqrt(1-y*y)*(.63+.42*rand())
    const n = new T.Vector3(Math.cos(theta)*r,y,Math.sin(theta)*r)
    const origin = n.clone().multiplyScalar(2.36)
    origin.y = 5.65+origin.y*1.08
    const shade=.86+.34*y+rand()*.22
    for(let j=0;j<2;j++) {
      const q = new T.Quaternion().setFromEuler(new T.Euler(j===0?1.21+rand()*.7:rand()*.9,theta+rand(),rand()*3,'YXZ'))
      const size = .98+rand()*.72, i=points.length/3
      for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
        const p=new T.Vector3(a*size,b*size,0).applyQuaternion(q)
        normals.push(...p.clone().multiplyScalar(.32).add(n).add(new T.Vector3(0,.55,0)).normalize().toArray())
        points.push(...p.add(origin).toArray())
        colors.push(shade,shade,shade)
        uv.push((a+1)/2,(b+1)/2)
      }
      index.push(i,i+1,i+2,i,i+2,i+3)
    }
  }
  const g=new T.BufferGeometry()
  for(const [name,attr] of Object.entries({position:points,normal:normals,color:colors,uv})) {
    g.setAttribute(name,new T.Float32BufferAttribute(attr,name==='uv'?2:3))
  }
  g.setIndex(index)
  const m=new T.MeshLambertMaterial({map:leaf,alphaTest:.34,vertexColors:true,side:T.DoubleSide})
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
  }
  return {g,m}
}

export function reflections() {
  const map=texture(512,(ctx,n)=>{
    const grad=ctx.createLinearGradient(0,0,0,n)
    for (const [at,c] of [[0,'#7494b6'],[.32,'#d3eaff'],[.49,'#f8fdff'],[.5,'#47535e'],[.7,'#758089'],[1,'#374452']]) grad.addColorStop(at,c)
    ctx.fillStyle=grad
    ctx.fillRect(0,0,n,n)
    for(let i=0;i<74;i++) {
      ctx.fillStyle=rand()>.45?'#354958':'#607582'
      ctx.fillRect(i*7,n/2,rand()*11,-rand()*73)
    }
    ctx.fillStyle='#fff'
    ctx.fillRect(48,34,51,140)
    ctx.fillRect(295,34,14,165)
  })
  map.mapping=T.EquirectangularReflectionMapping
  return map
}
