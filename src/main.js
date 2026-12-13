import * as T from 'three'
import {icon} from './icons.js'
import {rearMirror} from './mirror.js'
import {rearCar} from './incident-traffic.js'
import {cockpit} from './cockpit.js'
import {rig} from './camera.js'
import {Driver,stepTime} from './driver.js'
import {pedestrian} from './pedestrian.js'
import {guidance} from './guidance.js'
import {reflections} from './surfaces.js'
import {traffic} from './traffic.js'
import {models,Fleet,carReflections} from './vehicles.js'
import {buildWorld} from './world.js'
import {journey,routes,routeFrom,segmentName} from './journeys.js'
import {bindLanguage,initialLanguage,translate} from './locale.js'
import {freewayWorld} from './freeway-world.js'
import {corridorWorld} from './corridor-world.js'
import {obstacles} from './obstacles.js'
import {soundtrack} from './music.js'
import {notices} from './decisions.js'

const $=id=>document.getElementById(id)
const pressed=(id,b)=>$(id).setAttribute('aria-pressed',b)
const canvas=$('view')
const params=new URLSearchParams(location.search)
const applyLanguage=bindLanguage($('app'))
let lang=initialLanguage(params)
const tr=value=>translate(value,lang)
applyLanguage(lang)

async function start(){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene()
  scene.fog=new T.FogExp2(0xc5d6e6,.008)
  scene.background=new T.Color(0xc5d6e6)
  scene.environment=reflections()
  scene.environmentIntensity=.48
  const camera=new T.PerspectiveCamera(38,1,.18,350)
  camera.position.set(-5,20,28)
  function resize(){
    const {clientWidth:w,clientHeight:h}=canvas
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75))
    renderer.setSize(w,h,false)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
  }
  window.addEventListener('resize',resize)
  resize()
  const sun=new T.DirectionalLight(0xfff3dc,3.55)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-53,right:53,top:53,bottom:-53,near:.5,far:225})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00017
  sun.shadow.normalBias=.038
  sun.shadow.radius=2
  scene.add(sun,sun.target,new T.HemisphereLight(0xd8eaff,0x9dacc0,.81))

  const assets=await models()
  const pier=assets.Pier[0]
  const worlds={highway:freewayWorld(pier),viaduct:corridorWorld(pier),city:buildWorld(true,pier,true)}
  let legacyWorld
  const fleet=new Fleet(scene,assets)
  const mirror=rearMirror(renderer,scene,$('mirror'))
  const cabin=cockpit(renderer,scene,assets.su7)
  const fx=guidance(scene)
  const reflect=carReflections(assets.su7,scene,renderer,fx)
  const views=['top','follow','cockpit','detail','rear']
  const cameraRig=rig(canvas,camera,mode=>{for(const id of views) pressed(id,id===mode)})
  const locationInfo=routeFrom(params)
  let mode=locationInfo.mode
  let driver,accumulator=0,playing=true,rate=1,paint=0xbec7d2
  const walk=pedestrian(scene)
  const hazards=obstacles(scene)
  const music=soundtrack($('music'),$('sound'),$('volume'),tr)
  const notice=notices($('decision'))
  $('explain').onchange=()=>{$('decision').hidden=!$('explain').checked}
  function world(){
    if(driver.road)return worlds[driver.road]
    if(driver.trip)return worlds.viaduct
    return legacyWorld??=buildWorld(driver.urban,pier)
  }
  function playbackLabels(){
    const label=tr(playing?'暂停':'继续')
    $('play').setAttribute('aria-label',label)
    $('play').title=label+(lang==='en'?' (Space)':'（空格）')
    $('status').textContent=tr(playing?'L5 场景仿真':'已暂停')
    const full=!!document.fullscreenElement
    $('full').title=tr(full?'退出全屏':'全屏')
    $('full').setAttribute('aria-label',$('full').title)
    music.render()
  }
  $('language').onclick=()=>{
    lang=lang==='en'?'zh':'en'
    try{localStorage.setItem('drivesim-language',lang)}catch{}
    if(params.has('lang')){
      params.set('lang',lang)
      history.replaceState(null,'','?'+params)
    }
    applyLanguage(lang)
    playbackLabels()
  }
  function reset(index){
    if(driver)scene.remove(world().group)
    accumulator=0
    driver=index==null?journey(mode):new Driver(index)
    scene.add(world().group)
    for(const key of Object.keys(routes))pressed(key,key===mode)
    $('speedLimit').hidden=!driver.flow
    if(index==null){
      params.delete('case')
      params.set('mode',mode)
      history.replaceState(null,'','?'+params)
    }
    if(cameraRig.mode==='free')cameraRig.relocate()
    else cameraRig.move(cameraRig.mode,true)
  }
  function playback(){
    playing=!playing
    music.play(playing)
    icon($('play'),playing?'pause':'play')
    playbackLabels()
    $('app').classList.toggle('paused',!playing)
  }
  $('play').onclick=playback
  playbackLabels()
  reset(locationInfo.index)
  const selected=params.get('view')
  if(selected==='su7')cameraRig.move('detail',true)
  else if(views.includes(selected))cameraRig.move(selected,true)
  $('reset').onclick=()=>reset(driver.road?undefined:driver.scenario)
  for(const key of Object.keys(routes))$(key).onclick=()=>{
    if(mode!==key||!driver.road){
      mode=key
      reset()
    }
    if(!playing)playback()
  }
  for(const id of views) $(id).onclick=()=>{
    cameraRig.move(id)
    params.set('view',id)
    history.replaceState(null,'','?'+params)
    menu('layers','settings',false)
  }
  $('in').onclick=()=>cameraRig.zoom(.78)
  $('out').onclick=()=>cameraRig.zoom(1/.78)
  $('center').onclick=()=>cameraRig.center()
  for(const id of ['path','radar']) $(id).onchange=()=>{fx[id].visible=$(id).checked}
  for(const id of ['black','silver']) $(id).onclick=()=>{
    paint=id==='silver'?0xbec7d2:0x141922
    pressed('black',id==='black')
    pressed('silver',id==='silver')
  }
  function menu(btn,panel,open){
    $(panel).hidden=!open
    $(btn).setAttribute('aria-expanded',open)
  }
  for(const [button,panel] of [['rate','speeds'],['layers','settings']]){
    $(button).onclick=()=>menu(button,panel,$(panel).hidden)
    document.addEventListener('click',e=>{
      if(!$(panel).contains(e.target)&&!$(button).contains(e.target)) menu(button,panel,false)
    })
  }
  for(const item of $('speeds').children) item.onclick=()=>{
    rate=parseFloat(item.textContent)
    $('rate').firstElementChild.textContent=item.textContent
    for(const button of $('speeds').children) button.setAttribute('aria-pressed',item===button)
    menu('rate','speeds',false)
  }
  $('full').hidden=!document.fullscreenEnabled
  $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('app').requestFullscreen()
  document.addEventListener('fullscreenchange',()=>{
    const full=!!document.fullscreenElement
    icon($('full'),full?'shrink':'expand')
    playbackLabels()
  })
  document.addEventListener('keydown',e=>{
    if(e.code==='Space'&&e.target===document.body){e.preventDefault();playback()}
    if(e.key==='Escape'){menu('rate','speeds',false);menu('layers','settings',false)}
  })

  let previous
  function frame(now){
    const dt=previous===undefined?0:Math.min(.12,(now-previous)/1000)
    previous=now
    if(playing) accumulator+=dt*rate
    while(accumulator>=stepTime){driver.tick();accumulator-=stepTime}
    if(driver.complete) reset()
    const {v:velocity}=driver
    const cars=traffic(driver,paint)
    const car=cars[0]
    cameraRig.update(car,driver,dt,cars)
    notice(driver,playing?dt:0,lang)
    // Compensate for the extra air between an elevated camera and the ego.
    const fog=driver.flow?.0056+.0204*(driver.fog??0):driver.incident===3?.026:.008
    const cameraRange=Math.hypot(camera.position.x-car.x,camera.position.y,camera.position.z-car.z)
    scene.fog.density=driver.incident===3||driver.fog?fog*26/Math.max(26,cameraRange):fog
    sun.target.position.set(Math.round(car.x),0,Math.round(car.z))
    sun.position.set(-65,61,-64).add(sun.target.position)
    world().update?.(driver)
    const label=tr(segmentName(driver))
    if($('caseTitle').textContent!==label)$('caseTitle').textContent=label
    const inside=cameraRig.mode==='cockpit'
    $('app').classList.toggle('inside',inside)
    if(mode){
      const mileage=(driver.odometer/1000).toFixed(2)+' km'
      if($('mileage').textContent!==mileage)$('mileage').textContent=mileage
    }
    const check=driver.flow&&driver.check
    const follower=rearCar(driver)
    $('clearance').hidden=!follower&&!(check&&(driver.move||driver.caution))
    if(!$('clearance').hidden){
      const format=m=>m<0?'并排':m>250?'>250 m':Math.round(m)+' m'
      const delta=follower&&Math.round((follower.car.v-driver.v)*3.6)
      $('clearance').classList.toggle('closing',!!follower?.pressure)
      const data=follower?{
        rearNote:delta?tr('速度差')+' '+(delta>0?'+':'')+delta+' km/h':'后视影像',
        targetLane:follower.side?(follower.side<0?'左后快车':'右后快车'):follower.pressure?'后车逼近':
          follower.car.change?(follower.car.change===1?'后车向右绕行':'后车向左绕行'):!follower.car.v?'后车已停稳':follower.car.braking?'后车减速中':
          follower.original||!driver.flow&&Math.abs(follower.car.x-driver.offset)>2.3?'原车道后车':'同车道后车',
        firstMetric:'纵向净距',secondMetric:'车速',ahead:follower.gap.toFixed(1)+' m',
        behind:(!follower.car.v?0:Math.max(1,Math.round(follower.car.v*3.6)))+' km/h'
      }:{
        rearNote:'后视影像',targetLane:check.target<driver.lane?'左车道':'右车道',firstMetric:'前方',secondMetric:'后方',
        ahead:format(check.front),behind:format(check.rear)
      }
      for(const [key,value] of Object.entries(data))if($(key).textContent!==tr(value))$(key).textContent=tr(value)
    }
    const state=tr(driver.state)
    const inner=cabin.update(inside,driver,cars,state,lang==='en')
    const rear=!inside&&mirror.aim(driver,follower)
    fleet.update(cars,camera,driver,rear||inner)
    walk(driver)
    hazards(driver)
    fx.update(driver)
    const speed=String(Math.round(velocity*3.6))
    if($('velocity').textContent!==speed) $('velocity').textContent=speed
    const range=driver.distanceToObject===null?'':(driver.event?.stage==='blocked'?tr('前方')+' ':driver.flow||driver.incident===4?tr('前车')+' ':driver.phase==='abort'?tr('左侧')+' ':'')+Math.max(0,driver.distanceToObject).toFixed(1)+' m'
    if($('range').textContent!==range) $('range').textContent=range
    document.body.classList.toggle('warn',!!(driver.hazard||driver.caution))
    if($('driveState').textContent!==state) $('driveState').textContent=state
    if(inside)cabin.reflect()
    else reflect(now,camera)
    renderer.render(scene,camera)
    if(rear){
      scene.fog.density=fog
      mirror.draw()
    }
    if(!$('loading').hidden) $('loading').hidden=true
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
start().catch(error=>{
  console.error(error)
  $('loading').textContent=tr('场景未能加载，请检查 WebGL 2 和本地模型文件并刷新。')
})
