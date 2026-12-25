/** Eldivenin ürettiği beş komut. Numaralar yönetim planı 3.1.3'teki ESP-NOW komut kimlikleridir. */
export type DriveCommand = 'stop' | 'forward' | 'backward' | 'right' | 'left';
const codes: Record<string, DriveCommand> = {
  '0': 'stop', '1': 'forward', '2': 'backward', '3': 'right', '4': 'left',
  STOP: 'stop', FWD: 'forward', BWD: 'backward', RIGHT: 'right', LEFT: 'left'
};
/** Telemetrideki `cmd` alanını çözer; hem kısa adı ("FWD") hem kimliği (1 veya "1") kabul eder. Tanınmayan değer null döner. */
export function parseCommand(cmd: unknown): DriveCommand | null {
  if (typeof cmd !== 'string' && typeof cmd !== 'number') return null;
  const key = String(cmd).trim().toUpperCase();
  return Object.hasOwn(codes, key) ? codes[key] : null;
}
