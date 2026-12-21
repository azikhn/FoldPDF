import { PDFDocument, StandardFonts, rgb } from './vendor/pdf-lib.js';

// A reproducible photo-like illustration makes it easy to test JPEG compression.
function makeLandscape() {
  const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=1350;
  const c=canvas.getContext('2d');
  let seed=991;
  const rand=()=>((seed=(seed*16807)%2147483647)/2147483647);
  const sky=c.createLinearGradient(0,0,0,990);
  sky.addColorStop(0,'#6a9ebc');sky.addColorStop(.56,'#ffd2a1');sky.addColorStop(1,'#ed826d');
  c.fillStyle=sky;c.fillRect(0,0,2400,1350);c.fillStyle='#fff2bf';c.beginPath();c.arc(1600,475,210,0,7);c.fill();
  ['#bd8983','#886e80','#4d5c77','#264862','#143452','#0a2338'].forEach((color,j)=>{
    c.beginPath();c.moveTo(0,1350);
    let offset=0;
    for(let i=0;i<=2400;i+=2){
      offset=offset*.98+(rand()-.5)*9;
      const y=(530+j*129)+Math.sin(i/602+j*4)*131+Math.cos(i/202+j*3)*43+Math.sin(i/60)*8+offset;
      c.lineTo(i,y);
      if(j>2&&rand()>.78){
        c.lineTo(i+2,y-5-rand()*30);c.lineTo(i+5,y+5);
      }
    }
    c.lineTo(2400,1350);c.fillStyle=color;c.fill();
  });
  const px=c.getImageData(0,0,2400,1350);
  for(let j=0;j<px.data.length;j+=4) {
    const n=(rand()-.5)*16;for(let i=0;i<3;i++)px.data[j+i]+=n;
  }
  c.putImageData(px,0,0);
  return new Promise((resolve,reject)=>canvas.toBlob(async b=>{
    try{resolve(new Uint8Array(await b.arrayBuffer()))}catch(e){reject(e)}finally{canvas.width=0}
  },'image/jpeg',.96));
}
export async function sampleBytes(){
  const pdf=await PDFDocument.create();
  const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const photo=await pdf.embedJpg(await makeLandscape());
  const dark=rgb(.06,.14,.25),blue=rgb(.12,.28,.91),gray=rgb(.31,.38,.46);
  for(let i=0;i<2;i++){
    const p=pdf.addPage([560,720]);
    function text(t,x,y,size,font=regular,color=dark){p.drawText(t,{x,y,size,font,color})}
    function rule(y){p.drawLine({start:{x:40,y},end:{x:520,y},color:rgb(.82,.85,.9),thickness:1})}
    text('WEEKEND JOURNAL',40,673,11,bold,blue);text('SAHYADRI  /  0'+(i+1),419,673,10,bold,gray);
    rule(656);
    if(i===0){
      text('A weekend in the hills',40,596,42,bold);
      text('A two-day escape from the city to the quiet trails of Matheran.',40,558,16,regular,gray);
      p.drawImage(photo,{x:40,y:262,width:480,height:270});
      text('Saturday morning',40,214,23,bold);
      text('Pack light, leave early and meet at the station before breakfast.',40,179,15);
      text('Take the forest path to the viewpoint. Stop for a cup of chai',40,154,15);
      text('on the way back and leave the afternoon free.',40,129,15);
    }else{
      text('What to pack',40,596,42,bold);text('Leave a little space in your bag for the journey home.',40,558,16,regular,gray);
      ['Water bottle and snacks','Walking shoes','Light rain jacket','Camera and spare battery','A notebook and pencil','Train tickets'].forEach((s,i)=>{
        const y=490-i*62;p.drawRectangle({x:42,y:y-2,width:16,height:16,borderWidth:1.4,borderColor:blue});
        text(s,78,y,18);rule(y-20);
      });
    }
    rule(76);text('FOLDPDF  /  SAMPLE DOCUMENT',40,45,10,bold,gray);
  }
  return pdf.save();
}
