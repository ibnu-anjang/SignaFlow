# 05. Kontrak API & Protokol Realtime

Dokumen ini adalah **surat perjanjian format data (kontrak API)** antara **Developer A (yang bikin Backend)** dan **Developer B (yang bikin Tampilan Web & Player)**.

Dengan adanya dokumen ini, kalian berdua bisa langsung ngoding secara bersamaan tanpa perlu saling tunggu! Dev B bisa bikin tampilan dengan data pura-pura (*mock data*), dan Dev A bisa langsung bikin API-nya di Next.js. Begitu keduanya selesai, sistem langsung nyambung tanpa revisi besar.

---

## 1. Aturan Format Data Response

Semua API di SignaFlow menggunakan format JSON yang konsisten:

* **Kalau Sukses (Status 200 / 201):**
  ```json
  {
    "ok": true,
    "data": { ... },
    "serverTimestampMs": 1794803500123
  }
  ```
* **Kalau Gagal / Error (Status 400 / 401 / 404 / 409):**
  ```json
  {
    "ok": false,
    "error": {
      "code": "MEDIA_SEDANG_DIPAKAI",
      "message": "File video ini tidak bisa dihapus karena masih dipakai di Playlist Promo Pagi."
    }
  }
  ```

---

## 2. Cara Login & Autentikasi

1. **Untuk Admin (Halaman `/admin`):**
   Login pakai email dan password di `/api/v1/auth/login`. Begitu sukses, browser otomatis menyimpan cookie sesi `signaflow_session`. Dev B tidak perlu repot mengurus simpan token di state React.
2. **Untuk TV Kiosk (Halaman `/player`):**
   Kiosk menggunakan token rahasia (`deviceToken`). Setiap kali Kiosk memanggil API, sertakan header:
   `Authorization: Bearer <deviceToken>`

---

## 3. Daftar Lengkap Alamat API (Endpoint)

### A. Autentikasi Admin
| Method | Alamat URL | Fungsi |
| :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Login admin (kirim `email` & `password`). |
| `POST` | `/api/v1/auth/logout` | Logout (hapus cookie sesi). |
| `GET` | `/api/v1/auth/me` | Ambil data profil admin yang sedang login. |

### B. Pengelolaan Video & Gambar (Media)
| Method | Alamat URL | Fungsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/media` | Ambil daftar file media. Mendukung query tabel: `?q=`, `type=`, `targetZone=`, `sortBy=`, `sortDir=`, `page=`, `limit=`. |
| `POST` | `/api/v1/media/inspect` | **Preview Before Upload (Pre-flight):** Validasi keamanan & baca resolusi asli, rekomendasi crop, dan peringatan ukuran/rasio tanpa menyimpan file ke server. |
| `POST` | `/api/v1/media` | Upload file baru via form-data (`file`, `title`, `durationSeconds`, `targetZone`, `fitMode`, opsional `crop` JSON & `resizeToTarget`). Server memvalidasi magic bytes, kecocokan MIME, EXIF orientation, batas ukuran (25 MB gambar / 250 MB video), anti-pixel-flood, batas minimum crop, dan melakukan crop/re-encode aman untuk gambar. |
| `DELETE` | `/api/v1/media/:id` | Hapus file media (khusus `ADMIN`; ditolak jika file masih dipakai di playlist). |

### C. Pengelolaan Playlist
| Method | Alamat URL | Fungsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/playlists` | Ambil daftar playlist. Mendukung query tabel: `?q=`, `isActive=`, `sortBy=`, `sortDir=`, `page=`, `limit=`. |
| `POST` | `/api/v1/playlists` | Buat playlist baru beserta urutan videonya. |
| `GET` | `/api/v1/playlists/:id` | Ambil **Playlist Detail** lengkap: urutan item, total durasi, pembuat (`createdBy`), daftar jadwal aktif (`usedInSchedules`), dan TV fallback (`usedAsFallbackByDevices`). |
| `PUT` | `/api/v1/playlists/:id` | Perbarui urutan video di playlist (otomatis menaikkan versi). |
| `DELETE` | `/api/v1/playlists/:id` | Hapus playlist (khusus `ADMIN`). |

### D. Pengelolaan Jadwal Tayang (Schedules) & Green Speed Golf
| Method | Alamat URL | Fungsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/schedules` | Ambil daftar jadwal jam tayang. Mendukung query tabel: `?q=`, `zone=`, `deviceId=`, `isActive=`, `sortBy=`, `sortDir=`, `page=`, `limit=`. |
| `POST` | `/api/v1/schedules` | Buat jadwal tayang baru per zona (`FULL`, `TOP`, `BOTTOM`, dll) dan otomatis kirim sinyal ke Kiosk. |
| `PUT` | `/api/v1/schedules/:id` | Edit jadwal tayang (otomatis kirim sinyal ke Kiosk). |
| `DELETE` | `/api/v1/schedules/:id` | Hapus jadwal tayang. |
| `GET` | `/api/v1/green-speeds` | Ambil daftar teks & jadwal tayang Green Speed Golf. Mendukung query tabel: `?q=`, `deviceId=`, `isActive=`, `sortBy=`, `sortDir=`, `page=`, `limit=`. |
| `POST` | `/api/v1/green-speeds` | Simpan teks Green Speed Golf, waktu pengukuran, & jadwal tampilnya (kirim sinyal ke Kiosk). |
| `PUT` | `/api/v1/green-speeds/:id` | Edit data & jadwal Green Speed Golf. |
| `DELETE` | `/api/v1/green-speeds/:id` | Hapus data Green Speed Golf. |

### E. Pengelolaan Layout Layar & Zona Custom (Anti Saling Timpa)
| Method | Alamat URL | Fungsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/layouts` | Ambil semua preset & custom layout beserta daftar zona (`x, y, width, height`). |
| `POST` | `/api/v1/layouts` | Buat layout custom sesuai ukuran TV (`canvasWidth x canvasHeight`) dan zonanya. Server menolak jika zona keluar batas TV atau saling menimpa (`400 ZONE_OVERLAP`). |
| `GET` | `/api/v1/layouts/:id` | Ambil detail layout beserta TV yang memakainya. |
| `PUT` | `/api/v1/layouts/:id` | Edit ukuran layar TV dan susunan zonanya (otomatis kirim SSE ke TV terkait). |
| `DELETE` | `/api/v1/layouts/:id` | Hapus layout custom (khusus `ADMIN`; ditolak `409` jika masih dipakai TV). |
| `POST` | `/api/v1/layouts/:id/zones` | Tambah 1 zona baru ke layout (validasi batas layar & anti-overlap). |
| `PUT` | `/api/v1/layouts/:id/zones/:zoneId` | Edit koordinat/ukuran 1 zona (validasi batas layar & anti-overlap). |
| `DELETE` | `/api/v1/layouts/:id/zones/:zoneId` | Hapus 1 zona (khusus `ADMIN`; ditolak `409 ZONE_IN_USE` jika dipakai jadwal). |

### F. Pengelolaan TV Kiosk (Sisi Admin)
| Method | Alamat URL | Fungsi |
| :--- | :--- | :--- |
| `GET` | `/api/v1/devices` | Ambil daftar TV Kiosk beserta status ONLINE/STALE/OFFLINE. Mendukung query tabel: `?q=`, `layoutMode=`, `status=`, `sortBy=`, `sortDir=`, `page=`, `limit=`. |
| `POST` | `/api/v1/devices/pair` | Klaim kode 6 digit dari TV Kiosk baru untuk dipasangkan. |
| `PATCH` | `/api/v1/devices/:id` | Ganti nama TV, lokasi, atau playlist cadangan. |
| `POST` | `/api/v1/devices/:id/command` | Kirim perintah: `SYNC_MANIFEST`, `RELOAD_PLAYER`, `CLEAR_CACHE`. |
| `GET` | `/api/v1/devices/:id/logs` | Lihat 100 riwayat log terakhir dari TV Kiosk tersebut. |

### G. API yang Dipanggil oleh TV Kiosk (`/player`)
| Method | Alamat URL | Fungsi |
| :--- | :--- | :--- |
| `POST` | `/api/v1/device/pair/request` | TV meminta kode 6 digit baru saat pertama kali dinyalakan. |
| `GET` | `/api/v1/device/pair/status` | TV mengecek apakah kode 6 digitnya sudah diketik oleh Admin di HP. |
| `GET` | `/api/v1/device/manifest` | TV mengambil daftar lengkap jadwal dan video yang harus di-download. |
| `POST` | `/api/v1/device/heartbeat` | TV melapor setiap 30 detik: sedang memutar apa, baterai/storage berapa, dll. |
| `POST` | `/api/v1/device/logs` | TV mengirim catatan kalau ada video yang macet atau error. |
| `GET` | `/api/v1/device/stream` | Jalur SSE (pipa sinyal) supaya TV menerima perintah instan dari Admin. |

---

## 4. Bentuk Data TypeScript Bersama (`src/types/contracts.ts`)

File TypeScript ini sudah ada di folder proyek [`src/types/contracts.ts`](file:///home/iben/Desktop/TUGAS/PKL-PROJECT/SignaFlow/src/types/contracts.ts). Baik Dev A maupun Dev B tinggal mengimpor tipe data dari file ini:

```typescript
import type { 
  PlaylistDTO, 
  ScheduleDTO, 
  DeviceSummaryDTO, 
  DeviceManifestDTO 
} from '@/types/contracts';
```
Semua tipe data sudah siap pakai dan tidak perlu dibuat ulang dari nol!
