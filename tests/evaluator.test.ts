import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rgbToHsv, renkSinifi, gridKutuBul, kutuYumusat, RenkTakipci } from '../src/evaluator/vision';
import { Hakem, imzaliRapor } from '../src/evaluator/referee';
import { parseTelemetry, telemetryText } from '../src/transport/robot';
import type { Telemetry } from '../src/domain/types';

const tel=(chg=0,tilt=1.5):Telemetry=>({seq:1,tilt,chg,bat:85,cmd:'FWD',receivedAt:0});

test('HSV dönüşümü ve renk sınıfları değerlendiriciyle aynı aralıkları kullanır',()=>{
  assert.deepEqual(rgbToHsv(255,0,0),{h:0,s:1,v:1});
  assert.equal(Math.round(rgbToHsv(0,0,255).h),240);
  assert.equal(renkSinifi(30,80,230),'mavi');
  assert.equal(renkSinifi(230,20,20),'kirmizi');
  assert.equal(renkSinifi(20,200,60),'yesil');
  assert.equal(renkSinifi(40,40,40),null,'koyu/gri piksel elenir');
  assert.equal(renkSinifi(200,200,40),null,'sarı hiçbir sınıfa girmez');
});

test('Izgara en az iki dolu hücre ister; yumuşatma 0,35 katsayılıdır',()=>{
  const grid=new Uint16Array(4*3);grid[5]=20;assert.equal(gridKutuBul(grid,4,3,18),null);
  grid[6]=18;assert.deepEqual(gridKutuBul(grid,4,3,18),{minX:10,maxX:30,minY:10,maxY:20});
  assert.deepEqual(kutuYumusat({minX:0,maxX:100,minY:0,maxY:100},{minX:100,maxX:200,minY:100,maxY:200}),{minX:35,maxX:135,minY:35,maxY:135});
  assert.equal(kutuYumusat({minX:0,maxX:1,minY:0,maxY:1},null),null);
});

function frame(w:number,h:number,rects:[number,number,number,number,[number,number,number]][]){
  const d=new Uint8ClampedArray(w*h*4).fill(90);
  for(const [x0,y0,rw,rh,[r,g,b]] of rects)for(let y=y0;y<y0+rh;y++)for(let x=x0;x<x0+rw;x++){const i=(y*w+x)*4;d[i]=r;d[i+1]=g;d[i+2]=b;}
  return d;
}
test('Renk takipçisi mavi robotu, kırmızı kutuyu ve yeşil istasyonu bulur',()=>{
  const t=new RenkTakipci(),d=frame(320,240,[[40,100,40,30,[30,80,230]],[50,80,20,20,[230,20,20]],[250,180,40,40,[20,200,60]]]);
  const r=t.isle(d,320,240);
  assert.deepEqual(r.mavi,{minX:40,maxX:80,minY:100,maxY:130});assert.deepEqual(r.robot,{x:60,y:115});assert.equal(r.genislikPx,40);
  assert.ok(r.kutu&&r.istasyon);
  assert.equal(t.isle(frame(320,240,[]),320,240).robot,null);
});

test('Denge: 30 sn sonunda kendiliğinden biter ve geçer; 25 cm kayma kalır',()=>{
  const h=new Hakem();h.baslat('balance',0,{x:100,y:100},40,null,tel());
  assert.equal(h.kare(29900,{x:102,y:100},null,null).otomatikBitis,false);
  assert.deepEqual(h.kare(30000,{x:100,y:100},null,null).otomatikBitis,{sebep:null});
  const s=h.bitir(30000,null,true,tel());assert.equal(s.gecti,true);assert.equal(s.mesaj,'GEÇTİ (30.0 sn denge)');
  const k=new Hakem();k.baslat('balance',0,{x:100,y:100},40,null,tel());k.kare(1000,{x:200,y:100},null,null);
  assert.equal(k.bitir(30000,null,true,tel()).gecti,false,'4 px/cm ile 100 px = 25 cm kayma');
});

test('Yönlendirme: 4 px/cm ölçekte 400 px = 1,00 m geçer; 0,5 m kalır',()=>{
  const h=new Hakem();h.baslat('direction',0,{x:0,y:100},40,null,tel());h.kare(5000,{x:400,y:100},null,null);
  const s=h.bitir(6000,null,true,tel());assert.equal(s.gecti,true);assert.equal(s.mesaj,'GEÇTİ (1.00 m)');
  const k=new Hakem();k.baslat('direction',0,{x:0,y:100},40,null,tel());k.kare(5000,{x:200,y:100},null,null);
  assert.equal(k.bitir(6000,null,true,tel()).mesaj,'KALDI (Mesafe: 0.50 m, Hedef: 0.8-1.2 m)');
});

test('Hareket yönü 300 ms aralıkla ve 6 px eşiğiyle belirlenir',()=>{
  const h=new Hakem();h.baslat('direction',0,{x:100,y:100},40,null,tel());
  assert.equal(h.kare(200,{x:120,y:100},null,null).hareket,undefined);
  assert.equal(h.kare(300,{x:120,y:100},null,null).hareket,'sag');
  assert.equal(h.kare(600,{x:110,y:100},null,null).hareket,'sol');
  assert.equal(h.kare(900,{x:114,y:100},null,null).hareket,'sabit');
});

test('Kutu robota göre 6 cm aşağı veya 12 cm yana kayınca test KALDI ile hemen biter',()=>{
  const h=new Hakem();h.baslat('direction',0,{x:100,y:100},40,{x:100,y:80},tel());
  assert.equal(h.kare(100,{x:150,y:100},{x:150,y:80},null).kutu,'guvende');
  const r=h.kare(200,{x:150,y:100},{x:150,y:110},null);assert.deepEqual(r.otomatikBitis,{sebep:'İlaç Kutusu Düştü'});
  assert.equal(h.bitir(200,'İlaç Kutusu Düştü',true,tel()).mesaj,'KALDI (İlaç Kutusu Düştü)');
  const y=new Hakem();y.baslat('balance',0,{x:100,y:100},40,{x:100,y:80},tel());
  assert.equal(y.kare(100,{x:100,y:100},{x:148,y:80},null).otomatikBitis,false);
  assert.notEqual(y.kare(200,{x:100,y:100},{x:149,y:80},null).otomatikBitis,false);
});

test('Şarj: bölge + chg=1 geçer; telemetri bağlı değilse yalnız bölge yeter',()=>{
  const h=new Hakem();h.baslat('charge',0,{x:0,y:0},40,null,tel(0));
  h.kare(1000,{x:300,y:0},null,{x:350,y:0});
  assert.equal(h.bitir(2000,null,true,tel(0)).mesaj,'KALDI (Bölge: OK, Şarj: Yok)');
  const k=new Hakem();k.baslat('charge',0,{x:0,y:0},40,null,tel(0));k.kare(1000,{x:300,y:0},null,{x:350,y:0});k.telemetri(tel(1));
  assert.equal(k.bitir(2000,null,true,tel(1)).mesaj,'GEÇTİ (Bölge + chg=1 Doğrulandı)');
  const o=new Hakem();o.baslat('charge',0,{x:0,y:0},40,null,tel(0));o.kare(1000,{x:300,y:0},null,{x:350,y:0});
  assert.equal(o.bitir(2000,null,false,tel(0)).mesaj,'GEÇTİ (İstasyon Bölgesi - Çevrimdışı)');
});

test('Bütünleşik görev: en büyük uzaklık ≥80 cm, istasyon ve şarj ister',()=>{
  const h=new Hakem();h.baslat('integrated',0,{x:0,y:0},40,null,tel(0));
  h.kare(1000,{x:400,y:0},null,null);h.kare(2000,{x:600,y:0},null,{x:620,y:0});h.telemetri(tel(1));
  assert.equal(h.bitir(20000,null,true,tel(1)).mesaj,'GEÇTİ (Tam Görev - 20.0 sn)');
  const k=new Hakem();k.baslat('integrated',0,{x:0,y:0},40,null,tel(0));k.kare(1000,{x:200,y:0},null,{x:210,y:0});
  assert.equal(k.bitir(5000,null,false,tel(0)).mesaj,'KALDI (Max: 50 cm, İstasyon: OK)');
});

test('Rapor metni değerlendiricinin .txt formatındadır',()=>{
  const h=new Hakem();h.baslat('direction',0,{x:0,y:0},40,null,tel());h.telemetri(tel(0,-9.25));h.kare(100,{x:400,y:0},null,null);
  const s=h.bitir(5000,null,true,tel(0,-9.25),new Date(2026,11,20,13,0,0));
  const lines=s.raporGovde.split('\n');
  assert.equal(lines[0],'=== YTU CDTP MODUL D - TEST RAPORU ===');
  assert.equal(lines[2],'Gorev           : YONLENDIRME');
  assert.equal(lines[3],'Sonuc           : GEÇTİ (1.00 m)');
  assert.equal(lines[10],'Maks Egim       : 9.25 derece');
  assert.equal(lines.at(-1),'Son Pil (bat)   : %85');
  assert.equal(imzaliRapor('a','b'),'a\n\nSHA-256 IMZA:\nb\n');
  assert.throws(()=>new Hakem().baslat('balance',0,{x:0,y:0},9,null,null),/mavi/);
});

test('Telemetri {seq,tilt,chg,bat,cmd} biçiminde okunur ve gösterilir',()=>{
  const t=parseTelemetry('{"seq":1,"tilt":12.5,"chg":1,"bat":85,"cmd":"FWD"}',5);
  assert.deepEqual(t,{seq:1,tilt:12.5,chg:1,bat:85,cmd:'FWD',receivedAt:5});
  assert.equal(telemetryText(t),'Eğim: 12.5° | Şarj: ŞARJ OLUYOR | Pil: %85 | Komut: FWD (#1)');
  assert.throws(()=>parseTelemetry('{bozuk'));assert.throws(()=>parseTelemetry('null'));
  assert.equal(parseTelemetry('5').chg,undefined,'değerlendirici gibi ilkel değer kabul edilir');
});
