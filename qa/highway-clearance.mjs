// Sample at 10 Hz independently of rendering. Measure actual vehicle bodies,
// not lane reservations, the planned path or the distance to a work zone.
const round=x=>Math.round(x*10)/10
const quantile=(a,p=.5)=>a.length?round(a.sort((x,y)=>x-y)[Math.floor(a.length*p)]):null

export function highwayClearance(){
  const traffic=[],highSpeed=[],firstLeft=[],following=[]
  const fastRear=new Set(),passes=new Set()
  let peak=0,empty=0,longest=0,cargo,firstBox
  return {
    sample(d){
      let gap=Infinity,lead
      for(const c of d.flow.vehicles){
        if(c.block)continue
        const ds=c.s-d.distance
        const clearance=ds-(c.length+4.997)*.5
        if(Math.abs(c.offset-d.offset)<1.9&&ds>0&&clearance<gap){
          gap=clearance
          lead=c
        }
        if(Math.abs(ds)>120)continue
        peak=Math.max(peak,c.v*3.6)
        if(c.offset<d.offset-2.5){
          if(ds<0&&c.v*3.6>140)fastRear.add(c.id)
          if(ds>5&&fastRear.has(c.id))passes.add(c.id)
        }
      }
      const e=d.event
      if(e.kind==='cargo'&&e.obstacle&&(!firstBox||firstBox===e.obstacle)){
        const rear=d.behind
        firstBox=e.obstacle
        cargo??={time:round(e.hit),rearType:rear?.type,
          rearGap:rear?round(d.distance-rear.s-(4.997+rear.length)/2):null,
          rearKmh:rear?round(rear.v*3.6):null,minKmh:Infinity}
        if(d.distance<e.obstacle.s+5)cargo.minKmh=Math.min(cargo.minKmh,round(d.v*3.6))
      }
      if(d.v<60/3.6||d.move||d.hazard||e.stage==='blocked'){
        empty=0
        return
      }
      gap=Math.min(350,gap)
      traffic.push(gap)
      if(d.lane===0&&d.t<30)firstLeft.push(gap)
      if(d.v>=110/3.6)highSpeed.push(gap)
      if(lead&&gap<60&&Math.abs(lead.v-d.v)<1.5)following.push(gap/d.v)
      empty=gap>100?empty+1:0
      longest=Math.max(longest,empty)
    },
    results(){
      return {normalSeconds:traffic.length/10,medianFrontM:quantile(traffic),p90FrontM:quantile(traffic,.9),
        above80mPercent:traffic.length?round(100*traffic.filter(x=>x>80).length/traffic.length):null,
        longestAbove100mSeconds:longest/10,medianFrontAt110PlusM:quantile(highSpeed),
        firstLeftMedianM:quantile(firstLeft),matchedSpeedMedianSeconds:quantile(following),
        peakTrafficKmh:round(peak),passesAfterApproachingAbove140Kmh:passes.size,firstCargo:cargo}
    }
  }
}
