import type { Calibration, ExternalField, Settings } from './domain/types';
import { homography, validateCorners } from './vision/geometry';
export const defaults: Settings = {
  endpoint: 'ws://localhost:8765', expectedDirection: 'forward', calibration: null,
  trackingSource: 'camera', visionEndpoint: 'ws://localhost:8766', externalField: null,
  rules: { balanceSeconds: 30, tiltLimitDeg: 8, dockTiltLimitDeg: 45, stationaryMps: .035, turningRadps: .25, minDistanceM: .8, maxDistanceM: 1.2, chargeSeconds: 5, connectionGapSeconds: 2, trackingGapSeconds: .7, minTelemetryHz: .9, dwellSeconds: 5, boxRadiusM: .18, targetRadiusM: .16, dockRadiusM: .18, maxTestSeconds: 120, minTurnDeg: 60 }
};
export function validateSettings(s: Settings): void {
  if (!s || typeof s !== 'object' || !s.rules || typeof s.rules !== 'object' || typeof s.endpoint !== 'string') throw new Error('Ayar nesnesi geçersiz.');
  const url = new URL(s.endpoint);
  if (!['ws:', 'wss:'].includes(url.protocol)) throw new Error('Bağlantı adresi ws:// veya wss:// ile başlamalı.');
  if (!['forward','backward','left','right'].includes(s.expectedDirection)) throw new Error('Yön geçersiz.');
  if (s.trackingSource !== 'camera' && s.trackingSource !== 'external') throw new Error('Takip kaynağı geçersiz.');
  if (typeof s.visionEndpoint !== 'string' || !['ws:', 'wss:'].includes(new URL(s.visionEndpoint).protocol)) throw new Error('Görüntü sunucusu adresi ws:// veya wss:// ile başlamalı.');
  if (s.externalField !== null) validateExternalField(s.externalField);
  for (const [key, value] of Object.entries(defaults.rules)) {
    const actual = s.rules[key as keyof typeof s.rules];
    if (typeof actual !== 'number' || !Number.isFinite(actual) || actual <= 0) throw new Error(`${key}: pozitif sayı gerekli.`);
    void value;
  }
  if (s.rules.minDistanceM >= s.rules.maxDistanceM) throw new Error('Mesafe alt sınırı üst sınırdan küçük olmalı.');
  if (s.rules.maxTestSeconds < Math.max(s.rules.balanceSeconds, s.rules.dwellSeconds * 2 + s.rules.chargeSeconds)) throw new Error('Test süresi görevleri tamamlamaya yetmiyor.');
  if (s.rules.connectionGapSeconds > 2 || s.rules.minTelemetryHz < .9 || s.rules.chargeSeconds > 5 || s.rules.balanceSeconds < 30) throw new Error('Temel şartname sınırları gevşetilemez (30 s / 5 s / 2 s / 1 Hz).');
  if (s.rules.dwellSeconds < 5 || s.rules.minDistanceM < .8 || s.rules.maxDistanceM > 1.2) throw new Error('Görev sınırları gevşetilemez (5 s bekleme / 0,8–1,2 m mesafe).');
  if (s.calibration) {
    const c = s.calibration;
    if (!Array.isArray(c.corners) || c.corners.length !== 4 || ![c.widthM, c.heightM].every(n => Number.isFinite(n) && n > 0)) throw new Error('Kalibrasyon ölçüleri geçersiz.');
    for (const p of [...c.corners, c.target, c.dock]) if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('Kalibrasyon noktası geçersiz.');
    if (c.corners.some(p=>p.x<0||p.x>1||p.y<0||p.y>1)) throw new Error('Köşeler görüntü içinde olmalı.');
    validateCorners(c.corners);
    homography(c);
    if ([c.target,c.dock].some(p=>p.x<0||p.x>c.widthM||p.y<0||p.y>c.heightM)) throw new Error('Hedef ve dock alan içinde olmalı.');
  }
}
export function validateExternalField(f: ExternalField): void {
  if (!f || typeof f !== 'object' || ![f.widthM, f.heightM].every(n => typeof n === 'number' && Number.isFinite(n) && n > 0)) throw new Error('Harici alan ölçüleri pozitif olmalı.');
  for (const p of [f.target, f.dock]) if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('Hedef/dock koordinatı geçersiz.');
  if ([f.target, f.dock].some(p => p.x < 0 || p.x > f.widthM || p.y < 0 || p.y > f.heightM)) throw new Error('Hedef ve dock alan içinde olmalı.');
}
/** Harici sunucu metre koordinatı verir; değerlendirme motoru hedef/dock'u Calibration'dan okuduğu için birim köşeli eşdeğer bir kalibrasyon üretilir. */
export function externalCalibration(f: ExternalField): Calibration {
  validateExternalField(f);
  return { corners: [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}], widthM: f.widthM, heightM: f.heightM, target: { ...f.target }, dock: { ...f.dock } };
}
export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem('robot-tracker.settings') || 'null');
    // Eski sürümlerin kayıtlarında takip kaynağı alanları yok; varsayılanlarla tamamla.
    const s = stored && typeof stored === 'object' ? { ...structuredClone(defaults), ...stored } : stored;
    validateSettings(s); return s;
  }
  catch { return structuredClone(defaults); }
}
