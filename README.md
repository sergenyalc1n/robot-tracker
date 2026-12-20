# Robotracker

ÇDTP Modül D için TypeScript + Capacitor tabanlı Android mobil uygulaması. Aynı arayüz masaüstü tarayıcıda geliştirilip denenir. Hesap veya bulut servisi gerekmez. İlk sürüm renkli işaretlerle görsel takip, kablosuz telemetri, dört görev profili, video kaydı ve otomatik rapor üretir.

## Çalıştırma

Node.js 22 LTS ve npm:

```powershell
cd robot_tracker
npm ci
npm run dev
```

`http://localhost:5173` → **Kurulum → Demo aç**. Yönlendirme testini başlat, robot durunca bitir. 30 saniyelik denge ve şarj/bütünleşik demo da çalışır. Demo gözlemleri sentetiktir, rapora DEMO olarak yazılır; gerçek robot doğrulaması değildir.

```powershell
npm test
npm run build
npm run simulator
```

`npm run vision-simulator` harici görüntü işleme sunucusunu taklit eden 10 Hz konum akışı başlatır (`ws://localhost:8766`).

Son komut ayrı terminalde 1 Hz WebSocket simülatörü başlatır. Dahili Demo modundan farklı olarak yalnız telemetri üretir; kamera verisini simüle etmez.

## Android

Hazır APK: GitHub'da **Releases → apk-latest** altındaki `robotracker-debug.apk` (her push'ta otomatik güncellenir). Telefona kopyala, aç, "bilinmeyen kaynaklardan yüklemeye izin ver" de. Her derleme farklı debug imzası taşıyabilir; güncellerken yüklenmezse eski sürümü kaldır.

`android/` altında native proje hazırdır. Android Studio, JDK 21 ve Android SDK 35 gerekir.

```powershell
npm run android:sync
npm run android:open
# Android Studio: Run veya Build APK
# Alternatif:
cd android
.\gradlew.bat assembleDebug
```

APK normalde `android/app/build/outputs/apk/debug/app-debug.apk` konumundadır. Kamera izni manifestte tanımlıdır ve ilk erişimde sorulur. Mikrofon kaydı istenmez. Native dışa aktarım Android paylaşım ekranını açar. Fiziksel telefonda kamera/WebView izinleri, video kayıt kodeki ve dosya paylaşımı ayrıca denenmelidir.

Tarayıcıdan telefonda kamera kullanmak için güvenilen HTTPS gerekir; bilgisayarın HTTP LAN adresi kamera izni için yeterli değildir. Android paketi yerel arayüzünü içerir. WebSocket güvenliği ve bağlantı ayrıntıları: [PROTOCOL.md](docs/PROTOCOL.md). iOS projesi bu teslimin kapsamında değildir.

## Gerçek test kurulumu

1. Robot önüne camgöbeği, arkasına sarı, kutu üstüne pembe/magenta mat renk işaretleri koy. Aynı renkli arka plan nesnelerinden kaçın. İşaretler 320 px işleme görüntüsünde en az 8 piksel alan kaplamalı.
2. Telefonu sabitle; robotun tüm hareket alanı görünür olsun. Uygulamayı test boyunca ön planda tut.
3. Robot verisini **Kurulum → WebSocket adresi → Robota bağlan** ile aç.
4. Kamerayı aç. Ölçüsü bilinen dikdörtgenin genişliğini/derinliğini metre olarak gir. Sırayla sol üst, sağ üst, sağ alt, sol alt, hedef ve dock merkezini görüntüde seç.
5. Kamera ölçeğini bilinen 1 m robot hareketiyle fiziksel olarak doğrula. İşaret yüksekliği/zemin düzlemi farkı perspektif hatası üretir; mümkünse kalibrasyonu işaret düzleminde yap. Telefon konumu, çözünürlük oranı veya yönü değişirse yeniden kalibre et.
6. Beklenen yönü seç; görev ve eşik ayarlarını testten önce kaydet. Kutunun görünür olduğunu ve telemetrinin güncel olduğunu doğrula.
7. Testi başlat. Denge, şarj ve bütünleşik görev tanımlı bitişte otomatik durur. Yönlendirmede robot durunca **Testi bitir**. Manuel erken bitirme başarı koşulunu atlatmaz.
8. Test kayıtlarından JSON ve videoyu dışa aktar. Tarayıcı/site verisinin veya uygulamanın silinmesi yerel kayıtları siler.

## Harici görüntü işleme sunucusu

Görüntü işleme ayrı bir bilgisayarda yapılıyorsa **Kurulum → Takip kaynağı → Harici görüntü işleme sunucusu** seç. Sunucu adresini (örn. `ws://192.168.1.20:8766`), sunucunun alan ölçülerini ve hedef/dock koordinatlarını metre olarak gir, **Görüntü sunucusuna bağlan**. Robot telemetrisi yine **Robota bağlan** ile ayrı bağlantıdan gelir. Bu modda telefon kamerası ve 6 nokta kalibrasyonu gerekmez; kamera açılırsa video kanıt olarak kaydedilir. Mesaj formatı: [PROTOCOL.md](docs/PROTOCOL.md#görüntü-işleme-sunucusu--telefon-sözleşmesi-v1).

## Mimari / değişiklik noktaları

| Dosya | Sorumluluk |
|---|---|
| `src/domain/types.ts` | Ortak veri tipleri ve `RobotTransport` arayüzü |
| `src/config.ts` | Varsayılan eşikler, ayar doğrulaması |
| `src/transport/robot.ts` | WebSocket adaptörü, paket doğrulama, demo veri kaynağı |
| `src/transport/vision.ts` | Harici görüntü işleme sunucusu adaptörü: paket doğrulama, `Observation` üretimi |
| `src/vision/geometry.ts` | Dört noktalı perspektif kalibrasyonu |
| `src/vision/tracker.ts` | Renk bileşenleri, konum, yön, hız, kutu yakınlığı |
| `src/vision/camera.ts` | Kamera yaşam döngüsü ve video kaydı |
| `src/domain/session.ts` | UI'dan bağımsız görev durum makinesi ve kararlar |
| `src/storage/reports.ts` | IndexedDB eklemeli kayıt, SHA-256, video, dışa aktarım |
| `src/main.ts` | Ekranlar ve bileşenlerin bağlanması |

BLE desteği için transport adaptörü; ArUco/AprilTag/başka takip yöntemi için `Observation` üreten tracker eklenir. Ekran/değerlendirme kodunun yeniden yazılması gerekmez. İlk sürümde görüntü eşikleri `classify()` içindedir. Görev eşikleri Kurulum ekranındaki JSON üzerinden hızlıca düzenlenir; test başladığında ayarlar rapora kopyalanıp kilitlenir.

## Kapsam ve kabul durumu

| İster | Uygulama |
|---|---|
| Şarj/eğim 1 Hz, >2 s kopma kontrolü | Canlı telemetri, paket doğrulama, veri tazeliği ve test boyunca kesinti denetimi |
| Kamera hareket/yön | Üç renk işareti, ön/arka yön referansı, hareket/dönüş/denge/toparlanma etiketleri |
| Mesafe | Kalibre edilmiş perspektif düzleminde metre ölçümü; 1 cm birikim eşiği |
| Denge | 30 s kesintisiz gözlem; önerilen eğim/hız eşikleri |
| Yönlendirme | İleri/geri 0,8–1,2 m, doğru yön ve sonunda duruş |
| Şarj | Görüntüde dock'a yerleşme, eğim sınırı ve güncel pil/CHG verisi; yeni şarj geçişi ≤5 s |
| Bütünleşik | Başlangıç 5 s, hedefe taşıma/dönüş, hedefte 5 s, dock ve şarj |
| Kayıt | Başlangıç zaman damgası, yaklaşık 10 Hz gözlem günlüğü, gerçek modda video, sonuç ve eşikler |
| Sonuç değiştirilememesi | UI'da düzenleme yok; IndexedDB `add` kullanır, hash zinciri ve video özeti tutulur |

Ölçüm kanıtı eksikse **KANIT YETERSİZ** üretilir; geçer sayılmaz (puanlamada 0). Gerçek testte video kaydı başarısızsa sonuç da geçer olamaz. Simülasyon videosu üretilmez, zaman damgalı sentetik kayıt saklanır.

### Danışman/ekiple doğrulanacak varsayımlar

- Mobil şartnamede yönlendirme 0,8–1,2 m; eldiven Ö2 testinde 0,5 m/90° yazıyor. İleri/geri varsayılanı mobil ölçüte göre ayarlandı. Ö2 dönüş seçeneği 90° ±15° ayrı profildir; ±15° şartname kararı değil ilk uygulama toleransıdır.
- Statik denge için 8° eğim, 0,035 m/s hız, dock için 45° eğim, 0,7 s takip kesintisi, 0,9 Hz alıcı toleransı, bütünleşik dönüş için 60° ve hedef/dock yarıçapları uygulama varsayımlarıdır. Kuralları gerçek robot/kamera ölçümüyle ayarla. Gönderici yine 1 Hz üretmelidir.
- Renkli kutu işaretinin robot merkezine yakınlığı kutu kanıtı olarak kullanılıyor. 2B görüntüde yan yana duran/düşmüş kutu bazı açılarda ayırt edilemeyebilir. Bu durumda daha iyi kamera açısı veya farklı tracker/ek yük sensörü gerekir. Fiziksel teması, eldivenden komutun gerçekten geldiğini ve otonom sürüşü yalnız bu telemetriyle kanıtlamıyoruz; bunlar diğer modüllerin/jürinin doğrulamasıdır.
- Dock konumu/eğim/pil bilgisi şarj bağlamını verir; asıl şarj sinyali gerçek devrenin `charging` alanıdır. Pil yüzdesinin 5 saniyede artmasını şart koşmak doğru olmadığı için böyle bir koşul yoktur.
- Monoton saat kullanılır; ±2 s zaman ve 0,8–1,2 m mesafe kabulü fiziksel kronometre/ölçüm ile karşılaştırılmalıdır. Yazılım testi bu fiziksel doğruluğu kanıtlamaz.
- Yerel hash kazara değişikliği saptar; cihazın tamamını kontrol eden biri JSON'u ve hash'i birlikte yeniden üretebilir. Mutlak kurcalama direnci için dışarı aktarılan hash'in danışman/sunucu gibi bağımsız noktada mühürlenmesi gerekir. Zincirdeki `previousHash` dış denetim için rapora eklenir; mevcut UI tek rapor+video özetini doğrular.

## Testler

`npm test`: görev motoru, erken bitiş, eski veri, kayıp kutu, yön, erken/geç şarj, eksik veriyle zaman aşımı, oran denetimi, bütünleşik aşamalar, perspektif, görüntü işaretleri ve rapor hash değişikliği.

`scripts/smoke-ui.cjs`: Playwright kuruluysa geliştirme sunucusu üzerinde mobil demo → sonuç → hash → yeniden yükleme sonrası kalıcılık ve yatay taşma kontrolü. `PLAYWRIGHT_MODULE` ortam değişkeniyle mevcut Playwright paket yolu verilebilir. Ekran çıktıları `output/` altına yazılır.

Geliştirme sunucusunda `/qa/camera.html`, fiziksel kamera izni istemeden sentetik görüntüyü gerçek MediaRecorder ile kaydetme/oynatma kontrolü sunar. `node qa/telemetry-server.mjs` ise `ws://127.0.0.1:8766` adresinde geçici bağlantı/kopma kontrolü sağlar; 60 saniye sonra kapanır. Bu dosyalar üretim arayüzünün parçası değildir. Güncel sonuçlar ve doğrulanamayanlar: [VALIDATION.md](docs/VALIDATION.md).

Kaynak API belgeleri: [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder), [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [Vite](https://vite.dev/guide/).
