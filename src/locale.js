// The controller's state strings and the source HTML are Chinese. Keep
// translation at the display boundary so language never changes behaviour.
const english={
  'DriveSim · 自动驾驶仿真':'DriveSim · Autonomous driving simulator',
  '三维驾驶场景，拖动旋转，右键拖动平移，滚轮缩放':'3D driving scene. Drag to look around, right-drag to pan and scroll to zoom.',
  'L5 场景仿真':'L5 Simulation','已暂停':'Paused','仿真场景':'Road type',
  '高速公路':'Highway','城市高架':'Elevated','城市道路':'City',
  '影音设置':'View & audio','全屏':'Full screen','退出全屏':'Exit full screen',
  '规划路线':'Planned path','感知光圈':'Sensor rings','驾驶解说':'Driving insights','配乐音量':'Music volume',
  '开启背景音乐':'Play music','关闭背景音乐':'Mute music','配乐加载失败，点击重试':'Music unavailable. Click to retry.',
  '锁定车尾视角':'Lock chase camera','车身颜色':'Paint','金属银':'Silver','曜石黑':'Obsidian black',
  '模型 © s1657270997 · CC BY 4.0':'Model © s1657270997 · CC BY 4.0',
  '后视影像':'Rear view','前方':'Ahead','后方':'Behind','前车':'Lead','左侧':'Left','并排':'Alongside',
  '后车向左绕行':'Passing on left','后车向右绕行':'Passing on right','后车已停稳':'Stopped behind','后车减速中':'Braking behind',
  '原车道后车':'Original lane','同车道后车':'Behind you','纵向净距':'Gap','车速':'Speed',
  '速度差':'Delta','左后快车':'Fast car · left','右后快车':'Fast car · right','后车逼近':'Rear closing',
  '左车道':'Left lane','中间车道':'Middle lane','右车道':'Right lane',
  '仿真控制':'Simulation controls','重新开始':'Restart','暂停':'Pause','继续':'Resume','播放速度':'Speed',
  '自动跟车，进弯抬升，出弯回正':'Follow the car and adjust for bends','一键俯视':'Overhead view',
  '小米 SU7 特写':'Xiaomi SU7 close-up','跟车':'Follow','俯视':'Top','驾驶舱':'Cockpit','特写':'Close-up',
  '定位主车':'Recenter camera','放大':'Zoom in','缩小':'Zoom out',
  '正在加载驾驶场景…':'Loading the drive…',
  '场景未能加载，请检查 WebGL 2 和本地模型文件并刷新。':'Scene unavailable. Check WebGL 2 and local model files, then reload.',
  '自动驾驶':'Self-driving','连续行驶':'Continuous drive','高速通行':'Highway driving','主路通行':'Main road',
  '高架绕行与超车':'Ramp & passing','红灯刹停与左转':'Red light & left turn','鬼探头避让':'Hidden pedestrian',
  '高架合流与城区通行':'Ramp to city','城市干道与连续路口':'City intersections',
  '变道中止 · 后车提速':'Lane change cancelled','前车追尾 · 紧急绕行':'Crash avoidance',
  '强行加塞 · 侧后方来车':'Cut-in & blind spot','货物掉落 · 车道受阻':'Fallen cargo',
  '施工封道 · 借道通过':'Roadworks','浓雾多车事故':'Pileup in fog',
  '左转向灯 · 确认空隙':'Checking left','右转向灯 · 确认空隙':'Checking right','变道中止 · 回正':'Aborting lane change',
  '左侧有车并行':'Vehicle alongside','让行左后快车':'Yielding to faster car','左后车距不足':'Rear gap too small',
  '左前车距不足':'Front gap too small','车流减速 · 跟车':'Traffic slowing','恢复车速':'Regaining speed',
  '驶回右道':'Returning right','向左变道':'Changing lanes left','超车中':'Overtaking','自动跟车':'Following',
  '沿规划路线行驶':'On route','匝道加速':'Accelerating on ramp','寻找汇入空隙':'Finding a gap',
  '汇入主路':'Merging','主路跟车':'Following traffic','高架超车':'Passing','驶出高架':'Taking the exit',
  '进入减速车道':'Entering exit lane','沿主干道行驶':'On the avenue','等候绿灯':'Waiting for green',
  '排队减速':'Joining queue','红灯减速':'Red light ahead','起步跟车':'Queue moving',
  '等待前车起步':'Waiting for traffic',
  '城市跟车':'Following traffic','礼让并线':'Letting vehicle in','遮挡区减速':'Limited visibility',
  '行人急刹':'Braking for pedestrian','停车让行':'Yielding to pedestrian','路口左转':'Turning left',
  '观察周边车流':'Checking traffic','侧后有车 · 直线减速':'Braking in lane','加塞避让':'Yielding to cut-in',
  '恢复安全车距':'Restoring gap','撤销变道 · 回正':'Aborting lane change','准备超车':'Preparing to pass',
  '重新确认 · 左侧超车':'Resuming pass','返回行驶车道':'Returning to lane','低能见度减速':'Slowing in fog',
  '跟随货车':'Following truck','保持车距':'Keeping distance','施工区减速':'Slowing for roadworks',
  '货箱松动 · 拉开车距':'Loose load · backing off','落物减速':'Slowing for cargo','后车追尾':'Rear impact','前方碰撞':'Front impact',
  '前方急刹':'Hard braking ahead','匹配主路车速':'Matching traffic','邻车切入':'Vehicle cutting in',
  '落物急刹':'Braking for cargo','事故急刹':'Braking for crash','停车确认':'Stopped to check',
  '等待左侧车流':'Waiting for left gap','等待右侧车流':'Waiting for right gap',
  '向左避障':'Passing on the left','向右避障':'Passing on the right','通过受阻路段':'Passing obstruction',
  '前车故障 · 占道停车':'Breakdown ahead','前车故障减速':'Braking for breakdown',
  '恢复行驶':'Moving off'
}

export const translate=(s,lang)=>lang==='en'?(english[s]??s):s

export function initialLanguage(params){
  const query=params.get('lang')
  if(query==='zh'||query==='en')return query
  try{return localStorage.getItem('drivesim-language')==='en'?'en':'zh'}catch{return 'zh'}
}

// Capture fixed text nodes once, including labels nested next to icon SVGs.
// Dynamic elements (e.g. speed, sound and live alerts) update independently.
export function bindLanguage(root){
  const entries=[]
  for(const el of [document.querySelector('title'),...root.querySelectorAll('*')]){
    for(const node of el.childNodes){
      if(node.nodeType===3&&english[node.nodeValue])entries.push([node,'nodeValue',node.nodeValue])
    }
    for(const key of ['title','aria-label']){
      const source=el.getAttribute(key)
      if(source&&english[source])entries.push([el,key,source])
    }
  }
  return lang=>{
    document.documentElement.lang=lang==='en'?'en':'zh-CN'
    for(const [node,key,source] of entries){
      if(key==='nodeValue')node.nodeValue=translate(source,lang)
      else node.setAttribute(key,translate(source,lang))
    }
    const button=document.getElementById('language')
    button.textContent=lang==='en'?'中':'EN'
    button.title=button.ariaLabel=lang==='en'?'切换到中文':'Switch to English'
  }
}
