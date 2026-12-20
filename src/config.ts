import type { Settings } from './domain/types';
export const defaults: Settings = { endpoint: 'ws://192.168.4.1:81' };
export function validateSettings(s: Settings): void {
  if (!s || typeof s !== 'object' || typeof s.endpoint !== 'string') throw new Error('Ayar nesnesi geçersiz.');
  const url = new URL(s.endpoint);
  if (!['ws:', 'wss:'].includes(url.protocol)) throw new Error('Bağlantı adresi ws:// veya wss:// ile başlamalı.');
}
export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem('robot-tracker.settings') || 'null');
    const s = { endpoint: stored?.endpoint };
    validateSettings(s); return s;
  } catch { return structuredClone(defaults); }
}
