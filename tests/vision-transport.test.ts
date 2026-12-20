import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVisionPacket, VisionObservationBuilder, WebSocketVision } from '../src/transport/vision';
import { TestSession } from '../src/domain/session';
import { defaults, externalCalibration, loadSettings, validateSettings } from '../src/config';
import type { ExternalField, Observation, Settings, Telemetry } from '../src/domain/types';

const field:ExternalField={widthM:2,heightM:1.2,target:{x:1.25,y:.5},dock:{x:1.7,y:.9}};
const visible=(seq:number,x:number,y=.5,headingDeg=0,box=true)=>({v:1,seq,robotVisible:true,x,y,headingDeg,boxVisible:box,boxX:box?x+.02:null,boxY:box?y:null});

test('Geçerli görüntü paketi ve "robot görünmüyor" paketi ayrıştırılır',()=>{
  assert.deepEqual(parseVisionPacket(visible(1,1.24,.56,87)),{v:1,seq:1,robotVisible:true,x:1.24,y:.56,headingDeg:87,boxVisible:true,boxX:1.26,boxY:.56});
  assert.deepEqual(parseVisionPacket({v:1,seq:2,robotVisible:false}),{v:1,seq:2,robotVisible:false});
  assert.deepEqual(parseVisionPacket({v:1,seq:3,robotVisible:false,x:null,y:null}),{v:1,seq:3,robotVisible:false});
  const noBox=parseVisionPacket({v:1,seq:4,robotVisible:true,x:1,y:.5,headingDeg:0,boxVisible:false});
  assert.equal(noBox.robotVisible&&noBox.boxX,null);
});

test('Bozuk görüntü paketleri reddedilir',()=>{
  for(const bad of [null,[],'x',{...visible(1,1),v:2},{...visible(1,1),seq:-1},{...visible(1,1),seq:1.5},{...visible(1,1),robotVisible:undefined},
    {...visible(1,1),x:'1'},{...visible(1,1),y:Number.NaN},{...visible(1,1),headingDeg:null},{...visible(1,1),boxVisible:1},{...visible(1,1),boxX:null}])
    assert.throws(()=>parseVisionPacket(bad));
});

test('10 Hz titreşimli duran robot statik sayılır; hareket ve dönüş hızı doğru hesaplanır',()=>{
  const b=new VisionObservationBuilder(field,defaults.rules.boxRadiusM);let o:Observation|null=null;
  for(let i=0;i<30;i++)o=b.update(parseVisionPacket(visible(i,1+(i%2?.004:-.004),.5+(i%3-1)*.003,(i%2?.5:-.5))),i*100);
  assert.ok(o&&o.speed<defaults.rules.stationaryMps,`hız ${o?.speed}`);assert.ok(o&&Math.abs(o.turnRate)<defaults.rules.turningRadps);
  b.reset();
  for(let i=0;i<10;i++)o=b.update(parseVisionPacket(visible(100+i,.2+i*.02,.5,i*3)),i*100);
  assert.ok(o&&Math.abs(o.speed-.2)<.01,`hız ${o?.speed}`);
  assert.ok(o&&Math.abs(o.turnRate-30*Math.PI/180)<.02,`dönüş ${o?.turnRate}`);
  assert.equal(o!.boxPresent,true);
  assert.ok(Math.abs(o!.heading-27*Math.PI/180)<1e-9);
});

test('Görünmeyen robot, alan dışı konum ve uzak kutu doğru yorumlanır',()=>{
  const b=new VisionObservationBuilder(field,.18);
  assert.equal(b.update(parseVisionPacket({v:1,seq:0,robotVisible:false}),0),null);
  assert.equal(b.update(parseVisionPacket(visible(1,2.5)),100),null);
  const far={...visible(2,1),boxX:1.5,boxY:.5};
  assert.equal(b.update(parseVisionPacket(far),200)!.boxPresent,false);
  assert.equal(b.update(parseVisionPacket(visible(3,1,.5,0,false)),300)!.boxPresent,false);
  assert.ok(Math.abs(b.update(parseVisionPacket(visible(4,1,.5,270)),400)!.heading+Math.PI/2)<1e-9,'yön -π..π aralığına indirgenir');
});

class Socket {
  static instances:Socket[]=[];
  onopen:(()=>void)|null=null;onmessage:((event:{data:unknown})=>void)|null=null;onerror:(()=>void)|null=null;onclose:(()=>void)|null=null;closed=false;
  constructor(_url:string){Socket.instances.push(this);}
  close(){this.closed=true;}
}
function withSocket(fn:()=>void){
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'WebSocket');
  Object.defineProperty(globalThis,'WebSocket',{configurable:true,writable:true,value:Socket});
  try{fn();}finally{if(descriptor)Object.defineProperty(globalThis,'WebSocket',descriptor);else Reflect.deleteProperty(globalThis,'WebSocket');}
}

test('Görüntü sunucusu: sırasız/bozuk paket reddedilir, eski soket yok sayılır, kopma takibi siler',()=>withSocket(()=>{
  let clock=0;const v=new WebSocketVision('ws://localhost:8766',field,.18,()=>clock),seen:(Observation|null)[]=[],statuses:string[]=[];
  v.connect(o=>seen.push(o),s=>statuses.push(s));const old=Socket.instances.at(-1)!,oldMessage=old.onmessage!;
  v.connect(o=>seen.push(o),s=>statuses.push(s));const socket=Socket.instances.at(-1)!;
  oldMessage({data:JSON.stringify(visible(50,1))});assert.equal(seen.length,0);assert.equal(old.closed,true);
  for(const data of [JSON.stringify(visible(0,1)),'bozuk',JSON.stringify(visible(0,1)),JSON.stringify({v:1,seq:1,robotVisible:false}),new Blob(['{}']),JSON.stringify(visible(2,1.1))]){clock+=100;socket.onmessage!({data});}
  assert.equal(seen.length,3);assert.equal(seen[1],null);assert.equal(seen[2]!.position.x,1.1);assert.equal(seen[2]!.at,600);
  assert.equal(statuses.filter(s=>s.startsWith('Paket reddedildi')).length,3);
  assert.ok(statuses.includes('Bağlı · robot görünmüyor'));
  socket.onclose!();assert.equal(seen.at(-1),null);assert.equal(statuses.at(-1),'Bağlantı kapandı');
  v.disconnect();
}));

test('Harici takip verisi değişmemiş değerlendirme motoruyla yönlendirme testini geçirir',()=>{
  const settings:Settings={...structuredClone(defaults),trackingSource:'external',externalField:field};
  validateSettings(settings);
  const s=new TestSession('direction',{...settings,calibration:externalCalibration(field)},0,false),b=new VisionObservationBuilder(field,settings.rules.boxRadiusM);
  const tel=(at:number):Telemetry=>({v:1,seq:Math.floor(at/1000),receivedAt:Math.floor(at/1000)*1000,batteryPct:78,tiltDeg:0,charging:false});
  for(let t=0,seq=0;t<=7000;t+=100,seq++){const x=.25+Math.min(t/5000,1)+(seq%2?.003:-.003);s.tick(t,b.update(parseVisionPacket(visible(seq,x)),t),tel(t));}
  const r=s.result();assert.equal(r.verdict,'passed',JSON.stringify(r.checks));
  assert.deepEqual(s.settings.calibration!.target,field.target);
});

test('Harici alan doğrulanır; eski kayıtlı ayarlar yeni alanlarla tamamlanır',()=>{
  assert.throws(()=>validateSettings({...structuredClone(defaults),trackingSource:'other' as never}));
  assert.throws(()=>validateSettings({...structuredClone(defaults),visionEndpoint:'http://x'}));
  assert.throws(()=>validateSettings({...structuredClone(defaults),externalField:{...field,dock:{x:3,y:.5}}}),/alan içinde/);
  const old=structuredClone(defaults) as Partial<Settings>;delete old.trackingSource;delete old.visionEndpoint;delete old.externalField;old.endpoint='ws://192.168.4.1:81';
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>JSON.stringify(old)}});
  try{const loaded=loadSettings();assert.equal(loaded.endpoint,'ws://192.168.4.1:81');assert.equal(loaded.trackingSource,'camera');assert.equal(loaded.visionEndpoint,defaults.visionEndpoint);}
  finally{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else Reflect.deleteProperty(globalThis,'localStorage');}
});
