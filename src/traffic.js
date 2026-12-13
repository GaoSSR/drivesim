import {freewayCars} from './freeway.js'
import { block, express, local, mod, rotate } from './motion.js'
import {corridorTraffic} from './trip-traffic.js'
import {districtCars} from './district.js'

export const axis=(x,z=0,h=0)=>({x,z,h})
export const tangent = (i,t) => rotate(axis(-express.half-express.radius-15.8,-t),i*Math.PI/2)
export const lower = t => axis(t,-19,Math.PI/2)

export const corner=(i,x=0,forward=0)=>rotate(axis(block+x,-block-forward),-i*Math.PI/2)

const silver=0xbec7d2, white=0xedeff3, black=0x202633
const paints=[silver,0x446187,white,black,0x9b3d34,white,0x535e6b,0xc3c1b9]
const other=(k)=>k%9===7?'Cargo':k%3?'Sedan':'Cross'

export function traffic(driver,paint=silver){
  const {urban,t}=driver
  const vehicles=[{...driver.pose,y:0,paint,type:'SU7'}]
  if(driver.flow)return vehicles.concat(freewayCars(driver))
  if(driver.district)return vehicles.concat(districtCars(driver))
  if(driver.trip) return vehicles.concat(corridorTraffic(driver))
  function car(p,type,paint,y=0,reverse=false) {
    vehicles.push({...p,y,type,paint,h:p.h+(reverse?Math.PI:0)})
  }
  if(!urban){
    for(let i=0;i<4;i++) {
      for(let j=0;j<6;j++) {
        const dir=j<3?1:-1
        for(let k=0;k<12;k++) {
          const n=i*12+j*7+k
          const t0=(dir===1?1:-1)*(24+(j%3===0?22:j%3===1?9:15))
          const s=mod((k-5)*38+t0+dir*t*(16.2+j%3*2.3)+228,456)-228
          const p=local(tangent(i,s),dir*(2.82+(j%3)*3.8))
          car(p,other(n),paints[n%8],i%2?-7:0,dir<0)
        }
      }
    }
    for(const [i,c] of driver.highwayTraffic().entries()){
      car(express.at(c.s,c.offset),c.truck?'Cargo':other(i),c.truck?white:paints[i])
    }
    for(const sign of [-1,1]) for(let j=0;j<2;j++) for(let k=0;k<10;k++) {
      const s=mod(42*k+sign*t*(14+2*j)+j*21,420)-210
      car(local(lower(s),sign*(2.2+j*3.8)),other(k+j),paints[(k+j)%8],-7,sign<0)
    }
    for(const x of [-48,48]) for(const d of [-1,1]) for(let i=0;i<9;i++){
      const z=mod(38*i-t*d*11,342)-171
      car(axis(x+2*d,z),other(i),paints[i%8],-14.97,d<0)
    }
  } else {
    for(let i=0;i<4;i++) {
      for(const side of [0,1,2,3]) {
        const p=corner(i)
        p.h+=side*Math.PI/2
        for(let lane=0;lane<3;lane++){
          // The innermost lane follows the protected turn through all four junctions.
          if(side===0&&lane===0) continue
          if(side===1&&i%2===0){
            const flow=driver.crossings.get(i)
            if(flow){
              const dt=t-flow.start
              const dist=dt<3?1.7*dt*dt:15.3+10.2*(dt-3)
              const forward=dist-20.8-3*lane
              if(forward<190) car(local(p,2+lane*3.45,forward),lane===1?'Cross':'Sedan',paints[lane+1])
            }
            continue
          }
          const release=side===0?driver.released.get(i):undefined
          const n=i*3+lane+side*5
          const type=side===0&&lane===1&&i%2===1?'Cargo':other(n)
          const movement=(delay)=>{
            if(release===undefined) return 0
            const dt=Math.max(0,t-release-delay)
            return dt<4 ? dt*dt : 16+(dt-4)*8
          }
          const lead=(type==='Cargo'?-21.8:-20.7)+movement(.24*lane)
          if(lead<190) car(local(p,2+lane*3.45,lead),type,type==='Cargo'?white:paints[n%8])
          const second=-30+movement(.24*lane+1.1)
          if(n%3===1&&second<190) car(local(p,2+lane*3.45,second), 'Sedan',paints[(n+2)%8])
        }
      }

    }
  }
  return vehicles
}
