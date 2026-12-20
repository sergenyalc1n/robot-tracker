# Robot → telefon telemetri sözleşmesi (v1)

Telefon iki ayrı WebSocket bağlantısı açabilir: (1) robot telemetrisi, 1 Hz, zorunlu; (2) harici görüntü işleme sunucusu, 5–10 Hz, isteğe bağlı (aşağıda). İkisi birbirinden bağımsızdır.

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

## Görüntü işleme sunucusu → telefon sözleşmesi (v1)

Bu bölüm görüntü işleme ekibine verilecek sözleşmedir. Kurulum ekranında **Takip kaynağı → Harici görüntü işleme sunucusu** seçildiğinde robot konumu telefon kamerası yerine bu sunucudan alınır. Robot telemetrisi (pil, eğim, şarj) yukarıdaki 1 Hz bağlantıdan gelmeye devam eder.

### Bağlantı

- Sunucu WebSocket **sunucusudur**, telefon istemcidir. Telefon, sunucu ve robot aynı yerel Wi‑Fi ağındadır; Internet gerekmez.
- Adres kurulum ekranındaki ayrı alana girilir, örn. `ws://192.168.1.20:8766`. Sunucu `0.0.0.0` üzerinde dinlemeli; `localhost`/`127.0.0.1` telefondan erişilemez.
- Her bağlantı için `seq` 0'dan başlayabilir. Telefon kontrol komutu veya veri göndermez; yalnız dinler.
- Her mesaj tek bir JSON **text** frame'idir (binary frame reddedilir).

### Mesaj hızı ve gecikme

- **5–10 Hz** gönderin (100–200 ms aralık). Robot görünmese bile mesaj göndermeye devam edin.
- Telefon alım zamanını kendi monoton saatiyle damgalar; sunucu saatine güvenilmez. Kare yakalama → gönderme gecikmesini 150 ms altında tutun.
- Son geçerli konumdan sonra **0,7 s** (`trackingGapSeconds`) yeni geçerli konum gelmezse takip kaybolmuş sayılır ve test kanıtı yetersiz olur.

### Robot görünürken

```json
{"v":1,"seq":120,"robotVisible":true,"x":1.24,"y":0.56,"headingDeg":87,"boxVisible":true,"boxX":1.20,"boxY":0.60}
```

### Robot görünmüyorken

```json
{"v":1,"seq":121,"robotVisible":false}
```

Diğer alanlar gönderilmeyebilir veya `null` olabilir; telefon hepsini yok sayar ve takibi hemen "kayıp" olarak işaretler. Son konumu tekrar göndermeyin, tahmin/ekstrapolasyon yapmayın; robot görünmüyorsa açıkça `robotVisible:false` gönderin.

| Alan | Tip | Anlam |
|---|---|---|
| `v` | sayı | Sözleşme sürümü; şu an `1` |
| `seq` | tam sayı ≥ 0 | Bağlantı boyunca her mesajda artar. Tekrarlanan veya küçülen `seq` reddedilir |
| `robotVisible` | boolean | **Zorunlu.** Robot bu karede güvenilir biçimde bulundu mu |
| `x`, `y` | sayı (m) | Robot gövde merkezinin zemin düzlemindeki konumu. `robotVisible:true` iken zorunlu |
| `headingDeg` | sayı (°) | Robotun **ön** yönü. `robotVisible:true` iken zorunlu. Herhangi bir sonlu değer olabilir; telefon −180…180 aralığına indirger |
| `boxVisible` | boolean | Taşınan kutu bu karede görüldü mü. `robotVisible:true` iken zorunlu |
| `boxX`, `boxY` | sayı (m) | Kutu merkezinin zemin konumu. `boxVisible:true` iken zorunlu, aksi halde `null` veya yok |

NaN, Infinity, string sayı (`"1.2"`), eksik zorunlu alan veya `v≠1` olan mesaj bütünüyle reddedilir ve kurulum ekranında nedeni gösterilir.

### Koordinat sistemi

- Birim metredir. Düzlem, sunucunun kalibre ettiği **dikdörtgen zemin alanıdır** (homografi vb. sunucu tarafında yapılır).
- Orijin `(0,0)` alanın kameradan bakınca **sol üst** köşesidir. `+x` sağ üst köşeye doğru (alan genişliği, `0…W`), `+y` sol alt köşeye doğru (alan derinliği, `0…H`). Bu, telefonun kendi kamera kalibrasyonuyla aynı sistemdir.
- `headingDeg = atan2(Δy, Δx)` (derece): `0°` = `+x` yönü, `90°` = `+y` yönü. Üstten bakışta `+y` aşağıda olduğundan pozitif açı saat yönündedir. Yön, robotun arka işaretinden ön işaretine doğru vektördür; ileri sürüşte robot bu yönde ilerler.
- Alan dışındaki konumlar (`x<0`, `x>W`, `y<0`, `y>H`) takip kaybı sayılır.
- Telefon kurulumunda alan ölçüleri `W`, `H` ile teslim hedefi ve şarj istasyonu (dock) merkezleri **bu koordinat sisteminde** elle girilir. Görüntü işleme ekibi bu dört değeri telefon operatörüne vermelidir.

### Telefonun yaptıkları (sunucu yapmamalı)

- Hız ve dönüş hızı telefonda son ~0,5 s'lik pencereden hesaplanır; sunucu hız göndermez.
- "Kutu robotun üstünde" kararı telefonda verilir: `boxVisible` ve kutu–robot merkez uzaklığı ≤ `boxRadiusM` (varsayılan 0,18 m).
- Durma kararı için eşik 3,5 cm/s'dir. Robot dururken konum titreşimi birkaç milimetre olmalıdır; gerekirse sunucuda hafif filtre (ör. üstel ortalama) uygulayın, ama 200 ms'den fazla gecikme eklemeyin.

### Deneme

`npm run vision-simulator` sözleşmeye uygun 10 Hz örnek akış üretir (`ws://localhost:8766`; telefondan denemek için `node scripts/vision-simulator.mjs --host 0.0.0.0`). Simülatör 30 s'lik döngüde bekleme → hedefe 1 m ilerleme → 90° dönüş → dock'a gitme → 1 s görünmezlik senaryosunu oynatır. Gerçek sunucu bu akışın yerine geçer; telefon tarafında değişiklik gerekmez. Alıcı kodu: `src/transport/vision.ts`.
