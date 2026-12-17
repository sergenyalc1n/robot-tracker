import type { Direction, Rules, Task } from '../domain/types';

export function taskCopy(task:Task,rules:Rules,direction:Direction){
  const turning=direction==='left'||direction==='right';
  const turnLabel=direction==='left'?'sola':'sağa';
  const copy={
    balance:{target:`HEDEF / ${rules.balanceSeconds} S`,description:`Robot kutuyla birlikte ${rules.balanceSeconds} saniye dengede ve hareketsiz kalmalı.`},
    direction:turning
      ?{target:`DÖNÜŞ / ${turnLabel.toLocaleUpperCase('tr-TR')} 90°`,description:`Robotun ${turnLabel} 90° dönüşünü ölçer. Robot durunca testi bitir.`}
      :{target:`MESAFE / ${rules.minDistanceM}–${rules.maxDistanceM} M`,description:`Robotun ${direction==='backward'?'geri':'ileri'} ${rules.minDistanceM}–${rules.maxDistanceM} m hareketini ölçer. Robot durunca testi bitir.`},
    charge:{target:`DOCK SONRASI / ${rules.chargeSeconds} S`,description:`Robot dock bölgesine yerleşince ${rules.chargeSeconds} saniyelik şarj penceresi başlar.`},
    integrated:{target:'TÜM AŞAMALAR',description:`Başlangıçta ${rules.dwellSeconds} s bekleme → taşıma → hedefte ${rules.dwellSeconds} s bekleme → dock → şarj.`}
  };
  return copy[task];
}
