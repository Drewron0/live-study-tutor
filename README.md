# Live Study Tutor

Lihat [SPEC.md](SPEC.md). Status: **Fase 3** (mode + visual). Fase 1 dan 2 selesai.

## Jalankan

### Aplikasi Windows x64

Ekstrak seluruh isi `release/Live-Tutor-Windows-x64.zip` ke folder pilihanmu. Buka **Live Tutor.exe**. Saat pertama kali membuka app, ikuti tautan ke AI Studio, tempel Gemini API key pribadi, lalu klik **Periksa dan simpan**. Aplikasi memeriksa izin membuat token dan menyimpan kunci terenkripsi untuk akun Windows tersebut. Untuk menggantinya, akhiri sesi lalu buka Pengaturan → Ganti API key.

Klik **Mulai**, izinkan mikrofon, lalu pilih layar atau batalkan pemilihan untuk sesi suara saja. Pilih **Kuis** untuk langsung menerima pertanyaan pertama. Ketika tutor menampilkan materi, jendela kedua terbuka dan dipakai kembali untuk teks, animasi, gambar, dan diagram berikutnya.

Untuk membagikan aplikasi, kirim ZIP hasil build. Penerima membutuhkan Windows x64, koneksi internet, Microsoft Edge WebView2 Runtime dan akses Gemini Live pada akun mereka. Node untuk backend sudah disertakan. Jika WebView2 belum tersedia, pasang [Evergreen Runtime dari Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/).

Pengembang dapat membangun ulang paket dengan Node x64, `npm ci`, lalu `npm run desktop:package` di Windows. Build memakai compiler .NET Framework Windows dan mengunduh SDK WebView2 dari NuGet. Daftar file yang dipaketkan ditentukan di `desktop/package.ps1`.

### Pengembangan web

1. Isi `GEMINI_API_KEY` di `.env` (salin dari `.env.example` kalau belum ada).
2. `npm install`
3. `npm run verify:instruction`: cek apakah system instruction benar-benar dipakai lewat ephemeral token (lihat di bawah).
4. `npm run dev`, lalu buka http://127.0.0.1:5173 dan klik **Mulai**. Browser akan meminta izin mic dan memilih layar/tab yang berisi materi. Kalau pemilih layar ditutup, sesi tetap jalan dengan suara saja; layar bisa dibagikan belakangan lewat ikon monitor.

### Model teks (diagram, nanti animasi dan rekap)

Suara selalu lewat Gemini Live. Untuk diagram dan visual lain, backend mencoba model teks berurutan (`TEXT_PROVIDERS`, default `claude,gemini`) dan melewati yang tidak punya kunci:

- **Claude** (utama kalau tersedia): isi `ANTHROPIC_API_KEY` di `.env`, atau `ant auth login` lalu `CLAUDE_ENABLED=1`. Model default `claude-opus-5-5` dengan effort `low` supaya cepat, plus fallback otomatis di sisi API kalau permintaan ditolak.
- **Gemini** (cadangan, selalu ada karena dipakai suara): `gemini-flash-lite-latest`, lalu `gemini-flash-latest` kalau gagal.
- Tiap model dibatasi 12 detik (`TEXT_TIMEOUT_MS`), jadi model yang lambat cepat dilewati.

`GET /api/health` menampilkan urutan model teks yang aktif.

Pakai headphone kalau bisa. Echo cancellation sudah aktif, tapi speaker yang keras masih bisa memotong AI.

## Cek system instruction (SPEC §6)

`npm run verify:instruction` membuat token, menyambung ke Gemini Live, lalu mengirim "cek instruksi". Prompt tutor punya canary yang membuat model menjawab "Instruksi tutor aktif."

- **A**: token ditambah config lengkap dari client (cara kerja web app). Ini harus PASS.
- **B**: token saja, client tidak mengirim systemInstruction. PASS berarti instruksi yang dikunci di token juga diterapkan di server.

Karena web app selalu mengirim config yang sama dengan isi token, perilaku tutor tetap jalan walaupun B gagal.

Tambahkan `-- --probes` untuk melihat jawaban atas beberapa pertanyaan contoh (istilah, soal, "jelasin aja", bahasa campur).

## Uji audio tanpa mic

- `npm run test-audio`: membuat pertanyaan suara ke `test-audio/*.wav` dengan text-to-speech Windows (suara English).
- `npm run e2e:audio`: mengalirkan file itu ke Gemini Live persis seperti mic di app (PCM 16 kHz per 100 ms, sunyi di antaranya). Melaporkan transkrip, jawaban, latensi, perilaku saat membaca keras, dan interupsi.
  - `-- --trace`: urutan event saat interupsi.
  - `-- --soak 5`: ditambah sesi 5 menit.
  - `-- --bargein --repeat 5 --trace`: hanya uji interupsi, diulang.
  - `-- --screen`: kirim `test-audio/screen.jpg` sebagai frame layar, tanya "term di judul besar", lalu bacakan paragraf yang ada di layar.
  - `-- --visual`: "Explain the TCP handshake" (harus memanggil diagram), "Challenge me…" (harus pindah ke Debat), lalu canary untuk cek mode. `--silent` mengulang perilaku lama untuk perbandingan.

## Checklist Fase 1

Status uji otomatis per 17 Des 2026, memakai suara sintetis. Tetap perlu dicoba dengan suaramu sendiri.

- [x] Ngobrol 5 menit tanpa putus (`--soak 5`)
- [x] Tidak ada basa-basi
- [x] Istilah dijawab langsung dan singkat (maksimal sekitar 40 kata)
- [x] Soal latihan dijawab dengan petunjuk, bukan jawaban akhir
- [x] "Just tell me" langsung menjelaskan
- [x] Memotong AI dengan bicara menghentikan suaranya (sinyal dalam 0,3–0,7 detik); `Esc` juga
- [x] Uji ulang interupsi tanggal 18 Des 2026 lulus 5/5. Saat penjelasan backpropagation dipotong, kelima transkrip menangkap “Wait, stop. What is a gradient?” dan tutor menjelaskan gradien. Sinyal `interrupted` tiba 273–344 ms sejak rekaman pertanyaan mulai diputar. Audio jawaban baru mulai pada 4,72–5,20 detik dari titik yang sama. Koneksi tetap terbuka.
- [x] Jawaban mengikuti bahasa penanya (English, Indonesia, campur)
- [ ] Suara AI dari speaker tidak dianggap sebagai user bicara: hanya bisa dites dengan mic dan speaker sungguhan
- [ ] Deteksi bahasa Indonesia dengan suara asli (suara TTS English salah terdeteksi)
- [ ] Diam saat membaca keras tanpa konteks layar: belum konsisten (lihat Fase 2: dengan layar sudah diam)

## Checklist Fase 2

Uji otomatis 18 Des 2026 (harness `--screen` dan app web di browser dengan layar + mic palsu).

- [x] Frame layar tidak memancing AI bicara
- [x] "What does the term in the big heading mean?" dijawab tepat sesuai layar (layer normalization)
- [x] Membacakan paragraf yang ada di layar: AI diam
- [x] Frame adaptif: dikirim hanya saat layar berubah (~50 KB, maks 1024 px); layar diam = tidak ada kiriman
- [x] Snapshot tajam (maks 1600 px, ~120 KB) dikirim saat user mulai bicara
- [x] Preview layar dengan bingkai stabilo; jeda = tidak ada frame keluar; lanjut = frame baru langsung dikirim
- [x] Push-to-talk (Pengaturan → Tahan untuk bicara, `Space` atau tahan tombol mic): tanpa ditahan tidak terdengar, dilepas = giliran langsung selesai
- [x] Koneksi putus → sambung ulang otomatis dalam ~2 detik dengan resumption; mode dan layar tetap, frame dikirim ulang
- [ ] Sesi 30+ menit tanpa putus: belum diuji (butuh kuota cukup besar)
- [ ] Dicoba dengan materi dan suaramu sendiri

## Checklist Fase 3

Uji otomatis 18 Des 2026 (harness `--visual` dan app web).

- [x] "Explain how the TCP three way handshake works" → AI memanggil `show_diagram` (sequence) tanpa diminta, lalu menjelaskan sambil diagram muncul di panel (~1 dtk setelah AI mulai bicara)
- [x] "Challenge me, gradient descent always finds the global minimum" → `set_mode(debat)` dan AI langsung menyerang argumennya (local minima, saddle point)
- [x] Mode bertahan: canary sesudahnya menjawab "Debat"; ganti mode lewat menu juga sampai ke model tanpa memancing AI bicara
- [x] `show_image` dari Wikimedia Commons dengan atribusi (penulis, lisensi, tautan), 3 pilihan gambar
- [x] Riwayat panel visual (sebelumnya/berikutnya, tutup, buka lagi dari bar atas)
- [x] Diagram yang gagal di-parse Mermaid diperbaiki sekali otomatis oleh model teks
- [ ] Claude sebagai model teks utama: kode dan urutan cadangan sudah dites unit, tapi belum dicoba sungguhan (belum ada kunci Anthropic di `.env`)
- [ ] Dicoba dengan suaramu sendiri

Catatan teknis: tool visual bersifat non-blocking dan dibalas **langsung** dengan `WHEN_IDLE`. Dengan `SILENT` (dicoba dulu), model memanggil tool lalu diam total; kalau balasan menunggu diagram selesai, penjelasan tertunda 3–4 detik.

## Struktur

- `server/`: Express (hanya `127.0.0.1`). `POST /api/token`, `POST /api/diagram`, `GET /api/image`. `live-config.ts` (config sesi), `live-tools.ts` (deklarasi tool), `text-model.ts` (Claude/Gemini berurutan), `wikimedia.ts`. Prompt di `server/prompts/` dibaca ulang tiap permintaan, jadi bisa diedit tanpa restart.
- `web/src/live/`: `session.ts` (connect, resumption, goAway/reconnect, layar, push-to-talk), `audio-in.ts` (mic ke PCM16 16 kHz), `audio-out.ts` (playback 24 kHz + clear), `screen.ts` (screen share ke frame JPEG adaptif + snapshot), fungsi murni yang di-unit-test: `pcm.ts`, `transcript.ts`, `frame-diff.ts` (deteksi perubahan layar), `speech-onset.ts` (deteksi awal bicara), `tools.ts` (tool call dari model), `visuals.ts` (ambil gambar/diagram, Mermaid dimuat saat perlu).
- `web/src/hooks/`: `useTutorSession`, `useSettings` (localStorage), `useShortcuts` (Esc, M), `usePushToTalk` (Space).
- `web/src/components/`: satu komponen satu file plus CSS-nya sendiri: `TopBar`, `ModeMenu`, `ScreenPreview`, `VisualPanel`, `VoiceStroke` (goresan stabilo yang mengikuti suara), `SessionControls`, `Transcript`, `SettingsSheet`, `IconButton`.
- `web/src/styles/tokens.css`: satu-satunya sumber warna, tipografi (4 peran: title, heading, body, caption; 2 ketebalan: 400 dan 600), dan spasi.
- `npm test`: unit test.
- Mode dev: `window.__tutor` di console untuk memeriksa sesi.
