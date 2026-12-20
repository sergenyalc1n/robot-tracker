export type Point = { x: number; y: number };
export type Task = 'balance' | 'direction' | 'charge' | 'integrated';
export type Direction = 'forward' | 'backward' | 'left' | 'right';
export interface Telemetry { v: 1; seq: number; batteryPct: number; tiltDeg: number; charging: boolean; receivedAt: number }
export interface Observation { at: number; position: Point; heading: number; boxPresent: boolean; speed: number; turnRate: number }
export interface Rules { balanceSeconds: number; tiltLimitDeg: number; dockTiltLimitDeg: number; stationaryMps: number; turningRadps: number; minDistanceM: number; maxDistanceM: number; chargeSeconds: number; connectionGapSeconds: number; trackingGapSeconds: number; minTelemetryHz: number; dwellSeconds: number; boxRadiusM: number; targetRadiusM: number; dockRadiusM: number; maxTestSeconds: number; minTurnDeg: number }
export interface Calibration { corners: Point[]; widthM: number; heightM: number; target: Point; dock: Point }
export type TrackingSource = 'camera' | 'external';
/** Harici görüntü işleme sunucusunun zemin düzlemi (metre). Hedef ve dock aynı koordinat sistemindedir. */
export interface ExternalField { widthM: number; heightM: number; target: Point; dock: Point }
export interface Settings { endpoint: string; rules: Rules; calibration: Calibration | null; expectedDirection: Direction; trackingSource: TrackingSource; visionEndpoint: string; externalField: ExternalField | null }
export interface Sample { elapsed: number; observation: Observation | null; telemetry: Telemetry | null }
export interface Check { label: string; ok: boolean; detail: string }
export interface Result { verdict: 'passed' | 'failed' | 'inconclusive'; checks: Check[]; duration: number; distance: number; phase: string }
export interface Report { id: string; startedAt: string; endedAt: string; task: Task; demo: boolean; settings: Settings; result: Result; samples: Sample[]; issues: string[]; videoHash: string | null; videoType: string | null; previousHash: string | null; hash: string }
export interface RobotTransport { connect(onData: (data: Telemetry) => void, onStatus: (status: string) => void): void; disconnect(): void }
