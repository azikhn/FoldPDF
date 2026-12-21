// All handles and pointers are owned by this adapter. No PDF data leaves the process.
export class Document {
  constructor(lib, bytes) {
    this.lib = lib;
    this.m = lib.pdfium;
    this.ptr = this.alloc(bytes.length);
    this.m.HEAPU8.set(bytes,this.ptr);
    this.doc = lib.FPDF_LoadMemDocument(this.ptr,bytes.length,'');
    try {
      if (!this.doc) {
        const locked = [4,5].includes(lib.FPDF_GetLastError());
        throw Error(locked ? 'Please open an unlocked copy of this PDF.' : 'This file could not be opened. Choose a valid PDF.');
      }
      if (lib.FPDF_GetSecurityHandlerRevision(this.doc) >= 0) throw Error('This PDF is protected. Choose an unlocked copy.');
      if (lib.FPDF_GetSignatureCount(this.doc)>0) throw Error('This PDF is digitally signed. Choose an unsigned copy to keep the signature intact.');
      this.count=lib.FPDF_GetPageCount(this.doc);
      if (!this.count) throw Error('This PDF has no pages.');
    } catch (err) { this.close(); throw err; }
  }
  alloc(size) {
    const ptr=this.m.wasmExports.malloc(size);
    if (!ptr) throw Error('Insufficient memory. Try a smaller document.');
    return ptr;
  }
  free(ptr) { this.m.wasmExports.free(ptr); }
  withMem(n,fn) {
    const p=this.alloc(n);
    try {return fn(p)} finally {this.free(p)}
  }
  close() {
    if(this.page) this.lib.FPDF_ClosePage(this.page);
    if(this.doc) this.lib.FPDF_CloseDocument(this.doc);
    if(this.ptr) this.free(this.ptr);
    this.page=this.doc=this.ptr=0;
  }
  openPage(index) {
    const f=this.lib;
    if (index<0||index>=this.count) throw Error('Page not found.');
    if(this.page) f.FPDF_ClosePage(this.page);
    this.page=f.FPDF_LoadPage(this.doc,index);
    if (!this.page) throw Error('This page could not be rendered.');
    this.index=index;
    this.w=f.FPDF_GetPageWidth(this.page); this.h=f.FPDF_GetPageHeight(this.page);
    if(!(this.w>0 && this.h>0 && this.w<1e5 && this.h<1e5)) throw Error('Unsupported page dimensions.');
    this.sx=Math.round(this.w*16); this.sy=Math.round(this.h*16);
    return this;
  }
  toPdf(x,y) {
    return this.withMem(16,p=>{
      if(!this.lib.FPDF_DeviceToPage(this.page,0,0,this.sx,this.sy,0,Math.round(x*16),Math.round(y*16),p,p+8))throw Error('Page coordinates unavailable.');
      return [this.m.HEAPF64[p/8],this.m.HEAPF64[p/8+1]];
    });
  }
  render(scale=1) {
    const f=this.lib;
    const k=Math.min(scale,Math.sqrt(6200000/(this.w*this.h)),4800/Math.max(this.w,this.h));
    const width=Math.max(1,Math.round(this.w*k)),height=Math.max(1,Math.round(this.h*k));
    const b=f.FPDFBitmap_Create(width,height,1);
    if(!b)throw Error('Could not allocate the preview. Try a smaller document.');
    try {
      f.FPDFBitmap_FillRect(b,0,0,width,height,0xffffffff);
      // FPDF_ANNOT | FPDF_REVERSE_BYTE_ORDER gives RGBA for canvas.
      f.FPDF_RenderPageBitmap(b,this.page,0,0,width,height,0,17);
      const ptr=f.FPDFBitmap_GetBuffer(b);
      return {width,height,rgba:new Uint8ClampedArray(this.m.HEAPU8.buffer,ptr,width*height*4).slice()};
    }finally{ f.FPDFBitmap_Destroy(b) }
  }
  textRuns() {
    const f=this.lib,m=this.m,page=this.page;
    const tp=f.FPDFText_LoadPage(page);
    if(!tp)return [];
    try {
      return this.withMem(128,p=>{
        const result=[];
        for(let i=0,n=f.FPDFPage_CountObjects(page);i<n;i++){
          const ob=f.FPDFPage_GetObject(page,i);
          if(f.FPDFPageObj_GetType(ob)!==1 || f.FPDFTextObj_GetTextRenderMode(ob)===3) continue;
          const bytes=f.FPDFTextObj_GetText(ob,tp,0,0);
          if(bytes<=2||bytes>8192)continue;
          const value=this.withMem(bytes,q=>{f.FPDFTextObj_GetText(ob,tp,q,bytes);return m.UTF16ToString(q)});
          if(!value.trim())continue;
          if(!f.FPDFPageObj_GetBounds(ob,p,p+4,p+8,p+12))continue;
          const [left,bottom,right,top]=m.HEAPF32.slice(p/4,p/4+4);
          const toScreen=(x,y)=>{
            f.FPDF_PageToDevice(page,0,0,this.sx,this.sy,0,x,y,p,p+4);
            return [m.HEAP32[p/4]/16,m.HEAP32[p/4+1]/16];
          };
          const [x1,y1]=toScreen(left,bottom),[x2,y2]=toScreen(right,top);
          if(x1===x2||y1===y2)continue;
          if(!f.FPDFPageObj_GetMatrix(ob,p))continue;
          const matrix=Array.from(m.HEAPF32.slice(p/4,p/4+6));
          f.FPDFTextObj_GetFontSize(ob,p);
          const size=m.HEAPF32[p/4];
          if(!(size>0))continue;
          const font=f.FPDFTextObj_GetFont(ob);
          const nameLen=f.FPDFFont_GetBaseFontName(font,0,0);
          const name=nameLen>0 && nameLen<2048 ? this.withMem(nameLen,q=>{f.FPDFFont_GetBaseFontName(font,q,nameLen);return m.UTF8ToString(q)}):'';
          const color=f.FPDFPageObj_GetFillColor(ob,p,p+4,p+8,p+12) ? Array.from(m.HEAPU32.slice(p/4,p/4+4)) : [0,0,0,255];
          result.push({i,value,x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.abs(x1-x2),h:Math.abs(y1-y2),
            color,size,matrix,font:standardFont(name)});
        }
        return result;
      });
    }finally{f.FPDFText_ClosePage(tp)}
  }
  insertText(value,size,font,color,matrix,at) {
    if(!value.trim())throw Error('Enter some text first.');
    if(!/^[\x20-\x7e\u00a1-\u00ff]+$/.test(value)) throw Error('Use a single line of Latin letters, numbers or basic punctuation for this version.');
    const f=this.lib,m=this.m;
    const obj=f.FPDFPageObj_NewTextObj(this.doc,font,size);
    if(!obj)throw Error('Unable to create a text object.');
    let inserted=false;
    try{
      this.withMem((value.length+1)*2,p=>{
        m.stringToUTF16(value,p,(value.length+1)*2);
        if(!f.FPDFText_SetText(obj,p))throw Error('This text cannot be encoded.');
      });
      f.FPDFPageObj_SetFillColor(obj,...color);
      f.FPDFPageObj_Transform(obj,...matrix);
      if(at===undefined)f.FPDFPage_InsertObject(this.page,obj);
      else if(!f.FPDFPage_InsertObjectAtIndex(this.page,obj,at))throw Error('Could not place replacement text.');
      inserted=true;
    }finally{if(!inserted)f.FPDFPageObj_Destroy(obj)}
  }
  apply(action) {
    const f=this.lib,page=this.page;
    if(action.kind==='rotate') {
      f.FPDFPage_SetRotation(page,(f.FPDFPage_GetRotation(page)+1)%4);
      return;
    }
    if(action.kind==='delete') {
      if(this.count===1)throw Error('Keep at least one page.');
      f.FPDF_ClosePage(page);this.page=0;
      f.FPDFPage_Delete(this.doc,this.index); return;
    }
    if(action.kind==='replace') {
      const {run,value}=action;
      const obj=f.FPDFPage_GetObject(page,run.i);
      if(!obj||f.FPDFPageObj_GetType(obj)!==1)throw Error('Select this text again.');
      if(value.trim())this.insertText(value,action.size || run.size,run.font,action.color||run.color,run.matrix,run.i);
      if(!f.FPDFPage_RemoveObject(page,obj))throw Error('Unable to replace this text.');
      f.FPDFPageObj_Destroy(obj);
    }else if(action.kind==='text'){
      const [x,y]=this.toPdf(action.x,action.y);
      const [dx,dy]=this.toPdf(action.x+1,action.y);
      const [ux,uy]=this.toPdf(action.x,action.y-1);
      this.insertText(action.value,action.size,action.font,action.color,[dx-x,dy-y,ux-x,uy-y,x,y]);
    }else if(action.kind==='highlight'||action.kind==='draw'){
      const pts=action.points.map(pt=>this.toPdf(...pt));
      if(pts.length<2)throw Error('Drag across the page to make a mark.');
      let path;
      if(action.kind==='highlight'){
        const [a,b]=pts[0],[c,d]=pts.at(-1);
        path=f.FPDFPageObj_CreateNewRect(Math.min(a,c),Math.min(b,d),Math.abs(a-c),Math.abs(b-d));
        f.FPDFPageObj_SetFillColor(path,...action.color.slice(0,3),105);
        f.FPDFPageObj_SetBlendMode(path,'Multiply');
        f.FPDFPath_SetDrawMode(path,2,false);
      }else{
        path=f.FPDFPageObj_CreateNewPath(...pts[0]);
        for(const point of pts.slice(1))f.FPDFPath_LineTo(path,...point);
        f.FPDFPageObj_SetStrokeWidth(path,action.width||2);
        f.FPDFPageObj_SetStrokeColor(path,...action.color);
        f.FPDFPageObj_SetLineJoin(path,1);f.FPDFPageObj_SetLineCap(path,1);
        f.FPDFPath_SetDrawMode(path,0,true);
      }
      f.FPDFPage_InsertObject(page,path);
    }else throw Error('Unknown edit.');
    if(!f.FPDFPage_GenerateContent(page))throw Error('The PDF could not be updated.');
  }
  save() {
    const f=this.lib,writer=f.PDFiumExt_OpenFileWriter();
    try{
      if(!f.FPDF_SaveAsCopy(this.doc,writer,2))throw Error('Unable to save this document.');
      const size=f.PDFiumExt_GetFileWriterSize(writer);
      if(!size) throw Error('No PDF data produced.');
      return this.withMem(size,p=>{
        f.PDFiumExt_GetFileWriterData(writer,p,size);
        return this.m.HEAPU8.slice(p,p+size);
      });
    } finally {f.PDFiumExt_CloseFileWriter(writer)}
  }
}

function standardFont(name) {
  const family=/Courier|Mono/i.test(name)?'Courier':/Times|Georgia|Garamond/i.test(name)?'Times':'Helvetica';
  const style=(/Bold|Black|Heavy/i.test(name)?'Bold':'')+(/Italic|Oblique/i.test(name)?(family==='Times'?'Italic':'Oblique'):'');
  return family+(style?'-'+style:family==='Times'?'-Roman':'');
}
