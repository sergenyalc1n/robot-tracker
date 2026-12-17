import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocketRobot } from '../src/transport/robot';

class Socket {
  static instances:Socket[]=[];
  onopen:(()=>void)|null=null;
  onmessage:((event:{data:unknown})=>void)|null=null;
  onerror:(()=>void)|null=null;
  onclose:(()=>void)|null=null;
  closed=false;
  constructor(_url:string){Socket.instances.push(this);}
  close(){this.closed=true;}
}
const packet=(seq:number)=>JSON.stringify({v:1,seq,batteryPct:75,tiltDeg:1,charging:false});

test('Eski WebSocket olayları yeniden bağlantının verisini ve durumunu değiştirmez',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'WebSocket');
  Object.defineProperty(globalThis,'WebSocket',{configurable:true,writable:true,value:Socket});
  try{
    const robot=new WebSocketRobot('ws://localhost:8765'),values:number[]=[],statuses:string[]=[];
    robot.connect(t=>values.push(t.seq),s=>statuses.push(s));
    const old=Socket.instances.at(-1)!,oldMessage=old.onmessage!,oldOpen=old.onopen!,oldError=old.onerror!,oldClose=old.onclose!;
    robot.connect(t=>values.push(t.seq),s=>statuses.push(s));
    const current=Socket.instances.at(-1)!,before=statuses.length;
    oldMessage({data:packet(99)});oldOpen();oldError();oldClose();
    assert.equal(old.closed,true);assert.equal(old.onmessage,null);assert.equal(statuses.length,before);assert.deepEqual(values,[]);
    current.onmessage!({data:packet(0)});assert.deepEqual(values,[0]);
    robot.disconnect();
  }finally{if(descriptor)Object.defineProperty(globalThis,'WebSocket',descriptor);else Reflect.deleteProperty(globalThis,'WebSocket');}
});

test('Bozuk ve sırasız paketler reddedilir; sonraki geçerli paket kabul edilir',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'WebSocket');
  Object.defineProperty(globalThis,'WebSocket',{configurable:true,writable:true,value:Socket});
  try{
    const robot=new WebSocketRobot('ws://localhost:8765'),values:number[]=[],statuses:string[]=[];
    robot.connect(t=>values.push(t.seq),s=>statuses.push(s));const socket=Socket.instances.at(-1)!;
    for(const data of [packet(0),'broken',packet(0),packet(2),new Blob([packet(3)]),packet(3)])socket.onmessage!({data});
    assert.deepEqual(values,[0,2,3]);assert.equal(statuses.filter(s=>s.startsWith('Paket reddedildi')).length,3);
    robot.disconnect();
  }finally{if(descriptor)Object.defineProperty(globalThis,'WebSocket',descriptor);else Reflect.deleteProperty(globalThis,'WebSocket');}
});
