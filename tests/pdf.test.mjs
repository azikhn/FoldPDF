import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {init} from '@embedpdf/pdfium';
import {PDFDocument, PDFName, degrees} from '../dist/vendor/pdf-lib.js';
import {zlibSync} from '../dist/vendor/fflate.js';
import {Document} from '../dist/engine.js';
import {compress,inflateBounded} from '../dist/compress.js';

const lib=await init({wasmBinary:fs.readFileSync(new URL('../dist/vendor/pdfium.wasm',import.meta.url))});
lib.PDFiumExt_Init();

async function fixture({rotation=0,long=false}={}){
  const pdf=await PDFDocument.create();
  const p=pdf.addPage([320,420]);
  p.setRotation(degrees(rotation));
  p.drawText('Original text',{x:24,y:345,size:18});
  pdf.addPage([320,420]).drawText('Second page',{x:26,y:340,size:15});
  if(long){
    const content=pdf.context.stream(new TextEncoder().encode('q\nQ\n'.repeat(4800)));
    p.node.addContentStream(pdf.context.register(content));
  }
  return pdf.save({useObjectStreams:!long});
}
function use(bytes,fn,index=0){
  const d=new Document(lib,bytes);
  try{return fn(d.openPage(index))}finally{d.close()}
}
function change(bytes,action,index=0){
  return use(bytes,d=>{d.apply(typeof action==='function'?action(d):action);return d.save()},index);
}
const runs=(bytes,i=0)=>use(bytes,d=>d.textRuns().map(r=>r.value.trim()),i);
test('invalid input fails gracefully',()=>{
  assert.throws(()=>new Document(lib,new Uint8Array([0,9,0,1])),/valid PDF/);
});
test('replacement removes the original object and keeps the other page',async()=>{
  const bytes=await fixture();
  const result=change(bytes,d=>({kind:'replace',run:d.textRuns()[0],value:'Café, Thane'}));
  assert.deepEqual(runs(result),['Café, Thane']);
  assert.deepEqual(runs(result,1),['Second page']);
  assert.deepEqual(runs(bytes),['Original text']);
});
test('clearing a block removes the visible text',async()=>{
  const result=change(await fixture(),d=>({kind:'replace',run:d.textRuns()[0],value:''}));
  assert.deepEqual(runs(result),[]);
});
test('unsupported characters are reported, not silently substituted',async()=>{
  const bytes=await fixture();
  assert.throws(()=>change(bytes,d=>({kind:'replace',run:d.textRuns()[0],value:'मुंबई'})),/Latin/);
  assert.deepEqual(runs(bytes),['Original text']);
});
for(const rotation of [0,90,180,270]){
  test('placing text on a '+rotation+' degree page preserves visual coordinates',async()=>{
    const result=change(await fixture({rotation}),{kind:'text',font:'Helvetica',size:14,x:42,y:100,color:[0,20,55,255],value:'New'});
    const run=use(result,d=>d.textRuns().find(r=>r.value.trim()==='New'));
    assert.ok(run&&Math.abs(run.x-42)<3&&Math.abs(run.y+run.h-100)<4);
  });
}
test('vector ink and highlighter change pixels without covering the text layer',async()=>{
  const input=await fixture();
  const mark=change(input,{kind:'highlight',points:[[20,150],[200,180]],color:[255,225,0,255]});
  const line=change(mark,{kind:'draw',points:[[30,210],[170,210]],width:5,color:[20,30,220,255]});
  const {rgba,width}=use(line,d=>d.render());
  assert.ok(rgba[(width*160+55)*4+2]<200);
  assert.ok(rgba[(width*210+56)*4]<65);
  assert.deepEqual(runs(line),['Original text']);
});
test('rotation changes page dimensions and a last page is protected',async()=>{
  const rotated=change(await fixture(),{kind:'rotate'});
  assert.equal(use(rotated,d=>d.w),420);
  const one=change(rotated,{kind:'delete'});
  assert.deepEqual(runs(one),['Second page']);
  assert.throws(()=>change(one,{kind:'delete'}),/at least one/);
});
test('compression preserves text, pixels and number of pages for content streams',async()=>{
  const data=await fixture({long:true});
  const out=await compress(data,'balanced');
  assert.ok(out.saved>.5 && out.streams>0);
  assert.deepEqual(runs(data),runs(out.data));
  assert.deepEqual(runs(data,1),runs(out.data,1));
  assert.deepEqual(use(data,d=>d.render(.5).rgba),use(out.data,d=>d.render(.5).rgba));
});
test('every preset keeps a smaller original and honors cancellation',async()=>{
  const bytes=await fixture();
  for(const preset of ['light','balanced','strong']){
    const r=await compress(bytes,preset);
    assert.ok(r.data.length<=bytes.length);
    assert.deepEqual(runs(r.data),['Original text']);
  }
  const c=new AbortController();c.abort();
  await assert.rejects(compress(bytes,'balanced',()=>{},c.signal),{name:'AbortError'});
});
test('oversized and malformed pixel counts do not reach the canvas encoder',()=>{
  const source=new Uint8Array(8000).fill(15);
  const small=zlibSync(source);
  assert.deepEqual(inflateBounded(small,source.length),source);
  assert.equal(inflateBounded(small,100),undefined);
  assert.equal(inflateBounded(small,9000),undefined);
  assert.equal(inflateBounded(small,900000000),undefined);
});
test('image selection excludes soft masks and images with transparency',async()=>{
  const pdf=await PDFDocument.create();pdf.addPage();
  const ctx=pdf.context,stream=new Uint8Array(10000).fill(255);
  const img={Type:'XObject',Subtype:'Image',ColorSpace:'DeviceGray',BitsPerComponent:8,Width:100,Height:100};
  const mask=ctx.register(ctx.stream(stream,img));
  ctx.register(ctx.stream(stream,{...img,SMask:mask}));
  ctx.register(ctx.stream(stream,img));
  let seen=0;
  await compress(await pdf.save(),'balanced',()=>{},undefined,async im=>{seen++;assert.equal(im.w,100)});
  assert.equal(seen,1);
});
test('outer ASCIIHex wrapper is decoded before optimization',async()=>{
  const pdf=await PDFDocument.create();pdf.addPage();
  const data=new TextEncoder().encode('ab'.repeat(10000)+'>');
  pdf.context.register(pdf.context.stream(data,{Type:'XObject',Subtype:'Image',ColorSpace:'DeviceGray',BitsPerComponent:8,Width:100,Height:100,Filter:[PDFName.of('ASCIIHexDecode')]}));
  let pixel;
  await compress(await pdf.save(),'balanced',()=>{},undefined,async im=>{pixel=im.bytes[0]});
  assert.equal(pixel,171);
});
