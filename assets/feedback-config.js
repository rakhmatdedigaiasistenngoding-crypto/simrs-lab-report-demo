/**
 * Konfigurasi Tujuan Catatan Uji (1x Aksi: Google Sheet + Email + Opsional WA/Telegram)
 *
 * Cara mengaktifkan Google Sheet + Email otomatis:
 * 1. Tempel skrip `ai_simrs/tools/uat_feedback_apps_script.gs` ke Google Sheet Anda lalu Deploy sebagai Web App.
 * 2. Isi `appsScriptUrl` di bawah dengan URL Web App tersebut.
 * 3. Jalankan `php ai_simrs/tools/sync_lab_demo.php --push` (atau klik 2x `sync_lab_demo.bat`).
 */
window.SIMRS_UAT_FEEDBACK_CFG = {
    modul: 'Laporan Laboratorium (simrs-lab-report-demo)',
    appsScriptUrl: '',
    whatsappNumber: '',
    fallbackEmail: 'rakhmatdedig.ai.asistenngoding@gmail.com'
};
