import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TestSession } from '../src/domain/session';
import { defaults, validateSettings } from '../src/config';
import type { Observation, Telemetry, Settings } from '../src/domain/types';
const settings=():Settings=>({...structuredClone(defaults),calibration:{corners:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}],widthM:2,heightM:1,target:{x:1,y:0},dock:{x:1.5,y:0}}});
const obs=(at:number,x=0):Observation=>({at,position:{x,y:0},heading:0,boxPresent:true,speed:0,turnRate:0});
const tel=(at:number,charging=false):Telemetry=>({v:1,seq:Math.floor(at/1000),receivedAt:Math.floor(at/1000)*1000,batteryPct:78,tiltDeg:0,charging});
test('30 saniye kesintisiz denge geçer, erken bitiş geçmez',()=>{const s=new TestSession('balance',settings(),0,false);for(let t=0;t<=29000;t+=100)s.tick(t,obs(t),tel(t));assert.equal(s.result().verdict,'failed');for(let t=29100;t<=30000;t+=100)s.tick(t,obs(t),tel(t));assert.equal(s.result().verdict,'passed');});
test('Eski telemetri ve donmuş kamera geçer sonucu üretemez',()=>{const s=new TestSession('balance',settings(),0,false);for(let t=0;t<=30000;t+=100)s.tick(t,obs(0),tel(0));assert.equal(s.result().verdict,'inconclusive');});
test('Test ortasında kaybolan kutu sonraki kareyle affedilmez',()=>{const s=new TestSession('balance',settings(),0,false);for(let t=0;t<=30000;t+=100)s.tick(t,{...obs(t),boxPresent:t!==15000},tel(t));assert.equal(s.result().verdict,'failed');});
test('Kutu düşerse sonuç KANIT YETERSİZ değil KALDI olur',()=>{const s=new TestSession('balance',settings(),0,false);for(let t=0;t<=30000;t+=100)s.tick(t,{...obs(t),boxPresent:t<10000},tel(t));const r=s.result();assert.equal(r.verdict,'failed');assert.ok(r.checks.some(c=>c.label==='Görev koşulları'&&!c.ok&&c.detail.includes('Kutu')));assert.ok(r.checks.find(c=>c.label==='Veri ve görüntü sürekliliği')!.ok);});
test('1 m ileri geçer; ters yön kalır',()=>{for(const sign of [1,-1]){const s=new TestSession('direction',settings(),0,false);for(let t=0;t<=5000;t+=100)s.tick(t,obs(t,sign*t/5000),tel(t));assert.equal(s.result().verdict,sign===1?'passed':'failed');}});
test('Testten önce şarj oluyor bilgisi kabul edilmez',()=>{const s=new TestSession('charge',settings(),0,false);for(let t=0;t<=6000;t+=100)s.tick(t,obs(t,1.5),tel(t,true));assert.equal(s.result().verdict,'failed');});
test('Dock sonrası 5 saniye içinde donanım şarj geçişi kabul edilir',()=>{const s=new TestSession('charge',settings(),0,false);for(let t=0;t<=3000;t+=100)s.tick(t,obs(t,t<1000?0:1.5),tel(t,t>=3000));assert.equal(s.result().verdict,'passed');});
test('Docktan sonra geç başlayan şarj kalır',()=>{const s=new TestSession('charge',settings(),0,false);for(let t=0;t<=8000;t+=100)s.tick(t,obs(t,t<1000?0:1.5),tel(t,t>=8000));assert.equal(s.result().verdict,'failed');});
test('Veri tamamen kaybolsa da maksimum sürede test biter',()=>{const s=new TestSession('balance',settings(),0,false);s.tick(120000,null,null);assert.equal(s.complete,true);assert.equal(s.result().verdict,'inconclusive');});
test('Saniyede yarım paket koşulu geçemez',()=>{const s=new TestSession('balance',settings(),0,false);for(let t=0;t<=30000;t+=100){const p=tel(Math.floor(t/2000)*2000);s.tick(t,obs(t),p);}assert.equal(s.result().verdict,'inconclusive');});
test('Ayarlar test başlangıcında kopyalanır',()=>{const c=settings(),s=new TestSession('balance',c,0,false);c.rules.balanceSeconds=1;assert.equal(s.settings.rules.balanceSeconds,30);});
test('Geçersiz veya şartnameyi gevşeten ayarlar reddedilir',()=>{const c=settings();c.rules.chargeSeconds=8;assert.throws(()=>validateSettings(c));});
test('Bütünleşik görev tüm aşamaları ister',()=>{const s=new TestSession('integrated',settings(),0,false);for(let t=0;t<=25000;t+=100){let x=0,heading=0;if(t>6000)x=Math.min((t-6000)/5000,1);if(t>11000)heading=Math.PI/2;if(t>18000)x=1+Math.min((t-18000)/4000,1)*.5;const o={...obs(t,x),heading,speed:(t>6000&&t<11000)||(t>18000&&t<22000)?.2:0};s.tick(t,o,tel(t,t>=23000));}assert.equal(s.result().verdict,'passed');});

test('Dock öncesinde başlayan şarj, dock sonrası yeni paketlerle geçer olamaz',()=>{
  const s=new TestSession('charge',settings(),0,false);
  for(let t=0;t<=7000;t+=100)s.tick(t,obs(t,t<3000?0:1.5),tel(t,t>=1000));
  assert.equal(s.result().verdict,'failed');
  assert.equal(s.result().checks.find(c=>c.label==='Dock ve şarj geçişi')?.ok,false);
});

test('Dock üzerindeki dönme hareketi yerleşme sayılmaz',()=>{
  const s=new TestSession('charge',settings(),0,false);
  for(let t=0;t<=3000;t+=100)s.tick(t,{...obs(t,1.5),turnRate:.5},tel(t,t>=2000));
  assert.equal(s.result().verdict,'failed');
});

test('Yana salınarak biriken yol ileri yön mesafesi yerine geçmez',()=>{
  const s=new TestSession('direction',settings(),0,false);
  for(let t=0;t<=10000;t+=100){
    const o=obs(t,.05*t/10000);
    o.position.y=.1*Math.sin(t/10000*5*Math.PI);
    s.tick(t,o,tel(t));
  }
  assert.ok(s.path>=.8&&s.path<=1.2);
  assert.equal(s.result().verdict,'failed');
  assert.equal(s.result().checks.find(c=>c.label==='Mesafe')?.ok,false);
});

test('Bütünleşik görevde hedef sonrası dönüş taşıma aşamasını tamamlamaz',()=>{
  const s=new TestSession('integrated',settings(),0,false);
  for(let t=0;t<=25000;t+=100){
    let x=t>6000?Math.min((t-6000)/5000,1):0;
    if(t>18000)x=1+Math.min((t-18000)/4000,1)*.5;
    s.tick(t,{...obs(t,x),heading:t>18000?Math.PI/2:0,speed:(t>6000&&t<11000)||(t>18000&&t<22000)?.2:0},tel(t,t>=23000));
  }
  assert.equal(s.result().checks.find(c=>c.label==='Dock ve şarj geçişi')?.ok,true);
  assert.equal(s.result().verdict,'failed');
});

test('Gözlenen denge ihlali kaldı, dışarıdan eklenen kanıt hatası yetersiz üretir',()=>{
  const s=new TestSession('balance',settings(),0,false);
  for(let t=0;t<=30000;t+=100)s.tick(t,{...obs(t),speed:t===15000?.2:0},tel(t));
  assert.equal(s.result().verdict,'failed');
  s.issues.add('Video kaydı başarısız.');
  assert.equal(s.result().verdict,'inconclusive');
});

test('Bütünleşik başlangıç beklemesinde yerinde dönmek ihlaldir',()=>{
  const s=new TestSession('integrated',settings(),0,false);
  for(let t=0;t<=1000;t+=100)s.tick(t,{...obs(t),turnRate:.5},tel(t));
  assert.ok([...s.issues].some(issue=>issue.includes('Başlangıç beklemesinde')));
  assert.equal(s.result().verdict,'failed');
});
