export type Task = 'balance' | 'direction' | 'charge' | 'integrated';
/** Robot → telefon telemetrisi, 1 Hz: {"seq":1,"tilt":12.5,"chg":1,"bat":85,"cmd":"FWD"} (cdtp-robot-visual-evaluator formatı). */
export interface Telemetry { seq: unknown; tilt: unknown; chg: unknown; bat: unknown; cmd: unknown; receivedAt: number }
export interface Settings { endpoint: string }
export interface Report {
  id: string; startedAt: string; endedAt: string; task: Task;
  passed: boolean; message: string; durationS: number; distanceCm: number; maxDistanceCm: number;
  /** Değerlendirici formatındaki .txt rapor gövdesi ve onun SHA-256 imzası. */
  reportText: string; signature: string;
  videoHash: string | null; videoType: string | null; previousHash: string | null; hash: string;
}
export interface RobotTransport { connect(onData: (data: Telemetry) => void, onStatus: (status: string, connected: boolean) => void): void; disconnect(): void }
