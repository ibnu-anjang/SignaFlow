# 06. Panduan Lengkap Pemasangan & Deployment SignaFlow

Panduan ini mencakup pemasangan dari nol untuk:
1. **PC / Server Pusat** (Docker: Next.js CMS + API + PostgreSQL 16 + Caddy HTTPS)
2. **Jaringan LAN, IP Statis, Firewall, & Sertifikat HTTPS**
3. **PC / Mini PC TV Windows** (Aplikasi **Offline-First `SignaFlow Kiosk.exe`**)
4. **Akses Staf CMS (Laptop & HP/Mobile)**
5. **Backup, Restore, & Troubleshooting Lapangan**

---

## Arsitektur Pemasangan

```text
[Laptop / HP Admin & Operator]  ──(HTTPS :443)──►  [PC Server Pusat (Docker)]
                                                    ├── signaflow-proxy (Caddy HTTPS + /media)
                                                    ├── signaflow-app   (Next.js CMS + API)
                                                    └── signaflow-db    (PostgreSQL 16)
                                                              ▲
                                               Sync Manifest, SSE, Heartbeat,
                                               & Download Media (SHA-256)
                                                              │
[TV Kiosk Windows #1..#N] ──(SignaFlow Kiosk.exe + Cache Lokal Hardisk)
  • Tetap tayang 24/7 walau Wi-Fi / LAN ke server putus atau PC restart!
```

---

## Bagian 1 — Persiapan & Pemasangan Server Pusat

### Spesifikasi Minimal Server
* CPU 2 Core+, RAM 4 GB+ (disarankan 8 GB jika sering upload video besar 200 MB), SSD kosong min 20 GB+ (tergantung total video).
* OS: **Linux** (Ubuntu/Debian/Arch) atau **Windows 10/11 + Docker Desktop**.
* Terpasang: **Docker Engine + Docker Compose v2**, **Git**, dan **Node.js v20+** *(untuk menjalankan seed pertama kali jika dijalankan dari host)*.

### Langkah Pemasangan Server
1. **Clone / salin folder project `SignaFlow` ke PC Server:**
   ```bash
   git clone <URL_REPO_SIGNAFLOW>
   cd SignaFlow
   git checkout develop   # atau main saat rilis final
   ```
2. **Buat & amankan file `.env`:**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` — **WAJIB ganti untuk server produksi/client:**
   * `POSTGRES_PASSWORD` → password acak kuat.
   * `JWT_SECRET` → minimal 64 karakter acak (contoh generate: `openssl rand -hex 32`).
   * `ADMIN_SEED_EMAIL` & `ADMIN_SEED_PASSWORD` → kredensial Admin utama client.
   * `VENUE_TIMEZONE` → `Asia/Jakarta` (atau `Asia/Makassar` / `Asia/Jayapura`).
   * `NEXT_PUBLIC_APP_URL` → alamat HTTPS server (misal `https://192.168.10.10`).
3. **Build & jalankan seluruh container:**
   ```bash
   docker compose up --build -d
   ```
4. **Inisialisasi tabel database & data awal (WAJIB pada pemasangan pertama!):**
   ```bash
   npm install
   npx prisma db push
   npm run db:seed
   ```
   *(Menghasilkan 10 tabel, 5 preset layout bawaan `1080×1920`, serta akun awal Admin & Operator.)*
5. **Verifikasi server sehat:**
   ```bash
   docker compose ps
   curl -sk https://localhost/api/v1/health
   ```
   Pastikan `signaflow-db` & `signaflow-app` berstatus **`healthy`**, `signaflow-proxy` berstatus **`Up`**, dan endpoint health mengembalikan `{"ok":true,"data":{"status":"ok",...}}`.

### Perintah Harian Server
* **Matikan server dengan aman (data tetap utuh):**
  ```bash
  docker compose stop
  ```
* **Nyalakan lagi:**
  ```bash
  docker compose up -d
  ```
* **Update setelah `git pull`:**
  ```bash
  docker compose up --build -d app
  ```
  > **PERINGATAN:** JANGAN menjalankan `docker compose down -v` di server produksi karena flag `-v` akan **menghapus seluruh database PostgreSQL dan file media upload!**

---

## Bagian 2 — Pengaturan Jaringan LAN, Firewall, & HTTPS

### 1. Tetapkan IP Statis untuk Server
Agar PC TV tidak perlu ubah alamat server setiap kali router restart:
* Atur **DHCP Reservation** di router venue atau set **Static IP** pada PC Server (contoh: `192.168.10.10`).
* Cek IP aktif Linux: `ip -4 -brief addr` | Windows: `ipconfig`.

### 2. Pastikan Tidak Ada *Client / AP Isolation*
* Jaringan Wi-Fi tamu/publik biasanya memblokir komunikasi antar-perangkat (*Request timed out* saat `ping`).
* **Rekomendasi venue:** Hubungkan Server dan PC TV lewat **kabel LAN** atau **VLAN/Wi-Fi internal khusus signage** tanpa AP Isolation.
* Uji dari PC TV Windows (CMD):
  ```cmd
  ping 192.168.10.10
  ```
  Wajib mendapat balasan **`Reply from ...`**.

### 3. Buka Port Firewall Server (`80` & `443`)
* **Ubuntu/Debian (`ufw`):**
  ```bash
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
  ```
* **Windows Server / Windows 10-11:** Buat *Inbound Rule* di Windows Defender Firewall untuk TCP port `80` dan `443`.

### 4. Sertifikat HTTPS Lokal (Caddy `tls internal`)
* Karena cookie autentikasi mewajibkan **HTTPS**, akses CMS harus selalu menggunakan **`https://`** (bukan `http://`).
* Saat dibuka pertama kali di browser laptop/HP baru, klik **Advanced (Lanjutan) → Proceed to `<IP-SERVER>`**.
* *(Opsional — untuk menghilangkan peringatan browser permanen di PC staf/TV):* Ekspor file Root CA Caddy dari volume `caddy_data` (`/data/caddy/pki/authorities/local/root.crt`) dan install ke *Trusted Root Certification Authorities* di Windows/HP.
  ```bash
  docker cp signaflow-proxy:/data/caddy/pki/authorities/local/root.crt ./signaflow-root-ca.crt
  ```

---

## Bagian 3 — Pemasangan Player Offline di PC / TV Windows (`.exe`)

Aplikasi desktop Windows (`desktop-kiosk/`) menyimpan **`manifest.json`** dan **seluruh file foto/video asli** ke hardisk Windows (`%APPDATA%\signaflow-desktop-kiosk\media`) dengan verifikasi checksum **SHA-256**, sehingga **100% tetap tayang saat internet putus atau PC di-restart**.

### Opsi A — Pakai Paket Jadi (`.zip`)
1. Ambil file hasil build di: `SignaFlow/desktop-kiosk/dist/SignaFlow Kiosk-1.0.0-win.zip`.
2. Salin ke PC/TV Windows (via flashdisk/LAN), lalu **Extract** ke folder permanen (misal `C:\SignaFlow\`).
3. Jalankan **`SignaFlow Kiosk.exe`**.

### Opsi B — Build Installer `Setup.exe` Satu-File (Jalankan di PC Windows)
1. Salin folder `SignaFlow/desktop-kiosk/` ke PC Windows yang terpasang Node.js v20+.
2. Di `package.json`, ubah `"target": ["zip"]` menjadi `"target": ["nsis"]`.
3. Jalankan:
   ```cmd
   cd desktop-kiosk
   npm install
   npm run build:win
   ```
4. Hasil installer **`SignaFlow Kiosk Setup 1.0.0.exe`** ada di folder `dist\`.

### Langkah Konfigurasi Pertama di PC TV Windows
1. Buka **`SignaFlow Kiosk.exe`** (langsung tampil fullscreen tanpa tab/taskbar).
2. Tekan **`Ctrl + Shift + S`** (atau klik tombol **`Ubah Alamat Server / Pengaturan`** / pill pojok kanan atas).
3. Isi **Alamat Server SignaFlow** sesuai IP statis server (contoh: `https://192.168.10.10`) lalu klik **Simpan**.
4. Layar otomatis menampilkan **Kode Pairing 6 Digit**.
5. Dari **CMS Admin/Operator** (`https://192.168.10.10/devices`), masukkan **6 digit kode**, isi nama TV, pilih layout layar, lalu klik **Klaim Kode & Pasang TV**.
6. Dalam beberapa detik, TV otomatis mengunduh seluruh aset media ke hardisk dan mulai menayangkan playlist!

### Checklist Setting Windows Agar TV Stabil 24/7
1. **Auto-Start saat Windows menyala:**
   * Klik kanan `SignaFlow Kiosk.exe` → **Create shortcut**.
   * Tekan **`Win + R`**, ketik **`shell:startup`**, Enter.
   * Pindahkan shortcut tadi ke dalam folder Startup tersebut.
2. **Matikan Sleep & Screensaver Windows:**
   * Buka **Settings → System → Power & battery → Screen and sleep** → ubah semua ke **Never**.
3. **Atur Orientasi TV Vertikal (jika layar berdiri 9:16):**
   * Klik kanan Desktop → **Display settings → Display orientation** → pilih **Portrait** (atau **Portrait flipped**).
4. **Shortcut Kontrol Kiosk:**
   * **`Ctrl + Shift + S`** → Buka panel Pengaturan (ubah Server URL, **Buka Folder Cache Media**, Reset Pairing, Keluar).
   * **`F11`** → Keluar/masuk mode Fullscreen.
   * **`Alt + F4`** → Menutup aplikasi.

### Cara Membuktikan Mode Offline ke Client
1. Tekan **`Ctrl + Shift + S`** → klik **`Buka Folder Cache Media`** → perlihatkan file `.jpg`/`.mp4` nyata tersimpan di hardisk Windows (`media\`).
2. **Cabut kabel LAN / matikan Wi-Fi** di PC TV.
3. Tutup lalu buka kembali **`SignaFlow Kiosk.exe`** (atau restart Windows tanpa internet) → tayangan & jadwal tetap berjalan normal!

---

## Bagian 4 — Alternatif: Browser Kiosk Mode (Tanpa Install `.exe`)

Jika ingin menjalankan lewat Chrome/Edge tanpa tab & taskbar (misal untuk demo cepat):
```cmd
chrome.exe --kiosk --ignore-certificate-errors https://192.168.10.10/kiosk
```
*(Tekan `Alt + F4` untuk keluar. Catatan: untuk **offline tahan reboot**, gunakan aplikasi Windows **`SignaFlow Kiosk.exe`** di Bagian 3.)*

---

## Bagian 5 — Akses CMS dari Laptop & HP Staf

* Pastikan HP/laptop berada di jaringan LAN/Wi-Fi yang sama dengan Server.
* Buka **`https://<IP-SERVER>`** (contoh: `https://192.168.10.10`).
* Login sebagai **ADMIN** (akses penuh termasuk `/logs`, `/users`, & edit `/layouts`) atau **OPERATOR** (operasional harian).
* *Tips di HP:* Gunakan tombol **"Add to Home Screen / Tambahkan ke Layar Utama"** di Chrome Android / Safari iOS agar terasa seperti aplikasi mobile.

---

## Bagian 6 — Backup & Restore Data

### Backup Database PostgreSQL
```bash
docker exec signaflow-db pg_dump -U signaflow signaflow_db > backup-signaflow-$(date +%F).sql
```

### Restore Database PostgreSQL
```bash
cat backup-signaflow-YYYY-MM-DD.sql | docker exec -i signaflow-db psql -U signaflow -d signaflow_db
```

### Backup Folder Media Upload (`signaflow_media`)
```bash
docker run --rm -v signaflow_signaflow_media:/data -v $(pwd):/backup alpine \
  tar czf /backup/media-backup-$(date +%F).tar.gz -C /data .
```

---

## Bagian 7 — Troubleshooting Cepat

| Gejala / Error | Penyebab Umum | Solusi |
| :--- | :--- | :--- |
| `ERR_CONNECTION_TIMED_OUT` saat buka dari laptop/HP lain | Wi-Fi mengaktifkan *AP Isolation*, firewall memblokir port `443`, atau beda jaringan | Tes `ping <IP-SERVER>`. Pindah ke LAN/hotspot tanpa isolasi & buka port `80`/`443`. |
| Docker error `veth... operation not supported` (Linux) | Kernel Linux ter-update tapi PC belum reboot | Restart PC Server sekali (`reboot`), lalu jalankan `docker compose up -d`. |
| Login sukses tapi langsung balik ke `/login` | Membuka via `http://` bukan `https://` | Wajib akses dengan **`https://`**. |
| Upload ditolak `HTTP 415` | Isi biner file tidak sesuai ekstensi/MIME (proteksi Magic Bytes) | Gunakan file gambar/video asli (JPG/PNG/WebP/MP4/WebM), bukan hasil rename ekstensi. |
| Hapus media/zona ditolak `HTTP 409` | Media masih dipakai playlist (`MEDIA_IN_USE`) atau zona masih dipakai jadwal (`ZONE_IN_USE`) | Lepas dulu dari playlist/jadwal terkait, baru hapus. |
| Aksi ditolak `HTTP 403 FORBIDDEN` | Login menggunakan akun `OPERATOR` untuk aksi khusus `ADMIN` | Login dengan akun ber-role `ADMIN`. |
| Zona ditolak `400 ZONE_OVERLAP` | Koordinat dua zona saling bertabrakan | Geser/perkecil zona di `/layouts` sampai badge berwarna hijau **Aman (Anti Timpa)**. |
| Daftar TV tampil `STALE` / `OFFLINE` | Heartbeat TV berhenti >60–120 detik | Cek koneksi LAN/Wi-Fi TV, pastikan `SignaFlow Kiosk.exe` sedang berjalan. |
