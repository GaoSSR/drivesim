const paths={
  bridge:'M2 11h20M4 14h16M7 14v7m10-7v7M5 3v8M19 3v8M2 9l3-4q7 8 14 0l3 4',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14',
  muted:'M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5',
  detail:'M3 8h3l2-3h8l2 3h3v12H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  road:'M7 3 3 21M17 3l4 18M12 3v3m0 5v3m0 5v2',
  blocks:'M2 21h20M4 21V5l9-2v18m0-13h7v13M8 8h1m-1 4h1m-1 4h1m7-4h1m-1 4h1',
  layers:'m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
  expand:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5',
  shrink:'M8 3v5H3m13-5v5h5M3 16h5v5m8 0v-5h5',
  car:'M6 19v2m12-2v2M3 9l2 1 2-5a2 2 0 0 1 2-1h6a2 2 0 0 1 2 1l2 5 2-1M5 10h14l2 3v5H3v-5l2-3Zm2 4h2m6 0h2',
  top:'M7 3H3v4m14-4h4v4M3 17v4h4m10 0h4v-4M9 6h6v12H9zM9 10h6m-6 5h6',
  pause:'M6.5 5h3v14h-3zm8 0h3v14h-3z',
  play:'M7 4.5v15l12-7.5Z',
  reset:'M4 10a8.5 8.5 0 1 1 1.9 8M3 4v6h6',
  down:'m5 9 7 7 7-7',
  wheel:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM3 10q9-3 18 0m-18 2q8 1 8 9m10-9q-8 1-8 9m-2-9h2',
  target:'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0ZM12 1v4m0 14v4M1 12h4m14 0h4M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14'
}
export function icon(el,key) {
  const filled=key==='pause'||key==='play'
  el.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="'+(filled?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>'
}
for(const el of document.querySelectorAll('[data-icon]')) icon(el,el.dataset.icon)
