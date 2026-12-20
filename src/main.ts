import './style.css';
import { appShell } from './ui/shell';
import { TelemetryDisplay } from './ui/telemetry-display';
import { taskCopy } from './ui/task-copy';
import { defaults, loadSettings, validateSettings, externalCalibration, validateExternalField } from './config';
import type { Settings, Task, Telemetry, Observation, RobotTransport, Point, Report, ExternalField } from './domain/types';
import { TestSession } from './domain/session';
import { WebSocketRobot, DemoRobot } from './transport/robot';
import { WebSocketVision } from './transport/vision';
import { Camera } from './vision/camera';
import { ColorTracker } from './vision/tracker';
import { homography, project, validateCorners } from './vision/geometry';
import { listReports, saveReport, verifyReport, getVideo, download, digest } from './storage/reports';
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const names:Record<Task,string>={balance:'Statik denge',direction:'Yönlendirme',charge:'Şarj etme',integrated:'Bütünleşik görev'};
const verdictNames={passed:'GEÇTİ',failed:'KALDI',inconclusive:'KANIT YETERSİZ'};
let settings=loadSettings(),telemetry:Telemetry|null=null,observation:Observation|null=null,transport:RobotTransport|null=null;
let session:TestSession|null=null,tracker:ColorTracker|null=null,demo=false,finishing=false,calibrationPoints:Point[]=[],calibrating=false;
let pendingSave:{report:Parameters<typeof saveReport>[0];video:Blob|null}|null=null;
let openingCamera=false,saving=false;
let lastVideoTime=-1, lastMotion:Observation|null=null;
let vision:WebSocketVision|null=null,externalObservation:Observation|null=null,recordingStarted=false;
const external=()=>settings.trackingSource==='external';
const camera=new Camera();
const demoRobotImage=new Image();demoRobotImage.src='/robot-model.svg';
document.querySelector('#app')!.innerHTML=appShell;
const telemetryDisplay=new TelemetryDisplay();
const video=$<HTMLVideoElement>('video'),overlay=$<HTMLCanvasElement>('overlay'),ctx=overlay.getContext('2d')!;
const processing=document.createElement('canvas');processing.width=320;processing.height=180;const px=processing.getContext('2d',{willReadFrequently:true})!;
function notice(text:string,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
function showPage(name:string){document.querySelectorAll<HTMLElement>('.page').forEach(p=>p.hidden=p.id!==`page-${name}`);document.querySelectorAll<HTMLElement>('.tab').forEach(t=>{t.classList.toggle('active',t.dataset.page===name);if(t.dataset.page===name)t.setAttribute('aria-current','page');else t.removeAttribute('aria-current');});$('page-title').textContent=({monitor:'Genel bakış',setup:'Robot kurulumu',reports:'Test kayıtları'} as Record<string,string>)[name]||'Genel bakış';if(name==='reports')void refreshReports();}
document.querySelector<HTMLAnchorElement>('.brand')!.onclick=e=>{e.preventDefault();showPage('monitor');};
document.querySelectorAll<HTMLButtonElement>('.tab').forEach(b=>b.onclick=()=>showPage(b.dataset.page!));
function lock(on:boolean){document.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLTextAreaElement|HTMLSelectElement>('#page-setup input,#page-setup button,#page-setup textarea,#page-setup select,#task,.task-modes button,#quick-demo,#quick-setup').forEach(e=>e.disabled=on);$<HTMLButtonElement>('start').disabled=on;$<HTMLButtonElement>('stop').disabled=!session||finishing;}
function persist(next:Settings=settings){validateSettings(next);if(next.calibration){validateCorners(next.calibration.corners);homography(next.calibration);}localStorage.setItem('robot-tracker.settings',JSON.stringify(next));settings=next;tracker=settings.calibration?new ColorTracker(settings.calibration,settings.rules.boxRadiusM):null;if(vision&&settings.externalField){vision.configure(settings.externalField,settings.rules.boxRadiusM);externalObservation=null;}renderTaskInfo();}
function populate(){$<HTMLInputElement>('endpoint').value=settings.endpoint;$<HTMLSelectElement>('expected').value=settings.expectedDirection;$<HTMLTextAreaElement>('rules').value=JSON.stringify(settings.rules,null,2);$<HTMLSelectElement>('tracking-source').value=settings.trackingSource;$<HTMLInputElement>('vision-endpoint').value=settings.visionEndpoint;if(settings.externalField){const f=settings.externalField;for(const [id,v] of [['ext-width',f.widthM],['ext-height',f.heightM],['ext-target-x',f.target.x],['ext-target-y',f.target.y],['ext-dock-x',f.dock.x],['ext-dock-y',f.dock.y]] as const)$<HTMLInputElement>(id).value=String(v);}toggleExternal();if(settings.calibration){$<HTMLInputElement>('width').value=String(settings.calibration.widthM);$<HTMLInputElement>('height').value=String(settings.calibration.heightM);$('calibration-state').textContent='Kalibrasyon kayıtlı. Aynı kamera konumu ve görüntü oranıyla kullan; kamera taşındıysa yeniden kalibre et.';}}
function safe(action:()=>void|Promise<void>){return async()=>{try{await action();}catch(e){notice((e as Error).message,true);}};}
$('save-basic').onclick=safe(()=>{persist({...settings,endpoint:$<HTMLInputElement>('endpoint').value.trim(),expectedDirection:$<HTMLSelectElement>('expected').value as Settings['expectedDirection']});notice('Bağlantı ve yön ayarı kaydedildi.');});
$('save-rules').onclick=safe(()=>{persist({...settings,rules:JSON.parse($<HTMLTextAreaElement>('rules').value)});notice('Kurallar kaydedildi. Sonraki testte kullanılacak.');});
$('reset').onclick=safe(()=>{persist({...settings,rules:structuredClone(defaults.rules)});populate();notice('Varsayılan kurallar yüklendi.');});
function toggleExternal(){$('external-settings').hidden=$<HTMLSelectElement>('tracking-source').value!=='external';}
$('tracking-source').onchange=toggleExternal;
function readExternalField():ExternalField{const n=(id:string)=>{const v=Number($<HTMLInputElement>(id).value);if($<HTMLInputElement>(id).value.trim()===''||!Number.isFinite(v))throw new Error('Harici alan değerleri sayı olmalı.');return v;};const f={widthM:n('ext-width'),heightM:n('ext-height'),target:{x:n('ext-target-x'),y:n('ext-target-y')},dock:{x:n('ext-dock-x'),y:n('ext-dock-y')}};validateExternalField(f);return f;}
function sourceSettings():Settings{const trackingSource=$<HTMLSelectElement>('tracking-source').value as Settings['trackingSource'];return {...settings,trackingSource,visionEndpoint:$<HTMLInputElement>('vision-endpoint').value.trim(),externalField:trackingSource==='external'?readExternalField():settings.externalField};}
function sourceLabel(){return demo?'DEMO GÖRÜNTÜSÜ':camera.stream?'CANLI KAMERA':external()?'HARİCİ SUNUCU':'KAMERA KAPALI';}
function refreshSource(){$('source').textContent=sourceLabel();$('camera-placeholder').hidden=demo||!!camera.stream||external();}
function connectVision(){vision?.disconnect();externalObservation=null;vision=new WebSocketVision(settings.visionEndpoint,settings.externalField!,settings.rules.boxRadiusM);vision.connect(o=>externalObservation=o,s=>$('vision-status').textContent=`Görüntü sunucusu: ${s}`);}
$('save-source').onclick=safe(()=>{persist(sourceSettings());if(!external()){vision?.disconnect();vision=null;externalObservation=null;$('vision-status').textContent='Görüntü sunucusu: bağlı değil';}refreshSource();notice(external()?'Harici görüntü sunucusu takip kaynağı olarak kaydedildi.':'Telefon kamerası takip kaynağı olarak kaydedildi.');});
$('vision-connect').onclick=safe(()=>{$<HTMLSelectElement>('tracking-source').value='external';persist(sourceSettings());connectVision();refreshSource();notice('Görüntü sunucusu bağlantısı açılıyor. Robot telemetrisini de bağla.');});
$('vision-disconnect').onclick=()=>{vision?.disconnect();vision=null;externalObservation=null;$('vision-status').textContent='Görüntü sunucusu: bağlı değil';};
$('export-settings').onclick=safe(()=>download(new Blob([JSON.stringify(settings,null,2)],{type:'application/json'}),'robot-tracker-settings.json'));
function connect(isDemo:boolean){transport?.disconnect();telemetryDisplay.reset();telemetry=null;demo=isDemo;observation=null;lastMotion=null;lastVideoTime=-1;calibrating=false;calibrationPoints=[];resetSessionDisplay();transport=isDemo?new DemoRobot():new WebSocketRobot($<HTMLInputElement>('endpoint').value.trim());transport.connect(d=>telemetry=d,s=>$('status').textContent=s);$('mode-label').textContent=demo?'DEMO · Sentetik veri':'Gerçek donanım modu';refreshSource();notice(demo?'Demo etkin. Robot hareketi ve telemetri sentetiktir; sonuç gerçek kabul testi değildir.':external()?'Robot bağlantısı açılıyor. Görüntü sunucusuna da bağlan.':'Robot bağlantısı açılıyor. Kamera ve kalibrasyonu tamamla.');}
$('connect').onclick=safe(()=>{persist({...settings,endpoint:$<HTMLInputElement>('endpoint').value.trim()});connect(false);});
$('demo').onclick=safe(()=>{camera.close();video.srcObject=null;overlay.width=640;overlay.height=360;video.parentElement!.style.aspectRatio='16 / 9';calibrating=false;connect(true);showPage('monitor');});
$('quick-demo').onclick=()=>{if(!session&&!finishing&&!openingCamera)$('demo').click();};
$('quick-setup').onclick=()=>showPage('setup');
$('open-camera').onclick=safe(async()=>{
  if(openingCamera||session||finishing)return;openingCamera=true;lock(true);
  try{
    await camera.open(video);
    if(demo){transport?.disconnect();transport=null;telemetry=null;demo=false;telemetryDisplay.reset();$('status').textContent='Bağlantı bekleniyor';$('mode-label').textContent='Gerçek donanım modu';}
    observation=null;lastMotion=null;lastVideoTime=-1;calibrating=false;calibrationPoints=[];
    tracker=settings.calibration?new ColorTracker(settings.calibration,settings.rules.boxRadiusM):null;
    resetSessionDisplay();processing.height=Math.round(320*video.videoHeight/video.videoWidth);overlay.height=Math.round(640*video.videoHeight/video.videoWidth);video.parentElement!.style.aspectRatio=String(video.videoWidth/video.videoHeight);
    notice('Kamera açık. Robot bağlantısını ve alan kalibrasyonunu tamamla.');
  }finally{openingCamera=false;refreshSource();lock(!!session||finishing);}
});
$('calibrate').onclick=safe(()=>{if(!camera.stream||demo)throw new Error('Önce gerçek kamerayı aç.');const w=Number($<HTMLInputElement>('width').value),h=Number($<HTMLInputElement>('height').value);if(w<=0||h<=0||!Number.isFinite(w+h))throw new Error('Alan ölçüleri pozitif olmalı.');calibrationPoints=[];calibrating=true;showPage('monitor');notice('1/6: Alanın sol üst köşesine dokun.');});
overlay.onclick=e=>{if(!calibrating||session)return;const r=overlay.getBoundingClientRect();calibrationPoints.push({x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height});const labels=['sol üst','sağ üst','sağ alt','sol alt','hedef merkezi','dock merkezi'];if(calibrationPoints.length<6){notice(`${calibrationPoints.length+1}/6: ${labels[calibrationPoints.length]} seç.`);return;}
  try{const c={corners:calibrationPoints.slice(0,4),widthM:Number($<HTMLInputElement>('width').value),heightM:Number($<HTMLInputElement>('height').value),target:{x:0,y:0},dock:{x:0,y:0}};validateCorners(c.corners);const h=homography(c);c.target=project(calibrationPoints[4],h);c.dock=project(calibrationPoints[5],h);if([c.target,c.dock].some(p=>p.x<0||p.x>c.widthM||p.y<0||p.y>c.heightM))throw new Error('Hedef ve dock alan içinde olmalı.');persist({...settings,calibration:c});populate();notice('Kalibrasyon tamamlandı. Robot ve kutu işaretlerini görüntüde doğrula.');}catch(e){notice((e as Error).message,true);}finally{calibrating=false;}
};
document.querySelectorAll<HTMLButtonElement>('[data-task]').forEach(b=>b.onclick=()=>{$<HTMLSelectElement>('task').value=b.dataset.task!;$('task').dispatchEvent(new Event('change'));});
function renderTaskInfo(){const task=$<HTMLSelectElement>('task').value as Task;document.querySelectorAll<HTMLButtonElement>('[data-task]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.task===task)));const copy=taskCopy(task,settings.rules,settings.expectedDirection);$('dial-target').textContent=copy.target;$('task-description').textContent=copy.description;}
function resetSessionDisplay(){$('timer').textContent='00:00.0';$('distance').textContent='0.00 m';$('phase').textContent='Başlatmaya hazır';$('distance-progress').style.width='0%';$('dial-progress').style.strokeDashoffset='100';$('result').hidden=true;}
$('task').onchange=()=>{renderTaskInfo();resetSessionDisplay();};
function demoSettings(){const s=structuredClone(settings);s.calibration={corners:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}],widthM:2,heightM:1.2,target:{x:1.25,y:.5},dock:{x:1.7,y:.9}};return s;}
$('start').onclick=safe(()=>{
  if(session||finishing||openingCamera)return;
  if(pendingSave)throw new Error('Önce bekleyen raporu kaydet.');if(calibrating)throw new Error('Önce kalibrasyonu tamamla.');
  if(!telemetry||performance.now()-telemetry.receivedAt>settings.rules.connectionGapSeconds*1000)throw new Error('Güncel robot telemetrisi gerekli.');
  if(!demo&&!external()&&(!settings.calibration||!camera.stream))throw new Error('Kamera ve kalibrasyon gerekli.');
  if(!demo&&external()&&(!settings.externalField||!vision))throw new Error('Harici alan ölçüleri ve görüntü sunucusu bağlantısı gerekli.');
  if(!observation||performance.now()-observation.at>settings.rules.trackingGapSeconds*1000||!observation.boxPresent)throw new Error('Robot ön/arka ve kutu işaretleri görünmeli.');
  // Harici takipte telefon kamerası isteğe bağlıdır; açıksa video kanıtı yine kaydedilir.
  recordingStarted=!demo&&(!external()||!!camera.stream);if(recordingStarted)camera.startRecording();const now=performance.now();session=new TestSession($<HTMLSelectElement>('task').value as Task,demo?demoSettings():external()?{...settings,calibration:externalCalibration(settings.externalField!)}:settings,now,demo);if(demo)observation=demoObservation(now);session.tick(now,observation,telemetry);lock(true);$('result').hidden=true;notice(demo?'DEMO testi başladı. Sentetik ölçümler kaydediliyor.':'Test başladı. Telefonu sabit tut ve uygulamayı ön planda bırak.');
});
async function commitPending(){if(!pendingSave||saving)return;saving=true;$<HTMLButtonElement>('retry-save').disabled=true;try{await saveReport(pendingSave.report,pendingSave.video);pendingSave=null;$('retry-save').hidden=true;notice('Rapor ve kanıt bu cihaza kaydedildi. Test kayıtlarından dışa aktarabilirsin.');await refreshReports();}finally{saving=false;$<HTMLButtonElement>('retry-save').disabled=false;}}
async function finish(){if(!session||finishing)return;finishing=true;$<HTMLButtonElement>('stop').disabled=true;const ended=session;session=null;let blob:Blob|null=null;
  try{if(!ended.demo&&recordingStarted){recordingStarted=false;try{blob=await camera.stopRecording();}catch(e){ended.issues.add((e as Error).message);}}const result=ended.result();pendingSave={report:{id:crypto.randomUUID(),startedAt:ended.startedAt,endedAt:new Date().toISOString(),task:ended.task,demo:ended.demo,settings:ended.settings,result,samples:ended.samples,issues:[...ended.issues]},video:blob};renderResult(result,ended.demo);await commitPending();}
  catch(e){notice(`Kayıt başarısız: ${(e as Error).message}. Rapor bellekte korunuyor; Test kayıtları bölümünden yeniden dene.`,true);$('retry-save').hidden=false;}
  finally{finishing=false;lock(false);$('phase').textContent=pendingSave?'Kayıt bekliyor':'Test tamamlandı';}
}
$('stop').onclick=()=>void finish();$('retry-save').onclick=safe(commitPending);
function renderResult(result:ReturnType<TestSession['result']>,isDemo:boolean){const el=$('result');el.hidden=false;el.replaceChildren();const title=document.createElement('h2');title.textContent=`${isDemo?'DEMO / ':''}${verdictNames[result.verdict]}`;el.append(title);for(const c of result.checks){const p=document.createElement('p');p.textContent=`${c.ok?'✓':'×'} ${c.label} · ${c.detail}`;el.append(p);}}
function demoObservation(now:number):Observation {
  const t=session?.elapsed??0,task=session?.task??$<HTMLSelectElement>('task').value as Task;let x=.25,y=.5,heading=0,speed=0;
  if(task==='direction'){const dir=settings.expectedDirection;if(dir==='left'||dir==='right')heading=Math.min(t/5,1)*Math.PI/2*(dir==='left'?-1:1);else{if(dir==='backward')x=1.35;x+=(dir==='forward'?1:-1)*Math.min(t/5,1);speed=t<5?.2:0;}}
  if(task==='charge'){x=.25+Math.min(t/5,1)*1.45;y=.5+Math.min(t/5,1)*.4;speed=t<5?.3:0;}
  const depart=settings.rules.dwellSeconds+1,target=depart+5,dockDepart=target+settings.rules.dwellSeconds+2,docked=dockDepart+4;
  if(task==='integrated'){if(t>depart){x=.25+Math.min((t-depart)/5,1);speed=t<target?.2:0;}if(t>target-1)heading=Math.min(t-target+1,1)*Math.PI/2;if(t>dockDepart){x=1.25+Math.min((t-dockDepart)/4,1)*.45;y=.5+Math.min((t-dockDepart)/4,1)*.4;speed=t<docked?.15:0;}}
  if(transport instanceof DemoRobot)transport.charging=(task==='charge'&&t>6)||(task==='integrated'&&t>docked+1);
  return {at:now,position:{x,y},heading,speed,turnRate:task==='direction'&&['left','right'].includes(settings.expectedDirection)&&t<5?.314:0,boxPresent:true};
}
function draw(){ctx.clearRect(0,0,overlay.width,overlay.height);
  if(demo){ctx.fillStyle='#124bf5';ctx.fillRect(0,0,overlay.width,overlay.height);ctx.strokeStyle='#2b5df6';for(let x=0;x<640;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,360);ctx.stroke();}for(let y=0;y<360;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(640,y);ctx.stroke();}ctx.fillStyle='#4675fa';ctx.fillRect(355,122,86,58);ctx.fillStyle='#85a4fd';ctx.fillRect(520,246,50,50);ctx.fillStyle='#dbe5ff';ctx.font='11px sans-serif';ctx.textAlign='center';ctx.fillText('TESLİM HEDEFİ',398,198);ctx.fillText('ŞARJ İSTASYONU',545,316);ctx.textAlign='left';
    if(observation){const {x,y}=observation.position;ctx.save();ctx.translate(x/2*640,y/1.2*360);
      // Reuse the opening robot illustration, cropped to the model. Keep it upright.
      if(Math.cos(observation.heading)<0)ctx.scale(-1,1);
      if(demoRobotImage.complete&&demoRobotImage.naturalWidth)ctx.drawImage(demoRobotImage,200,125,300,310,-55,-83,110,114);
      ctx.restore();
      ctx.strokeStyle='#a76e50';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x/2*640,y/1.2*360+34,5,0,Math.PI*2);ctx.stroke();
    }ctx.fillStyle='#dbe5ff';ctx.font='10px sans-serif';ctx.fillText('DEMO · TEMSİLİ HAREKET ALANI',20,346);
  }else if(external()&&!camera.stream&&settings.externalField){const f=settings.externalField,sx=(x:number)=>x/f.widthM*overlay.width,sy=(y:number)=>y/f.heightM*overlay.height;ctx.fillStyle='#124bf5';ctx.fillRect(0,0,overlay.width,overlay.height);ctx.fillStyle='#dbe5ff';ctx.font='11px sans-serif';
    for(const [p,label] of [[f.target,'TESLİM HEDEFİ'],[f.dock,'ŞARJ İSTASYONU']] as const){ctx.strokeStyle='#85a4fd';ctx.lineWidth=2;ctx.beginPath();ctx.arc(sx(p.x),sy(p.y),14,0,Math.PI*2);ctx.stroke();ctx.fillText(label,sx(p.x)+18,sy(p.y)+4);}
    if(observation){const x=sx(observation.position.x),y=sy(observation.position.y);ctx.fillStyle=observation.boxPresent?'#ff5fd2':'#dbe5ff';ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#ffd84d';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(observation.heading)*26,y+Math.sin(observation.heading)*26);ctx.stroke();}
    ctx.fillStyle='#dbe5ff';ctx.font='10px sans-serif';ctx.fillText(observation?'HARİCİ SUNUCU · ÜSTTEN GÖRÜNÜM':'HARİCİ SUNUCU · ROBOT GÖRÜNMÜYOR',20,overlay.height-14);
  }else if(observation){ctx.strokeStyle='#cf704e';ctx.lineWidth=2;ctx.strokeRect(8,8,overlay.width-16,overlay.height-16);}
  calibrationPoints.forEach((p,i)=>{ctx.fillStyle='#dbe5ff';ctx.beginPath();ctx.arc(p.x*overlay.width,p.y*overlay.height,7,0,Math.PI*2);ctx.fill();ctx.font='16px sans-serif';ctx.fillText(String(i+1),p.x*overlay.width+10,p.y*overlay.height);});
}
setInterval(()=>{
  const now=performance.now();
  if(demo)observation=demoObservation(now);
  else if(external())observation=externalObservation&&now-externalObservation.at<=settings.rules.trackingGapSeconds*1000?externalObservation:null;
  else if(camera.stream&&video.readyState>=2&&tracker&&!video.paused&&!video.ended){try{if(video.currentTime!==lastVideoTime){lastVideoTime=video.currentTime;px.drawImage(video,0,0,processing.width,processing.height);observation=tracker.update(px.getImageData(0,0,processing.width,processing.height).data,processing.width,processing.height,now);}if(observation&&now-observation.at>settings.rules.trackingGapSeconds*1000)observation=null;}catch(e){observation=null;if(session)session.issues.add(`Kamera işleme hatası: ${(e as Error).message}`);}}
  else observation=null;
  draw();
  const fresh=telemetry?(now-telemetry.receivedAt)/1000:Infinity,live=fresh<=settings.rules.connectionGapSeconds;
  $('battery').textContent=live?`${telemetry!.batteryPct.toFixed(0)} %`:'—';$('tilt').textContent=live?`${telemetry!.tiltDeg.toFixed(1)}°`:'—';$('charging').textContent=!live?'Güncel veri yok':telemetry!.charging?'Şarj oluyor':'Şarj olmuyor';$('freshness').textContent=Number.isFinite(fresh)?`${fresh.toFixed(1)} s`:'—';$('fresh-label').textContent=!live?'Bağlantı / veri kesintisi':'Hedef: 1 Hz telemetri';
  updateInstruments(fresh);
  const o=observation,r=settings.rules;$('motion').textContent=!o?'Takip kayıp':Math.abs(o.turnRate)>r.turningRadps?'Dönüyor':o.speed>r.stationaryMps?'Hareket ediyor':!live?'Telemetri bekleniyor':Math.abs(telemetry!.tiltDeg)>r.tiltLimitDeg?'Toparlanıyor':'Statik denge';
  let dir='Duruyor';if(o){if(Math.abs(o.turnRate)>r.turningRadps)dir=o.turnRate>0?'Sağ':'Sol';else if(o.speed>r.stationaryMps&&lastMotion){const forward=(o.position.x-lastMotion.position.x)*Math.cos(o.heading)+(o.position.y-lastMotion.position.y)*Math.sin(o.heading);dir=forward>=0?'İleri':'Geri';}}$('direction').textContent=o?dir:'—';lastMotion=o;
  if(session){session.tick(now,observation,telemetry);$('timer').textContent=`${Math.floor(session.elapsed/60).toString().padStart(2,'0')}:${(session.elapsed%60).toFixed(1).padStart(4,'0')}`;$('distance').textContent=`${session.path.toFixed(2)} m`;$('phase').textContent=session.phase;if(session.complete)void finish();}
},100);
function updateInstruments(age:number){
  const live=age<=settings.rules.connectionGapSeconds&&!!telemetry;
  telemetryDisplay.update(telemetry,live,settings.rules.tiltLimitDeg,demo);
  const ready=(id:string,ok:boolean,text:string)=>{const el=$(id);el.textContent=text;el.classList.toggle('ready',ok);};
  ready('ready-link',live,live?'Telemetri hazır':'Telemetri bekleniyor');
  ready('ready-vision',!!observation,observation?'Takip hazır':'Takip bekleniyor');
  if(!demo&&external())ready('ready-calibration',!!settings.externalField,settings.externalField?'Harici alan hazır':'Harici alan gerekli');else ready('ready-calibration',demo||!!settings.calibration,demo?'Demo alanı':settings.calibration?'Kalibrasyon hazır':'Kalibrasyon gerekli');
  ready('ready-session',!!session,session?'Kayıt sürüyor':'Test bekleniyor');
  document.querySelectorAll<HTMLElement>('#battery-meter i').forEach((bar,i)=>bar.classList.toggle('filled',live&&i/24<telemetry!.batteryPct/100));
  $('robot-battery').textContent=live?'▰ '+telemetry!.batteryPct.toFixed(0)+'%':'○ Bağlantı bekleniyor';$('overview-session').textContent=session?'Kayıtta':finishing?'Kaydediliyor':'Hazır';
  $('tilt-level').style.transform=`rotate(${live?Math.max(-60,Math.min(60,telemetry!.tiltDeg)):0}deg)`;
  $('tilt-level').classList.toggle('live',live);
  $('link-dot').classList.toggle('live',live);$('signal-bars').classList.toggle('live',live);
  $('distance-target').textContent=settings.rules.maxDistanceM+' m';
  if(session){$('distance-progress').style.width=Math.min(100,session.path/settings.rules.maxDistanceM*100)+'%';$('dial-progress').style.strokeDashoffset=String(100-Math.min(100,session.elapsed/(session.task==='balance'?settings.rules.balanceSeconds:settings.rules.maxTestSeconds)*100));}
}
async function refreshReports(){try{const records=await listReports();$('count').textContent=String(records.length);const list=$('report-list');list.replaceChildren();if(!records.length){const p=document.createElement('p');p.className='empty';p.textContent='Henüz test kaydı yok. İlk testini başlat.';list.append(p);}for(const report of records.reverse()){const row=document.createElement('article');row.className='report-row';const label=document.createElement('div'),title=document.createElement('strong'),sub=document.createElement('p');title.textContent=`${report.demo?'DEMO · ':''}${names[report.task]} / ${verdictNames[report.result.verdict]}`;sub.textContent=`${new Date(report.startedAt).toLocaleString('tr-TR')} · ${report.result.duration.toFixed(1)} s · ${report.result.distance.toFixed(2)} m`;label.append(title,sub);row.append(label);const actions=document.createElement('div');actions.className='row';for(const [name,action] of [['Detay',()=>{renderResult(report.result,report.demo);showPage('monitor');$('result').scrollIntoView({behavior:'smooth'});}],['JSON',()=>download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),`${report.id}.json`)],['Doğrula',async()=>{const intact=await verifyReport(report),v=await getVideo(report.id);const videoOK=report.videoHash?!!v&&await digest(v)===report.videoHash:true;notice(intact&&videoOK?'Rapor ve mevcut video özeti tutarlı. Haricî mühür doğrulaması değildir.':'Bütünlük doğrulaması başarısız.',!intact||!videoOK);}]] as [string,()=>void|Promise<void>][]){const b=document.createElement('button');b.className='secondary small';b.textContent=name;b.onclick=safe(action);actions.append(b);}if(report.videoHash){const b=document.createElement('button');b.className='secondary small';b.textContent='Video';b.onclick=safe(async()=>{const v=await getVideo(report.id);if(!v)throw new Error('Video bulunamadı.');await download(v,`${report.id}.${v.type.includes('mp4')?'mp4':'webm'}`);});actions.append(b);}row.append(actions);list.append(row);}}catch(e){notice(`Kayıtlar okunamadı: ${(e as Error).message}`,true);}}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&session){session.issues.add('Uygulama test sırasında arka plana geçti.');void finish();}});
window.addEventListener('beforeunload',e=>{if(session||pendingSave||finishing){e.preventDefault();e.returnValue='';}});
populate();renderTaskInfo();refreshSource();try{if(settings.calibration){validateCorners(settings.calibration.corners);tracker=new ColorTracker(settings.calibration,settings.rules.boxRadiusM);}}catch{settings.calibration=null;notice('Kayıtlı kalibrasyon geçersiz; yeniden kalibre et.',true);}void refreshReports();


