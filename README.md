# Demo Uji Laporan Laboratorium — RSJD Provinsi Lampung

Portal statis pratinjau UI/UX & analitik laporan Laboratorium RSJD Provinsi Lampung untuk pengujian oleh tim Laboratorium sebelum integrasi final ke sistem utama SIMRS.

## Fitur Pengujian (Tiga Tab Terpadu)
1. **Tab 1 — Buku Register Kunjungan & Grafik Operasional *(Fokus Pengujian Aktif)*:**
   - Filter 1 baris (*Harian*, *Rentang Tanggal*, *Per Bulan*, *Per Tahun*, *Unit Pengirim*, *Jenis Pembiayaan*, *Status*).
   - Tren Kunjungan Harian/Jam/Bulanan + Tooltip Hari & Tanggal + Breakdown Pengirim × Status + Breakdown Jenis Pembiayaan 6 Kategori.
   - Panel 3 Terpadu: Tren Jenis Kelamin × Baru/Lama (`1 Bar Gabung` + Trend Line vs `2 Bar (L vs P)`), 3 Doughnut Ringkasan, serta Breakdown Pengirim × Demografi.
   - DataTables dengan *debouncing search 350ms*, *highlighting*, modal salin `No Periksa` untuk *cross-check* di SIMRS, serta ekspor Excel `.xls` (`x:str`, bebas notasi `E+11`).
2. **Tab 2 — Evaluasi Waktu Tunggu (TAT / SPM &le; 60 Menit) *(Pratinjau Awal)*:** Belum difinalisasi.
3. **Tab 3 — Rekapitulasi Tahunan Format Sheet LAB *(Pratinjau Awal)*:** Belum difinalisasi.

## Keamanan & Privasi Data
- **Terenkripsi End-to-End:** Dataset uji (`data/lab_demo.enc`) dikompresi & dienkripsi dengan **AES-256-GCM** + **PBKDF2-SHA256 (150.000 iterasi)**; hanya dapat dibuka di memori browser memakai **PIN Akses Demo** dari tim IT.
- **Pseudonimisasi Deterministik:** `Nama Pasien` (`Pasien Uji-XXXXX`), `No RM` (`RM-UJI-XXXXXX`), `No Reg` (`REG-UJI-...`), dan `Dokter` disamarkan secara konsisten dengan *secret salt* lokal, serta **tanggal lahir (`tgl_lahir`) dihapus sepenuhnya**.
- **Nomor Periksa Autentik:** `No Periksa` dipertahankan agar analis/petugas lab dapat melakukan *cross-check* data asli langsung pada akun SIMRS internal RSJ.
