# Varlık ve lisans notları

## Eklemli futbolcu modeli ve animasyonları

`public/assets/grf_player.glb`, Bastiaan Konings Schuiling'in **Gameplay Football** çalışmasındaki iskelet, model ve animasyonlardan, Google Research Football üzerinden dönüştürülmüş bir modeldir. Projede kullanılan dönüştürülmüş dosya ve kaynak açıklaması:

- [Model dosyası](https://github.com/timothyzhbw-jpg/through-their-eyes/blob/main/web/public/models/grf_player.glb)
- [Modelin kaynak ve dönüşüm açıklaması](https://github.com/timothyzhbw-jpg/through-their-eyes/blob/main/web/public/models/README.md)
- [Google Research Football kaynak deposu](https://github.com/google-research/football)
- Lisans: **Unlicense**. Metin: `public/assets/LICENSE-grf_player.txt`.

Modeldeki `idle`, `walk`, `sprint` ve `pass` klipleri kullanılmaktadır. `pass`, erken prototipte şuta uyarlanmış kısa pas animasyonudur; profesyonel bir oyundan alınmış özel şut hareketi değildir. Kaleci yatışı mevcut iskelete prosedürel olarak uygulanır; eldivenler bu projede basit geometrilerle oluşturulmuştur. Model gerçek bir futbolcunun yüzünü veya herhangi bir kulübü temsil etmez.

## Forma doku kodu

`src/game/player.js` içindeki kanvas tabanlı forma UV yerleşimi, Bowen Zhang'ın **Through Their Eyes** projesindeki [`kit.ts`](https://github.com/timothyzhbw-jpg/through-their-eyes/blob/main/web/src/players/kit.ts) kodundan uyarlanmıştır. Telif: **Copyright (c) 2026 Bowen Zhang**. **MIT** lisansının tam metni: `public/assets/LICENSE-kit-reference-MIT.txt`. Kullanılan renkler ve forma numarası bu prototip için seçilmiş kurgusal bir tasarımdır; gerçek kulüp kimliği kullanılmamıştır.

## Stadyum ve diğer görseller

`public/assets/stadium-crowd.png`, bu prototip için yapay zekâ ile üretilmiş, geçici bir tribün arka planıdır. Saha çizgileri, kale, reklam panoları, top dokusu ve temel arayüz projede prosedürel olarak oluşturulmuştur. Bunlar gerçek kulüp veya stadyum kimlikleri olarak sunulmaz. Bu not, üçüncü kişilere ait haklarla ilgili hukukî garanti değildir; yayın öncesi kullanılan görsellerin ve hizmetlerin koşulları ayrıca incelenmelidir.

## Açık kaynak bağımlılıkları

- **Three.js**, MIT: `public/assets/LICENSE-three-MIT.txt`.
- **Barlow Condensed**, SIL Open Font License 1.1: `public/assets/LICENSE-BarlowCondensed-OFL.txt`.
- **Manrope**, SIL Open Font License 1.1: `public/assets/LICENSE-Manrope-OFL.txt`.
- Vite ve Playwright dahil diğer paketlerin sürümleri `package-lock.json` içinde; kendi lisans dosyaları `npm ci` sonrasında ilgili paket klasöründedir.

İleride gerçek kişiler, kulüpler, armalar, formalar, ligler ve veri setleri ancak gerekli lisanslar veya izinler sağlandığında eklenmelidir.
