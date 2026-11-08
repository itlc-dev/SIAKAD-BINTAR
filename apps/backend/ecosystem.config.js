// PM2 untuk image backend (docs/02_arsitektur/DEPLOYMENT.md §3.2). Dijalankan oleh `pm2-runtime` di deploy/docker/backend.Dockerfile.
module.exports = {
  apps: [{
    name: 'siakad-api',
    script: 'dist/main.js',
    instances: 4, // Mengikuti anggaran koneksi di CLAUDE.md §2.3. Ubah keduanya bersamaan
    exec_mode: 'cluster',
    max_memory_restart: '450M',
    kill_timeout: 20000,
  }],
};
