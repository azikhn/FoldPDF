const paths={
  compress:'M4 4l6 6m0-6v6H4m16 10-6-6m0 6v-6h6M4 20l6-6m-6 0h6v6M20 4l-6 6m0-6v6h6',
  edit:'M12 4H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-6M9 15l1-4 8-8a2.12 2.12 0 0 1 3 3l-8 8-4 1zm7-10 3 3',
  folder:'M3 18V6a2 2 0 0 1 2-2h4l2.5 3H18a2 2 0 0 1 2 2v1m-17 8 2.35-6.8A2 2 0 0 1 7.24 10H21a1.2 1.2 0 0 1 1.15 1.6l-2.3 6.8A2.3 2.3 0 0 1 17.7 20H5a2 2 0 0 1-2-2Z',
  sample:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm0 0v6h6M8 12h8m-8 4h6',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0zM9 9a3 3 0 1 1 5 2c-1.7 1-2 1.4-2 2.5m0 3.5v.1',
  shield:'M12 2C9 4 6 5 3.5 5v6C3.5 16 7 20 12 22c5-2 8.5-6 8.5-11V5C18 5 15 4 12 2ZM8.5 12l2.3 2.3 4.7-5',
  text:'M4 8V4h16v4m-8-4v16m-4 0h8',highlight:'m14 4-9 9 6 6 10-10M9 17l-3 3H2l5-5m7 6h8M12 6l6 6',
  pen:'m4 15-1 6 6-1L21 8a2 2 0 0 0 0-3l-2-2a2 2 0 0 0-3 0zm9-9 5 5M4 15l5 5',
  pages:'M7 3h13v14H7zM3 7v14h13',
  undo:'M9 5 3 11l6 6m-6-6h12a5 5 0 0 1 5 5v3',
  redo:'M15 5l6 6-6 6m6-6H9a5 5 0 0 0-5 5v3',
  left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  x:'m6 6 12 12M6 18 18 6',check:'m4 12 5 5L20 6',
  rotate:'M20 10a8.25 8.25 0 1 0 0 5m0-11v6h-6',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  save:'M4 20V4h13l3 3v13H4zm4 0v-7h8v7M8 4v5h7V4'
};
export function icon(name){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
}
export function icons(){
  for(const item of document.querySelectorAll('[data-icon]'))item.innerHTML=icon(item.dataset.icon);
  for(const item of document.querySelectorAll('[data-gap]')){
    const gap=Number(item.dataset.gap);
    item.innerHTML='<svg viewBox="0 0 44 44" fill="none" aria-hidden="true">'+[1,0,-1].map((n,i)=>
      '<path d="M4 '+(22+gap*n)+'l17-8.6q1-.5 2 0L40 '+(22+gap*n)+'l-17 8.6q-1 .5-2 0z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill="white"/><path d="M4 '+(22+gap*n)+'l17-8.6q1-.5 2 0L40 '+(22+gap*n)+'l-17 8.6q-1 .5-2 0z" fill="currentColor" opacity="'+[.34,.22,.12][i]+'"/>'
    ).join('')+'</svg>';
  }
}
