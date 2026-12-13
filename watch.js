const video = document.querySelector('video')
const languages = document.querySelectorAll('[data-lang]')
const scenes = document.querySelector('#scenes')
const list = document.querySelector('#list')
const sound = document.querySelector('#sound')
const warning = document.querySelector('[role="alert"]')
const url = new URL(location.href)
const chapters = [
  [0, '匝道汇入主路', 'On-ramp merge'],
  [18, '驶出高架', 'Exit ramp'],
  [30, '路口排队与左转', 'Traffic lights and left turn'],
  [48, '礼让邻车并线', 'Making room for a merge'],
  [56, '遮挡处行人横穿', 'Hidden pedestrian'],
  [64, '高速避让落物', 'Fallen cargo'],
  [70, '后车提速，中止变道', 'Aborted lane change'],
  [82, '邻车加塞', 'Sudden cut-in'],
  [88, '前方追尾', 'Crash ahead'],
  [97, '施工封道', 'Lane closure'],
  [102, '雾中连环事故', 'Pileup in fog']
]
const format = n => String(n).padStart(2, '0')
const requested = Number(url.searchParams.get('t'))
let position = chapters.some(([start]) => start === requested) ? requested : 0
let language

function showChapter() {
  const time = video.readyState ? video.currentTime : position
  let index = chapters.length - 1
  while (index > 0 && chapters[index][0] > time) index--
  if (list.children[index]?.hasAttribute('aria-current')) return
  list.querySelector('[aria-current]')?.removeAttribute('aria-current')
  list.children[index].setAttribute('aria-current', 'time')
  scenes.selectedIndex = index
  document.querySelector('#count').textContent = format(index + 1) + ' / ' + chapters.length
  document.querySelector('#title').textContent = chapters[index][language === 'zh' ? 1 : 2]
}

function updateSound() {
  sound.hidden = !video.muted || !warning.hidden
}

async function play() {
  try {
    await video.play()
  } catch (error) {
    if (error.name !== 'NotAllowedError' || video.muted) return
    video.muted = true
    // Native controls remain available if even muted autoplay is blocked.
    try { await video.play() } catch { /* Wait for a user gesture. */ }
  }
}

function load(lang, resume) {
  if (video.readyState) position = video.ended ? 0 : video.currentTime
  language = lang
  const zh = lang === 'zh'
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  document.title = zh ? 'DriveSim · 自动驾驶仿真' : 'DriveSim · Driving simulation'
  video.setAttribute('aria-label', document.title)
  document.querySelector('nav').setAttribute('aria-label', zh ? '视频语言' : 'Language')
  for (const button of languages) button.setAttribute('aria-pressed', button.dataset.lang === lang)
  sound.querySelector('span').textContent = zh ? '开启声音' : 'Sound on'
  warning.hidden = true
  warning.querySelector('span').textContent = zh ? '视频加载失败。' : 'The film could not load.'
  document.querySelector('#retry').textContent = zh ? '重新播放' : 'Try again'
  scenes.setAttribute('aria-label', zh ? '选择片段' : 'Chapters')
  document.querySelector('#list-label').textContent = zh ? '行车片段' : 'Chapters'
  scenes.replaceChildren()
  list.replaceChildren()
  for (const [t, cn, en] of chapters) {
    const stamp = format(Math.floor(t / 60)) + ':' + format(t % 60)
    const title = zh ? cn : en
    scenes.add(new Option(stamp + '  ' + title, t))
    const button = document.createElement('button')
    const cue = document.createElement('span')
    cue.textContent = stamp
    button.append(cue, title)
    button.onclick = () => seek(t)
    list.append(button)
  }
  video.poster = 'poster-' + lang + '.jpg'
  video.src = 'drivesim-' + lang + '.mp4'
  video.load()
  if (position) video.currentTime = position
  showChapter()
  updateSound()
  if (resume) play()
}

for (const button of languages) {
  button.onclick = () => {
    const lang = button.dataset.lang
    if (lang === language) return
    url.searchParams.set('lang', lang)
    history.replaceState(null, '', url)
    load(lang, !video.paused || !!video.error)
  }
}
scenes.onchange = () => seek(Number(scenes.value))
function seek(seconds) {
  position = seconds
  video.currentTime = position
  url.searchParams.set('t', position)
  history.replaceState(null, '', url)
  showChapter()
  play()
}
video.ontimeupdate = showChapter
video.onloadedmetadata = () => {
  if (position && !video.currentTime) video.currentTime = position
  showChapter()
}
video.onvolumechange = updateSound
video.onerror = () => {
  warning.hidden = false
  updateSound()
}
document.querySelector('#retry').onclick = () => load(language, true)
sound.onclick = () => {
  video.muted = false
  if (video.volume === 0) video.volume = 1
  play()
}
load(url.searchParams.get('lang') === 'zh' ? 'zh' : 'en', true)
