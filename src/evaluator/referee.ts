// Test kuralları ceydatolunay-wq/cdtp-robot-visual-evaluator (vision.js) ile birebir aynıdır.
import type { Nokta } from './vision';
import type { Task, Telemetry } from '../domain/types';

export const GERCEK_GENISLIK_CM = 10.0; // Mavi kağıdın gerçek eni (cm)
export const DUSME_ASAGI_CM = 6.0;
export const DUSME_YATAY_CM = 12.0;
export const SARJ_BOLGE_CM = 25.0;
export const gorevKodu: Record<Task, 'denge' | 'yonlendirme' | 'sarj' | 'tam'> = { balance: 'denge', direction: 'yonlendirme', charge: 'sarj', integrated: 'tam' };

const mesafeHesapla = (x1: number, y1: number, x2: number, y2: number) => Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2);

export type Hareket = 'sag' | 'sol' | 'sabit';
export interface KareSonucu { otomatikBitis: false | { sebep: string | null }; hareket?: Hareket; kutu?: 'guvende' | 'dustu'; istasyonCm?: number }
export interface Sonuc { gecti: boolean; mesaj: string; gecenSn: number; anlikMesafeCm: number; maxMesafeCm: number; kutuDustu: boolean; istasyonaUlasti: boolean; sarjDogrulandi: boolean; maxEgim: number; raporGovde: string }

export class Hakem {
  testAktif = false;
  gorev: Task = 'balance';
  baslangicZamani = 0;
  pikselPerCm = 1;
  anlikMesafeCm = 0;
  maxMesafeCm = 0;
  maxEgim = 0;
  istasyonaUlasti = false;
  sarjDogrulandi = false;
  kutuDustu = false;
  baslangicX = 0; baslangicY = 0;
  private baslangicKutuFarkX: number | null = null; private baslangicKutuFarkY: number | null = null;
  private sonYonX = 0; private sonYonZamani = 0;

  baslatilabilir(robot: Nokta | null, genislikPx: number | null) { return !!robot && genislikPx !== null && genislikPx >= 10; }

  baslat(gorev: Task, simdi: number, robot: Nokta, genislikPx: number, kutu: Nokta | null, sonTelemetri: Telemetry | null) {
    if (!this.baslatilabilir(robot, genislikPx)) throw new Error('Önce kameraya mavi nesneyi (robotu) göster!');
    this.gorev = gorev;
    this.baslangicX = robot.x; this.baslangicY = robot.y; this.sonYonX = robot.x;
    this.baslangicZamani = simdi; this.sonYonZamani = simdi;
    this.pikselPerCm = genislikPx / GERCEK_GENISLIK_CM;
    this.anlikMesafeCm = 0; this.maxMesafeCm = 0;
    this.maxEgim = Math.abs((sonTelemetri?.tilt as number) || 0);
    this.istasyonaUlasti = false;
    this.sarjDogrulandi = sonTelemetri?.chg === 1;
    this.kutuDustu = false;
    if (kutu) { this.baslangicKutuFarkX = kutu.x - robot.x; this.baslangicKutuFarkY = kutu.y - robot.y; }
    else { this.baslangicKutuFarkX = null; this.baslangicKutuFarkY = null; }
    this.testAktif = true;
  }

  telemetri(veri: Telemetry) {
    if (!this.testAktif) return;
    if (Math.abs(veri.tilt as number) > this.maxEgim) this.maxEgim = Math.abs(veri.tilt as number);
    if (veri.chg === 1) this.sarjDogrulandi = true;
  }

  gecenSn(simdi: number) { return (simdi - this.baslangicZamani) / 1000; }

  kare(simdi: number, robot: Nokta | null, kutu: Nokta | null, istasyon: Nokta | null): KareSonucu {
    if (!this.testAktif) return { otomatikBitis: false };
    if (this.gorev === 'balance' && this.gecenSn(simdi) >= 30.0) return { otomatikBitis: { sebep: null } };
    if (!robot) return { otomatikBitis: false };
    const sonuc: KareSonucu = { otomatikBitis: false };
    this.anlikMesafeCm = mesafeHesapla(robot.x, robot.y, this.baslangicX, this.baslangicY) / this.pikselPerCm;
    if (this.anlikMesafeCm > this.maxMesafeCm) this.maxMesafeCm = this.anlikMesafeCm;
    if (simdi - this.sonYonZamani >= 300) {
      const farkX = robot.x - this.sonYonX;
      sonuc.hareket = farkX > 6 ? 'sag' : farkX < -6 ? 'sol' : 'sabit';
      this.sonYonX = robot.x; this.sonYonZamani = simdi;
    }
    if (this.baslangicKutuFarkY !== null && this.baslangicKutuFarkX !== null && kutu) {
      const asagiKaymaCm = ((kutu.y - robot.y) - this.baslangicKutuFarkY) / this.pikselPerCm;
      const yatayKaymaCm = Math.abs((kutu.x - robot.x) - this.baslangicKutuFarkX) / this.pikselPerCm;
      if (asagiKaymaCm > DUSME_ASAGI_CM || yatayKaymaCm > DUSME_YATAY_CM) {
        this.kutuDustu = true;
        return { ...sonuc, kutu: 'dustu', otomatikBitis: { sebep: 'İlaç Kutusu Düştü' } };
      }
      sonuc.kutu = 'guvende';
    }
    if (istasyon) {
      const istasyonUzaklikCm = mesafeHesapla(robot.x, robot.y, istasyon.x, istasyon.y) / this.pikselPerCm;
      if (istasyonUzaklikCm < SARJ_BOLGE_CM) this.istasyonaUlasti = true;
      sonuc.istasyonCm = istasyonUzaklikCm;
    }
    return sonuc;
  }

  bitir(simdi: number, otomatikSebep: string | null, wsBagli: boolean, sonTelemetri: Telemetry | null, tarih = new Date()): Sonuc {
    this.testAktif = false;
    const gecenSn = this.gecenSn(simdi), gorev = this.gorev;
    let gecti = false, mesaj = '';
    if (otomatikSebep) { gecti = false; mesaj = `KALDI (${otomatikSebep})`; }
    else if (gorev === 'balance') {
      if (gecenSn >= 28 && !this.kutuDustu && this.maxMesafeCm < 25) { gecti = true; mesaj = `GEÇTİ (${gecenSn.toFixed(1)} sn denge)`; }
      else mesaj = `KALDI (Süre: ${gecenSn.toFixed(1)} sn, Kayma: ${this.maxMesafeCm.toFixed(0)} cm)`;
    } else if (gorev === 'direction') {
      if (this.anlikMesafeCm >= 80 && this.anlikMesafeCm <= 120 && !this.kutuDustu) { gecti = true; mesaj = `GEÇTİ (${(this.anlikMesafeCm / 100).toFixed(2)} m)`; }
      else mesaj = `KALDI (Mesafe: ${(this.anlikMesafeCm / 100).toFixed(2)} m, Hedef: 0.8-1.2 m)`;
    } else if (gorev === 'charge') {
      const sarjOk = wsBagli ? this.sarjDogrulandi : true; // Telemetri bağlıysa chg=1 şart
      if (this.istasyonaUlasti && sarjOk && !this.kutuDustu) { gecti = true; mesaj = wsBagli ? 'GEÇTİ (Bölge + chg=1 Doğrulandı)' : 'GEÇTİ (İstasyon Bölgesi - Çevrimdışı)'; }
      else mesaj = `KALDI (Bölge: ${this.istasyonaUlasti ? 'OK' : 'Yok'}, Şarj: ${this.sarjDogrulandi ? 'OK' : 'Yok'})`;
    } else {
      const sarjOk = wsBagli ? this.sarjDogrulandi : true;
      if (!this.kutuDustu && this.maxMesafeCm >= 80 && this.istasyonaUlasti && sarjOk) { gecti = true; mesaj = `GEÇTİ (Tam Görev - ${gecenSn.toFixed(1)} sn)`; }
      else mesaj = `KALDI (Max: ${this.maxMesafeCm.toFixed(0)} cm, İstasyon: ${this.istasyonaUlasti ? 'OK' : 'Yok'})`;
    }
    const raporGovde = [
      '=== YTU CDTP MODUL D - TEST RAPORU ===',
      `Tarih/Saat      : ${tarih.toLocaleString('tr-TR')}`,
      `Gorev           : ${gorevKodu[gorev].toUpperCase()}`,
      `Sonuc           : ${mesaj}`,
      `Sure            : ${gecenSn.toFixed(2)} sn`,
      `Anlik Mesafe    : ${this.anlikMesafeCm.toFixed(1)} cm`,
      `Maks Mesafe     : ${this.maxMesafeCm.toFixed(1)} cm`,
      `Ilac Kutusu     : ${this.kutuDustu ? 'DUSTU' : 'GUVENDE'}`,
      `Sarj Bolgesi    : ${this.istasyonaUlasti ? 'ULASTI' : 'ULASMADI'}`,
      `Telemetri Bagli : ${wsBagli ? 'EVET' : 'HAYIR (Cevrimdisi)'}`,
      `Maks Egim       : ${this.maxEgim.toFixed(2)} derece`,
      `Sarj Verisi(chg): ${this.sarjDogrulandi ? '1 (Sarj Oldu)' : '0'}`,
      `Son Pil (bat)   : %${sonTelemetri?.bat}`
    ].join('\n');
    return { gecti, mesaj, gecenSn, anlikMesafeCm: this.anlikMesafeCm, maxMesafeCm: this.maxMesafeCm, kutuDustu: this.kutuDustu, istasyonaUlasti: this.istasyonaUlasti, sarjDogrulandi: this.sarjDogrulandi, maxEgim: this.maxEgim, raporGovde };
  }
}

export const imzaliRapor = (raporGovde: string, imza: string) => `${raporGovde}\n\nSHA-256 IMZA:\n${imza}\n`;
