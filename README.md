# SAHA — 3B futbol antrenmanı

Bilgisayar tarayıcısında çalışan, geliştirilmeye açık bir **futbol prototipi**. 0.11 sürümü ara pas koşularını, topu vücutla korumayı ve frikik hazırlığını yeniler; tek pas, geniş yayın kamerası, kaleci yatışı ve küçük antrenman maçı da korunur.

> Oyun FIFA/FC kalitesinde bir ürün değildir. Oyuncu modelleri, animasyonları, top fiziği ve takım/kaleci kararları basitleştirilmiş yaklaşımlardır. Gerçek oyuncu ve kulüp verileri, hakem, ofsayt, faul, kariyer ve tam maç kuralları yoktur.

## 0.11'de: ara pas, topu koruma ve frikik

- **W ara pas:** Seçilen arkadaşın önündeki boşluğa daha hızlı bir top gönderilir. Alıcı koşu yoluna gider; top uygun hızla önüne ulaşırsa koşusunu kısa süre sürdürür. Yana veya geriye oynanan toplarda kesişim noktasını geçmemeye çalışır. Rakip pası kesebilir; her pasın ulaşması garanti değildir.
- **C ile topu koru:** Top sizdeyken C'yi basılı tutun. Yakındaki rakibe sırtınızı dönüp topu vücudun diğer yanında tutmaya çalışırsınız; oklarla daha yavaş hareket edebilirsiniz. Koruma mutlak değildir: uzun baskıda rakip çevrenize dolaşabilir veya açık taraftan müdahale edebilir. C aynı zamanda gelen topu yakın kontrol etmek ve C+D ile özel şut için kullanılır.
- **Müdahale:** Yakınlık tek başına arkadan top çalmaz. Oyuncunun gövdesi, topun tarafı ve müdahale anındaki mesafe hesaba katılır. Rakipteyken **S**, yakın bir rakibe yaklaşık 0,18 saniyelik zamanlı müdahale başlatır; açı veya mesafe uygun değilse kaçırabilir. Bu, faul ve tam beden fiziği sistemi değildir.
- **Frikik hazırlığı:** Şutör önce toptan geri çekilir. D'yi bırakınca (veya tam güçte otomatik bırakılınca) topa yaklaşır, ayağını yerleştirip vurur ve vuruş hareketini tamamlar. Top temasa kadar sabittir. D erken bırakılırsa geri çekilme bitince koşu başlar; hazırlık/koşu sırasında **S** ile iptal edilebilir. Animasyonlar prosedürel ve yaklaşıktır.

## 0.10'da eklenen: tek pas

- **Daha hızlı temas:** Top kontrolünüzdeyken verilen normal S/W paslarında tuş bırakıldıktan yaklaşık 0,18 saniye sonra topa vurulur. Tek pasta ise vuruş, gelen topun temasına göre yapılır. Ulaşma süresi mesafeye ve rakip müdahalesine göre değişir; kısa paslar için uzun süre basılı tutmak gerekmez.
- **Anında kontrol:** Top gerçekten bir takım arkadaşının ayağına geldiğinde kontrol o oyuncuya geçer; ayrıca 1,4 saniyelik yapay zekâ beklemesi yoktur. Rakip pası kesebilir; pasın ulaşması garanti değildir.
- **Yöne göre seçim:** S/W ve havadan karşılıklarında yön tuşunun gösterdiği taraftaki oyuncular seçilir; ileriye basarken arkadaki oyuncu seçilmez. Uygun oyuncu yoksa pas atılmaz ve uyarı gösterilir. Geri okla bilinçli geri pas mümkündür. Orta yine ceza sahasındaki oyuncuya yönelir.
- **Gerçek tek dokunuş:** İlk S/W pasını verdikten sonra, top daha yoldayken sonraki yönü seçip S veya W'ye tekrar basın. Top seçilen oyuncunun erişebileceği mesafeye geldiğinde oyuncu topu önce durdurmadan oradan yeni pası vurur. Çizgi o an sonraki pasın hedefini gösterir. İkinci komut ilk vuruş gerçekleşmeden de verilebilir.
- **Kontrol ve iptal:** Temasta kontrol gecikmeden pası vuran oyuncuya geçer. İkinci tuşu temasa kadar basılı tutsanız da tek pas temasta **bir kez** yapılır; tuşu bırakmak ayrıca vuruş üretmez. Basılı süre hızı biraz etkiler. Uygun yönde alıcı yoksa oyuncu topu kontrol etmeye çalışır ve uyarı verir; rakip araya girer, kaleci/baraj topa dokunur veya menü açılırsa komut iptal olur. Pasın ulaşması garanti değildir.
- **Takım davranışı:** Maçta yapay zekâ kontrolündeki oyuncular uygun, açık bir seçenek gördüklerinde kendi aralarında da tek pas deneyebilir. Kullanıcının pasında komut verilmemişse takım arkadaşı topu kontrol eder; oyun kendi kendine kullanıcının yerine pas vermez. Yapay zekâ basittir ve her pozisyonda tek pas yapmaz.
- **Top yuvarlanması:** Yerden paslarda yaklaşık sabit çim yavaşlaması kullanılır; uzun mesafeli hedeflere giden topların sürtünmeden erken durması azaltılmıştır.

## Korunan 0.8 özellikleri

- **Yandan kamera** daha yüksek ve geniştir; masaüstü yatay ekranda yaklaşık yarı saha görünür. Çok uzaktaki topun modeli okunabilirlik için az miktarda büyüyebilir; fizik çapı değişmez.
- **Frikikte kamera otomatik olarak vuran oyuncunun arkasına** geçer ve baraj ile kaleyi gösterir. Şuttan sonra kısa süre topu takip eder; ardından Esc menüsünde seçili kameraya döner. Bu geçici görünüm seçili ayarı değiştirmez.
- **Kaleci** şuta doğru hamle yapar, yana uzanır, yere iner, bir süre yerde kalır ve kalkar. Temas yalnızca oyuncunun yaklaşık gövde/el çarpışma alanında olur; hızlı toplarda adım arası çarpışma kontrol edilir ve top enerji kaybederek sektirilir. Kaleci hâlâ topu yakalayıp tutmaz; hareketler prosedüreldir, gerçek hareket yakalama değildir.
- **Top:** Şutlarda aynı 9,81 m/s² yerçekimi kullanılır; dalan/yükselen vuruşlar için hızla değişen küçük hava kuvvetleri ve çim temasında enerji kaybı uygulanır. Hedef yardımı ve özellikle Blitz falsosu hâlâ oyunlaştırılmıştır.
- **Antrenman maçı:** Destek koşuları pas sırasında da devam eder ve yapay zekâ mümkün olduğunda topu ileri taşır. Bu, tam taktik veya maç kuralları anlamına gelmez.

## Başlatma

Güncel, WebGL destekli bir **masaüstü tarayıcı** ve **Node.js 20.19+ (20 serisi) veya 22.12+** gerekir. ZIP'i çıkarın; `index.html` dosyasını doğrudan açmak yerine proje sunucusunu çalıştırın:

```bash
npm ci
npm run dev
```

Terminalde gösterilen adresi tarayıcıda açın. İlk kurulum için internet gerekir. Windows'ta alternatif olarak `OYUNU_BASLAT_WINDOWS.bat` dosyasına çift tıklanabilir; bu başlatıcı Windows üzerinde ayrıca test edilmemiştir. `npm run build` ve `npm run preview` üretim derlemesini çalıştırır.

## Menü ve antrenmanlar

**Esc**, oyunu durdurur ve menüyü açar/kapatır. Başlangıç ekranında da Esc ile sahaya dönülebilir. Menüden kamera, Blitz Curl, kontroller, hareket rehberi ve konum sıfırlama seçilir. **Q ve E kamera değiştirmez.**

- **Serbest antrenman:** Şut, çalım ve pas denemeleri; iki antrenman arkadaşı ve bir kaleci bulunur.
- **Frikik:** Dört oyunculu baraj ve kaleci vardır; kamera otomatik olarak şutörün arkasına geçer. Konumu değiştirmek için **Esc → Antrenman çeşitleri → Frikik topunu taşı / Yerleştir**, oklarla hareket, ardından **Enter**. Bu açıda ↑ kaleye, ←/→ yanlara hareket eder. Baraj yeni konuma göre yerleşir.
- **Korner:** Sağ korner açılır; menüden Korner'i yeniden seçmek sol/sağ tarafı değiştirir. **A** veya **D** ile ceza sahasındaki takım arkadaşına orta açın. Seçili olmayan arkadaş uygun topa yaklaşık otomatik kafa vurmayı dener.
- **Penaltı:** Kaleciye karşı vuruş; **Q+D** Panenka dener.
- **Antrenman maçı:** Altı saha oyuncusu ve bir kaleciden oluşan iki kurmaca takım. Rakipler yeşil formayla oynar. Diğer oyuncular basitçe koşar, alan paylaşır, baskı yapar, pas verir ve fırsat bulursa şut çeker. Gol veya dışarıdan sonra başlangıç yeniden kurulur.

Korner, frikik ve penaltıda yerleştirilen top **vuruluncaya kadar sabit** kalır. Korner ve penaltıda şutör hazırken yerinde durur; frikikte otomatik geri adım ve yaklaşma vardır. Hazır durumda oklar serbest koşu değil hedef seçimi içindir. Konum sıfırlama mevcut düzeni baştan kurar. Menü açıkken oyun zamanı ilerlemez.

## Temel kontroller

| Tuş | İşlev |
| --- | --- |
| Oklar | Hareket; şut hazırlanırken ve topa temastan önce hedef seçimi |
| Shift veya E | Depar |
| C basılı | Top sizdeyken vücutla koru ve yavaş hareket et; gelen topu yakın kontrol et |
| D basılı / bırak | Şut gücü; yaklaşık 0,9 saniyede tam güç ve otomatik şut |
| C+D | Blitz açıkken Blitz Curl; menüden kapatıldığında plase / uygun açıda trivela |
| Q+D veya D+Q | Aşırtma; penaltıda Panenka. Q, D'den önce veya sonra basılabilir |
| S | Takım arkadaşının ayağına yerden pas; maçta rakibe yakında müdahale |
| W | Takım arkadaşının koşu yoluna ara pas |
| Q+S | Havadan pas |
| Q+W veya W+Q | Havadan ara pas |
| A | Uygun takım arkadaşına orta |
| Z | Aktif takım arkadaşına geçiş |
| G / Shift+G | Serbest antrenmanda yüksek / bel hizası geliş topu |
| T | Antrenman mankenini aç / kapat |
| Esc | Duraklat / menü |

**Paslar:** S, W, Q+S, Q+W ve A için güç barı yoktur. Yön tuşunu ve S'yi basıp S'yi bırakın; kısa basış yeterlidir. Hazırlıkta çizgi ve halka seçilen takım arkadaşını gösterir; W'de halka koşu alanındadır. Yerden/havadan paslar seçtiğiniz yöndeki oyuncuyu arar; o yönde kimse yoksa uyarı verir. Geri pas için geri yönü seçin. Alıcı uygun kaldıkça uzun tutuş alıcıyı değiştirmez, hızı biraz artırır. W koşu yoluna, A ise ceza sahasına orta içindir. Örnek: yandan kamerada **→+W** basıp W'yi bırakın; top boş alana gider, takım arkadaşınız topu alınca kontrol ona geçer. Önüne rakip girerse pas kesilebilir.

**Topu saklama ve savunma:** Maçta top sizdeyken **C'yi basılı tutun**, yönlerle yavaşça uzaklaşın veya pas verin. Gövdeden arkaya doğru anında top çalma engellenir; rakip yanınıza veya önünüze geldiğinde topu kazanabilir. Top rakipteyken yaklaşın ve **S**'ye basın; müdahale hemen değil, kısa bir ayak uzatma sonrasında mesafe ve açı uygunsa gerçekleşir.

**Tek pas denemesi:** Yandan kamerada →+S ile ilk pası verin; S'yi bırakıp top yoldayken tekrar →+S'ye basın. İkinci çizgi, ilk alıcının bir sonraki hedefini gösterir. İkinci komuttan önce ← seçerseniz bilinçli geri pas deneyebilirsiniz; W ara pas, Q+S/Q+W havadan tek pas seçer. Q ikinci tuştan önce veya sonra kullanılabilir. Bir sonraki pas yoldayken aynı işlemi tekrarlayarak zincir kurabilirsiniz. Komut, top yere yakınken veya alçak bir havadan gelişte ve oyuncunun ayağına eriştiğinde uygulanır; yüksek toplara her durumda tek dokunuş garanti değildir. Yön tuşları kamera görünümüne göredir. Komut verildikten sonra yön değiştirmek için pas tuşunu bırakmadan okları değiştirin; bırakınca yön sabitlenir. Basılı tutulan ikinci tuş temas anında bir kez vurur. Yönsüz komut gelen pasın yönünü sürdürmeye çalışır. Savunma, kaleci ve baraj pası bozabilir.

**Kameralar:** Yandan görünümde **→ rakip kaleye doğru**, ↑ saha solu, ↓ saha sağıdır. Arkadan ve POV'da **↑ ileri**, ←/→ sağa ve soladır. Frikik otomatik kamerasında ↑ yerleştirilen toptan kaleye doğru; ←/→ görüntüye göre yanlaradır. POV fare gerektirmeden top ve kaleyi çerçevelemeye çalışır; vuruştan sonra topa bakmak için yükselir. Aşırı açılarda ikisi aynı anda kadraja sığmayabilir; POV bacakları basit bir görsel vekildir.

**Şutlar:** Normal şutta oyuncu hazırlık ve vuruş sırasında yerinde durur; oklarla temastan önce yön değiştirilebilir. Normal şutta topa temas tuş bırakıldıktan yaklaşık **0,37 saniye**, pasta yaklaşık **0,18 saniye** sonradır. **Frikikte** önce geri adımın tamamlanması beklenir; D bırakıldıktan sonra yaklaşık **0,72 saniyelik yaklaşma** ve ardından vuruş/temas gelir. Tam güçte D otomatik bırakılır, fakat topa temas koşunun sonunda olur. Blitz, sağ hedefte sağdan sola; sol hedefte bunun ayna görüntüsü şeklinde **yatay** kıvrılır ve üst köşelere yönelir. Dalan şut farklı bir düşey yörüngedir. Yüksek güçte hata payı artar; şutlar kaleci tarafından kurtarılabilir, dışarı gidebilir veya direğe çarpabilir. File top temasında hareket eder.

## Özel şutlar ve gelişler

Bu kombinasyonlar erken prototip zamanlama ve animasyonlarıdır. Temas penceresi normal vuruş animasyonunda yaklaşık 0,37 saniyedir; knuckle, dalan ve yükselen için son yaklaşık 0,18 saniyede ek tuşa basılır.

| Hareket | Kombinasyon |
| --- | --- |
| Yerden sert | D tam dolup otomatik bırakıldıktan sonra, temastan önce W'ye veya D'ye iki kez hızlı basın |
| Knuckle | D'yi %50–70 arasında bırakın; temasa yakın D'ye tekrar basın |
| Dalan | D'yi %60–80 arasında bırakın; temasa yakın → ve C'ye basın |
| Yükselen | D'yi %70'in üzerinde bırakın; temasa yakın ← basılıyken D'ye basın |
| Vole / yarım vole | G ile top üretin; top yaklaşırken veya hemen sektiğinde D+yön |
| Röveşata / makas | Kaleye sırt dönün, G ile yüksek top üretin; yaklaşırken C+D+← |
| Uçarak kafa | Shift+G ile alçak top üretin; yaklaşırken Shift+D+→ |

Havadan gelişlerde D, güç barı beklemeden yaklaşık sabit güçte zamanlamalı vuruş başlatır. Top fazla uzakta/yüksekteyse temas kaçabilir. Bu tablodaki oklar fiziksel klavye ok tuşlarıdır.

## Çalımlar

Sağ analog yerine **I=yukarı, K=aşağı, J=geri/sol, L=ileri/sağ, U=basış**. Alternatif: NumLock açık sayısal tuş takımında **8 / 2 / 4 / 6 / 5**. Virgül sırayla, `+` eşzamanlı basışı gösterir.

| Hareket | Kombinasyon |
| --- | --- |
| Sahte şut / orta | D veya A ile hazırlık başlat; temastan önce S+yön |
| Run around | Shift'e iki hızlı basış + çapraz yön |
| Bacak arası | T ile mankeni aç; yakınken C+→ |
| Double touch | I veya K, ardından → |
| Step over | I, ardından →+↑ veya K, ardından →+↓ |
| Matthews | I, ardından →+↓ veya K, ardından →+↑ |
| Heel chop | I, ardından ↓ veya K, ardından ↑ |
| Cruyff / cross over | J, ardından ↑/↓ veya L, ardından ↑/↓ |
| Scotch move | J, ardından →+↑/↓ |
| Ball roll | I veya K basılı |
| Roulette | I, L, K, J hızlı sırayla; ardından → |
| Elastico / tersi | K+L, ardından →+↑ / I+L, ardından →+↓ |
| Rainbow | U'ya iki hızlı basış; alternatif NumPad 5 ×2 |

Mankenden bacak arası ve oyuncu pozları yaklaşık canlandırmalardır; gerçek savunmacı ile tam fiziksel temas sistemi değildir.

## Test ve proje yapısı

```bash
npm test                        # Birim testleri
npx playwright install chromium # İlk tarayıcı testinden önce
npm run test:e2e                # Gerçek klavye ve tarayıcı testleri
```

Linux'ta Playwright için ek sistem kütüphaneleri gerekebilir. Testler örnek senaryoları kapsar; tüm cihaz ve oyun durumlarını garanti etmez.

- `src/game/game.js`, `cameras.js`: menü, girdiler, antrenmanlar ve kameralar
- `src/game/passing.js`, `shots.js`, `ball.js`: alıcı seçimi, şut ve top fiziği
- `src/game/match.js`, `defending.js`: basit takım, kaleci ve baraj davranışları
- `src/game/player.js`, `skills.js`, `training.js`: oyuncular ve yaklaşık animasyonlar
- `src/game/stadium.js`, `index.html`, `src/style.css`: saha, file ve arayüz
- `PROJE_VIZYONU.md`, `ASSET_CREDITS.md`: uzun vadeli hedef, kaynaklar ve lisanslar
