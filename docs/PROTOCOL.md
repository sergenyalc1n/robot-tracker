# Robot → telefon telemetri sözleşmesi

Format, görüntü işleme ekibinin [cdtp-robot-visual-evaluator](https://github.com/ceydatolunay-wq/cdtp-robot-visual-evaluator) uygulamasıyla aynıdır.

Telefon WebSocket istemcisidir, robot (ESP32 erişim noktası vb.) sunucudur. Varsayılan adres `ws://192.168.4.1:81`. Robot her **1000 ms** bir JSON text mesajı gönderir:

```json
{"seq":1,"tilt":12.5,"chg":1,"bat":85,"cmd":"FWD"}
```

| Alan | Anlam |
|---|---|
| `seq` | Mesaj sıra numarası (gösterim için) |
| `tilt` | Robot gövde eğimi, derece |
| `chg` | `1` = şarj oluyor, `0` = şarj olmuyor. Şarj testinde test sırasında en az bir kez `chg:1` gelmesi gerekir |
| `bat` | Pil yüzdesi |
| `cmd` | Robotun o an uyguladığı komut (ör. `FWD`), yalnız gösterilir |

Alım davranışı da değerlendiriciyle aynıdır: her geçerli JSON mesajı son telemetri olur, alanlar doğrulanmadan kullanılır. JSON olmayan mesaj "Hatalı JSON" olarak gösterilir ve yok sayılır. Test sırasında en büyük `|tilt|` rapora yazılır. Telefon robota komut göndermez.

Şarj ve bütünleşik görevde "telemetri bağlı" ise `chg=1` şarttır. WebSocket bağlı değilse bu iki test yalnız görüntüdeki istasyon yakınlığıyla değerlendirilir ve rapora `Telemetri Bagli : HAYIR (Cevrimdisi)` yazılır.

## Ağ

- Android paketi arayüzü `http://localhost` şemasıyla açar ve cleartext trafiğe izin verir; bu yüzden `ws://<robot-ip>:<port>` adresine doğrudan bağlanılabilir. Telefon ile robot aynı Wi‑Fi ağında olmalıdır. (Değerlendiricinin GitHub Pages sürümü HTTPS olduğu için tarayıcıda `ws://` engellenir; APK'da bu sorun yoktur.)
- Masaüstü geliştirmede `npm run simulator` → `ws://localhost:8765`. `node scripts/robot-simulator.mjs --charge-after 5` 5 sn sonra `chg:1` gönderir.

## Görüntü işaretleri

Robotun üstünde **10 cm genişliğinde mavi** kağıt, ilaç kutusunda **kırmızı**, şarj istasyonunda **yeşil** işaret. Ölçek test başladığında mavi işaretin görüntüdeki genişliğinden alınır. Ayrıntılı kurallar: README "Test kuralları".
