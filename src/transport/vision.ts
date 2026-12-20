import type { ExternalField, Observation, Point } from '../domain/types';
import { angleDelta, distance } from '../vision/geometry';

/** Harici görüntü işleme sunucusu → telefon paketi (v1). Ayrıntı: docs/PROTOCOL.md */
export type VisionPacket =
  | { v: 1; seq: number; robotVisible: true; x: number; y: number; headingDeg: number; boxVisible: boolean; boxX: number | null; boxY: number | null }
  | { v: 1; seq: number; robotVisible: false };

const num = (value: unknown, name: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${name} sonlu bir sayı olmalı.`);
  return value;
};

export function parseVisionPacket(raw: unknown): VisionPacket {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('JSON nesnesi gerekli.');
  const p = raw as Record<string, unknown>;
  if (p.v !== 1) throw new Error('Desteklenmeyen sürüm (v=1 bekleniyor).');
  if (!Number.isSafeInteger(p.seq) || (p.seq as number) < 0) throw new Error('seq sıfır veya pozitif tam sayı olmalı.');
  if (typeof p.robotVisible !== 'boolean') throw new Error('robotVisible true/false olmalı.');
  const seq = p.seq as number;
  if (!p.robotVisible) return { v: 1, seq, robotVisible: false };
  const x = num(p.x, 'x'), y = num(p.y, 'y'), headingDeg = num(p.headingDeg, 'headingDeg');
  if (typeof p.boxVisible !== 'boolean') throw new Error('boxVisible true/false olmalı.');
  if (!p.boxVisible) return { v: 1, seq, robotVisible: true, x, y, headingDeg, boxVisible: false, boxX: null, boxY: null };
  return { v: 1, seq, robotVisible: true, x, y, headingDeg, boxVisible: true, boxX: num(p.boxX, 'boxX'), boxY: num(p.boxY, 'boxY') };
}

/**
 * Sunucu paketlerini mevcut Observation tipine çevirir. Hız ve dönüş hızı
 * yaklaşık son WINDOW_MS içindeki en eski örnekten hesaplanır; 10 Hz'deki
 * santimetrelik titreşim statik denge eşiğini (3,5 cm/s) yanlışlıkla aşmasın.
 */
export class VisionObservationBuilder {
  static readonly WINDOW_MS = 500;
  static readonly MIN_SPAN_MS = 150;
  private history: { at: number; position: Point; heading: number }[] = [];
  constructor(private field: ExternalField, private boxRadiusM: number) {}
  configure(field: ExternalField, boxRadiusM: number) { this.field = field; this.boxRadiusM = boxRadiusM; this.reset(); }
  reset() { this.history = []; }
  update(packet: VisionPacket, at: number): Observation | null {
    if (!packet.robotVisible) { this.reset(); return null; }
    const { widthM, heightM } = this.field;
    if (packet.x < 0 || packet.y < 0 || packet.x > widthM || packet.y > heightM) { this.reset(); return null; }
    const position = { x: packet.x, y: packet.y }, heading = angleDelta(packet.headingDeg * Math.PI / 180, 0);
    const last = this.history.at(-1);
    if (last && at - last.at > VisionObservationBuilder.WINDOW_MS) this.history = [];
    this.history.push({ at, position, heading });
    while (this.history.length > 2 && at - this.history[1].at >= VisionObservationBuilder.WINDOW_MS) this.history.shift();
    const first = this.history[0], span = (at - first.at) / 1000;
    let speed = 0, turnRate = 0;
    if (span * 1000 >= VisionObservationBuilder.MIN_SPAN_MS) {
      speed = distance(position, first.position) / span;
      let turn = 0;
      for (let i = 1; i < this.history.length; i++) turn += angleDelta(this.history[i].heading, this.history[i - 1].heading);
      turnRate = turn / span;
    }
    const boxPresent = packet.boxVisible && packet.boxX !== null && packet.boxY !== null && distance({ x: packet.boxX, y: packet.boxY }, position) <= this.boxRadiusM;
    return { at, position, heading, boxPresent, speed, turnRate };
  }
}

export interface VisionTransport {
  connect(onObservation: (o: Observation | null) => void, onStatus: (status: string) => void): void;
  disconnect(): void;
}

export class WebSocketVision implements VisionTransport {
  private socket?: WebSocket;
  private builder: VisionObservationBuilder;
  constructor(private endpoint: string, field: ExternalField, boxRadiusM: number, private now: () => number = () => performance.now()) {
    this.builder = new VisionObservationBuilder(field, boxRadiusM);
  }
  configure(field: ExternalField, boxRadiusM: number) { this.builder.configure(field, boxRadiusM); }
  connect(onObservation: (o: Observation | null) => void, status: (s: string) => void) {
    this.disconnect(); this.builder.reset(); let seq = -1;
    const ws = this.socket = new WebSocket(this.endpoint);
    status('Bağlanıyor');
    ws.onopen = () => { if (this.socket === ws) status('Bağlı · veri bekleniyor'); };
    ws.onmessage = e => {
      if (this.socket !== ws) return;
      let packet: VisionPacket;
      try {
        if (typeof e.data !== 'string') throw new Error('JSON text mesajı gerekli.');
        packet = parseVisionPacket(JSON.parse(e.data));
        if (packet.seq <= seq) throw new Error('Tekrarlanan veya sırası bozuk paket.');
      } catch (err) { status(`Paket reddedildi: ${(err as Error).message}`); return; }
      seq = packet.seq;
      const o = this.builder.update(packet, this.now());
      onObservation(o);
      status(!packet.robotVisible ? 'Bağlı · robot görünmüyor' : o ? 'Bağlı' : 'Bağlı · robot alan dışında');
    };
    ws.onerror = () => { if (this.socket === ws) status('Bağlantı hatası'); };
    ws.onclose = () => { if (this.socket === ws) { this.socket = undefined; onObservation(null); status('Bağlantı kapandı'); } };
  }
  disconnect() { const ws = this.socket; this.socket = undefined; if (ws) { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; ws.close(); } }
}
