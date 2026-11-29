/**
 * Pratinjau isi surat terender (`konten_final`). HTML berasal dari template yang dapat diubah admin dan isian pengguna, jadi
 * ditampilkan di iframe `sandbox` kosong: tanpa skrip, tanpa form, tanpa akses ke halaman induk.
 */
export function PratinjauSurat(p: { html: string | null }) {
  if (!p.html) return <p className="text-body-secondary mb-0">Isi surat belum tersedia.</p>;
  return (
    <iframe
      title="Pratinjau surat"
      sandbox=""
      srcDoc={p.html}
      style={{ width: '100%', height: '26rem', border: '1px solid var(--cui-border-color, #dee2e6)', borderRadius: '0.375rem', background: '#fff' }}
    />
  );
}
