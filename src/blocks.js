import {axis} from './traffic.js'
import {corridor,width} from './corridor.js'
import {underpasses,serviceRoads} from './trip-traffic.js'

const stone=[0xd2c1ae,0xe8e7e3,0x9bb5c8,0xc4bdb4]
const tint=[0xe8dacc,0xb6c7d1,0x96b7cd,0xe0e5e6]
const awnings=[0x225b7d,0x953a32,0x3e545c,0xa37c51,0x386867]

// Shop fronts, stone apartment buildings and curtain wall offices share instanced batches.
export function frontage(b,x,s,dir,depth,floors,style){
  const y=b.ground, h=floors*3.36, p=axis(x,-s)
  const face=axis(x-dir*9,-s), trim=stone[style]
  const band=(level,d,height,color)=>b.box(p,y+level,18+d,height,depth+d,color)
  b.add('building',p,y+h*.5,18,h,depth,tint[style])
  band(h,.46,.42,trim)
  band(4.38,.48,.55,trim)
  b.box(axis(x+dir*2,-s+1),y+h+1.32,7.6,2.55,depth*.45,0x9ba6aa)
  for(const k of [-1,1]){
    b.box(axis(x-dir*4,-s+k*3),y+h+.69,2.7,1,3.5,0xd4d9d6)
    b.box(axis(x-dir*4,-s+k*3),y+h+1.22,2.15,.09,2.9,0x798b91)
    b.box(axis(x,-s+k*(depth/2-.15)),y+h+.47,18,.64,.22,trim)
  }
  if(style<2){
    for(let i=2;i<floors;i++){
      band(i*3.36,.4,.28,trim)
      for(const k of [-1,1]){
        const balcony=axis(face.x-dir*.56,-s+depth*k*.24)
        b.box(balcony,y+i*3.36,1.38,.18,depth*.28,trim)
        b.box(axis(face.x-dir*1.23,balcony.z),y+i*3.36+.54,.1,.93,depth*.28,0x809399)
      }
    }
  }else{
    for(let i=4;i<floors;i+=4)band(i*3.36,.33,.26,0xc2d2dc)
    for(const k of [-1,1])b.box(axis(x,-s+(depth*.5)*k),y+h*.5,2.35,h,.5,trim)
  }
  const count=style<2?4:8
  for(let k=0;k<=count;k++){
    const pier=axis(face.x,-s+depth*(k/count-.5))
    b.box(pier,y+h/2,.6,h,style<2 ? .83 : .23,trim)
  }
  for(let k=0;k<3;k++){
    const z=-s+(k-1)*depth/3
    b.box(axis(face.x-dir*.46,z),y+3.61,1.76,.75,depth/3-.25,awnings[(style+k)%5])
    b.box(axis(face.x-dir*.22,z),y+1.6,.48,3.2,depth/3-.47,0x415461)
    for(const off of [-1,0,1])b.box(axis(face.x-dir*.5,z+off*depth/9),y+1.6,.16,3.2,.09,0xb8c4c4)
  }
}

export function roadside(b,start){
  const floor=b.ground
  const end=start+255
  const center=(start+end)*.5
  b.box(axis(0,-center),floor-.2,620,.4,255,0xbbc1c4)
  for(const [x,dir] of serviceRoads){
    const fn=s=>axis(x,-s)
    b.strip(fn,start,end,-4.1,4.1,floor+.018,b.asphalt)
    for(const edge of [-3.76,0,3.76])b.lane(fn,start,end,edge,floor+.018,edge===0)
    b.box(axis(x+dir*6.96,-center),floor+.085,5.72,.17,255,0xd4d7d9)
    for(const edge of [-4.14,4.14])b.box(axis(x+edge,-center),floor+.12,.22,.24,255,0xf0efeb)
    for(let i=0;i<7;i++){
      const s=start+(i+.5)*255/7
      const atBase=dir===1&&s>1168&&s<1858
      if(!atBase&&underpasses.every(c=>Math.abs(c-s)>13)){
        b.lamp(axis(x+dir*4.4,-s),floor+.17,-dir)
        if(i%2===0){
          const p=axis(x+dir*5.94,-s-4.2)
          b.box(p,floor+.18,2.2,.08,3.1,0x767b70)
          b.tree(p,.94+b.rand()*.31)
        }
      }
    }
  }
  // Lots stop at each crossing bridge. Keep the ramp clear at both ends.
  const cuts=[start,...underpasses.filter(p=>p>start&&p<end),end]
  for(let i=1;i<cuts.length;i++){
    const a=Math.max(cuts[i-1],...underpasses.filter(p=>p<=cuts[i-1]).map(p=>p+11))
    const z=Math.min(cuts[i],...underpasses.filter(p=>p>=cuts[i]).map(p=>p-11))
    const count=Math.floor((z-a)/32)
    for(let j=0;j<count;j++){
      const pitch=(z-a)/count
      const s=a+(j+.5)*pitch
      for(const [x,dir] of serviceRoads){
        if(dir===1&&s>1170&&s<1860)continue
        const depth=Math.min(35,pitch-5-b.rand()*4)
        const style=Math.floor(b.rand()*4)
        const front=x+dir*(19+b.rand()*3)
        const nearRamp=dir===1&&[-1,0,1].some(k=>Math.abs(corridor.at(s+k*depth*.55,width).x-front)<17)
        if(!nearRamp){
          const floors=5+Math.floor(b.rand()*(style<2?6:11))
          frontage(b,front,s,dir,depth,floors,style)
        }
        const back=dir<0?-76:(s<1000?73:113)
        b.building(axis(back+dir*b.rand()*8,-s),25,depth,42+62*b.rand())
      }
    }
  }
}
