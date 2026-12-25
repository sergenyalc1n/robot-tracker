import './style.css';
import { appShell } from './ui/shell';
import { TelemetryDisplay } from './ui/telemetry-display';
import { DriveDisplay } from './ui/drive-display';
import { loadSettings, validateSettings } from './config';
import type { Settings, Task, Telemetry, Report } from './domain/types';
import { WebSocketRobot } from './transport/robot';
import { Camera } from './vision/camera';
import { RenkTakipci, type Kutu, type Tespit } from './evaluator/vision';
import { Hakem, gorevKodu, imzaliRapor } from './evaluator/referee';
import { listReports, saveReport, verifyReport, getVideo, download, digest, deleteReport } from './storage/reports';

// Görüntü işleme ve test kuralları: src/evaluator/ (cdtp-robot-visual-evaluator ile aynı).
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const names:Record<Task,string>={balance:'Statik denge',direction:'Yönlendirme',charge:'Şarj etme',integrated:'Bütünleşik görev'};
const copy:Record<Task,{target:string;description:string}>={
  balance:{target:'HEDEF / 30 S',description:'Robot kutuyla 30 saniye dengede kalmalı. En az 28 sn, kayma 25 cm\'den az, kutu düşmemeli. Test 30 sn sonra kendiliğinden biter.'},
  direction:{target:'MESAFE / 0,8–1,2 M',description:'Robot başlangıç noktasından 0,8–1,2 m uzaklaşmalı ve kutu düşmemeli. Robot durunca testi bitir.'},
  charge:{target:'İSTASYON + CHG=1',description:'Robot yeşil istasyona 25 cm\'den fazla yaklaşmalı. Telemetri bağlıysa chg=1 gelmeli.'},
  integrated:{target:'TAM TUR',description:'En az 80 cm ilerleme, istasyona ulaşma, telemetri bağlıysa chg=1 ve kutu düşmeden tamamlanmalı.'}
};
// Değerlendiricideki başlangıç değeriyle aynı; telemetri gelmeden biten raporda "%0" yazılır.
const bosTelemetri:Telemetry={seq:0,tilt:0,chg:0,bat:0,cmd:'-',receivedAt:-Infinity};
let settings:Settings=loadSettings(),sonTelemetri:Telemetry=bosTelemetri,gotTelemetry=false,wsBagli=false,transport:WebSocketRobot|null=null;
let finishing=false,openingCamera=false,saving=false,recordingStarted=false,startedAt='';
let pendingSave:{report:Parameters<typeof saveReport>[0];video:Blob|null}|null=null;
let tespit:Tespit|null=null;
const hakem=new Hakem(),takipci=new RenkTakipci(),camera=new Camera();
document.querySelector('#app')!.innerHTML=appShell;
const telemetryDisplay=new TelemetryDisplay(),driveDisplay=new DriveDisplay();
const video=$<HTMLVideoElement>('video'),canvas=$<HTMLCanvasElement>('overlay'),ctx=canvas.getContext('2d',{willReadFrequently:true})!;
video.style.display='none';canvas.width=320;canvas.height=240;
const task=()=>$<HTMLSelectElement>('task').value as Task;
function notice(text:string,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
function showPage(name:string){document.querySelectorAll<HTMLElement>('.page').forEach(p=>p.hidden=p.id!==`page-${name}`);document.querySelectorAll<HTMLElement>('.tab').forEach(t=>{t.classList.toggle('active',t.dataset.page===name);if(t.dataset.page===name)t.setAttribute('aria-current','page');else t.removeAttribute('aria-current');});$('page-title').textContent=({monitor:'Genel bakış',drive:'Sürüş',test:'Test',setup:'Robot kurulumu',reports:'Test kayıtları'} as Record<string,string>)[name]||'Genel bakış';if(name==='reports')void refreshReports();}
document.querySelector<HTMLAnchorElement>('.brand')!.onclick=e=>{e.preventDefault();showPage('monitor');};
document.querySelectorAll<HTMLButtonElement>('.tab').forEach(b=>b.onclick=()=>showPage(b.dataset.page!));
function lock(on:boolean){document.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('#page-setup input,#page-setup button,#task,.task-modes button,#quick-setup').forEach(e=>e.disabled=on);$<HTMLButtonElement>('start').disabled=on;$<HTMLButtonElement>('stop').disabled=!hakem.testAktif||finishing;}
function persist(next:Settings){validateSettings(next);localStorage.setItem('robot-tracker.settings',JSON.stringify(next));settings=next;}
function safe(action:()=>void|Promise<void>){return async()=>{try{await action();}catch(e){notice((e as Error).message,true);}};}
$<HTMLInputElement>('endpoint').value=settings.endpoint;
$('save-basic').onclick=safe(()=>{persist({endpoint:$<HTMLInputElement>('endpoint').value.trim()});notice('Bağlantı adresi kaydedildi.');});

// --- WEBSOCKET (1 Hz TELEMETRİ) ---
function connect(){
  transport?.disconnect();telemetryDisplay.reset();sonTelemetri=bosTelemetri;gotTelemetry=false;wsBagli=false;
  transport=new WebSocketRobot(settings.endpoint);
  transport.connect(veri=>{sonTelemetri=veri;gotTelemetry=true;hakem.telemetri(veri);},(text,connected)=>{wsBagli=connected;$('telemetry-text').textContent=text.startsWith('Eğim')?text:`Telemetri: ${text}`;$('status').textContent=connected?'Bağlı':text.startsWith('Bağlanılıyor')?'Bağlanıyor':'Bağlı değil';});
  notice('Robot bağlantısı açılıyor.');
}
$('connect').onclick=safe(()=>{persist({endpoint:$<HTMLInputElement>('endpoint').value.trim()});connect();});
$('quick-setup').onclick=()=>showPage('setup');

// --- KAMERAYI BAŞLAT ---
async function openCamera(){
  if(openingCamera||hakem.testAktif||finishing)return;openingCamera=true;lock(true);
  try{
    await camera.open(video);takipci.sifirla();tespit=null;
    canvas.width=320;canvas.height=Math.round(320*video.videoHeight/video.videoWidth);video.parentElement!.style.aspectRatio=String(video.videoWidth/video.videoHeight);
    $('camera-placeholder').hidden=true;$('source').textContent='CANLI KAMERA';
    notice('');
  }catch(e){notice(`Kamera açılamadı: ${(e as Error).message}`,true);}
  finally{openingCamera=false;lock(hakem.testAktif||finishing);}
}
$('open-camera').onclick=()=>void openCamera();

document.querySelectorAll<HTMLButtonElement>('[data-task]').forEach(b=>b.onclick=()=>{$<HTMLSelectElement>('task').value=b.dataset.task!;$('task').dispatchEvent(new Event('change'));});
function renderTaskInfo(){document.querySelectorAll<HTMLButtonElement>('[data-task]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.task===task())));$('dial-target').textContent=copy[task()].target;$('task-description').textContent=copy[task()].description;}
function resetSessionDisplay(){$('timer').textContent='00:00.0';$('distance').textContent='0.00 m';$('phase').textContent='Başlatmaya hazır';$('distance-progress').style.width='0%';$('dial-progress').style.strokeDashoffset='100';$('result').hidden=true;}
$('task').onchange=()=>{renderTaskInfo();resetSessionDisplay();};

// --- TESTİ BAŞLAT ---
$('start').onclick=safe(()=>{
  if(hakem.testAktif||finishing||openingCamera)return;
  if(pendingSave)throw new Error('Önce bekleyen raporu kaydet.');
  if(!tespit||!hakem.baslatilabilir(tespit.robot,tespit.genislikPx))throw new Error('Önce kameraya mavi nesneyi (robotu) göster!');
  hakem.baslat(task(),performance.now(),tespit.robot!,tespit.genislikPx!,tespit.kutu,sonTelemetri);
  startedAt=new Date().toISOString();
  recordingStarted=false;try{camera.startRecording(canvas.captureStream(15));recordingStarted=true;}catch(e){console.log('Video kaydı desteklenmiyor:',e);}
  lock(true);$('result').hidden=true;$('phase').textContent='Test sürüyor';
  notice(`Kayıt & Test aktif! (1 cm ≈ ${hakem.pikselPerCm.toFixed(1)} px)`);
});
async function commitPending(){if(!pendingSave||saving)return;saving=true;$<HTMLButtonElement>('retry-save').disabled=true;try{await saveReport(pendingSave.report,pendingSave.video);pendingSave=null;$('retry-save').hidden=true;notice('Test bitti. Rapor ve video bu cihaza kaydedildi; aşağıdan indirebilirsin.');await refreshReports();}finally{saving=false;$<HTMLButtonElement>('retry-save').disabled=false;}}
async function finish(otomatikSebep:string|null=null){
  if(!hakem.testAktif||finishing)return;finishing=true;
  const sonuc=hakem.bitir(performance.now(),otomatikSebep,wsBagli,sonTelemetri);
  $<HTMLButtonElement>('stop').disabled=true;let blob:Blob|null=null;
  try{
    if(recordingStarted){recordingStarted=false;try{blob=await camera.stopRecording();}catch(e){console.log('Video kaydı tamamlanamadı:',e);}}
    const imza=await digest(sonuc.raporGovde),text=imzaliRapor(sonuc.raporGovde,imza);
    renderResult(sonuc.gecti,sonuc.mesaj,text,null);
    pendingSave={report:{id:crypto.randomUUID(),startedAt,endedAt:new Date().toISOString(),task:hakem.gorev,passed:sonuc.gecti,message:sonuc.mesaj,durationS:sonuc.gecenSn,distanceCm:sonuc.anlikMesafeCm,maxDistanceCm:sonuc.maxMesafeCm,reportText:text,signature:imza},video:blob};
    const id=pendingSave.report.id;await commitPending();renderResult(sonuc.gecti,sonuc.mesaj,text,id);
  }catch(e){notice(`Kayıt başarısız: ${(e as Error).message}. Rapor bellekte korunuyor; Test kayıtları bölümünden yeniden dene.`,true);$('retry-save').hidden=false;}
  finally{finishing=false;lock(false);$('phase').textContent=pendingSave?'Kayıt bekliyor':'Test tamamlandı';}
}
$('stop').onclick=()=>void finish();$('retry-save').onclick=safe(commitPending);
function renderResult(gecti:boolean,mesaj:string,text:string,id:string|null){
  const el=$('result');el.hidden=false;el.replaceChildren();el.classList.toggle('passed',gecti);el.classList.toggle('failed',!gecti);
  const title=document.createElement('h2');title.textContent=mesaj;const pre=document.createElement('pre');pre.className='report-text';pre.textContent=text;
  const actions=document.createElement('div');actions.className='row';
  const add=(label:string,action:()=>void|Promise<void>)=>{const b=document.createElement('button');b.className='secondary small';b.textContent=label;b.onclick=safe(action);actions.append(b);};
  add('SHA-256 Raporu İndir (.txt)',()=>download(new Blob([text],{type:'text/plain;charset=utf-8'}),`robot_rapor_${gorevKodu[hakem.gorev]}_${Date.now()}.txt`));
  if(id)add('Videoyu indir',async()=>{const v=await getVideo(id);if(!v)throw new Error('Video bulunamadı.');await download(v,`robot_test_${gorevKodu[hakem.gorev]}_${Date.now()}.${v.type.includes('mp4')?'mp4':'webm'}`);});
  el.append(title,pre,actions);
}

// --- KARE İŞLEME ---
function cizKutu(k:Kutu|null,renk:string){if(!k)return;ctx.strokeStyle=renk;ctx.lineWidth=3;ctx.strokeRect(k.minX,k.minY,k.maxX-k.minX,k.maxY-k.minY);}
function setMarker(id:string,text:string,color:string){const el=$(id);el.textContent=text;el.style.color=color;}
function kareIsleme(){
  if(camera.stream&&video.readyState>=2){
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    tespit=takipci.isle(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
    cizKutu(tespit.mavi,'#2979ff');cizKutu(tespit.kirmizi,'#ff1744');cizKutu(tespit.yesil,'#00e676');
    if(!hakem.testAktif){
      setMarker('box-state',tespit.kutu?'İlaç Kutusu (Kırmızı): Görüldü!':'İlaç Kutusu (Kırmızı): Aranıyor...',tespit.kutu?'#ffc2c2':'');
      setMarker('station-state',tespit.istasyon?'Şarj İstasyonu (Yeşil): Görüldü!':'Şarj İstasyonu (Yeşil): Aranıyor...',tespit.istasyon?'#b9ffd0':'');
    }else{
      const now=performance.now(),r=hakem.kare(now,tespit.robot,tespit.kutu,tespit.istasyon);
      if(tespit.robot&&!r.otomatikBitis){
        ctx.beginPath();ctx.arc(hakem.baslangicX,hakem.baslangicY,5,0,2*Math.PI);ctx.fillStyle='yellow';ctx.fill();
      }
      if(r.hareket){$('motion').textContent=r.hareket==='sabit'?'Sabit duruyor':'Hareket ediyor';$('direction').textContent=r.hareket==='sag'?'Sağa / İleri':r.hareket==='sol'?'Sola / Geri':'Duruyor';}
      if(r.kutu==='dustu')setMarker('box-state','İlaç Kutusu: DÜŞTÜ!','#ffc2c2');else if(r.kutu==='guvende')setMarker('box-state','İlaç Kutusu: Paralel & Güvende','#b9ffd0');
      if(r.istasyonCm!==undefined)setMarker('station-state',r.istasyonCm<25?`Şarj İstasyonu: BÖLGEDE (${r.istasyonCm.toFixed(0)} cm)`:`Şarj İstasyonu: Uzakta (${r.istasyonCm.toFixed(0)} cm)`,r.istasyonCm<25?'#b9ffd0':'');
      const sn=hakem.gecenSn(now);$('timer').textContent=`${Math.floor(sn/60).toString().padStart(2,'0')}:${(sn%60).toFixed(1).padStart(4,'0')}`;
      $('distance').textContent=`${(hakem.anlikMesafeCm/100).toFixed(2)} m`;
      $('distance-progress').style.width=Math.min(100,hakem.anlikMesafeCm/120*100)+'%';
      $('dial-progress').style.strokeDashoffset=String(100-Math.min(100,hakem.gorev==='balance'?sn/30*100:hakem.anlikMesafeCm/120*100));
      if(r.otomatikBitis)void finish(r.otomatikBitis.sebep);
    }
  }
  requestAnimationFrame(kareIsleme);
}
requestAnimationFrame(kareIsleme);

// --- GÖSTERGELER ---
setInterval(()=>{
  const now=performance.now(),age=gotTelemetry?(now-sonTelemetri.receivedAt)/1000:Infinity,live=wsBagli&&gotTelemetry&&age<=2;
  const bat=Number(sonTelemetri.bat),tilt=Number(sonTelemetri.tilt);
  $('battery').textContent=live&&Number.isFinite(bat)?`${bat.toFixed(0)} %`:'—';$('tilt').textContent=live&&Number.isFinite(tilt)?`${tilt.toFixed(1)}°`:'—';
  $('charging').textContent=!live?'Güncel veri yok':sonTelemetri.chg===1?'Şarj oluyor':'Şarj olmuyor';
  $('freshness').textContent=Number.isFinite(age)?`${age.toFixed(1)} s`:'—';$('fresh-label').textContent=!live?'Bağlantı / veri kesintisi':'Hedef: 1 Hz telemetri';
  telemetryDisplay.update(live&&Number.isFinite(tilt)?sonTelemetri:null,live,8);driveDisplay.update(live?sonTelemetri:null);
  const ready=(id:string,ok:boolean,text:string)=>{const el=$(id);el.textContent=text;el.classList.toggle('ready',ok);};
  ready('ready-link',live,live?'Telemetri hazır':'Telemetri bekleniyor');
  ready('ready-vision',!!tespit?.robot,tespit?.robot?'Robot görünüyor':'Mavi işaret aranıyor');
  ready('ready-calibration',!!tespit&&hakem.baslatilabilir(tespit.robot,tespit.genislikPx),tespit?.genislikPx?`Ölçek: ${(tespit.genislikPx/10).toFixed(1)} px/cm`:'Ölçek: mavi işaret');
  ready('ready-session',hakem.testAktif,hakem.testAktif?'Kayıt sürüyor':'Test bekleniyor');
  document.querySelectorAll<HTMLElement>('#battery-meter i').forEach((b,i)=>b.classList.toggle('filled',live&&i/24<bat/100));
  $('overview-session').textContent=hakem.testAktif?'Kayıtta':finishing?'Kaydediliyor':'Hazır';
  $('tilt-level').style.transform=`rotate(${live&&Number.isFinite(tilt)?Math.max(-60,Math.min(60,tilt)):0}deg)`;$('tilt-level').classList.toggle('live',live);
  $('link-dot').classList.toggle('live',live);$('signal-bars').classList.toggle('live',live);
  if(!hakem.testAktif&&!tespit?.robot){$('motion').textContent=camera.stream?'Robot aranıyor':'Bekleniyor';$('direction').textContent='—';}
},100);

// --- KAYITLAR ---
async function refreshReports(){try{const records=await listReports();$('count').textContent=String(records.length);const list=$('report-list');list.replaceChildren();if(!records.length){const p=document.createElement('p');p.className='empty';p.textContent='Henüz test kaydı yok. İlk testini başlat.';list.append(p);}
  for(const report of records.reverse()){const row=document.createElement('article');row.className='report-row';const label=document.createElement('div'),title=document.createElement('strong'),sub=document.createElement('p');title.textContent=`${names[report.task]} / ${report.message}`;sub.textContent=`${new Date(report.startedAt).toLocaleString('tr-TR')} · ${report.durationS.toFixed(1)} sn · ${(report.distanceCm/100).toFixed(2)} m`;label.append(title,sub);row.append(label);const actions=document.createElement('div');actions.className='row';
    const items:[string,()=>void|Promise<void>][]=[['Detay',()=>{renderResult(report.passed,report.message,report.reportText,report.videoHash?report.id:null);showPage('test');$('result').scrollIntoView({behavior:'smooth'});}],['Rapor (.txt)',()=>download(new Blob([report.reportText],{type:'text/plain;charset=utf-8'}),`robot_rapor_${gorevKodu[report.task]}_${report.id}.txt`)],['Doğrula',()=>verify(report)]];
    if(report.videoHash)items.push(['Video',async()=>{const v=await getVideo(report.id);if(!v)throw new Error('Video bulunamadı.');await download(v,`robot_test_${gorevKodu[report.task]}_${report.id}.${v.type.includes('mp4')?'mp4':'webm'}`);}]);
    for(const [name,action] of items){const b=document.createElement('button');b.className='secondary small';b.textContent=name;b.onclick=safe(action);actions.append(b);}
    // Silme iki adımlı: önce "Sil", sonra açıkça "Evet, sil" ya da "Vazgeç".
    const del=document.createElement('button');del.className='secondary small danger';del.textContent='Sil';
    del.onclick=()=>{if(hakem.testAktif||finishing)return;const confirmRow=document.createElement('div');confirmRow.className='row delete-confirm';const q=document.createElement('span');q.textContent='Bu kayıt ve videosu kalıcı olarak silinsin mi?';const yes=document.createElement('button');yes.className='primary small danger';yes.textContent='Evet, sil';const no=document.createElement('button');no.className='secondary small';no.textContent='Vazgeç';
      no.onclick=()=>{confirmRow.remove();del.hidden=false;};
      yes.onclick=safe(async()=>{yes.disabled=no.disabled=true;try{await deleteReport(report.id);}finally{yes.disabled=no.disabled=false;}$('result').hidden=true;notice('Kayıt ve videosu silindi.');await refreshReports();});
      confirmRow.append(q,yes,no);del.hidden=true;row.append(confirmRow);};
    actions.append(del);row.append(actions);list.append(row);}}
  catch(e){notice(`Kayıtlar okunamadı: ${(e as Error).message}`,true);}}
async function verify(report:Report){const intact=await verifyReport(report),govde=report.reportText.split('\n\nSHA-256 IMZA:\n')[0],imzaOK=await digest(govde)===report.signature&&imzaliRapor(govde,report.signature)===report.reportText,v=await getVideo(report.id);const videoOK=report.videoHash?!!v&&await digest(v)===report.videoHash:true;const ok=intact&&imzaOK&&videoOK;notice(ok?'Rapor, SHA-256 imzası ve video özeti tutarlı.':'Bütünlük doğrulaması başarısız.',!ok);}
window.addEventListener('beforeunload',e=>{if(hakem.testAktif||pendingSave||finishing){e.preventDefault();e.returnValue='';}});
renderTaskInfo();void refreshReports();void openCamera();
