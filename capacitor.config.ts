import type { CapacitorConfig } from '@capacitor/cli';
// androidScheme 'http': uygulama http://localhost'tan açılır (yine güvenli bağlam sayılır; kamera ve crypto çalışır).
// Böylece robot kartına şifresiz ws:// bağlantısı mixed-content olarak engellenmez.
const config: CapacitorConfig = {
  appId: 'edu.ytu.robottracker',
  appName: 'Robotracker',
  webDir: 'dist',
  server: { androidScheme: 'http' },
  android: { allowMixedContent: true }
};
export default config;
