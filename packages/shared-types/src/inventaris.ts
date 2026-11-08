// Modul inventaris (Bayu). Endpoint /inventaris/ruangan (F2-02). Kategori dan aset menyusul di F3-06.

/** Baris ruangan. Tabel `ruangan` per jenjang (`erd.md` §3.12), tanpa `deleted_at`. */
export interface Ruangan {
  id: string;
  kode_ruangan: string;
  nama_ruangan: string;
  jenis_ruangan: string | null;
  kapasitas: number | null;
  lantai: string | null;
  kondisi: string | null;
  created_at: string;
  updated_at: string;
}

// GET /inventaris/ruangan?q=&jenis_ruangan=&page=&limit= (TU, AJ). `q` mencari di kode dan nama (tanpa beda huruf besar).
export interface ListRuanganQuery {
  q?: string;
  jenis_ruangan?: string;
  page?: number;
  limit?: number;
}

// POST /inventaris/ruangan (TU, AJ). `kode_ruangan` unik per jenjang: kode ganda dijawab 409.
export interface CreateRuanganRequest {
  kode_ruangan: string;
  nama_ruangan: string;
  jenis_ruangan?: string;
  kapasitas?: number;
  lantai?: string;
  kondisi?: string;
}
