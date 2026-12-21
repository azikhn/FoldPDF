import {PDFDocument, PDFName, PDFRawStream, PDFArray, PDFDict, decodePDFRawStream} from './vendor/pdf-lib.js';
import {unzlibSync,zlibSync} from './vendor/fflate.js';

export const presets={
  light:{maxEdge:2560,quality:.87},
  balanced:{maxEdge:1650,quality:.72},
  strong:{maxEdge:1050,quality:.48}
};
const N=PDFName.of;
const taskYield=()=>new Promise(resolve=>setTimeout(resolve,0));

// Limit expansion of untrusted Flate streams before allocating pixels.
export function inflateBounded(bytes,size) {
  if(!Number.isSafeInteger(size) || size<1 || size>36_000_000)return;
  const data=unzlibSync(bytes,{out:new Uint8Array(size+1)});
  if(data.length===size)return data;
}
function bitmapCanvas(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  return canvas;
}
export async function jpegEncode({w,h,bytes,filter,channels},preset) {
  let source,canvas;
  try{
    if(filter==='/DCTDecode'){
      const blob=new Blob([bytes],{type:'image/jpeg'});
      if(typeof createImageBitmap==='function'){
        source=await createImageBitmap(blob,{imageOrientation:'none'});
      }else{
        const url=URL.createObjectURL(blob);
        try {source=new Image();source.src=url; await source.decode()}finally{URL.revokeObjectURL(url)}
      }
      if(source.width!==w||source.height!==h)return;
    }else{
      const data=filter==='/FlateDecode'?inflateBounded(bytes,w*h*channels):bytes;
      if(!data || data.length!==w*h*channels)return;
      source=bitmapCanvas(w,h);
      const ctx=source.getContext('2d');
      const png=ctx.createImageData(w,h);
      for(let i=0,j=0;i<data.length;i+=channels,j+=4){
        png.data[j]=data[i];
        png.data[j+1]=data[i+(channels===3?1:0)];
        png.data[j+2]=data[i+(channels===3?2:0)];
        png.data[j+3]=255;
      }
      ctx.putImageData(png,0,0);
    }
    const factor=Math.min(1,preset.maxEdge/Math.max(w,h));
    const width=Math.max(1,Math.round(w*factor)),height=Math.max(1,Math.round(h*factor));
    canvas=bitmapCanvas(width,height);
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,0,0,width,height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',preset.quality));
    if(!blob||blob.type!=='image/jpeg'||blob.size>=bytes.length)return;
    return {width,height,bytes:new Uint8Array(await blob.arrayBuffer())};
  }finally{
    source?.close?.();
    if(source?.getContext)source.width=source.height=0;
    if(canvas)canvas.width=canvas.height=0;
  }
}
function getImage(dict,bytes) {
  const get=key=>dict.lookup(N(key));
  const str=key=>get(key)?.toString();
  if(str('Subtype')!=='/Image'||bytes.length<4096||str('BitsPerComponent')!=='8')return;
  const entry=get('Filter');
  const filters=entry instanceof PDFArray ? entry.asArray().map(v=>String(v)) : entry ? [String(entry)] : [];
  // PDFs from some generators wrap binary images in an ASCII transport layer.
  // Decode only that outer layer. Keep the pixel budget for Flate data below.
  if(['/ASCII85Decode','/ASCIIHexDecode'].includes(filters[0])){
    if(bytes.length>12000000)return;
    const layer=dict.clone();
    layer.set(N('Filter'),N(filters.shift().slice(1)));
    bytes=decodePDFRawStream(PDFRawStream.of(layer,bytes)).decode();
  }
  const filter=filters[0];
  if(filters.length>1 || (filter && !['/DCTDecode','/FlateDecode'].includes(filter)))return;
  if(['Mask','SMask','Decode','ImageMask','DecodeParms','Alternates','Matte','F'].some(k=>dict.has(N(k))))return;
  const cs=str('ColorSpace');
  if(!['/DeviceRGB','/DeviceGray'].includes(cs))return;
  const w=get('Width')?.asNumber(),h=get('Height')?.asNumber();
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||Math.max(w,h)>16000||w*h>12000000)return;
  return {w,h,bytes,filter,channels:cs==='/DeviceRGB'?3:1};
}
// Gray/alpha mask streams must never be treated as stand-alone photos.
function masksIn(objects) {
  const masks=new Set();
  for(const [,obj] of objects){
    const dict=obj instanceof PDFDict?obj:obj.dict;
    if(!dict?.get)continue;
    for(const key of ['SMask','Mask']) {
      const ref=dict.get(N(key));
      if(ref)masks.add(ref.toString());
    }
  }
  return masks;
}
export async function compress(bytes,level,onProgress=()=>{},signal,encode=jpegEncode) {
  const settings=presets[level];
  if(!settings)throw Error('Select a compression level.');
  signal?.throwIfAborted();
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
  const ctx=pdf.context,entries=ctx.enumerateIndirectObjects();
  const masks=masksIn(entries);
  let images=0,streams=0;
  for(let i=0;i<entries.length;i++){
    signal?.throwIfAborted();
    if(i%80===0){onProgress(.06+i/entries.length*.77);await taskYield()}
    const [ref,stream]=entries[i];
    if(!(stream instanceof PDFRawStream))continue;
    const dict=stream.dict,raw=stream.getContents();
    if(dict.get(N('Subtype'))===N('Image')){
      if(masks.has(ref.toString()))continue;
      try{
        const image=getImage(dict,raw);
        if(!image)continue;
        const smaller=await encode(image,settings);
        if(!smaller || smaller.bytes.length>=raw.length)continue;
        const d=dict.clone(ctx);
        d.set(N('Width'),ctx.obj(smaller.width));d.set(N('Height'),ctx.obj(smaller.height));
        d.set(N('Filter'),N('DCTDecode'));d.set(N('ColorSpace'),N('DeviceRGB'));
        ctx.assign(ref,PDFRawStream.of(d,smaller.bytes));
        images++;
      }catch{ /* Unsupported encodings stay untouched. */ }
    }else if(raw.length>=256 && raw.length<6_000_000 && !dict.has(N('Filter')) &&
       !dict.has(N('DecodeParms')) && !dict.has(N('F')) && !dict.has(N('Type')) && !dict.has(N('Subtype'))){
      const packed=zlibSync(raw,{level:7});
      if(packed.length+25<raw.length){
        const d=dict.clone(ctx);d.set(N('Filter'),N('FlateDecode'));
        ctx.assign(ref,PDFRawStream.of(d,packed));streams++;
      }
    }
  }
  onProgress(.88);await taskYield();signal?.throwIfAborted();
  const result=await pdf.save({useObjectStreams:true,updateFieldAppearances:false});
  signal?.throwIfAborted();
  onProgress(1);
  if(result.length>=bytes.length)return {data:bytes,images:0,streams:0,saved:0};
  return {data:result,images,streams,saved:1-result.length/bytes.length};
}
