// Fark testi: cdtp-robot-visual-evaluator'un gerçek vision.js dosyasını sahte DOM ile çalıştırır ve aynı kareler/telemetriyle
// bizim src/evaluator kodunun aynı sonucu, mesafeyi, .txt raporu ve SHA-256 imzasını ürettiğini karşılaştırır.
// Kullanım: git clone https://github.com/ceydatolunay-wq/cdtp-robot-visual-evaluator ../cdtp-robot-visual-evaluator
//           npm run compare -- ../cdtp-robot-visual-evaluator/vision.js
import fs from 'node:fs'; import vm from 'node:vm'; import { webcrypto } from 'node:crypto';
import { RenkTakipci } from '../src/evaluator/vision';
import { Hakem, imzaliRapor } from '../src/evaluator/referee';
import { parseTelemetry } from '../src/transport/robot';
const src=fs.readFileSync(process.argv[2]??'../cdtp-robot-visual-evaluator/vision.js','utf8');
type Frame={data:Uint8ClampedArray};
async function run(scn:{task:string;frames:(t:number)=>Uint8ClampedArray;start:number;end:number|null;tel:(t:number)=>string|null;ws:boolean}){
  let now=1_000_000;const els:Record<string,any>={};
  const el=(id:string)=>els[id]??=({id,innerText:'',style:{},value:'',disabled:false,className:'',listeners:{} as any,addEventListener(e:string,f:any){this.listeners[e]=f;},click(){this.listeners.click?.();}});
  let frame=new Uint8ClampedArray(320*240*4),drawn:any[]=[];
  const ctx={drawImage(){},getImageData:()=>({data:frame}),strokeRect(...a:any[]){drawn.push(a)},beginPath(){},arc(){},fill(){},set strokeStyle(_:any){},set lineWidth(_:any){},set fillStyle(_:any){}};
  const canvas=Object.assign(el('tuval'),{width:320,height:240,getContext:()=>ctx,captureStream:()=>({})});
  const video=Object.assign(el('kamera'),{readyState:2,videoWidth:640,videoHeight:480,play(){}});
  let ws:any=null;
  class WS{onopen:any;onmessage:any;onerror:any;onclose:any;constructor(){ws=this;}close(){}}
  const sandbox:any={document:{getElementById:el,createElement:()=>({click(){}})},navigator:{mediaDevices:{getUserMedia:()=>new Promise(()=>{})}},requestAnimationFrame:()=>{},Date:class extends Date{constructor(){super(0);}static now(){return now;}},WebSocket:WS,MediaRecorder:class{start(){}stop(){}},Blob:class{},URL:{createObjectURL:()=>''},crypto:webcrypto,TextEncoder,console:{log(){}},Math,JSON,Uint16Array,Array,Promise,String,Number};
  vm.createContext(sandbox);vm.runInContext(src+';globalThis.__k=kareIsleme;globalThis.__r=()=>sonRaporMetni;',sandbox);
  el('gorevSec').value=scn.task;
  if(scn.ws){el('wsBaglanBtn').click();ws.onopen();}
  // our side
  const tk=new RenkTakipci(),h=new Hakem();let tel=parseTelemetry('{"seq":0,"tilt":0,"chg":0,"bat":0,"cmd":"-"}');let ended:any=null,ourT:any=null;
  const map:any={denge:'balance',yonlendirme:'direction',sarj:'charge',tam:'integrated'};
  for(let t=0;t<=(scn.end??40000);t+=50){
    now=1_000_000+t;frame=scn.frames(t);const m=scn.tel(t);
    if(m!==null&&scn.ws){ws.onmessage({data:m});try{tel=parseTelemetry(m,t);h.telemetri(tel);}catch{}}
    sandbox.__k();const d=tk.isle(frame,320,240);
    if(t===scn.start){el('baslatBtn').click();h.baslat(map[scn.task],t,d.robot!,d.genislikPx!,d.kutu,tel);}
    else if(h.testAktif){const r=h.kare(t,d.robot,d.kutu,d.istasyon);if(r.otomatikBitis){ended=h.bitir(t,r.otomatikBitis.sebep,scn.ws,tel,new Date(0));}}
    if(scn.end!==null&&t===scn.end&&h.testAktif){el('bitirBtn').click();ended=h.bitir(t,null,scn.ws,tel,new Date(0));}
    if(ended&&!ourT){ourT=ended;}
    if(ourT&&!h.testAktif&&t>scn.start)break;
  }
  await new Promise(r=>setTimeout(r,20));
  const oursText=ourT?imzaliRapor(ourT.raporGovde,[...new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(ourT.raporGovde)))].map(b=>b.toString(16).padStart(2,'0')).join('')):'';
  return {reportSame:sandbox.__r()===oursText&&oursText.length>0,their:el('sonucKutusu').innerText,ours:ourT?.mesaj,theirDist:el('mesafeBilgi').innerText,oursDist:`Mesafe: ${ourT?.anlikMesafeCm.toFixed(1)} cm`};
}
function img(rects:[number,number,number,number,[number,number,number]][],noise=0){const d=new Uint8ClampedArray(320*240*4);for(let i=0;i<d.length;i+=4){const n=noise?Math.floor(Math.random()*noise):0;d[i]=100+n;d[i+1]=100;d[i+2]=100-n;d[i+3]=255;}for(const [x0,y0,w,h,[r,g,b]] of rects)for(let y=Math.max(0,y0);y<Math.min(240,y0+h);y++)for(let x=Math.max(0,x0);x<Math.min(320,x0+w);x++){const i=(y*320+x)*4;d[i]=r;d[i+1]=g;d[i+2]=b;}return d;}
const B:[number,number,number]=[30,80,230],R:[number,number,number]=[230,20,20],G:[number,number,number]=[20,200,60];
let fails=0;const check=async(name:string,p:any)=>{const r=await p;const ok=r.their===r.ours&&r.reportSame;if(!ok)fails++;console.log(ok?'AYNI ':'FARK ',name,'rapor+imza:',r.reportSame,'|',r.their,'|',r.ours,'|',r.theirDist,'|',r.oursDist);};
// Senaryolar
await check('denge geçer',run({task:'denge',start:500,end:null,ws:true,tel:t=>t%1000===0?JSON.stringify({seq:t/1000,tilt:2,chg:0,bat:80,cmd:'X'}):null,frames:()=>img([[60,120,20,20,B],[62,100,16,16,R]])}));
await check('denge kayma',run({task:'denge',start:500,end:null,ws:true,tel:()=>null,frames:t=>img([[60+Math.min(150,t/50),120,20,20,B]])}));
for(const dist of [60,90,130,170]) await check(`yönlendirme ${dist}px`,run({task:'yonlendirme',start:500,end:8000,ws:false,tel:()=>null,frames:t=>img([[40+Math.min(dist,(t-500)/30),120,20,20,B],[42+Math.min(dist,(t-500)/30),100,16,16,R]])}));
await check('kutu düşer',run({task:'yonlendirme',start:500,end:9000,ws:false,tel:()=>null,frames:t=>img([[60,120,20,20,B],[62,t>3000?150:100,16,16,R]])}));
await check('kutu yana kayar',run({task:'denge',start:500,end:null,ws:false,tel:()=>null,frames:t=>img([[60,120,20,20,B],[t>3000?110:62,100,16,16,R]])}));
for(const [ws,chg] of [[true,0],[true,1],[false,0]] as const) await check(`şarj ws=${ws} chg=${chg}`,run({task:'sarj',start:500,end:9000,ws,tel:t=>t%1000===0?JSON.stringify({seq:t,tilt:1,chg:t>5000?chg:0,bat:50,cmd:'S'}):null,frames:t=>img([[40+Math.min(150,(t-500)/20),120,20,20,B],[230,110,30,30,G]])}));
await check('tam görev',run({task:'tam',start:500,end:12000,ws:true,tel:t=>t%1000===0?JSON.stringify({seq:t,tilt:1,chg:t>8000?1:0,bat:50,cmd:'S'}):null,frames:t=>img([[20+Math.min(200,(t-500)/25),120,20,20,B],[22+Math.min(200,(t-500)/25),100,16,16,R],[230,110,30,30,G]])}));
await check('gürültülü sahne',run({task:'yonlendirme',start:500,end:6000,ws:false,tel:()=>null,frames:t=>img([[40+Math.min(120,(t-500)/30),120,22,18,B],[250,30,6,6,B],[10,200,40,8,R]],60)}));
console.log(fails?`${fails} FARK`:'TÜM SENARYOLAR AYNI');if(fails)process.exitCode=1;
