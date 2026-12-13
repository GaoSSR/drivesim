// Long-running closed-loop check. All distances are metres, time in seconds.
import assert from 'node:assert/strict'
import {Driver,stepTime} from '../src/driver.js'
import {laneCenter,highwayCase,speedLimit} from '../src/freeway.js'

const duration=Number(process.argv[2]??1800)
const seeds=Number(process.argv[3]??10)
for(let i=0;i<seeds;i++){
  const d=new Driver(highwayCase,i)
  let minGap=Infinity,egoGap=Infinity,peak=0,fast=0,passes=0,min=Infinity,errors=0
  for(let k=0;k<duration/stepTime;k++){
    const last=d.lane
    d.tick()
    if(d.lane<last)passes++
    if(d.v*3.6>=119.5)fast++
    peak=Math.max(peak,Math.abs(d.v*d.v*Math.tan(d.steer)/3))
    min=Math.min(min,d.v)
    assert(!d.complete&&!d.urban&&d.v>=0&&d.v<=speedLimit&&peak<4.01)
    if(!d.move)assert(Math.abs(d.offset-laneCenter(d.lane))<.1)
    if(k%3)continue
    const cars=[{s:d.distance,length:4.997,offset:d.offset},...d.flow.vehicles]
    for(let a=0;a<cars.length;a++)for(let b=a+1;b<cars.length;b++){
      const v=cars[a],w=cars[b]
      if(Math.abs(v.offset-w.offset)>2.6)continue
      const gap=Math.abs(v.s-w.s)-(v.length+w.length)/2
      if(a===0)egoGap=Math.min(egoGap,gap)
      minGap=Math.min(minGap,gap)
      if(gap<=0)errors++
    }
  }
  console.log(JSON.stringify({seed:i,duration,km:d.odometer/1000,passes,fast:fast*stepTime,minSpeed:min*3.6,
    minGap,egoGap,peak,errors},(_,n)=>typeof n==='number'?+n.toFixed(3):n))
  assert.equal(errors,0)
}
