import type { RobotTransport, Telemetry } from '../domain/types';
export function parseTelemetry(raw: unknown, receivedAt = performance.now()): Telemetry {
  if (typeof raw !== 'object' || raw === null) throw new Error('JSON nesnesi gerekli.');
  const p = raw as Record<string, unknown>;
  if (p.v !== 1 || !Number.isSafeInteger(p.seq) || (p.seq as number) < 0 || typeof p.charging !== 'boolean' || typeof p.batteryPct !== 'number' || !Number.isFinite(p.batteryPct) || p.batteryPct < 0 || p.batteryPct > 100 || typeof p.tiltDeg !== 'number' || !Number.isFinite(p.tiltDeg) || Math.abs(p.tiltDeg) > 180) throw new Error('Telemetri şeması geçersiz.');
  return { v: 1, seq: p.seq as number, batteryPct: p.batteryPct, tiltDeg: p.tiltDeg, charging: p.charging, receivedAt };
}
export class WebSocketRobot implements RobotTransport {
  private socket?: WebSocket;
  constructor(private endpoint: string) {}
  connect(onData: (d: Telemetry) => void, status: (s: string) => void) {
    this.disconnect(); let seq = -1;
    const ws = this.socket = new WebSocket(this.endpoint);
    status('Bağlanıyor');
    ws.onopen = () => { if(this.socket===ws)status('Bağlı · veri bekleniyor'); };
    ws.onmessage = e => {
      if(this.socket!==ws)return;
      let data:Telemetry;
      try { if(typeof e.data!=='string')throw new Error('JSON text mesajı gerekli.'); data = parseTelemetry(JSON.parse(e.data)); if (data.seq <= seq) throw new Error('Tekrarlanan veya sırası bozuk paket.'); }
      catch (e) { status(`Paket reddedildi: ${(e as Error).message}`); return; }
      seq=data.seq;onData(data);status('Bağlı');
    };
    ws.onerror = () => { if(this.socket===ws)status('Bağlantı hatası'); };
    ws.onclose = () => { if(this.socket===ws){this.socket=undefined;status('Bağlantı kapandı');} };
  }
  disconnect() { const ws=this.socket;this.socket=undefined;if(ws){ws.onopen=ws.onmessage=ws.onerror=ws.onclose=null;ws.close();} }
}
export class DemoRobot implements RobotTransport {
  private timer?: ReturnType<typeof setInterval>; private seq = 0;
  charging = false;
  connect(onData: (d: Telemetry) => void, status: (s: string) => void) {
    this.disconnect(); const tick = () => onData({ v:1, seq:this.seq++, batteryPct:78, tiltDeg:Math.sin(this.seq)*.7, charging:this.charging, receivedAt:performance.now() });
    tick(); this.timer = setInterval(tick,1000); status('Demo bağlı');
  }
  disconnect() { clearInterval(this.timer); }
}
