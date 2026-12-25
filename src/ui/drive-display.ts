import type { Telemetry } from '../domain/types';
import { parseCommand, type DriveCommand } from '../domain/command';

// Sağ el, elin sırtından görünüm. Eğim CSS 3B dönüşümüyle verilir (.glove[data-pose]).
const hand='<svg viewBox="0 0 100 120" aria-hidden="true"><g class="glove-shape"><rect x="24" y="24" width="13" height="50" rx="6.5"/><rect x="39" y="12" width="13" height="60" rx="6.5"/><rect x="54" y="17" width="13" height="56" rx="6.5"/><rect x="69" y="32" width="12" height="42" rx="6"/><path d="M24 56h57v26c0 12-9 19-20 19H45c-9 0-15-4-20-11L8 69c-3-4-2-8 1-10s7-1 10 2l5 6z"/></g><rect class="glove-cuff" x="33" y="103" width="40" height="13" rx="4"/><rect class="glove-sensor" x="42" y="74" width="21" height="14" rx="3"/></svg>';
const arrow='<svg class="glove-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16l8-8 8 8"/></svg>';
export const signs:Record<DriveCommand,{name:string;pose:string}>={
  forward:{name:'İleri',pose:'Eli öne eğ'},
  left:{name:'Sola dön',pose:'Eli sola yatır'},
  stop:{name:'Dur',pose:'Eli düz tut'},
  right:{name:'Sağa dön',pose:'Eli sağa yatır'},
  backward:{name:'Geri',pose:'Eli geriye eğ'}
};
const glove=(command:DriveCommand)=>`<span class="glove" data-pose="${command}">${hand}${command==='stop'?'':arrow}</span>`;
export const drivePage=`<section id="page-drive" class="page" hidden><div class="drive-grid"><article class="card drive-now" id="drive-now"><div class="card-head"><h2>Robotun uyguladığı komut</h2><span class="tag" id="drive-link">VERİ YOK</span></div><div class="drive-hero" id="drive-hero"></div><div role="status" aria-live="polite"><strong id="drive-name">Robot bağlı değil</strong><p id="drive-hint"></p></div></article><article class="card drive-signs"><div class="card-head"><h2>Eldiven işaretleri</h2></div><ul class="sign-pad">${(Object.keys(signs) as DriveCommand[]).map(c=>`<li class="sign" data-command="${c}">${glove(c)}<strong>${signs[c].name}</strong><small>${signs[c].pose}</small></li>`).join('')}</ul></article></div></section>`;

export class DriveDisplay {
  private last='';
  private el=(id:string)=>document.getElementById(id)!;
  /** `telemetry` yalnız güncel veri varken verilir; aksi halde hiçbir işaret yanmaz. */
  update(telemetry:Telemetry|null){
    const command=telemetry?parseCommand(telemetry.cmd):null,raw=telemetry?String(telemetry.cmd??'').slice(0,20):'';
    const key=`${!!telemetry}|${command}|${raw}`;
    if(key===this.last)return;this.last=key;
    this.el('drive-now').classList.toggle('live',!!command);
    this.el('drive-link').textContent=telemetry?'CANLI · 1 HZ':'VERİ YOK';
    this.el('drive-hero').innerHTML=glove(command??'stop');
    this.el('drive-name').textContent=command?signs[command].name:telemetry?'Komut tanınmadı':'Güncel veri yok';
    this.el('drive-hint').textContent=command?signs[command].pose:telemetry?`Robottan gelen değer: ${raw||'boş'}`:'Kurulum sekmesinden robota bağlan.';
    document.querySelectorAll<HTMLElement>('.sign').forEach(s=>{const on=s.dataset.command===command;s.classList.toggle('active',on);if(on)s.setAttribute('aria-current','true');else s.removeAttribute('aria-current');});
  }
}
