# Robotracker doğrulama kaydı — 11 Ekim 2026

> **20 Aralık 2026, ikinci not:** Görüntü işleme, test kuralları, telemetri ve rapor formatı cdtp-robot-visual-evaluator ile birebir aynı olacak şekilde değiştirildi. Aşağıdaki kalibrasyon/renk işareti/şartname kararlarına dair kayıtlar eski sürüme aittir. Güncel otomatik testler: `npm test` ve `npm run smoke`.
>
> **20 Aralık 2026 notu:** Uygulama içi Demo modu kaldırıldı; aşağıdaki demo kontrolleri tarihsel kayıttır. Kutu düşmesi artık KANIT YETERSİZ değil KALDI sonucu üretir.

## Son genel kontrol

- `npm test`: **37/37 test geçti**. Görev kararları, ayarlar, kamera yaşam döngüsü, WebSocket, perspektif/renk takibi, IndexedDB hata yolları ve rapor hash doğrulaması kapsanıyor.
- `npm run build`: TypeScript ve Vite üretim derlemesi geçti.
- `npm run android:sync`: son düzeltmelerin derlemesi ve Android projesine eşitlemesi geçti.
- `npm audit --json`: bu kontrol anında **0 bilinen güvenlik açığı** bildirdi. Bu, tüm güvenlik risklerinin yokluğu anlamına gelmez.
- Tarayıcıda dört demo profili çalıştırıldı: geri yönlendirme (1,000 m), şarj (dock sonrası 2,00 s), bütünleşik görev (24,1 s) ve statik denge (30,0 s). Dördü de DEMO / GEÇTİ verdi ve kayıt geçmişine eklendi.
- Rapor bütünlüğü doğrulandı; yeniden yükleme sonrası 6 kayıt korundu (önceden var olan 2, bu kontrolde üretilen 4 demo kaydı).
- Telemetrisiz test başlangıcı engellendi. Test sırasında ayar ve kamera düğmeleri kilitlendi. Görev değişiminde sayaç/mesafe sıfırlanıyor. 45 saniyelik geçerli ayar ekranda doğru gösterildi, sonra önceki ayarlar geri yüklendi. Şartnameyi gevşeten bekleme ayarı reddedildi.
- `qa/camera.html`: sentetik `canvas.captureStream(10)` ile gerçek MediaRecorder çalıştırıldı. Yaklaşık 3 saniyelik, 61.464 bayt VP8/WebM kayıt üretildi; SHA-256 hesaplandı, 640×360 video çözüldü ve oynatıldı. Bu kontrol fiziksel kameraya erişmez ve kayıt geçmişine yazmaz.
- `qa/telemetry-server.mjs`: gerçek yerel WebSocket yoluyla 64% pil ve 2,5° eğim görüntülendi. Bağlantı kapandıktan sonra 2,1 s veri yaşıyla pil/eğim `—` oldu. Sunucu sentetiktir; fiziksel robot değildir. Bozuk/sırasız paket ve eski bağlantı olaylarının reddi ayrıca otomatik testlerle doğrulandı.
- Canlı izleme, Kurulum ve Test kayıtları ekranlarında 320, 390, 768 ve 1280 px genişlikler kontrol edildi; yatay taşma yok. Tarayıcı hata/uyarı kayıtları boştu.

## Düzeltilen hatalar

- Dock öncesi başlayan şarjın yanlışlıkla kabul edilmesi; dockta dönmenin yerleşme sayılması.
- Yanal salınımla biriken yolun ileri/geri net ilerleme yerine kullanılması; bütünleşik görevde hedef sonrasındaki dönüşün taşıma aşamasına sayılması.
- Bilinen görev ihlalleri ile eksik kanıtın aynı sonuç sınıfında olması.
- Ayarlardan minimum mesafe/bekleme koşullarının gevşetilebilmesi ve bozuk kalibrasyonun yüklenmesi.
- Eski WebSocket olaylarının yeni bağlantıyı etkilemesi; kamera izin/kayıt yarışları ve erken kayıt kesintisi.
- IndexedDB işlem iptalinin doğru hata olarak iletilmemesi; dışa aktarımın bazı async hatalarının yakalanmaması.
- Görev başlığındaki sabit süreler, dönüş profilinde yanlış mesafe açıklaması, görev değişince eski sayaç ve geri demo robotunun alan dışına çıkması.
- Kamera açılışı başarısızken demo durumunun erken değiştirilmesi; kaydı yeniden dene düğmesinde eşzamanlı kaydetme.
- 320 px genişlikte robot görselinin şeffaf kenarından doğan yatay taşma.

## Doğrulanamayanlar

- JSON dışa aktarım düğmesine basıldığında uygulama içi tarayıcı bir indirme olayı döndürmedi; çalışma zamanı hatası görülmedi fakat dosyanın teslim edildiği doğrulanamadı. Normal tarayıcı indirmesi ve Android paylaşımı ayrıca denenmeli.
- `npm run android:sync` native proje eşitlemesini yapar; APK veya fiziksel Android çalışma testi değildir. Bu ortamda SDK 35 yok (37 kurulu), sistem JDK 23 / Android Studio JBR 25; belgelenen JDK 21 + SDK 35 ile cihaz derlemesi gerekir. APK üretilmedi.
- Fiziksel telefonda kamera izinleri/kodek/paylaşım, gerçek IMU/CHG telemetrisi, gerçek 1 m mesafe ve kronometreye göre zaman hatası, ışık/örtülme altında kutu düşmesi tespiti ölçülmedi.

Önceki kontrolde `scripts/smoke-camera.cjs` sentetik görüntü + kalibrasyon + 30 s video + IndexedDB video/hash akışını doğrulamıştı. Bu script son kontrolde tekrar çalıştırılmadı; güncel kamera kanıtı yukarıdaki 3 saniyelik tarayıcı kontrolü ve regresyon testleridir.

Yerel uygulama sonucu düzenlemeyi sunmaz. Hash+video doğrulaması yapılır; bağımsız sunucu/anahtar imzası yoktur, mutlak değiştirilemezlik iddia edilmez.
