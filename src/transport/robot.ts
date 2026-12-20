import type { RobotTransport, Telemetry } from '../domain/types';
// Alım davranışı cdtp-robot-visual-evaluator ile aynıdır: her JSON mesajı son telemetri olur;
// alanlar olduğu gibi kullanılır, JSON olmayan mesaj "Hatalı JSON" olarak gösterilir.
export function parseTelemetry(text: string, receivedAt = performance.now()): Telemetry {
  const veri = JSON.parse(text);
  // Değerlendiricide null mesajda alan okuması hata verir ("Hatalı JSON"); sayı/metin gibi diğer değerler kabul edilir, alanları boş kalır.
  if (veri === null) throw new Error('JSON nesnesi gerekli.');
  return { seq: veri.seq, tilt: veri.tilt, chg: veri.chg, bat: veri.bat, cmd: veri.cmd, receivedAt };
}
export function telemetryText(veri: Telemetry) {
  const sarjYazi = veri.chg === 1 ? 'ŞARJ OLUYOR' : 'Hayır';
  return `Eğim: ${veri.tilt}° | Şarj: ${sarjYazi} | Pil: %${veri.bat} | Komut: ${veri.cmd} (#${veri.seq})`;
}
export class WebSocketRobot implements RobotTransport {
  private socket?: WebSocket;
  connected = false;
  constructor(private endpoint: string) {}
  connect(onData: (d: Telemetry) => void, status: (s: string, connected: boolean) => void) {
    this.disconnect();
    let ws: WebSocket;
    status(`Bağlanılıyor: ${this.endpoint}`, false);
    try { ws = this.socket = new WebSocket(this.endpoint); }
    catch (err) { status(`WebSocket engellendi: ${(err as Error).message}`, false); return; }
    ws.onopen = () => { if (this.socket !== ws) return; this.connected = true; status('Bağlandı (Veri bekleniyor...)', true); };
    ws.onmessage = e => {
      if (this.socket !== ws) return;
      try { const veri = parseTelemetry(String(e.data)); onData(veri); status(telemetryText(veri), this.connected); }
      catch { status(`Hatalı JSON: ${e.data}`, this.connected); }
    };
    ws.onerror = () => { if (this.socket !== ws) return; this.connected = false; status('Bağlantı hatası (yanlış IP/Port)', false); };
    ws.onclose = () => { if (this.socket !== ws) return; this.connected = false; this.socket = undefined; status('Bağlantı kapandı', false); };
  }
  disconnect() { const ws = this.socket; this.socket = undefined; this.connected = false; if (ws) { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; ws.close(); } }
}
