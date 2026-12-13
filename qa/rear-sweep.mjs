// Run with node qa/rear-sweep.mjs. The 160 km/h truck is a deliberate
// stress input. Neither its speed nor its starting gap is a traffic estimate.
import assert from 'node:assert/strict'
import {journey} from '../src/journeys.js'
import {laneCenter} from '../src/freeway.js'

// One moving pickup drops one box. Only neighbours change between replays.
export function replay({left=[],right=[],rear=28,backSpeed=25}={}){
  const d=journey('highway')
  d.v=25
  const add=(lane,s,v,type='Sedan')=>({
    id:++d.flow.serial,lane,s,offset:laneCenter(lane),v,goal:v,type,
    length:type==='Cargo'?7.22:4.84,a:0,angle:0,available:99
  })
  const back=add(1,-rear-(4.997+7.22)/2,backSpeed,'Cargo')
  const pickup=add(1,62,25,'Pickup')
  pickup.reserved=true
  const box={...add(1,58,25,'Box'),block:true,fixed:true,length:1.6}
  d.flow.vehicles=[back,pickup,box,...left.map(([s,v])=>add(0,s,v)),...right.map(([s,v])=>add(2,s,v))]
  const edge=box.s+box.v**2/14-.8
  d.event={kind:'cargo',stage:'blocked',hit:0,drop:box.s,release:box.v,edge,end:edge+1.6,
    group:[pickup],lane:1,target:0,obstacle:box}
  return {d,back,box}
}

function sweep(canChangeLane){
  let impacts=0,secondary=0,truckHitsBox=0,lastRearGapM=null
  for(let i=200;i<=500;i++){
    const rear=i/10
    const {d,box,back}=replay({rear,backSpeed:160/3.6})
    if(canChangeLane)back.available=0
    for(let k=0;k<9*90;k++){
      d.tick()
      const x=d.offset+1.45*Math.sin(d.error)
      const half=.9815*Math.abs(Math.cos(d.error))+2.4985*Math.abs(Math.sin(d.error))
      assert(x-half>=-5.625&&x+half<=9.375)
      assert(!d.contact||d.contact.rear===back.id)
    }
    if(d.rearImpact){
      impacts++
      lastRearGapM=rear
      if(d.rearImpact.secondary)secondary++
    }
    if(box.crashed&&back.crashed)truckHitsBox++
  }
  return {canChangeLane,cases:301,impacts,lastRearGapM,secondary,truckHitsBox}
}

if(import.meta.main)console.log(JSON.stringify([sweep(true),sweep(false)],null,2))
