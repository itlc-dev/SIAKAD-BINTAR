import { CFormSelect } from '@coreui/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { kelompokRombel, type PilihanPengampuItem } from './pilihan-pengampu';

/**
 * Pemilih kelas bertingkat untuk halaman input nilai (ADM-18 Formatif & ADM-19 Sumatif/K13):
 * 1. Dropdown Tingkat - menyaring daftar rombel pada dropdown kedua.
 * 2. Dropdown Rombel (Mapel) - menampilkan rombel & mapel sesuai tingkat terpilih.
 */
export function PemilihPengampu(p: {
  daftar: readonly PilihanPengampuItem[];
  tingkatList: readonly string[];
  idPengampu: string;
  /** Mengembalikan false jika pergantian dibatalkan pengguna (mis. ada nilai belum disimpan). */
  onPilih: (id: string) => Promise<boolean> | boolean | void;
}) {
  const aktif = useMemo(() => p.daftar.find((d) => d.id === p.idPengampu) ?? null, [p.daftar, p.idPengampu]);
  const [tingkatPilih, setTingkatPilih] = useState<string>(() => aktif?.tingkat ?? p.tingkatList[0] ?? '');
  const sudahInisialisasi = useRef(Boolean(aktif?.tingkat || p.tingkatList[0]));

  // Inisialisasi sekali saat data pengampu pertama kali termuat, tanpa menimpa pilihan manual "Semua tingkat".
  useEffect(() => {
    if (sudahInisialisasi.current) return;
    const awal = aktif?.tingkat || p.tingkatList[0] || '';
    if (awal) {
      sudahInisialisasi.current = true;
      setTingkatPilih(awal);
    }
  }, [aktif?.tingkat, p.tingkatList]);

  // Sinkronkan filter tingkat jika idPengampu berubah dari luar (mis. query URL ?id_pengampu=) dan tidak cocok dengan tingkat terpilih.
  useEffect(() => {
    if (!aktif?.tingkat) return;
    setTingkatPilih((sekarang) => (sekarang === '' || sekarang === aktif.tingkat ? sekarang : aktif.tingkat));
  }, [aktif?.id, aktif?.tingkat]);

  const tersaring = useMemo(() => (
    tingkatPilih ? p.daftar.filter((d) => d.tingkat === tingkatPilih) : [...p.daftar]
  ), [p.daftar, tingkatPilih]);

  const grupRombel = useMemo(() => kelompokRombel(tersaring), [tersaring]);
  const pakaiOptgroup = grupRombel.some((g) => g.items.length > 1) && grupRombel.length > 1;

  const gantiTingkat = async (tingkatBaru: string) => {
    const daftarBaru = tingkatBaru ? p.daftar.filter((d) => d.tingkat === tingkatBaru) : [...p.daftar];
    const masihCocok = daftarBaru.some((d) => d.id === p.idPengampu);
    if (!masihCocok && daftarBaru[0]) {
      const ok = await p.onPilih(daftarBaru[0].id);
      if (ok === false) return;
    }
    setTingkatPilih(tingkatBaru);
  };

  return (
    <>
      <label className="d-flex align-items-center gap-2">
        Tingkat:
        <CFormSelect
          size="sm"
          aria-label="Filter tingkat kelas"
          value={tingkatPilih}
          onChange={(e) => void gantiTingkat(e.target.value)}
          style={{ width: 'auto' }}
          disabled={p.tingkatList.length === 0}
        >
          {p.tingkatList.length === 0 ? (
            <option value="">-</option>
          ) : (
            <>
              {p.tingkatList.length > 1 && <option value="">Semua tingkat</option>}
              {p.tingkatList.map((t) => <option key={t} value={t}>Tingkat {t}</option>)}
            </>
          )}
        </CFormSelect>
      </label>

      <label className="d-flex align-items-center gap-2">
        Rombel:
        <CFormSelect
          size="sm"
          aria-label="Pilih rombel dan mata pelajaran"
          value={tersaring.some((x) => x.id === p.idPengampu) ? p.idPengampu : (tersaring[0]?.id ?? '')}
          onChange={(e) => void p.onPilih(e.target.value)}
          style={{ width: 'auto', maxWidth: 360 }}
          disabled={tersaring.length === 0}
        >
          {tersaring.length === 0 ? (
            <option value="">Tidak ada rombel/mapel yang Anda ampu</option>
          ) : pakaiOptgroup ? (
            grupRombel.map((g) => (
              <optgroup key={g.rombel} label={g.rombel}>
                {g.items.map((x) => <option key={x.id} value={x.id}>{x.nama_rombel} · {x.nama_mapel}</option>)}
              </optgroup>
            ))
          ) : (
            tersaring.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)
          )}
        </CFormSelect>
      </label>
    </>
  );
}
