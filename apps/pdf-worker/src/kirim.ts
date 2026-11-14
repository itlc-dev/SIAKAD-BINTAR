/**
 * Mengirim PDF hasil render ke endpoint internal backend (USL-018 dampak 2): `PUT {PDF_BACKEND_URL}/api/v1/internal/pdf/{id_storage}`
 * dengan header `X-Internal-Token`. Backend menyimpan berkas, menghitung SHA-256, lalu memanggil `sp_lampirkan_pdf_ttd`.
 * `fetch` diteruskan sebagai argumen supaya bisa diuji tanpa jaringan.
 */
export type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: Uint8Array }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export class GalatKirim extends Error {
  constructor(readonly status: number, pesan: string) {
    super(pesan);
    this.name = 'GalatKirim';
  }
}

export async function kirimPdf(backendUrl: string, token: string, idStorage: string, pdf: Uint8Array, fetcher: Fetcher = fetch as unknown as Fetcher): Promise<'dilampirkan' | 'sudah-ada'> {
  const url = `${backendUrl.replace(/\/+$/, '')}/api/v1/internal/pdf/${encodeURIComponent(idStorage)}`;
  const res = await fetcher(url, { method: 'PUT', headers: { 'Content-Type': 'application/pdf', 'X-Internal-Token': token }, body: pdf });
  if (res.ok) return 'dilampirkan';
  // 409 = PDF ini sudah dilampirkan (job diulang setelah sukses): bukan kegagalan, jangan dicoba lagi.
  if (res.status === 409) return 'sudah-ada';
  const isi = (await res.text().catch(() => '')).slice(0, 300);
  throw new GalatKirim(res.status, `Backend menolak PDF ${idStorage}: HTTP ${res.status} ${isi}`);
}
