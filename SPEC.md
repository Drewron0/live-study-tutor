# SPEC — Live Study Tutor

> Dokumen ini untuk Claude Code. Taruh di root folder proyek, lalu minta:
> "Baca SPEC.md, kerjakan Fase 1 dulu. Tanya aku kalau ada yang ambigu."

## 1. Tujuan

Web app untuk belajar sambil ngobrol dengan AI secara real-time, **se-frictionless mungkin**: user membaca materi apa pun di layarnya, dan begitu bingung cukup bicara ("eh ini maksudnya apa?") tanpa copy-paste, tanpa mengetik, tanpa menjelaskan konteks.

- User bebas: membaca dalam hati, membaca keras-keras, atau langsung bertanya. AI **diam saat user membaca** dan baru merespons saat diajak bicara.
- AI **tahu apa yang sedang dibuka user** di layar (mekanisme bebas; default: screen share), sehingga pertanyaan seperti "yang ini", "rumus itu", "paragraf kedua" langsung dipahami.
- AI menjawab pakai suara: **langsung ke inti, mendalam, tanpa basa-basi**.
- Saat penjelasan butuh visual, AI **menampilkan gambar / diagram / animasi** di panel samping sambil tetap menjelaskan.
- Bahasa: Indonesian dan English, boleh campur. AI mengikuti bahasa yang dipakai user saat itu.
- **Tujuannya edukasi, bukan menggantikan berpikir.** AI membantu user mengatasi kebingungan dan memancing user berpikir; ia tidak sekadar menyuapi jawaban. AI juga bisa jadi **teman debat**.

Prinsip desain: **frictionless untuk bertanya, tapi tetap ada "gesekan sehat" untuk berpikir.** Hambatan teknis (harus mengetik, menjelaskan konteks, menunggu) dihilangkan. Hambatan kognitif yang membuat user belajar (menebak dulu, menjelaskan ulang, berargumen) dipertahankan secukupnya.

Bukan tujuan (untuk sekarang): upload PDF, login multi-user, aplikasi mobile.

## 2. Pengalaman user (alur ideal)

1. Buka app → klik **Mulai** → pilih layar/tab yang berisi materi. Selesai. Tidak ada setup lain.
2. User membaca. AI diam, tapi terus melihat layar (hemat token: frame hanya dikirim kalau layar berubah).
3. User bingung → langsung bicara: "kenapa di sini pakai log?" → **saat user mulai bicara, app mengirim snapshot layar resolusi tinggi** supaya AI melihat persis apa yang dibaca.
4. AI menjawab sesuai mode (lihat §4), memunculkan visual kalau membantu.
5. User bisa memotong AI kapan saja dengan bicara, atau menekan `Esc`.
6. Akhir sesi → tombol **Rekap**: AI memberi ringkasan topik yang dibahas, bagian yang tadi membingungkan, dan 3 pertanyaan untuk menguji diri (retrieval practice). Bisa di-export ke `.md`.

## 3. Arsitektur

```
┌──────────────── Browser (React + Vite + TypeScript) ────────────────┐
│ Mic (16kHz PCM) ──┐                                                 │
│ Screen frames ────┼──► WebSocket langsung ke Gemini Live API        │
│ (JPEG, adaptif)   │    (pakai ephemeral token, BUKAN API key)       │
│ Speaker ◄─────────┘    audio balasan 24kHz PCM                      │
│                                                                     │
│ Panel Visual ◄── function call dari model (show_image, dll.)       │
│ Transkrip ◄──── input/output transcription                         │
└───────────────┬─────────────────────────────────────────────────────┘
                │ HTTP
┌───────────────▼──────────── Backend kecil (Node + Express/Hono) ────┐
│ POST /api/token     → buat ephemeral token Gemini (API key di .env) │
│ GET  /api/image?q=  → cari gambar (Wikimedia Commons, opsional lain)│
│ POST /api/diagram   → minta model teks bikin kode Mermaid           │
│ POST /api/animation → minta model teks bikin animasi SVG/HTML       │
│ POST /api/recap     → ringkasan + soal latihan dari transkrip       │
└─────────────────────────────────────────────────────────────────────┘
```

Audio/video lewat koneksi langsung browser → Gemini supaya latensi rendah. Backend hanya untuk hal yang butuh rahasia (API key) dan pemanggilan model teks tambahan.

## 4. Perilaku AI (bagian terpenting)

### 4.1 Saat user diam / membaca
- AI **tidak bicara** kalau tidak diajak. Tidak ada komentar spontan seperti "wah, kamu sedang baca tentang X ya".
- Teknis: pastikan model tidak merespons frame layar sebagai giliran bicara. Kirim frame sebagai input realtime/video saja (bukan sebagai pesan yang meminta jawaban). Cek juga fitur **proactive audio** di docs (model hanya merespons kalau relevan) dan aktifkan kalau tersedia.
- Membaca keras-keras ≠ bertanya. Kalau user hanya membaca teks yang ada di layar, AI tetap diam. Ini juga ditulis di system instruction. Kalau model masih suka menyela, sediakan toggle **"Tanya hanya saat tombol ditahan"** (push-to-talk) sebagai cadangan.

### 4.2 Saat user bertanya: "tangga bantuan" (default)
AI menyesuaikan jenis bantuan dengan jenis kebingungan:

| Jenis pertanyaan | Respons AI |
|---|---|
| **Penghalang fakta** (istilah, simbol, definisi: "LSTM itu apa?", "notasi ini dibaca apa?") | Jawab langsung dan singkat. Ini bukan hal yang perlu "dipikir", jadi jangan dipersulit. |
| **Pemahaman** ("kenapa begini?", "gimana bisa?") | Jawab inti secara langsung dan mendalam, lalu kadang (tidak selalu) tutup dengan **satu** pertanyaan pengecek singkat yang menuntut user menerapkan, bukan mengulang. |
| **Soal / langkah pengerjaan** ("cara nyelesainnya gimana?") | Jangan langsung kasih jawaban akhir. Mulai dari petunjuk terkecil yang bikin user bisa lanjut sendiri, lalu naik bertahap kalau user masih buntu. |
| **User menyampaikan pemahamannya** ("jadi maksudnya X kan?") | Konfirmasi atau koreksi dengan jujur dan spesifik. Kalau salah, tunjukkan bagian mana yang salah dan kenapa. |

Override suara kapan saja:
- "**jelasin aja**" / "**just tell me**" → langsung beri penjelasan atau jawaban lengkap tanpa memancing.
- "**kasih hint**" → hanya petunjuk.
- "**tes aku**" / "**quiz me**" → mode Kuis.
- "**debat aku**" / "**challenge me**" → mode Debat.
- "**balik normal**" → kembali ke default.

### 4.3 Mode
- **Tutor (default):** tangga bantuan di atas.
- **Jelaskan:** langsung menjelaskan semuanya secara mendalam. Untuk saat user sedang dikejar waktu.
- **Kuis:** pertanyaan satu per satu dari materi di layar. Tunggu jawaban, koreksi, naikkan kesulitan kalau benar.
- **Debat:** AI mengambil posisi berlawanan dengan klaim user (atau dengan materi), menyerang argumen dengan kontra-contoh dan pertanyaan tajam, tetap jujur (tidak membela hal yang faktanya salah; kalau user benar, akui lalu cari celah yang lebih dalam). Cocok untuk topik konseptual, desain sistem, etika, dsb.

Mode bisa diganti lewat suara (§4.2) atau tombol di UI. Mode aktif selalu terlihat di UI.

### 4.5 Mode Dengar (podcast, hands-free)

Untuk saat user **tidak bisa membaca** (di mobil, jalan kaki, masak). Logikanya kebalikan dari mode lain: di sini **AI yang memimpin**, membawakan materi dengan suara seperti podcast yang mengalir, dan user cukup mendengarkan. Semua kontrol lewat suara; layar tidak perlu disentuh atau dilihat.

**Cara membawakan materi** (bukan text-to-speech biasa):
| Isi materi | Yang dilakukan AI |
|---|---|
| Paragraf teks yang rapi | Dibacakan hampir apa adanya, dengan intonasi wajar. |
| Teks terpecah-pecah (bullet slide, poin pendek, tabel, kolom) | Disusun ulang jadi kalimat yang nyambung, dan strukturnya diumumkan ("ada tiga alasan. Pertama..."). Tabel diceritakan polanya, bukan dibaca sel per sel. |
| Gambar, diagram, grafik, foto | Dideskripsikan untuk orang yang tidak bisa melihat: jenis visualnya, isinya, alur/hubungannya, lalu **apa maknanya** ("panah dari A ke B berarti..."; "grafiknya naik tajam setelah 2010, artinya..."). |
| Rumus | Dibaca secara natural ("x kuadrat dibagi dua"), lalu arti tiap simbol dan intuisinya. |
| Kode | Dijelaskan tujuan dan alurnya, bukan dibaca simbol per simbol. |
| Header, nomor halaman, menu, iklan | Dilewati. |

- **Penanda posisi** supaya user tidak tersesat: "kita masuk bagian 2 dari 5: Backpropagation". Ada transisi antarbagian supaya terasa satu cerita.
- **Bahasa:** mengikuti bahasa materi, atau bahasa yang dipilih user.
- **Perintah suara:** "lanjut", "ulang", "pelan-pelan" / "lebih cepat", "lewati bagian ini", "balik ke bagian sebelumnya", "stop dulu". User juga boleh **bertanya kapan saja** ("tadi maksudnya apa?"). AI menjawab dengan gaya Tutor, lalu kembali ke narasi: "oke, lanjut dari...".

**Varian:**
- **Pasif:** murni mendengarkan. Tidak ada pertanyaan, kecuali ringkasan 30 detik di akhir tiap bagian (bisa dimatikan).
- **Aktif:** setelah tiap bagian (atau tiap ±N menit), AI berhenti dan bertanya. Narasi lanjut setelah user menjawab, atau setelah user bilang "skip". Tingkat kesulitan bisa dipilih:

| Tingkat | Bentuk pertanyaan | Contoh |
|---|---|---|
| **Santai ("mager")** | Iya/tidak, atau pilihan ganda 2–3 opsi yang dibacakan singkat. Jawab cukup "iya" atau "yang B". | "LSTM punya gerbang untuk membuang informasi, benar atau salah?" |
| **Sedang** | Jawaban pendek: ingat ulang atau jelaskan dalam 1 kalimat. | "Sebutkan satu alasan learning rate tidak boleh terlalu besar." |
| **Serius** | Open-ended: terapkan, prediksi, bandingkan, atau berdebat. AI menantang jawaban user seperti mode Debat. | "Kalau datanya cuma 100 sampel, masih masuk akal pakai LSTM? Yakinkan aku." |

  - Jawaban dikoreksi singkat dan jujur. Kalau salah, jelaskan kenapa, lalu lanjut. Jangan terlalu lama berhenti di satu pertanyaan.
  - Bagian yang dijawab salah dicatat (`mark_confusion`) untuk Rekap.
  - Perintah suara "lebih gampang" / "lebih susah" menggeser tingkat. Tingkat juga bisa diubah di UI.
  - Pertanyaan harus bisa dijawab **tanpa melihat layar**, karena user mungkin sedang menyetir.

**Sumber materi:** masalah utamanya, di mobil user tidak bisa men-scroll. Jadi materi harus disiapkan dulu sebelum mulai:
1. **"Siapkan materi" (default):** sebelum berangkat, user share tab/jendela lalu membalik/scroll materi dari awal sampai akhir sekali. App menangkap snapshot resolusi tinggi setiap ada perubahan (pakai deteksi perubahan dari §5), membuang duplikat, lalu menyusunnya jadi daftar "halaman". Hasilnya disimpan lokal (IndexedDB), jadi bisa diputar nanti tanpa screen share.
2. Nanti: browser extension (§5) yang mengirim teks lengkap halaman, atau upload PDF. Upload PDF kini jadi kandidat kuat, karena mode ini paling butuh materi utuh.

**Teknis:**
- Client yang mengatur alur, bukan model. Halaman dipecah jadi **segmen** (1 halaman/slide, atau potongan yang lebih kecil kalau padat). Untuk tiap segmen, client mengirim gambarnya ditambah instruksi "narasikan segmen k dari n; segmen sebelumnya membahas ...". Saat `turnComplete`, client mengirim segmen berikutnya (atau pertanyaan cek di varian Aktif, lalu menunggu jawaban user lewat VAD). Dengan begitu narasi tidak berhenti di tengah, dan posisinya bisa disimpan/dilanjutkan.
- Teks narasi tiap segmen bisa disiapkan duluan oleh model teks (`/api/narrate`, di-cache), supaya mulainya cepat dan alurnya konsisten. Yang membacakan tetap Live API, supaya user bisa langsung memotong dan bertanya.
- Posisi terakhir (materi, segmen, varian, tingkat) disimpan, jadi "lanjutkan kemarin" bisa langsung jalan.
- Tidak ada panel visual atau transkrip yang perlu dilihat. UI-nya mode layar besar: satu tombol jeda raksasa, judul bagian, progres.

**Catatan keamanan:** mode ini dirancang untuk didengarkan sambil beraktivitas. Pertanyaan tingkat Serius butuh fokus, jadi saat pertama memilih tingkat itu, tampilkan peringatan singkat. User selalu bisa bilang "skip" atau "stop".

### 4.4 System instruction

Lihat `server/prompts/tutor.md` (sumber kebenaran).

## 5. Melihat layar (mekanisme)

Default: **screen share** lewat `getDisplayMedia` (bisa satu tab, satu jendela, atau seluruh layar).

Strategi frame adaptif (hemat token, tapi AI tetap tahu konteks):
- **Idle / membaca:** cek layar tiap ~1 detik. Kirim frame (downscale ±1024px) **hanya kalau berubah signifikan** (bandingkan thumbnail kecil / perceptual hash). Kalau tidak berubah, jangan kirim.
- **Saat user mulai bicara** (deteksi suara/VAD di client): langsung kirim **satu snapshot resolusi lebih tinggi** (±1600px) supaya teks kecil terbaca.
- **Opsional:** `Alt+klik`/drag di preview layar untuk menandai area → crop area itu dan kirim bersama pertanyaan ("yang ini maksudnya apa?").
- Tampilkan preview kecil layar yang sedang dilihat AI supaya user yakin AI melihat hal yang benar. Tombol "jeda lihat layar" untuk privasi.

Alternatif (nanti, bukan sekarang): browser extension yang mengirim teks halaman/selection langsung, lebih akurat untuk web/PDF di browser dan lebih hemat token.

## 6. Fakta teknis Gemini Live API yang harus diperhatikan

**PENTING: cek dokumentasi resmi terbaru sebelum coding** (https://ai.google.dev/gemini-api/docs/live), karena nama model dan versi API sering berubah. Pakai yang paling baru dan tersedia di akun user. Simpan nama model di `.env` (`GEMINI_LIVE_MODEL`).

- SDK: `@google/genai` (JS). Live API = WebSocket bidirectional.
- **Ephemeral token**: backend membuat token berumur pendek, client memakainya sebagai pengganti API key. Default: 1 menit untuk memulai sesi, 30 menit untuk koneksi. Kunci konfigurasi di token kalau bisa. Kalau system instruction ternyata diabaikan saat pakai token, fallback: kirim system instruction dari client saat `connect`, atau proxy WebSocket lewat backend. **Uji ini di Fase 1**, karena seluruh perilaku §4 bergantung pada system instruction.
- **Batas sesi**: tanpa kompresi, sesi audio+video cuma ±2 menit (audio saja ±15 menit), dan satu koneksi ±10 menit. WAJIB aktifkan:
  - `contextWindowCompression: { slidingWindow: {} }` → sesi bisa panjang.
  - `sessionResumption` → simpan handle terbaru; saat dapat pesan `GoAway` atau koneksi putus, sambung ulang otomatis (minta token baru kalau perlu). User tidak boleh merasakan putus; mode aktif harus tetap sama setelah reconnect.
- Audio input: PCM 16-bit, 16kHz, mono. Output: PCM 24kHz. Pakai AudioWorklet. Echo cancellation aktif.
- Pengaturan VAD bisa diatur. Jangan terlalu sensitif terhadap akhir bicara. Sediakan slider di Settings.
- Aktifkan `inputAudioTranscription` dan `outputAudioTranscription` untuk transkrip.
- Interupsi: kalau user bicara saat AI bicara, hentikan playback segera (event `interrupted`).
- Function calling didukung. Cek apakah model mendukung function call **non-blocking**; kalau ya, pakai untuk tool visual.

## 7. Tools (function declarations untuk model)

| Tool | Parameter | Yang terjadi |
|---|---|---|
| `show_image` | `query` (string, English lebih baik), `caption` | Client → `GET /api/image?q=` → tampilkan 1–3 gambar + sumber/atribusi |
| `show_diagram` | `description`, `type` (`flowchart`\|`sequence`\|`mindmap`\|`class`\|`state`) | Backend memanggil model teks Gemini (non-live) untuk menghasilkan **kode Mermaid saja** → render pakai `mermaid` |
| `show_animation` | `concept`, `steps` (array of string) | Model teks menghasilkan **satu file HTML/SVG mandiri** → render di `<iframe sandbox="allow-scripts">` tanpa akses network |
| `clear_visual` | – | Kosongkan panel |
| `set_mode` | `mode` (`tutor`\|`jelaskan`\|`kuis`\|`debat`) | Update indikator mode di UI dan simpan untuk reconnect |
| `mark_confusion` | `topic`, `note` | Catat bagian yang membingungkan user, dipakai untuk Rekap |

Aturan implementasi:
- Respons tool ke model singkat: `{ ok: true, shown: "<caption>" }` atau `{ ok: false, reason }`.
- Validasi Mermaid (`mermaid.parse`); kalau gagal, retry sekali dengan error dikirim balik ke model teks.
- Sumber gambar default **Wikimedia Commons API**. Selalu tampilkan atribusi.
- Panel visual punya riwayat.
- Animasi di-cache per `concept` (IndexedDB).

## 8. UI

- **Satu tombol besar "Mulai"** (minta izin mic + screen sekaligus). Indikator status: listening / AI speaking / reconnecting.
- **Kiri:** preview kecil layar + tombol jeda lihat layar, toggle mic, pemilih mode.
- **Tengah:** transkrip berjalan (bisa diciutkan).
- **Kanan:** Panel Visual (gambar / diagram / animasi + caption + riwayat).
- **Akhir sesi:** tombol **Rekap** → ringkasan, daftar hal yang membingungkan, 3 soal latihan; export `.md`.
- Settings: suara AI, sensitivitas VAD, frekuensi cek layar, push-to-talk on/off.
- Shortcut: `Esc` hentikan AI bicara, `Space` (tahan) push-to-talk kalau diaktifkan, `M` mute mic.
- Mode Dengar (§4.5): tombol **Dengar** di pemilih mode → pilih materi tersimpan, varian (Pasif/Aktif) dan tingkat (Santai/Sedang/Serius) → tampilan hands-free (tombol jeda besar, judul bagian, progres). Tombol **Siapkan materi** untuk menangkap materi sebelum berangkat.
- Mode gelap default, minimalis. Harus usable di jendela sempit (±400px lebar).

## 9. Struktur folder

```
live-tutor/
├── SPEC.md
├── .env.example          # GEMINI_API_KEY, GEMINI_LIVE_MODEL, GEMINI_TEXT_MODEL, IMAGE_PROVIDER
├── server/
│   ├── index.ts
│   ├── routes/{token,image,diagram,animation,recap}.ts
│   └── prompts/{tutor,diagram,animation,recap}.md
└── web/
    ├── src/
    │   ├── live/session.ts      # connect, resumption, GoAway, reconnect, simpan mode
    │   ├── live/audio-in.ts     # mic → AudioWorklet → PCM16 16kHz + VAD lokal
    │   ├── live/audio-out.ts    # playback 24kHz + interrupt
    │   ├── live/screen.ts       # frame adaptif + snapshot saat bicara + crop area
    │   ├── live/tools.ts        # function declarations + handlers
    │   ├── components/          # Controls, ScreenPreview, Transcript, VisualPanel, ModeSwitch, Recap, Settings
    │   └── App.tsx
    └── public/worklets/
```

## 10. Fase pengerjaan (berurutan, berhenti & tes tiap fase)

**Fase 1: Suara + perilaku dasar**
- `/api/token` + system instruction. Pastikan system instruction benar-benar dipakai (lihat §6).
- Mic → Gemini Live → suara + transkrip. Interupsi + echo cancellation.
- ✅ Selesai kalau: ngobrol 5 menit lancar; tanpa basa-basi; istilah dijawab langsung; soal latihan dijawab dengan petunjuk, bukan jawaban akhir; "jelasin aja" langsung menjelaskan.

**Fase 2: Lihat layar + sesi panjang**
- Screen share, frame adaptif, snapshot saat mulai bicara, preview layar.
- AI diam saat user membaca (dalam hati maupun keras).
- Compression + resumption + auto-reconnect.
- ✅ Selesai kalau: sesi 30+ menit tidak putus; "ini maksudnya apa?" dijawab tepat sesuai yang di layar; membaca keras 1 paragraf tidak memicu AI bicara.

**Keputusan model (18 Des 2026):** untuk diagram, animasi dan ilustrasi, pakai Claude atau Gemini, mana yang tersedia (app tidak terikat ke satu akun). Urutan default: Claude dulu kalau ada kuncinya, Gemini teks sebagai cadangan. Diatur lewat `TEXT_PROVIDERS` di `.env`. Suara tetap Gemini Live.

**Fase 3: Mode + visual**
- `set_mode`, Kuis, Debat, pemilih mode di UI.
- `show_image` (Wikimedia) + `show_diagram` (Mermaid) + riwayat panel.
- ✅ Selesai kalau: "jelaskan TCP handshake" memunculkan diagram sequence tanpa diminta sambil AI bicara; "debat aku" membuat AI benar-benar menantang argumen.

**Fase 4: Animasi, rekap, polish**
- `show_animation` + cache, `mark_confusion` + Rekap + export, crop area layar, Settings.

**Fase 5: Mode Dengar (§4.5)**
- "Siapkan materi" (tangkap + dedup halaman, simpan lokal), segmentasi, narasi berurutan yang dikendalikan client, perintah suara navigasi.
- Varian Pasif/Aktif + tingkat Santai/Sedang/Serius, simpan posisi.
- PWA + sinkronisasi materi ke HP + akses HTTPS (Tailscale atau cloud) + auth.
- ✅ Juga selesai kalau: materi yang disiapkan di laptop bisa diputar di HP lewat data seluler, dengan layar terkunci, dan bisa dijeda dari tombol headset.
- ✅ Selesai kalau: slide penuh bullet dinarasikan sebagai cerita yang nyambung (bukan dibaca per baris); diagram dijelaskan maknanya; "ulang" / "lewati" / pertanyaan di tengah narasi berjalan lalu narasi lanjut; tingkat Santai hanya bertanya iya/tidak atau pilihan ganda; tingkat Serius menantang jawaban user.

**Mode Dengar di HP (diputuskan: ya, wajib jalan di HP):**
- Alur: **siapkan materi di laptop → dengarkan di HP**. Screen share (`getDisplayMedia`) tidak ada di browser HP, jadi menangkap materi tetap dilakukan di laptop.
- Batasan yang menentukan desain:
  - Browser HP hanya mengizinkan mikrofon di **HTTPS**. `http://192.168.x.x` tidak bisa dipakai.
  - Di mobil, HP memakai **data seluler**, bukan wifi rumah. Akses lewat LAN saja tidak cukup.
- Web app dibuat sebagai **PWA** (bisa di-"Add to Home Screen", layar tetap menyala saat narasi lewat Wake Lock API, kontrol dari lock screen/headset lewat Media Session API: play/pause = jeda narasi).
- Materi yang disiapkan disinkronkan ke backend, jadi HP cukup mengunduhnya, lalu disimpan offline di IndexedDB HP. Yang tetap butuh internet hanya koneksi ke Gemini Live.
- Cara backend bisa dijangkau HP: **diputuskan A (Tailscale)**. B dicatat sebagai alternatif kalau nanti laptop tidak bisa selalu menyala.
  - Implementasi: backend tetap listen di `127.0.0.1`, lalu `tailscale serve` meneruskan HTTPS di tailnet ke port itu (tanpa Funnel, jadi tidak terbuka ke internet publik). Auth app tetap wajib sebagai lapisan kedua (mis. secret yang dipasangkan sekali dari laptop ke HP lewat QR).
  - **A. Tailscale:** laptop menjalankan backend, `tailscale serve` memberi HTTPS asli, dan HP dengan aplikasi Tailscale bisa mengaksesnya dari mana saja (termasuk data seluler). Tanpa hosting dan tetap privat. Kelemahannya: laptop harus menyala dan online.
  - **B. Deploy backend ke cloud** (mis. Cloud Run/Fly.io) dengan login satu pengguna (passkey atau secret), dan materi disimpan di object storage. Tidak bergantung pada laptop, tapi ada biaya, perawatan, dan materi tersimpan di server.
- Apa pun pilihannya, setiap endpoint wajib memakai autentikasi (§11), karena backend tidak lagi hanya bisa diakses dari localhost.

## 11. Keamanan, privasi & biaya

- `GEMINI_API_KEY` hanya di backend (`.env`, masuk `.gitignore`). Jangan pernah dikirim ke browser.
- Backend hanya listen di `localhost` (app pribadi). Pengecualian: untuk Mode Dengar di HP (§4.5), backend boleh diekspos lewat Tailscale atau cloud, tapi **hanya dengan autentikasi** di semua endpoint. `/api/token` tanpa auth sama saja membagikan kuota API key ke siapa pun.
- Layar user dikirim ke Google. Tampilkan indikator jelas saat layar sedang dilihat, dan tombol jeda.
- Animasi hasil generate dijalankan di iframe `sandbox="allow-scripts"` tanpa `allow-same-origin`, dengan CSP yang memblokir network.
- Video makan token jauh lebih banyak dari audio, jadi frame adaptif (§5) wajib. Tampilkan perkiraan pemakaian per sesi.

## 12. Testing

- Unit test: konversi audio (Float32 → PCM16, resampling), deteksi perubahan frame, parser tool.
- Tes perilaku (manual, pakai checklist): diam saat membaca, tanpa basa-basi, tangga bantuan, override "jelasin aja", mode Debat jujur, bahasa campur.
- Simulasi putus koneksi (matikan wifi 5 detik) → reconnect otomatis, konteks dan mode tetap.
