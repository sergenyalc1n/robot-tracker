# Robotracker

ÇDTP Modül D için TypeScript + Capacitor tabanlı Android mobil uygulaması. Aynı arayüz masaüstü tarayıcıda geliştirilip denenir. Hesap veya bulut servisi gerekmez. Görüntü işleme, test kuralları, telemetri formatı ve rapor formatı görüntü işleme ekibinin [cdtp-robot-visual-evaluator](https://github.com/ceydatolunay-wq/cdtp-robot-visual-evaluator) uygulamasından birebir alınmıştır (`src/evaluator/`). Bu uygulama aynı mantığı Android APK içinde, kendi arayüzü, cihazda kayıt geçmişi ve doğrudan `ws://` robot bağlantısıyla sunar.

## Çalıştırma

Node.js 22 LTS ve npm:

```powershell
cd robot_tracker
npm ci
npm run dev
```

`http://localhost:5173` açılır. Uygulamada sentetik veri modu yoktur; test yalnız gerçek robot telemetrisi ve gerçek kamera/görüntü sunucusu verisiyle başlar. Masaüstünde denemek için aşağıdaki simülatörleri kullan (yalnız geliştirme içindir, APK'ya girmez).

```powershell
npm test
npm run build
npm run simulator
```

`npm run simulator` ayrı terminalde 1 Hz robot telemetrisi simülatörü başlatır; kamera verisini simüle etmez.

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

1. Robotun üstüne **10 cm genişliğinde mavi** kağıt, ilaç kutusuna **kırmızı**, şarj istasyonuna **yeşil** mat işaret koy. Aynı renkli arka plan nesnelerinden kaçın.
2. Telefonu sabitle; robotun tüm hareket alanı görünsün. Uygulama açılınca kamera kendiliğinden başlar (açılmazsa **Kurulum → Telefon kamerasını aç**).
3. **Kurulum → WebSocket adresi** (varsayılan `ws://192.168.4.1:81`) **→ Robota bağlan**.
4. Görevi seç. Mavi işaret görünürken **Testi başlat**. Ölçek o anda mavi işaretin genişliğinden alınır (1 cm = genişlik px / 10).
5. Denge testi 30 sn sonra, kutu düşerse her test hemen kendiliğinden biter. Diğerlerinde **Bitir ve kaydet**.
6. Sonuç kartından veya Test kayıtlarından SHA-256 imzalı `.txt` raporu ve videoyu (işaret kutuları çizilmiş görüntü, 15 fps) dışa aktar.

## Test kuralları (cdtp-robot-visual-evaluator ile aynı)

| Test | GEÇTİ koşulu |
|---|---|
| Statik denge | 30 sn'de kendiliğinden biter; ≥28 sn, en büyük kayma <25 cm, kutu düşmemiş |
| Yönlendirme | Bitişte başlangıç noktasına uzaklık 80–120 cm, kutu düşmemiş |
| Şarj etme | Robot yeşil istasyona <25 cm yaklaşmış; telemetri bağlıysa test sırasında `chg=1` gelmiş; kutu düşmemiş |
| Bütünleşik görev | En büyük uzaklık ≥80 cm, istasyona ulaşmış, telemetri bağlıysa `chg=1`, kutu düşmemiş |
| Kutu düşmesi | Kutu robota göre başlangıca kıyasla >6 cm aşağı veya >12 cm yana kayarsa test anında `KALDI (İlaç Kutusu Düştü)` |

Görüntü işleme: kare 320 px genişliğe küçültülür, her piksel HSV'ye çevrilir (v<0,25 veya s<0,40 elenir). Mavi h 205–250, kırmızı h ≤10 veya ≥345, yeşil h 85–145. 10×10 px ızgarada eşik (mavi/yeşil 18, kırmızı 15 piksel) üstündeki hücrelerin sınır kutusu alınır, en az 2 hücre gerekir; kutular 0,35 katsayıyla yumuşatılır. Hareket yönü 300 ms'de bir yatay 6 px değişime göre "Sağa / İleri", "Sola / Geri" veya "Sabit" olarak gösterilir.

## Mimari

| Dosya | Sorumluluk |
|---|---|
| `src/evaluator/vision.ts` | HSV renk takibi, ızgara, yumuşatma (değerlendiriciden) |
| `src/evaluator/referee.ts` | Test kuralları, kutu düşmesi, .txt rapor gövdesi (değerlendiriciden) |
| `src/transport/robot.ts` | `{seq,tilt,chg,bat,cmd}` telemetri WebSocket istemcisi |
| `src/vision/camera.ts` | Kamera yaşam döngüsü ve video kaydı |
| `src/storage/reports.ts` | IndexedDB eklemeli kayıt, SHA-256 zinciri, video, dışa aktarım |
| `src/domain/command.ts`, `src/ui/drive-display.ts` | `cmd` alanının çözülmesi ve Sürüş ekranındaki eldiven işaretleri |
| `src/main.ts` | Ekranlar ve bileşenlerin bağlanması |

Değerlendiricide olmayan, bu uygulamaya özgü kısımlar yalnızca arayüz, cihazda kayıt geçmişi (her rapor ve videonun SHA-256 özeti, önceki kaydın özetiyle zincir) ve Android paylaşım ekranıyla dışa aktarımdır. Ölçüm ve karar mantığına dokunmazlar.

Kaynak: `src/evaluator/` dosyaları ceydatolunay-wq/cdtp-robot-visual-evaluator `vision.js` dosyasının TypeScript'e çevrilmiş halidir. O depoda lisans dosyası yoktur; kod ekip içi kullanım için yazarının bilgisiyle alınmalıdır.

## Testler

`npm test`: eldiven komutu çözümü, HSV renk sınıfları, ızgara/yumuşatma, renk takibi, dört testin geçme/kalma kuralları, kutu düşmesi, hareket yönü, rapor formatı, telemetri formatı, kamera kaydı ve IndexedDB hata yolları.

`npm run smoke` (önce `npm run dev`): sentetik kamera görüntüsü + gerçek WebSocket ile tarayıcıda yönlendirme, kutu düşmesi ve şarj testlerini uçtan uca çalıştırır.

Geliştirme sunucusunda `/qa/camera.html`, fiziksel kamera izni istemeden sentetik görüntüyü gerçek MediaRecorder ile kaydetme/oynatma kontrolü sunar. `node qa/telemetry-server.mjs` ise `ws://127.0.0.1:8766` adresinde geçici bağlantı/kopma kontrolü sağlar; 60 saniye sonra kapanır. Bu dosyalar üretim arayüzünün parçası değildir. Güncel sonuçlar ve doğrulanamayanlar: [VALIDATION.md](docs/VALIDATION.md).

Kaynak API belgeleri: [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder), [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [Vite](https://vite.dev/guide/).
