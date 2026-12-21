import {icons,icon} from './icons.js';
import {Document} from './engine.js';
icons();
const el=id=>document.getElementById(id);
const click=(id,handler)=>el(id).addEventListener('click',handler);
const set=(id,value)=>{el(id).textContent=value};
const show=(id,visible)=>{el(id).hidden=!visible};
const isEdit=()=>mode==='edit';
const pressed=(node,active)=>node.setAttribute('aria-pressed',String(active));
let mode='compress',engine,doc,bytes,name,pageIndex=0,zoom=1,output,toastTimer,tool='replace',level='balanced';
let changed=false,back=[],forward=[],pending,activeJob,stroke;
const palette={draw:['#234de4','#de354a','#121a2c','#088458'],highlight:['#ffdf29','#ff8596','#72edac','#70c4ff']};
const colors={draw:palette.draw[0],highlight:palette.highlight[0]};
const toRGBA=hex=>[...hex.slice(1).match(/../g).map(x=>parseInt(x,16)),255];
const toHex=arr=>'#'+arr.slice(0,3).map(n=>n.toString(16).padStart(2,'0')).join('');
const format=n=>n>=1048576?(n/1048576).toFixed(2)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' bytes';
function notify(message){
  clearTimeout(toastTimer);set('toast',message);show('toast',true);
  toastTimer=setTimeout(()=>show('toast',false),5200);
}
async function loadEngine(){
  if(engine)return;
  const [{init},wasm]=await Promise.all([import('./vendor/pdfium.js'),fetch('./vendor/pdfium.wasm')]);
  if(!wasm.ok)throw Error('PDF tools could not load. Reload and try again.');
  const f=await init({wasmBinary:await wasm.arrayBuffer()});
  f.PDFiumExt_Init();engine=f;
}
function demoHelp(privacy=false){
  set('infoTitle',privacy?'Your privacy':'How it works');
  show('howCopy',!privacy);el('info').showModal();el('info').scrollTop=0;
}
click('help',()=>demoHelp());click('privacy',()=>demoHelp(true));
for(const b of document.querySelectorAll('[data-dismiss]'))b.onclick=()=>b.closest('dialog').close();
function ask(title,info,label,yes){
  set('question',title);set('questionInfo',info);set('confirm',label);
  el('confirm').onclick=()=>{el('confirmDlg').close();yes()};
  el('confirmDlg').showModal();
}
click('stay',()=>el('confirmDlg').close());
async function busy(title,work,cancellable=false) {
  if(activeJob)return;
  activeJob=new AbortController();set('progressLabel',title);
  el('progress').removeAttribute('value');show('cancel',cancellable);
  el('busy').showModal();
  try {
    await new Promise(r=>setTimeout(r,20));
    await work(activeJob.signal);
  }catch(err){
    if(err.name!=='AbortError')notify(err.message?.slice(0,205)||'Unable to process this PDF.');
  }finally{el('busy').close();activeJob=null}
}
click('cancel',()=>activeJob?.abort());
el('busy').oncancel=ev=>{ev.preventDefault();if(!el('cancel').hidden)activeJob?.abort()};
function updatePreset(){
  level=document.querySelector('input[name=quality]:checked').value;
  set('presetInfo',({
    light:'Keeps extra detail in photos. A good choice for documents you plan to print.',
    balanced:'Reduces large images for everyday sharing. Text stays selectable.',
    strong:'Reduces image detail the most. Check fine print on scans before sharing.'
  })[level]);
}
el('levels').onchange=updatePreset;
function route(target){
  mode=target;
  const edit=isEdit();
  pressed(el('editTab'),edit);pressed(el('compressTab'),!edit);
  set('headline',edit?'Edit PDF':'Compress PDF');
  set('subtitle',edit?'Replace text, add notes and mark up your pages.':'Reduce file size while keeping your text sharp and selectable.');
  el('badgeIcon').innerHTML=icon(edit?'edit':'compress');
  el(doc?'levelSide':'levelHome').append(el('levels'));
  show('levelHome',!edit);show('editInfo',edit);
  show('start',!doc);show('workspace',!!doc);
  el('workspace').classList.toggle('editing',edit);
  show('editPanel',edit);show('compressPanel',!edit&&!output);show('resultPanel',!edit&&!!output);
  updatePreset();
  if(doc)refresh();
}
function chooseMode(target){
  if(mode===target)return;
  if(target==='edit' && output) return useResult();
  route(target);
}
click('editTab',()=>chooseMode('edit'));click('compressTab',()=>chooseMode('compress'));
click('toCompress',()=>chooseMode('compress'));
function closeFile(){
  function clear(){
    doc?.close();doc=null;bytes=null;output=null;name='';back=[];forward=[];pending=null;stroke=null;changed=false;
    el('page').width=el('ink').width=0;el('stage').scrollTo(0,0);el('targets').replaceChildren();
    el('content').value='';set('filename','');set('filedetails','');route(mode);window.scrollTo(0,0);
  }
  if(doc && (changed||output?.saved))ask('Close this PDF?','Download a copy first if you want to keep your changes.','Close PDF',clear);
  else clear();
}
click('brand',closeFile);click('closeFile',closeFile);
click('choose',()=>el('picker').click());
el('picker').onchange=ev=>{
  const file=ev.target.files[0];ev.target.value='';if(file)open(file);
};
click('sample',()=>open(null));
for(const event of ['dragenter','dragover','dragleave','drop']){
  window.addEventListener(event,e=>{
    if(!e.dataTransfer?.types.includes('Files'))return;
    e.preventDefault();
    if(doc||activeJob||document.querySelector('dialog[open]'))return;
    if(event==='drop'){
      el('drop').classList.remove('drag');
      if(e.dataTransfer.files.length!==1)return notify('Choose one PDF at a time.');
      open(e.dataTransfer.files[0]);
    }else if(event==='dragleave'){
      if(!e.relatedTarget)el('drop').classList.remove('drag');
    }else el('drop').classList.add('drag');
  });
}
async function open(file){
  if(file&&!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf')return notify('Please choose a PDF file.');
  await busy(file?'Opening PDF…':'Making your sample…',async()=>{
    const [data]=await Promise.all([file?file.arrayBuffer().then(buf=>new Uint8Array(buf)):import('./sample.js').then(m=>m.sampleBytes()),loadEngine()]);
    if(!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-'))throw Error('This file is not a valid PDF.');
    name=file?file.name:'Weekend Journal.pdf';pageIndex=0;zoom=1;tool='replace';
    install(data,0);back=[];forward=[];changed=false;
    route(mode);window.scrollTo(0,0);
  });
}
function install(data,index) {
  const replacement=new Document(engine,data);
  try{replacement.openPage(Math.min(index,replacement.count-1))}
  catch(error){replacement.close();throw error}
  doc?.close();doc=replacement;bytes=data;pageIndex=doc.index;output=null;
}
function snapshot(){return {data:bytes,index:pageIndex,changed}}
function push(stack,entry){
  stack.push(entry);
  let memory=stack.reduce((a,b)=>a+b.data.length,0);
  while(stack.length>1&&(stack.length>18||memory>80*1024*1024)) memory-=stack.shift().data.length;
}
function historyStep(from,to) {
  if(!from.length)return;
  const saved=snapshot(),target=from.at(-1);
  try{install(target.data,target.index);changed=target.changed;from.pop();push(to,saved);refresh()}catch(err){notify(err.message)}
}
click('undo',()=>historyStep(back,forward));click('redo',()=>historyStep(forward,back));
function edit(action){
  const saved=snapshot();
  try{
    doc.apply(action);
    const newBytes=doc.save();install(newBytes,pageIndex);
    changed=true;push(back,saved);forward=[];refresh();
    return true;
  }catch(e){
    install(saved.data,saved.index);refresh();
    if(el('textDlg').open)set('editError',e.message);
    else notify(e.message);
    return false;
  }
}
function pageMove(index){
  index=Math.round(index);
  if(!doc||!Number.isFinite(index)||index<0||index>=doc.count){
    el('pageNum').value=pageIndex+1;return;
  }
  try{doc.openPage(index);pageIndex=index;refresh();el('stage').scrollTo(0,0)}
  catch(err){doc.openPage(pageIndex);notify(err.message)}
}
click('prev',()=>pageMove(pageIndex-1));click('next',()=>pageMove(pageIndex+1));
el('pageNum').onchange=e=>pageMove(+e.target.value-1);
el('pageNum').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
function zoomBy(d){zoom=d?Math.max(.5,Math.min(3,zoom+d)):1;paint()}
click('in',()=>zoomBy(.25));click('out',()=>zoomBy(-.25));click('zoom',()=>zoomBy(0));
click('rotate',()=>edit({kind:'rotate'}));
click('remove',()=>ask('Delete page '+(pageIndex+1)+'?','This removes the current page from your working copy.','Delete page',()=>edit({kind:'delete'})));
function refresh(){
  set('filename',name);set('filedetails',format(bytes.length)+' · '+doc.count+(doc.count===1?' page':' pages')+(changed?' · Edited':''));
  el('pageNum').value=pageIndex+1;el('pageNum').max=doc.count;
  set('pageCount','/ '+doc.count);
  el('prev').disabled=!pageIndex;el('next').disabled=pageIndex>=doc.count-1;el('remove').disabled=doc.count===1;
  el('undo').disabled=!back.length;el('redo').disabled=!forward.length;
  paint();updateTools();
}
function paint(){
  if(!doc)return;
  const stage=el('stage'),sheet=el('sheet');
  const padding=parseFloat(getComputedStyle(stage).paddingLeft);
  const w=Math.max(50,stage.clientWidth-2*padding)*zoom;
  sheet.style.width=w+'px';sheet.style.height=w*doc.h/doc.w+'px';
  const pix=doc.render((w/doc.w)*Math.min(2.3,Math.max(1.5,window.devicePixelRatio)));
  for(const id of ['page','ink']){el(id).width=pix.width;el(id).height=pix.height}
  el('page').getContext('2d').putImageData(new ImageData(pix.rgba,pix.width,pix.height),0,0);
  set('zoom',Math.round(zoom*100)+'%');el('out').disabled=zoom<=.5;el('in').disabled=zoom>=3;
}
let previousWidth=0;
new ResizeObserver(([entry])=>{
  const width=entry.contentRect.width;
  if(width && width!==previousWidth && doc){previousWidth=width;paint()}
}).observe(el('stage'));
function updateTools(){
  stroke=null;
  const targets=el('targets');targets.replaceChildren();
  targets.dataset.mode=isEdit()?tool:'preview';
  if(!isEdit())return;
  document.querySelectorAll('[data-tool]').forEach(t=>pressed(t,t.dataset.tool===tool));
  const swatches=el('colors');swatches.replaceChildren();
  if(tool==='replace'){
    const runs=doc.textRuns();
    set('toolHint',runs.length?'Tap an outlined text block to edit it. Replacements use standard fonts.':'No editable text blocks on this page. Use Add text for scans or outlined letters.');
    for(const run of runs){
      const button=document.createElement('button');
      button.setAttribute('aria-label','Edit '+run.value.slice(0,100));
      button.title=run.value.slice(0,180);
      const pc=(x,s)=>100*x/s+'%';
      Object.assign(button.style,{left:pc(run.x-1.5,doc.w),top:pc(run.y-1.5,doc.h),width:pc(run.w+3,doc.w),height:pc(run.h+3,doc.h)});
      button.onclick=()=>textDialog({kind:'replace',run});
      targets.append(button);
    }
  }else if(tool==='text')set('toolHint','Tap where you want the new line to start. The point marks the text baseline.');
  else{
    set('toolHint',tool==='draw'?'Drag to draw a line or your signature. Scroll from the gray margin.':'Drag a box across the area to highlight. Scroll from the gray margin.');
    for(const c of palette[tool]){
      const button=document.createElement('button');button.style.setProperty('--color',c);
      const names=tool==='highlight'?['Yellow','Pink','Green','Blue']:['Blue','Red','Black','Green'];
      button.setAttribute('aria-label',names[palette[tool].indexOf(c)]);pressed(button,colors[tool]===c);
      button.onclick=()=>{colors[tool]=c;updateTools()};swatches.append(button);
    }
  }
}
document.querySelectorAll('[data-tool]').forEach(t=>t.onclick=()=>{tool=t.dataset.tool;updateTools()});
function point(ev){
  const rect=el('sheet').getBoundingClientRect();
  const clamp=v=>Math.min(1,Math.max(0,v));
  return [clamp((ev.clientX-rect.left)/rect.width)*doc.w,clamp((ev.clientY-rect.top)/rect.height)*doc.h];
}
const targets=el('targets');
targets.onclick=e=>{
  if(isEdit()&&tool==='text'){const [x,y]=point(e);textDialog({kind:'text',x,y})}
};
targets.onpointerdown=e=>{
  if(!isEdit()||!palette[tool]||!e.isPrimary||e.button!==0)return;
  targets.setPointerCapture(e.pointerId);
  stroke={kind:tool,points:[point(e)],color:toRGBA(colors[tool]),width:2.1};
};
targets.onpointermove=e=>{
  if(!stroke||!e.isPrimary)return;
  const canvas=el('ink'),ctx=canvas.getContext('2d'),pts=stroke.points;
  const [x,y]=point(e),[u,v]=pts.at(-1);
  if(Math.hypot(x-u,y-v)<.45)return;
  ctx.setTransform(canvas.width/doc.w,0,0,canvas.height/doc.h,0,0);
  if(stroke.kind==='draw'){
    ctx.lineWidth=stroke.width;ctx.lineCap='round';ctx.strokeStyle=colors.draw;
    ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(x,y);ctx.stroke();
    pts.push([x,y]);
  }else{
    const [a,b]=pts[0];pts[1]=[x,y];ctx.clearRect(0,0,doc.w,doc.h);
    ctx.fillStyle=colors.highlight+'69';ctx.fillRect(a,b,x-a,y-b);
  }
};
targets.onpointercancel=()=>{stroke=null;el('ink').width=el('ink').width};
targets.onpointerup=e=>{
  if(!stroke||!e.isPrimary)return;
  const action=stroke;stroke=null;
  if(action.points.length<2){notify('Drag across the page to add a mark.');return}
  edit(action);
};
function textDialog(action){
  pending=action;
  const run=action.run;
  set('textTitle',run?'Edit text':'Add text');
  set('editError','');el('content').value=run?.value||'';el('content').required=!run;
  el('size').value=run?+run.size.toFixed(3):16;
  el('color').value=run?toHex(run.color):'#192541';
  const style=el('style');
  for(const option of [...style.options])if(option.dataset.extra)option.remove();
  if(run&&![...style.options].some(opt=>opt.value===run.font)){
    const extra=new Option(run.font,run.font);extra.dataset.extra='1';style.add(extra);
  }
  style.value=run?.font||'Helvetica';
  set('textHelp',run?'One line, no automatic wrapping. Clear the line to remove it. Check spacing after changes.':'One line of Latin text. Use Undo to change its position.');
  el('textDlg').showModal();el('content').focus();el('content').select();
}
el('textForm').onsubmit=e=>{
  e.preventDefault();
  const action={...pending,value:el('content').value,size:Number(el('size').value),color:toRGBA(el('color').value),font:el('style').value};
  if(action.run)action.run={...action.run,font:action.font};
  if(!action.run && !action.value.trim()){set('editError','Enter a line of text to add.');return}
  if(action.run && action.run.value===action.value && pending.run.font===action.font &&
     +pending.run.size.toFixed(3)===action.size && toHex(pending.run.color)===toHex(action.color)){
    el('textDlg').close();pending=null;return;
  }
  if(edit(action)){
    el('textDlg').close();pending=null;
    if(action.kind==='text'){tool='replace';updateTools()}
  }
};
document.addEventListener('keydown',e=>{
  if(!doc||!isEdit()||document.querySelector('dialog[open]')||e.target.matches('input,select'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
    e.preventDefault();el(e.shiftKey?'redo':'undo').click();
  }
});
click('run',()=>busy('Compressing PDF…',async signal=>{
  const {compress}=await import('./compress.js');
  const result=await compress(bytes,level,x=>el('progress').value=x,signal);
  if(result.saved){
    const preview=new Document(engine,result.data);
    try{
      if(preview.count!==doc.count)throw Error('Page count changed. The original has been kept.');
      preview.openPage(pageIndex);
    }catch(err){preview.close();throw err}
    doc.close();doc=preview;
  }
  output=result;
  const smaller=result.saved>0;
  set('resultTitle',smaller?'PDF compressed':'Already optimized');
  set('resultSize',format(result.data.length));
  set('savings',smaller?'Saved '+(result.saved*100).toFixed(1)+'% of '+format(bytes.length)+'. '+(result.images?result.images+' image'+(result.images===1?'':'s')+' optimized.':'Text and graphics kept intact.'):'This level did not reduce the size. Your current PDF is unchanged.');
  set('saveLabel',smaller?'Download PDF':'Download unchanged PDF');
  route(mode);

},true));
function resetOutput(){
  if(output?.saved)install(bytes,pageIndex);
  output=null;route(mode);
}
function useResult(){
  if(output?.saved){
    push(back,snapshot());bytes=output.data;changed=true;forward=[];
  }
  output=null;route('edit');
}
click('again',resetOutput);click('editResult',useResult);
function download(data,suffix){
  const url=URL.createObjectURL(new Blob([data],{type:'application/pdf'}));
  const a=document.createElement('a');a.href=url;a.download=name.replace(/\.pdf$/i,'')+suffix+'.pdf';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),90000);
}
click('saveSmall',()=>download(output.data,output.saved?'-compressed':'-copy'));
click('saveEdit',()=>download(bytes,changed?'-edited':'-copy'));
route(mode);
