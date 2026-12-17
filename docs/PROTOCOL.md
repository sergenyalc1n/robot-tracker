# Robot → telefon telemetri sözleşmesi (v1)

Telefon WebSocket istemcisidir. Robot veya ekibin yerel ağ köprüsü sunucudur. Her **1000 ms** bir JSON text mesajı gönderin:

```json
{"v":1,"seq":42,"batteryPct":78,"tiltDeg":1.4,"charging":false}
```

| Alan | Anlam |
|---|---|
| `v` | Protokol sürümü; şu an 1 |
| `seq` | Bağlantı boyunca artan sıfır veya pozitif tam sayı; tekrar/sırası bozuk mesaj reddedilir |
| `batteryPct` | 0–100 arası sayısal pil seviyesi |
| `tiltDeg` | Dikey referansa göre robot gövde eğimi, derece; telefon sensöründen alınmaz |
| `charging` | Gerçek CHG/STAT veya eşdeğer donanım çıkışı; yalnız dock'a yakınlıktan türetilmemeli |

Alım zamanını telefonun monoton saati atar; MCU saat eşitlemesi gerekmez. 2 saniyeyi aşan veri yaşı veya paket aralığı test kanıtını geçersiz yapar. Yanlış tip, NaN, aralık dışı değer ve eski sıra numarası kullanılmaz. Gönderici 1 Hz üretmelidir; mevcut alıcı oran kontrolü örnekleme/scheduling için 0,9 Hz alt eşiği kullanır. Bu tolerans şartname değeri değil uygulama varsayımıdır.

Telefon kontrol komutu göndermez. Eldiven → robot kontrol bağlantısı bu modülden bağımsızdır. BLE/MQTT tercih edilirse `RobotTransport` arayüzünü uygulayan bir adaptör veya WebSocket köprüsü yazılır; değerlendirme motoru değişmez. Arayüz `src/domain/types.ts`, mevcut adaptör `src/transport/robot.ts` içindedir. Yeni bağlantı açıkça kullanıcı tarafından başlatılır; test sırasında sessiz yeniden bağlanıp kesinti gizlenmez.

## Ağ

- Masaüstü geliştirmede `npm run simulator` ve `ws://localhost:8765` kullanılır. Simülatör yalnız localhost'ta dinler; gerçek donanım değildir.
- Android paketi arayüzü `http://localhost` şemasıyla açar ve cleartext trafiğe izin verir. Bu yüzden robot kartına doğrudan `ws://<robot-ip>:<port>` ile bağlanılabilir (örn. ESP32 erişim noktası için `ws://192.168.4.1:81`). Telefon üzerindeki localhost bilgisayar değildir; telefon ile robot aynı Wi‑Fi ağında olmalıdır. Uygulamayı tarayıcıdan HTTPS ile açarsan `ws://` engellenir; o durumda `wss://` gerekir.
- Takım robotunun yalnız ws sunması halinde yerel ağda TLS sonlandıran bir köprü gerekir. Uygulama Internet/bulut gerektirmez; güvenilen yerel TLS kurulumu yeterlidir.
- CHG/STAT, IMU ekseni, pil ölçekleme ve haberleşme yöntemi donanım ekibiyle doğrulanmalıdır. Örnek JSON alanları bu ekipler arasındaki küçük entegrasyon sözleşmesidir.
