import { WebSocketServer } from 'ws';
// Geliştirme yardımcısı: 1 Hz telemetri, {"seq","tilt","chg","bat","cmd"} formatında. Kamera verisi üretmez.
// --charge-after <sn>: bu süreden sonra chg=1 gönderir (şarj testini denemek için).
const i=process.argv.indexOf('--charge-after'),chargeAfter=i>0?Number(process.argv[i+1]):Infinity;
// cmd: 3 sn'de bir sırayla değişir (Sürüş ekranını denemek için).
const commands=['STOP','FWD','LEFT','RIGHT','BWD'];
const server=new WebSocketServer({host:'127.0.0.1',port:8765});
console.log('Robot simülatörü: ws://localhost:8765 (1 Hz). Ctrl+C ile durdur.');
server.on('connection',socket=>{const start=Date.now();let seq=0;const send=()=>{seq++;socket.send(JSON.stringify({seq,tilt:+(Math.sin(seq)*.7).toFixed(2),chg:(Date.now()-start)/1000>=chargeAfter?1:0,bat:78,cmd:commands[Math.floor((seq-1)/3)%commands.length]}));};send();const timer=setInterval(send,1000);socket.on('close',()=>clearInterval(timer));});
