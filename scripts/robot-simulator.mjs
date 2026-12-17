import { WebSocketServer } from 'ws';
// Protocol integration aid only; does not fake camera observations or certify hardware.
const server=new WebSocketServer({host:'127.0.0.1',port:8765});
console.log('Robot simulator: ws://localhost:8765 (1 Hz). Ctrl+C to stop.');
server.on('connection',socket=>{let seq=0;const send=()=>socket.send(JSON.stringify({v:1,seq:seq++,batteryPct:78,tiltDeg:Math.sin(seq)*.7,charging:false}));send();const timer=setInterval(send,1000);socket.on('close',()=>clearInterval(timer));});
