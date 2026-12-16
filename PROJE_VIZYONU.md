# 3B tarayıcı futbol oyunu — proje vizyonu

## Mevcut durum: 0.11 prototip

Bilgisayar tarayıcısı için oynanabilir bir saha ve yerel antrenman oyunu var. Esc menüsünde serbest antrenman, frikik, korner, penaltı ve 7'ye 7 antrenman maçı; üç kamera, Blitz ayarı, kontroller ve sıfırlama bulunuyor. Q/E kamera seçimi kaldırıldı. Q, D veya W/S ile aşırtma ve havadan pas değiştiricisi; E alternatif depar tuşudur. Yandan kamera yaklaşık yarı sahayı gösterir; frikik hazırlığında otomatik olarak şutörün arkasına geçilir ve vuruştan kısa süre sonra seçilen kameraya dönülür.

Blitz yatay olarak iki yana aynalanan belirgin falsoyla üst köşelere yönelir; dalan şut ayrı bir yörüngedir. Şutlarda güçle artan rastgele hata, gerçek direk çarpışması, kaleci kurtarışı ve belirgin file hareketi vardır. D tam güçte otomatik bırakılır. Normal şut yerindedir; frikikte şutör geri çekilir, yaklaşır ve topa temasın ardından vuruş hareketini tamamlar. Kaleci itilir, havada uzanır, yere iner ve toparlanır; yaklaşık gövde/el çarpışmaları hızlı topu adımlar arasında da denetler. Top çimde enerji kaybeder, şutlar ortak yerçekimi ve yaklaşık hava kuvvetleri kullanır. Animasyonlar ve topa temaslar hâlâ yaklaşık prosedüreldir; Blitz ve şut hedef yardımı oyunlaştırılmıştır.

S/W/A ve havadan paslar takım arkadaşlarına yardımcı olarak yönlendirilir; seçilen alıcı çizgiyle gösterilir. Normal/ara pas istenen yöndeki oyuncuları arar; uygun oyuncu yoksa arkadakine gizlice pas atılmaz. Yerden pasın teması hızlandırılmıştır; top takım arkadaşına ulaştığında kontrol gecikmeden ona geçer. Top yoldayken basılan sonraki S/W, top gerçek temas menziline geldiğinde önce durdurulmadan tek dokunuşla uygulanır; uygun alıcı yoksa kontrol edilmeye çalışılır, rakip araya girer veya kaleci/baraj engellerse komut iptal edilir. İkinci tuş basılıysa temas anında bir kez vurulur. Maçtaki AI oyuncuları da uygun durumda ilk dokunuşta paslaşabilir; kullanıcı komut vermediğinde kendi pası otomatik olarak yeniden oynanmaz. Normal pas ayağa, ara pas koşu yoluna; orta ceza sahasındaki uygun oyuncuya gider. Paslar için bar gösterilmez; seçili oyuncu uygun kaldığı sürece basılı tutma alıcıyı değil hızı bir miktar etkiler. Frikik/korner/penaltı topu vuruluncaya kadar sabittir; frikik yeri ayarlanabilir ve çarpışan bir baraj vardır.

Antrenman maçında kurmaca beyaz ve yeşil takımlar, koşu/diziliş, ileri destek koşusu, pas ve şut kararları ile iki tepki veren kaleci bulunur. W topu koşu alanına yollar; yan toplarda alıcı kesişimi aşmamaya çalışır. C ile taşıyıcı topu vücuduyla korur; müdahale yakınlıkla otomatik gerçekleşmez, zaman ve yaklaşık gövde/top açısı hesaba katılır. Bu **basit bir maç simülasyonudur**: ticari oyun düzeyinde yapay zekâ, tam temas/fizik, faul, ofsayt, hakem, gerçek takımlar, maç kuralları veya kariyer yoktur. Kullanıcının yüksek gerçekçilik hedefi sürmektedir; kalite eşdeğerliği veya eksik özellikler tamamlanmış gibi sunulmaz.

## Uzun vadeli hedef

Tarayıcıda çalışan, modern futbol oyunlarından esinlenen, görsel kalite, animasyon, top kontrolü, taktik ve içerik açısından aşamalı geliştirilebilen bir 3B futbol oyunu. Kullanıcının istediği kapsam:

- Ayrıntılı saha, stadyum, ışık, oyuncu modeli ve formalar.
- Doğal koşu, yön değiştirme, pas, şut, top sürme ve çalım animasyonları.
- Falso, sürtünme, sıçrama, direk ve file dahil tutarlı top fiziği.
- Aktif takım arkadaşları, rakipler, kaleciler, taktik diziliş ve gerçekçi maç akışı.
- Uygun izinlere bağlı gerçekçi oyuncu/kulüp/lig verileri, kadrolar ve müsabakalar.
- İleride kayıt, sezon, fikstür ve kulüp yönetimi içerebilecek kariyer modu.

## Geliştirme ilkeleri ve sonraki adımlar

1. Çalışır ve ölçülebilir bir çekirdeği koruyarak davranışları aşamalı iyileştir.
2. Top fiziği, oyuncu/animasyon, kameralar, yapay zekâ, veri ve maç kurallarını ayrılabilir tut.
3. Daha inandırıcı top karşılama, kaleci animasyonu, oyuncu çarpışması, alan paylaşımı, müdahale ve maç kurallarını sonraki geliştirmelerde ele al.
4. Performansı farklı bilgisayarlarda ölç; 7'ye 7 sahnedeki animasyon ve gölge maliyetlerini iyileştir.
5. Sonrasında veri modelleri, fikstür, kayıt ve kullanıcıyla ayrıntılandırılacak kariyer sistemine geç. Çevrim içi çok oyunculu veya Android paketleme ayrı kararlardır.
6. Her sürümde yaklaşık veya eksik sistemleri açıkça belirt; prototip testlerini ve bağımsız kurulum doğrulamasını sürdür.

## Lisans ve gerçek içerik

Gerçek kişilerin yüzleri, resmî takım/lig kimlikleri, armalar, formalar ve veri setleri için uygun haklar gerekebilir. Başka bir oyunun modelleri, animasyonları veya diğer varlıkları izinsiz kopyalanmayacak. Geçici/izinli varlıklar ve kaynakları `ASSET_CREDITS.md` dosyasında açıklanır. Üst düzey ticari ürünlerle eşdeğer kalite veya içerik kapsamı için belirli süre ya da sonuç garantisi verilmez.
