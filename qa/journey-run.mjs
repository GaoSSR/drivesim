// node qa/journey-run.mjs [seconds [highway|viaduct|city [variant]]]
// Run the actual drivers independently of display frame rate. Inspect the
// oriented footprints passed to the renderer, including the other decks.
import assert from 'node:assert/strict'
import {journey,routes} from '../src/journeys.js'
import {stepTime} from '../src/driver.js'
import {junctions,station,crossPhase} from '../src/corridor.js'
import {traffic} from '../src/traffic.js'
import {local} from '../src/motion.js'
import {translate} from '../src/locale.js'
import {highwayClearance} from './highway-clearance.mjs'

const seconds=Number(process.argv[2]??1800)
const modes=process.argv[3]?[process.argv[3]]:Object.keys(routes)
const variant=Number(process.argv[4]??0)
const round=x=>Math.round(x*100)/100
const median=a=>a.sort((a,b)=>a-b)[a.length>>1]
const halfExtents={
  SU7:[.9815,2.4985],Cargo:[1.17,3.61],Cross:[1,2.42],Sedan:[1,2.42],Pickup:[1,2.42],
  Person:[.21,.23],Box:[.8,.8],Cone:[.265,.265],Barrier:[.305,1.68]
}
function project(a,b,dx,dz){
  // Use both local axes on each rectangle. Allow 25 mm at a contact edge.
  const cos=Math.abs(a.c*b.c+a.b*b.b),sin=Math.abs(a.c*b.b-a.b*b.c)
  return Math.abs(a.c*dx+a.b*dz)<a.w+cos*b.w+sin*b.len-.025&&
    Math.abs(a.b*dx-a.c*dz)<a.len+cos*b.len+sin*b.w-.025
}

function includeHazards(d,cars){
  const p=d.pedestrian
  if(p)cars.push({...d.track.at(p.station,p.x),type:'Person',y:0})
  for(const c of d.flow?.vehicles??[]){
    if(!c.block||Math.abs(c.s-d.distance)>180)continue
    const mid=d.track.at(c.s,c.offset)
    if(c.type==='Box'){
      cars.push({...mid,type:'Box',y:0})
    }else{
      const sign=c.lane===0?-1:1
      for(let i=0;i<19;i++){
        const x=sign*(-1.73+Math.max(0,6-i)*.57)
        cars.push({...local(mid,x,i*3.5-33),type:'Cone',fixture:true,y:0})
        if(i>=7&&i<=11)cars.push({...local(mid,-1.13*sign,i*3.5-33),type:'Barrier',fixture:true,y:0})
      }
    }
  }
}

function run(mode){
  assert(Object.hasOwn(routes,mode))
  const d=journey(mode,variant)
  const clearance=d.flow?highwayClearance():null
  const nearby=[],same=[],batches={},states=new Set(),encounters={},examples=[]
  const firstAction={},actions={}
  const tracked=new Set(['变道中止 · 回正','向左变道','侧后有车 · 直线减速','加塞避让','落物急刹','落物减速',
    '事故急刹','前车故障减速','施工区减速','低能见度减速','汇入主路','高架超车','驶出高架',
    '向左避障','向右避障','等候绿灯','行人急刹','礼让并线','路口左转'])
  let previousState,merging,cityMerges=0
  let stopped=0,maxStop=0,stops=0,peakSpeed=0,lateral=0
  const crashPairs=new Map()
  let unintended=0,egoHits=0,contacts=0,redLights=0,stopLines=0
  function sample(){
    const [ego,...fleet]=traffic(d)
    const visible=fleet.filter(o=>Math.hypot(o.x-ego.x,o.z-ego.z)<145)
    const types={}
    for(const o of visible)types[o.type]=(types[o.type]??0)+1
    for(const [name,n] of Object.entries(types))batches[name]=Math.max(n,batches[name]??0)
    const close=visible.filter(o=>Math.hypot(o.x-ego.x,o.z-ego.z)<120)
    nearby.push(close.length)
    same.push(close.filter(o=>Math.abs(o.y-ego.y)<.1&&Math.cos(o.h-ego.h)>.66).length)
    visible.push(ego)
    includeHazards(d,visible)
    for(const c of visible){
      const [w,len]=halfExtents[c.type]
      c.w=w
      c.len=len
      c.c=Math.cos(c.h)
      c.b=Math.sin(c.h)
    }
    visible.sort((a,b)=>a.x-b.x)
    for(let j=0;j<visible.length;j++){
      const a=visible[j]
      for(let k=j+1;k<visible.length&&visible[k].x-a.x<7.6;k++){
        const b=visible[k]
        const dx=b.x-a.x,dz=b.z-a.z
        if(Math.abs(dz)>7.6||Math.abs(a.y-b.y)>2||a.fixture&&b.fixture)continue
        if(!project(a,b,dx,dz)||!project(b,a,dx,dz))continue
        // A rotated wreck's corner touches the next car slightly before
        // bumper centres coincide. Exempt only the explicitly paired IDs.
        if(a.id&&b.id&&(crashPairs.get(a.id)===b.id||crashPairs.get(b.id)===a.id)){
          contacts++
          continue
        }
        if(a===ego||b===ego)egoHits++
        unintended++
        if(examples.length<6)examples.push([round(d.t),d.state,a.type,b.type,round(dx),round(dz)])
      }
    }
  }
  for(let k=0;k<Math.round(seconds/stepTime);k++){
    const prior=d.distance
    d.tick()
    assert(!d.contact,`Contact ${JSON.stringify(d.contact)}, variant ${variant}`)
    if(d.flow){
      const x=d.offset+1.45*Math.sin(d.error)
      const extent=.9815*Math.abs(Math.cos(d.error))+2.4985*Math.abs(Math.sin(d.error))
      assert(x-extent>=-5.625&&x+extent<=9.375,`Left highway at ${d.t} s, variant ${variant}`)
    }
    if(clearance&&k%9===0)clearance.sample(d)
    assert(!d.complete&&d.road===mode)
    assert(d.distance>=prior&&d.distance-prior<.38)
    if(d.district){
      if(d.state==='等候绿灯')assert(!d.isGreen(d.district.segment%8))
      if(d.district.joined&&d.district.joined!==merging)cityMerges++
      merging=d.district.joined
      const edge=d.district.distance-17.55-4.997/2
      if(edge>=0&&edge<d.distance-prior){
        stopLines++
        if(d.signal(d.district.segment%8,0)===0)redLights++
      }
    }else if(d.trip){
      const center=station(d.distance)
      for(const [i,junction] of junctions.entries()){
        const edge=junction-15-4.997/2
        if(station(prior)<edge&&center>=edge){
          stopLines++
          if(crossPhase(d,i)&&!d.released.has(i))redLights++
        }
      }
    }
    for(const car of d.event?.group??[])if(car.strikes)crashPairs.set(car.id,car.strikes.id)
    // Only count encounters that are actually observed, not deferred ones.
    if(d.event&&d.event.stage!=='prepare')encounters[d.event.kind]??=round(d.t)
    if(previousState!==d.state&&tracked.has(d.state)){
      firstAction[d.state]??=round(d.t)
      actions[d.state]=(actions[d.state]??0)+1
    }
    previousState=d.state
    if(!states.has(d.state)){
      states.add(d.state)
      assert(!/[\u4e00-\u9fff]/.test(translate(d.state,'en')),d.state)
    }
    if(!d.v&&!stopped)stops++
    stopped=d.v?0:stopped+stepTime
    maxStop=Math.max(maxStop,stopped)
    peakSpeed=Math.max(peakSpeed,d.v*3.6)
    lateral=Math.max(lateral,Math.abs(d.v*d.v*Math.tan(d.steer)/3))
    if(k%3===0)sample()
  }
  return {mode,seconds,variant,km:round(d.odometer/1000),peakKmh:round(peakSpeed),
    maxLateralMps2:round(lateral),stops,maxStopSeconds:round(maxStop),
    medianCars120m:median(nearby),medianSameHeadingAndLevel120m:median(same),
    peakPerType145m:batches,stopLines,redLights,cityMerges,firstEventSeconds:encounters,
    firstActionSeconds:firstAction,actionStarts:actions,
    scriptedContactPairSamples:contacts,unexpectedPairSamples:unintended,egoHitSamples:egoHits,
    clearance:clearance?.results(),examples,states:[...states]}
}
const results=modes.map(run)
console.log(JSON.stringify(results,null,2))
for(const r of results){
  assert.equal(r.unexpectedPairSamples,0,r.mode)
  assert.equal(r.redLights,0,r.mode)
  assert(r.maxStopSeconds<35,r.mode)
  assert(Object.values(r.peakPerType145m).every(n=>n<=256))
  if(r.mode==='highway')assert(r.peakKmh<=120&&r.medianSameHeadingAndLevel120m>=11)
}
