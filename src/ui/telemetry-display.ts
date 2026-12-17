import type { Telemetry } from '../domain/types';

const glyphs:Record<string,string[]>={
  '0':['01110','11011','11011','11011','11011','11011','01110'],
  '1':['00100','01100','00100','00100','00100','00100','01110'],
  '2':['01110','10001','00001','00010','00100','01000','11111'],
  '3':['11110','00001','00001','01110','00001','00001','11110'],
  '4':['00010','00110','01010','10010','11111','00010','00010'],
  '5':['11111','10000','10000','11110','00001','00001','11110'],
  '6':['01110','10000','10000','11110','10001','10001','01110'],
  '7':['11111','00001','00010','00100','01000','01000','01000'],
  '8':['01110','10001','10001','01110','10001','10001','01110'],
  '9':['01110','10001','10001','01111','00001','00001','01110'],
  '.':['0','0','0','0','0','1','1'],
  '-':['000','000','000','111','000','000','000']
};

export class TelemetryDisplay {
  private history:number[]=[];
  private lastTime=-1;
  private lastReading='';
  private canvas:HTMLCanvasElement;
  private number:SVGSVGElement;
  constructor(){this.canvas=document.getElementById('history-chart') as HTMLCanvasElement;this.number=document.getElementById('tilt-pixels') as unknown as SVGSVGElement;}
  reset(){this.history=[];this.lastTime=-1;}
  update(telemetry:Telemetry|null,live:boolean,limit:number,demo:boolean){
    if(live&&telemetry&&telemetry.receivedAt!==this.lastTime){this.history.push(Math.abs(telemetry.tiltDeg));this.history=this.history.slice(-42);this.lastTime=telemetry.receivedAt;}
    const reading=live&&telemetry?telemetry.tiltDeg.toFixed(1):'--';
    if(reading!==this.lastReading){this.renderNumber(reading);this.lastReading=reading;}
    const scale=Math.max(1,Math.ceil(Math.max(0,...this.history)*1.2));
    document.getElementById('chart-scale')!.textContent=`0–${scale.toFixed(0)}° · eşik ${limit}°`;
    document.getElementById('chart-update')!.textContent=live?(demo?'Demo telemetrisi · saniyede bir güncellenir':'Robot telemetrisi · saniyede bir güncellenir'):'Güncel telemetri bekleniyor';
    const ctx=this.canvas.getContext('2d')!;ctx.clearRect(0,0,640,192);
    const rows=13,cols=42,pitchX=640/cols,pitchY=192/rows,size=8;
    for(let col=0;col<cols;col++){
      const offset=cols-this.history.length,index=col-offset;
      const value=index>=0?this.history[index]:null;
      const filled=value===null?0:Math.max(1,Math.min(rows,Math.round(value/scale*rows)));
      for(let row=0;row<rows;row++){
        ctx.fillStyle=row>=rows-filled?(live?'#124bf5':'#b7c6ef'):'#f4f5f6';
        ctx.beginPath();ctx.roundRect(col*pitchX+3,row*pitchY+3,size,size,2.2);ctx.fill();
      }
    }
    this.canvas.setAttribute('aria-label',this.history.length?`Son ${this.history.length} örneğin mutlak eğimi. En son ${this.history.at(-1)!.toFixed(1)} derece. ${live?'Canlı':'Veri kesildi'}.`:'Henüz eğim örneği yok.');
  }
  private renderNumber(text:string){
    const ns='http://www.w3.org/2000/svg';this.number.replaceChildren();let x=0;
    for(const char of text){const rows=glyphs[char]||glyphs['-'];rows.forEach((line,y)=>[...line].forEach((bit,i)=>{if(bit!=='1')return;const dot=document.createElementNS(ns,'rect');dot.setAttribute('x',String(x+i*5));dot.setAttribute('y',String(y*5));dot.setAttribute('width','4');dot.setAttribute('height','4');dot.setAttribute('rx','.5');dot.setAttribute('fill','currentColor');this.number.append(dot);}));x+=(rows[0].length+1)*5;}
    this.number.setAttribute('viewBox',`0 0 ${Math.max(x-5,10)} 35`);this.number.setAttribute('aria-label',text==='--'?'Eğim verisi bekleniyor':`${text} derece eğim`);
  }
}
