import {icon} from './icons.js'

// A single soundtrack continues across scenarios, independent of simulation rate.
export function soundtrack(audio,button,level,tr){
  let enabled=true, running=true, blocked=false
  audio.volume=Number(level.value)/100
  function render(){
    const on=enabled&&!blocked
    icon(button,on?'sound':'muted')
    button.setAttribute('aria-pressed',on)
    button.title=button.ariaLabel=tr(on?'关闭背景音乐':'开启背景音乐')
  }
  function sync(){
    if(!enabled||!running||document.hidden){
      audio.pause()
    }else{
      audio.play().then(()=>{
        blocked=false
        render()
      }).catch(error=>{
        if(error.name==='AbortError')return
        blocked=true
        render()
        if(error.name!=='NotAllowedError')button.title=tr('配乐加载失败，点击重试')
      })
    }
    render()
  }
  button.onclick=()=>{
    enabled=blocked||!enabled
    blocked=false
    if(enabled&&!audio.volume) level.value=50
    audio.volume=Number(level.value)/100
    sync()
  }
  level.oninput=()=>{
    audio.volume=Number(level.value)/100
    enabled=audio.volume>0
    blocked=false
    sync()
  }
  // Retry on a user gesture only when the browser denied automatic playback.
  function unlock(event){
    if(blocked&&enabled&&running&&!button.contains(event.target)&&event.target!==level)sync()
  }
  document.addEventListener('click',unlock)
  document.addEventListener('keydown',unlock)
  document.addEventListener('visibilitychange',sync)
  sync()
  return {render,play(playing){running=playing;sync()}}
}
