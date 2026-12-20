import { WebSocketServer } from 'ws';
// Harici görüntü işleme sunucusu simülatörü (PROTOCOL.md "Görüntü işleme sunucusu → telefon").
// Gerçek görüntü işlemez; yalnız sözleşmeye uygun paket akışını sınamak içindir.
// Kullanım: node scripts/vision-simulator.mjs [--host 0.0.0.0] [--port 8766] [--hz 10]
const arg=(name,fallback)=>{const i=process.argv.indexOf(`--${name}`);return i>0?process.argv[i+1]:fallback;};
const host=arg('host','127.0.0.1'),port=Number(arg('port',8766)),hz=Number(arg('hz',10));
if(!(hz>=1&&hz<=30))throw new Error('--hz 1–30 arasında olmalı.');
// Uygulamadaki varsayılan harici alanla aynı: 2 × 1,2 m, hedef (1,25; 0,5), dock (1,7; 0,9).
const lerp=(a,b,k)=>a+(b-a)*Math.max(0,Math.min(1,k));
function pose(t){ // 30 s'lik döngü: bekle → hedefe git → dön → bekle → dock'a git → bekle → 1 s görünmez
  const c=t%30;
  if(c<6)return{x:.25,y:.5,h:0};
  if(c<11)return{x:lerp(.25,1.25,(c-6)/5),y:.5,h:0};
  if(c<12)return{x:1.25,y:.5,h:lerp(0,90,c-11)};
  if(c<18)return{x:1.25,y:.5,h:90};
  if(c<22)return{x:lerp(1.25,1.7,(c-18)/4),y:lerp(.5,.9,(c-18)/4),h:90};
  if(c<29)return{x:1.7,y:.9,h:90};
  return null;
}
const noise=()=>(Math.random()-.5)*.006;
const server=new WebSocketServer({host,port});
console.log(`Görüntü sunucusu simülatörü: ws://${host==='0.0.0.0'?'<bu-bilgisayarın-ip>':host==='127.0.0.1'?'localhost':host}:${port} (${hz} Hz). Ctrl+C ile durdur.`);
server.on('connection',socket=>{
  let seq=0;const start=Date.now();
  const send=()=>{
    const p=pose((Date.now()-start)/1000);
    const packet=p?{v:1,seq:seq++,robotVisible:true,x:+(p.x+noise()).toFixed(3),y:+(p.y+noise()).toFixed(3),headingDeg:+(p.h+noise()*100).toFixed(1),boxVisible:true,boxX:+(p.x+noise()).toFixed(3),boxY:+(p.y+noise()).toFixed(3)}
      :{v:1,seq:seq++,robotVisible:false};
    socket.send(JSON.stringify(packet));
  };
  send();const timer=setInterval(send,1000/hz);socket.on('close',()=>clearInterval(timer));
});
