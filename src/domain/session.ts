import type { Settings, Task, Telemetry, Observation, Sample, Result, Check, Point } from './types';
import { angleDelta, distance } from '../vision/geometry';
export class TestSession {
  readonly samples: Sample[]=[];
  readonly issues=new Set<string>();
  readonly settings: Settings;
  readonly startedAt=new Date().toISOString();
  phase='Hazır'; elapsed=0; path=0; complete=false;
  private initial: Observation|null=null; private anchor: Point|null=null; private previous: Observation|null=null;
  private lastSeq=-1; private packetTimes:number[]=[]; private stableSince:number|null=null;
  private targetSince:number|null=null; private dockAt:number|null=null; private chargeAt:number|null=null;
  private lastCharging:boolean|null=null; private initialWaitDone=false; private targetDone=false; private turn=0;
  private lastTick:number; private maxTilt=0; private movedWrongWay=false;
  private maxTurn=0;private targetPath:number|null=null;private targetTurn=0;private unsafeTilt=false;
  private violations=new Set<string>();
  private violation(message:string){this.violations.add(message);this.issues.add(message);}
  constructor(readonly task:Task, settings:Settings, readonly start:number, readonly demo:boolean) {
    this.settings=structuredClone(settings);this.lastTick=start;
    this.phase=task==='integrated'?`Başlangıçta ${this.settings.rules.dwellSeconds} s bekle`:'Ölçüm';
  }
  tick(now:number, observation:Observation|null, telemetry:Telemetry|null) {
    const r=this.settings.rules;this.elapsed=(now-this.start)/1000;
    if(now-this.lastTick>r.trackingGapSeconds*1000)this.issues.add('Ölçüm döngüsü kesildi / uygulama arka plana geçti.');
    this.lastTick=now;
    const t=telemetry&&now-telemetry.receivedAt<=r.connectionGapSeconds*1000?telemetry:null;
    const o=observation&&now-observation.at<=r.trackingGapSeconds*1000?observation:null;
    if(!t)this.issues.add(`Telemetri ${r.connectionGapSeconds} saniye içinde alınamadı.`);
    if(!o)this.issues.add('Kamera takibi kayboldu.');
    let chargeStarted=false;
    if(t&&t.seq!==this.lastSeq){
      if(this.packetTimes.length&&t.receivedAt-this.packetTimes.at(-1)!>r.connectionGapSeconds*1000)this.issues.add('Paketler arası kopma sınırı aşıldı.');
      this.packetTimes.push(t.receivedAt);this.lastSeq=t.seq;
      chargeStarted=this.lastCharging===false&&t.charging;this.lastCharging=t.charging;
    }
    this.samples.push({elapsed:this.elapsed,observation:o?structuredClone(o):null,telemetry:t?{...t}:null});
    if(this.elapsed>=r.maxTestSeconds)this.complete=true;
    if(!o||!t)return;
    if(!this.initial){this.initial=structuredClone(o);this.anchor={...o.position};}
    if(!o.boxPresent)this.violation('Kutu robot üzerinde doğrulanamadı (düştü veya görünmüyor).');
    const ds=distance(o.position,this.anchor!);
    if(ds>=.01){this.path+=ds;this.anchor={...o.position};}
    if(this.previous&&o.at!==this.previous.at)this.turn+=angleDelta(o.heading,this.previous.heading);
    this.maxTurn=Math.max(this.maxTurn,Math.abs(this.turn));
    this.previous=o;
    this.maxTilt=Math.max(this.maxTilt,Math.abs(t.tiltDeg));
    const stable=o.speed<=r.stationaryMps&&Math.abs(o.turnRate)<r.turningRadps&&Math.abs(t.tiltDeg)<=r.tiltLimitDeg;
    if(stable){this.stableSince??=this.elapsed;}else this.stableSince=null;
    const c=this.settings.calibration;
    const nearDock=!!c&&distance(o.position,c.dock)<=r.dockRadiusM;
    if(Math.abs(t.tiltDeg)>(nearDock&&(this.task==='charge'||(this.task==='integrated'&&this.targetDone))?r.dockTiltLimitDeg:r.tiltLimitDeg))this.unsafeTilt=true;
    if(this.task==='balance'){
      if(!stable)this.violation('Statik denge eşiği aşıldı.');
      this.complete=this.elapsed>=r.balanceSeconds;
    }
    if(this.task==='direction'){
      const dx=o.position.x-this.initial.position.x,dy=o.position.y-this.initial.position.y;
      const along=dx*Math.cos(this.initial.heading)+dy*Math.sin(this.initial.heading);
      const side=Math.abs(-dx*Math.sin(this.initial.heading)+dy*Math.cos(this.initial.heading));
      if((this.settings.expectedDirection==='forward'&&along<-.1)||(this.settings.expectedDirection==='backward'&&along>.1)||(['forward','backward'].includes(this.settings.expectedDirection)&&side>.2))this.movedWrongWay=true;
    }
    if(this.task==='integrated'&&c){
      if(!this.initialWaitDone){
        if(!stable||distance(o.position,this.initial.position)>.1)this.violation('Başlangıç beklemesinde hareket veya denge sınırı aşıldı.');
        if(this.stableSince!==null&&this.elapsed-this.stableSince>=r.dwellSeconds){this.initialWaitDone=true;this.phase='Kutuyu hedefe taşı';}
      }else if(!this.targetDone){
        if(distance(o.position,c.target)<=r.targetRadiusM&&stable)this.targetSince??=this.elapsed;else this.targetSince=null;
        if(this.targetSince!==null&&this.elapsed-this.targetSince>=r.dwellSeconds){this.targetDone=true;this.targetPath=this.path;this.targetTurn=this.maxTurn;this.phase='İstasyona git';}
      }
    }
    if((this.task==='charge'||(this.task==='integrated'&&this.targetDone))&&c){
      const atDock=distance(o.position,c.dock)<=r.dockRadiusM&&o.speed<=r.stationaryMps&&Math.abs(o.turnRate)<r.turningRadps&&Math.abs(t.tiltDeg)<=r.dockTiltLimitDeg;
      if(atDock&&this.dockAt===null){this.dockAt=this.elapsed;this.phase='Şarj başlangıcı bekleniyor';}
      if(this.dockAt!==null){
        if(!atDock)this.violation('Şarj doğrulanmadan dock bölgesinden ayrıldı.');
        if(chargeStarted&&this.chargeAt===null&&t.receivedAt>=this.start+this.dockAt*1000&&atDock)this.chargeAt=this.elapsed;
        if(this.chargeAt!==null){this.complete=true;this.phase='Şarj tespit edildi';}
        else if(this.elapsed-this.dockAt>r.chargeSeconds){this.complete=true;this.phase='Şarj zaman aşımı';}
      }
    }
    if(this.elapsed>=r.maxTestSeconds)this.complete=true;
  }
  result():Result {
    const r=this.settings.rules, checks:Check[]=[];
    const add=(label:string,ok:boolean,detail:string)=>checks.push({label,ok,detail});
    const hz=this.packetTimes.length>=2?(this.packetTimes.length-1)/((this.packetTimes.at(-1)!-this.packetTimes[0])/1000):0;
    const evidenceIssues=[...this.issues].filter(issue=>!this.violations.has(issue));
    add('Veri ve görüntü sürekliliği',evidenceIssues.length===0,evidenceIssues.join(' ')||'Kesinti gözlenmedi.');
    if(this.violations.size)add('Görev koşulları',false,[...this.violations].join(' '));
    add('Telemetri sıklığı',hz>=r.minTelemetryHz,`${hz.toFixed(2)} Hz; hedef 1 Hz, ölçüm toleransı ${r.minTelemetryHz} Hz.`);
    add('Kamera ölçümü',!!this.initial&&this.samples.length>=2,`${this.samples.length} örnek`);
    add('Eğim sınırı',!this.unsafeTilt,`En büyük eğim ${this.maxTilt.toFixed(1)}°; denge/dock eşikleri ayarlardan alınır.`);
    if(this.task==='balance'){
      add(`${r.balanceSeconds} saniye statik denge`,this.elapsed>=r.balanceSeconds&&this.stableSince!==null&&this.elapsed-this.stableSince>=r.balanceSeconds-.15,`${this.elapsed.toFixed(1)} s; en büyük eğim ${this.maxTilt.toFixed(1)}°`);
    }
    if(this.task==='direction'){
      add('Hareket sonunda duruş',!!this.previous&&this.previous.speed<=r.stationaryMps&&Math.abs(this.previous.turnRate)<r.turningRadps,'Testi hareket tamamlanıp robot durduğunda bitir.');
      const dir=this.settings.expectedDirection, init=this.initial,last=this.previous;
      if(dir==='forward'||dir==='backward'){
        const dx=init&&last?last.position.x-init.position.x:0,dy=init&&last?last.position.y-init.position.y:0;
        const along=init?dx*Math.cos(init.heading)+dy*Math.sin(init.heading):0;
        add('Doğru yön',!this.movedWrongWay&&(dir==='forward'?along>0:along<0),dir);
        const directedDistance=dir==='forward'?along:-along;
        add('Mesafe',directedDistance>=r.minDistanceM&&directedDistance<=r.maxDistanceM&&this.path<=r.maxDistanceM,`Seçili yönde ${directedDistance.toFixed(3)} m; toplam yol ${this.path.toFixed(3)} m; ${r.minDistanceM}–${r.maxDistanceM} m`);
      }else{
        const deg=this.turn*180/Math.PI;
        add('90° dönüş profili',dir==='right'?deg>=75&&deg<=105:deg<=-75&&deg>=-105,`${deg.toFixed(1)}°; bu profil Ö2 içindir.`);
      }
    }
    if(this.task==='integrated'){
      add('Başlangıç beklemesi',this.initialWaitDone,`${r.dwellSeconds} s`);
      add('Hedefte kutuyla bekleme',this.targetDone,`${r.dwellSeconds} s`);
      add('İlerleme ve yön değiştirme',this.targetPath!==null&&this.targetPath>=r.minDistanceM&&this.targetPath<=r.maxDistanceM&&this.targetTurn*180/Math.PI>=r.minTurnDeg,`Hedefe kadar ${this.targetPath?.toFixed(2)??'—'} m / hedefe kadar en büyük dönüş ${(this.targetTurn*180/Math.PI).toFixed(0)}°`);
    }
    if(this.task==='charge'||this.task==='integrated'){
      add('Dock ve şarj geçişi',this.dockAt!==null&&this.chargeAt!==null&&this.chargeAt-this.dockAt<=r.chargeSeconds,this.chargeAt!==null&&this.dockAt!==null?`${(this.chargeAt-this.dockAt).toFixed(2)} s`:'Geçerli yerleşme → şarj geçişi yok.');
    }
    const insufficient=evidenceIssues.length>0||hz<r.minTelemetryHz||!this.initial;
    return {verdict:insufficient?'inconclusive':checks.every(c=>c.ok)?'passed':'failed',checks,duration:this.elapsed,distance:this.path,phase:this.phase};
  }
}
