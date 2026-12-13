// Explanations follow the controller's transitions, even when changing playback speed.
export function explanation(d,lang='zh'){
  const en=lang==='en'
  const s=d.state
  if(d.flow){
    if(s==='前方碰撞')return en?['Front impact','Contact detected. Braking with hazard lights on.']:['前方碰撞','车辆已发生接触，继续制动，双闪已开启。']
    if(s==='后车追尾')return en?['Rear impact','The following vehicle could not stop in time. Braking with hazard lights on.']:['发生追尾','后车来不及停下，主车受撞后继续制动，双闪已开启。']
    if(s==='货箱松动 · 拉开车距')return en?['Loose cargo','The pickup’s load is shifting. Slowing down and checking traffic behind.']:['货箱松动','前车货箱晃动，先减速拉开距离，同时观察后方来车。']
    if(d.move?.evasive&&d.event?.kind==='cargo'){
      const right=d.move.target>d.event.lane
      const closing=d.event.sideApproach
      const warning=closing?(en?
        `A vehicle was closing at ${closing.kmh} km/h on the ${right?'left':'right'}. `:
        `${right?'左':'右'}后车以 ${closing.kmh} km/h 逼近，`):''
      return en?['Passing fallen cargo',warning+`Taking the open gap on the ${right?'right':'left'} while moving.`]:
        ['带速绕开落物',warning+`${right?'右':'左'}侧前后有空隙，向${right?'右':'左'}绕过货箱。`]
    }
    if(d.event?.stage==='blocked'&&d.event.rearRisk?.margin<5&&d.event.rearRisk.closing>0&&d.v>.1&&d.move?.abort==null)
      return en?['Rear vehicle closing','The following vehicle has little room to brake. Using the space ahead to slow down and checking both lanes.']:
        ['后车制动空间不足','利用前方余量逐步减速，同时检查两侧能否绕行。']
    if(s==='变道中止 · 回正'&&d.event?.stage==='blocked')
      return en?['Gap closing','Cancelling the move and braking for the obstruction in this lane.']:['中止绕行','邻道空隙缩小，收回方向并在本车道制动。']
    if(s==='变道中止 · 回正')return en?['Lane change cancelled',`The gap is closing. Returning to this lane.`]:['中止变道','目标车道的可用空间缩小，收回方向，留在原车道。']
    if(s==='让行左后快车')return en?['Holding position',`A faster vehicle is approaching from behind on the left. Waiting for it to pass.`]:['暂缓变道','左后方有车接近，先留在本车道，重新评估空隙。']
    if(s==='左侧有车并行')return en?['Vehicle alongside',`A vehicle is next to us on the left. Staying in this lane.`]:['保持车道','左侧有车辆并行，暂缓并线。']
    if(s==='左后车距不足')return en?['Waiting for a gap',`The vehicle behind in the left lane is too close to merge.`]:['等待空隙','左后方距离不足，暂缓并线。']
    if(s==='左前车距不足')return en?['Following traffic',`There is too little space ahead in the left lane.`]:['先跟车','左前方间距不足，暂时跟随前车。']
    if(s==='向左变道')return en?['Passing a slower vehicle',`There is room ahead and behind to move left.`]:['超越慢车','左侧前后净距满足条件，向左并线超车。']
    if(s==='驶回右道')return en?['Overtake complete',`The vehicle we passed is far enough behind. Moving back to the right.`]:['完成超车','已与被超车辆拉开距离，驶回中间车道。']
    if(s==='加塞避让')return en?['Vehicle cutting in',`Another vehicle is entering this lane. Slowing to open a gap.`]:['应对加塞','邻车突然切入，保持本车道并减速，重新拉开车距。']
  }
  if(s==='撤销变道 · 回正'&&d.detected){
    const closing=Math.round((d.closingSpeed-d.v)*3.6)
    return en?['Lane change cancelled',`A car is closing from the left at ${closing} km/h. Letting it pass before trying again.`]:['中止变道','发现左后车时，速度差为 '+closing+' km/h。先回正，等它通过再超车。']
  }
  if(s==='侧后有车 · 直线减速')return en?['Braking in lane',`A vehicle cut in from the right. Another is closing on the left. Slowing down in this lane.`]:['保留制动空间','右车突然加塞，左后方也有来车。保持本车道，减速拉开距离。']
  if(s==='重新确认 · 左侧超车')return en?['New gap available',`The faster car has passed. Moving left to pass the truck.`]:['重新选择空隙','快车已通过，左后方空隙足够。现在越过前方货车。']
  if(s==='前方急刹')return en?['Hard braking ahead',`Traffic ahead is slowing sharply. Braking in this lane to keep a buffer.`]:['前方急刹','前方车流突然减速，保持车道，提前制动留出空间。']
  if(s==='前车故障减速')return en?['Breakdown ahead','The vehicle ahead is stopping with its hazard lights on. Braking and checking the next lane.']:['前车故障','前车亮起双闪，在车道内减速停车。先制动，再观察邻道车流。']
  if(s==='事故急刹')return en?['Collision ahead',`Vehicles have collided ${Math.round(d.distanceToObject)} m ahead. Braking and checking for a way around.`]:['前方车辆相撞','事故车占用本车道，相距约 '+Math.round(d.distanceToObject)+' 米。减速并寻找绕行空隙。']
  if(s==='落物急刹'||s==='落物减速')return en?['Cargo in the lane','Braking for fallen cargo and checking for approaching vehicles before moving over.']:['货物脱落','减速避让货箱，检查后车速度和邻道空隙。']
  if(s==='等待左侧车流'||s==='等待右侧车流')return en?['Waiting to pass',`Checking approaching traffic and space in the next lane before moving off.`]:['暂缓绕行','检查相邻车道的前后车距，等待足够的起步空间。']
  if(s==='向左避障')return en?['Passing the obstruction',`The lane is clear. Moving left around the obstruction.`]:['向左避障','左侧空隙已足够，向左并线绕过障碍。']
  if(s==='向右避障')return en?['Passing the obstruction',`There is a safe opening on the right. Moving around the obstruction.`]:['向右避障','右侧车辆留出了空隙，向右并线绕过障碍。']
  if(s==='施工区减速')return en?['Lane closed',`Cones block the lane ahead. Slowing down and checking the next lane.`]:['前方封道','锥桶封闭了当前车道。提前减速，检查邻道空隙。']
  if(s==='低能见度减速')return en?['Reduced visibility',`Fog ahead. Slowing down to leave more room to stop.`]:['雾区降速','能见距离缩短。降低车速，给前方突发状况留出制动空间。']
  if(s==='汇入主路')return en?['Merging into traffic',`There is a gap in the main road. Matching speed and joining across the dashed line.`]:['找到合流空隙','前后间距满足汇入条件。匹配主路车速，从虚线处并入右车道。']
  if(s==='向左变道')return en?['Preparing to pass',`There is space to the left. Signalling before passing the slower vehicle.`]:['选择超车时机','前车较慢，左侧有足够空隙。打灯向左变道。']
  if(s==='进入减速车道')return en?['Approaching exit',`Taking the exit lane and easing off for the curve into the city.`]:['准备驶出高架','进入高架出口减速车道，降低车速通过连接城区的弯道。']
  if(s==='红灯减速'&&d.distanceToObject<45)return en?['Red light',`Slowing to stop at the line while traffic crosses.`]:['路口停车','前方红灯，按停止线位置减速，给横向车流让行。']
  if(s==='路口左转')return en?['Protected left turn',`The light has turned green. Following the curve into the new lane.`]:['通过路口','信号放行，沿左转弧线进入目标车道。出弯后回正。']
  if(s==='礼让并线'&&d.district?.request)return en?['Making space','The vehicle on the right has signalled. Easing off to make space.']:['主动留出空隙','右侧车辆打灯准备并线，减速拉开间距。']
  if(s==='礼让并线'&&d.cutIn?.heading<0)return en?['Vehicle merging',`A vehicle is moving across from the right. Slowing to make space.`]:['右侧车辆并线','前方车辆正在向左并线，先减速给它留出空间。']
  if(s==='遮挡区减速')return en?['Obstructed crossing',`Visibility is limited on the right. Slowing in case someone steps out.`]:['注意视线盲区','人行横道右侧视线受阻，提前降速，准备让行。']
  if(s==='行人急刹')return en?['Pedestrian detected',`Someone is running across the lane. Braking until the crossing is clear.`]:['盲区出现行人','行人突然从右侧跑出。立即制动，等行人走出行驶路径。']
  if(s==='起步跟车')return en?['Queue moving',`Traffic ahead is moving. Following as the gap opens.`]:['排队起步','前车开始移动，等待间距拉开，再平稳跟上。']
}

export function notices(element){
  let current,shown=new Set(),remaining=0,previous,info,language,section
  return (driver,elapsed,lang='zh')=>{
    const intersection=driver.trip&&driver.urban?driver.crossings.get(driver.crossings.size-1):null
    const next=driver.event??driver.district?.segment??intersection??driver.lap
    if(current!==driver||section!==next){
      current=driver
      section=next
      shown.clear()
      remaining=0
      info=previous=null
    }
    if(driver.flow&&previous!==driver.state){
      remaining=0
      if(driver.state==='高速通行'||driver.state==='超车中')shown.clear()
      previous=driver.state
    }
    if(driver.phase==='recover'||driver.state==='恢复安全车距')remaining=0
    if(!shown.has(driver.state)){
      const zh=explanation(driver)
      if(zh){
        // Both translations use the observation at the time of the decision.
        info={zh,en:explanation(driver,'en'),state:driver.state}
        language=null
        shown.add(driver.state)
        element.classList.toggle('alert',!!(driver.hazard||driver.caution))
        remaining=3.6
      }
    }
    if(info&&lang!==language){
      language=lang
      element.querySelector('strong').textContent=info[lang][0]
      element.querySelector('p').textContent=info[lang][1]
    }
    if(info?.state==='红灯减速'&&driver.state!=='红灯减速'&&driver.state!=='等候绿灯')remaining=0
    remaining-=elapsed
    element.classList.toggle('visible',remaining>0)
  }
}
