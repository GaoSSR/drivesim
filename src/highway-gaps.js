export function occupied(c,lane){
  return c.lane===lane||c.move?.target===lane
}

// All values are bumper gaps. A vehicle crossing a line occupies both lanes.
export function gaps(c,lane,vehicles){
  let front=Infinity,rear=Infinity,lead,back,clearance=Infinity
  for(const other of vehicles){
    if(other===c||!occupied(other,lane))continue
    const delta=other.s-c.s
    const gap=Math.abs(delta)-(c.length+other.length)*.5
    if(delta>=0&&gap<front){front=gap;lead=other}
    // A departing leader may temporarily be closer than a stationary
    // wreck. Keep the wreck in the braking calculation throughout.
    if(delta>0&&(other.fixed||other.v===0&&other.goal===0)){
      const rest=gap+(other.type==='Box'?other.v**2/14:0)
      clearance=Math.min(clearance,rest)
    }
    if(delta<0&&gap<rear){rear=gap;back=other}
  }
  return {front,rear,lead,back,clearance}
}
export const trafficLimit=160/3.6
export const changeTime=2.8
export const launchDistance=23

// Use the same build-up rate as slew() under hard braking. A driver who
// has already begun braking doesn't pay a second perception delay.
export const brakeRate=10
export const maxBrake=6.5
export const releaseRate=3
export function reaction(c){
  return c.type==='Cargo'?.55:.35
}
export function stoppingTravel(c,delay=0){
  const a=Math.max(-maxBrake,c.a)
  const v=Math.max(0,c.v+a*delay)
  const ramp=Math.min((maxBrake+a)/brakeRate,
    (a+Math.sqrt(a*a+2*brakeRate*v))/brakeRate)
  const remaining=Math.max(0,v+a*ramp-.5*brakeRate*ramp*ramp)
  return (v+c.v)*.5*delay+v*ramp+.5*a*ramp*ramp-brakeRate*ramp**3/6+
    remaining**2/(2*maxBrake)
}

// How much separation would be left if we stopped at our intended yield
// point and the car behind reacted to the brake lights? This is a forecast,
// not permission to drive through the obstacle or into an occupied lane.
export function rearRisk(ego,here,room){
  const c=here.back
  if(!c||c.fixed)return
  const closing=c.v-ego.v
  const margin=here.rear+Math.max(0,room)-stoppingTravel(c,c.a<-.6?0:reaction(c))
  return {car:c,margin,closing,ttc:closing>0?here.rear/closing:Infinity}
}

// Compare entry and exit gaps, including a decelerating lead and an
// accelerating vehicle arriving from behind. During this check we cannot
// count on the next driver giving way to the indicator.
export function opening(c,g,seconds,exit){
  const {front,rear,lead,back}=g
  const v=c.v
  if(!exitClear(c,g,exit))return false
  if(lead){
    const a=Math.min(0,lead.a)
    const moving=a<0?Math.min(seconds,-lead.v/a):seconds
    const atExit=front+moving*(lead.v+.5*a*moving)-v*seconds
    if(front<Math.max(8,.62*v)||atExit<Math.max(11,v))return false
  }
  if(back){
    const closing=Math.max(0,back.v-v)
    const gain=Math.min(Math.max(0,back.a)*seconds,trafficLimit-back.v)
    const brakeLoss=seconds*Math.min(0,c.a)**2/(2*releaseRate)
    const projected=Math.min(rear,rear+(v-back.v-.5*gain)*seconds-brakeLoss)
    if(projected<Math.max(9,.85*back.v,closing**2/8+reaction(back)*closing+6))return false
  }
  return true
}

// Keep enough space to clear the obstruction and still have a stationary
// following gap. A hole next to the car may lead into a stopped queue.
export function exitClear(c,g,exit){
  const travel=exit==null?launchDistance:Math.max(launchDistance,exit-c.s)
  return g.clearance>=travel+5
}

export function launchGap(c,g,exit){
  const {front,rear,lead,back}=g
  if(!exitClear(c,g,exit))return false
  // A slow leader must also clear the pull-out arc, even if temporarily
  // stopped without being marked as a permanent obstruction.
  if(lead&&front<Math.max(12,launchDistance+5-3*lead.v))return false
  return rear>=9+(back?stoppingTravel(back,reaction(back)):0)
}

// At 65% of the quintic lane change the lateral displacement is 2.87 m.
// Account for signalling, the front overhang, and the corner of a truck.
export const clearTime=(signal,duration)=>signal+.65*duration

export function escapeLane(c,vehicles,room,preferred,signal,duration,exit){
  if(c.v<8||room<c.v*clearTime(signal,duration)+5)return
  // A hard-braking car keeps losing speed while releasing the brake.
  // Quintic lateral jerk scales with 1 / duration³, steering rate with jerk / v².
  const minSpeed=10*(changeTime/duration)**1.5
  if(c.busy&&c.v-Math.min(0,c.a)**2/(2*releaseRate)<minSpeed)return
  const other=2*c.lane-preferred
  for(const lane of [preferred,other]){
    if(lane<0||lane>3)continue
    if(opening(c,gaps(c,lane,vehicles),signal+duration,exit))return lane
  }
}
