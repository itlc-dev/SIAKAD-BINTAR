import { cilMove } from '@coreui/icons';
import CIcon from '@coreui/icons-react';
import { CBadge, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react';
import type { JadwalPelajaran, SlotJam } from '@siakad/shared-types';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { namaHari, petaSel, rentangJam, type Grid } from '../grid';
import { melewatiAmbangSeret, posisiGhost, type EvaluasiSeret } from '../seret';

export interface HasilJatuhSeret {
  sumber: JadwalPelajaran;
  slotTujuan: SlotJam;
  isiTujuan: JadwalPelajaran | undefined;
  evaluasi: EvaluasiSeret;
}

interface StateSeret {
  sumber: JadwalPelajaran;
  x: number;
  y: number;
  slotIdTujuan: string | null;
}

function cariSlotDiTitik(x: number, y: number): string | null {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') return null;
  for (const el of document.elementsFromPoint(x, y)) {
    const sel = el.closest<HTMLElement>('[data-slot-id]');
    if (sel?.dataset.slotId) return sel.dataset.slotId;
  }
  return null;
}

/**
 * Grid hari (kolom) × jam ke (baris) untuk ADM-41 dan ADM-44. Isi sel menurut sudut pandang: per rombel menampilkan guru,
 * per guru menampilkan rombel, per ruang menampilkan rombel + guru. Baris istirahat abu-abu dan tidak bisa diklik.
 * Dalam mode edit (`bisaSeret`), sel terisi dapat digeser memakai Pointer Events (tanpa library baru) ke sel kosong
 * atau ditukar dengan sel lain, sambil menyorot sel bentrok berwarna merah; klik & papan ketik tetap berfungsi (PRM-12).
 */
export function GridJadwal(p: {
  grid: Grid;
  jadwal: JadwalPelajaran[];
  sudut: 'rombel' | 'guru' | 'ruang';
  bisaKlik?: boolean;
  onKlik?: (slot: SlotJam, isi: JadwalPelajaran | undefined) => void;
  /** Aktifkan seret-dan-lepas (Pointer Events) untuk memindah/menukar jadwal di mode edit rombel (PRM-12). */
  bisaSeret?: boolean;
  evaluasiSeret?: (sumber: JadwalPelajaran, slotTujuan: SlotJam, isiTujuan: JadwalPelajaran | undefined) => EvaluasiSeret;
  onJatuhSeret?: (hasil: HasilJatuhSeret) => void;
  /** Tahan interaksi seret baru sementara mutasi simpan sedang berjalan. */
  sedangMenyimpan?: boolean;
  /** Sel yang ditandai "sedang berlangsung". */
  sorot?: (isi: JadwalPelajaran) => boolean;
}) {
  const sel = useMemo(() => petaSel(p.jadwal), [p.jadwal]);
  const petaSlot = useMemo(() => {
    const m = new Map<string, SlotJam>();
    for (const b of p.grid.baris) {
      for (const h of p.grid.hari) {
        const s = b.slot[h];
        if (s) m.set(s.id, s);
      }
    }
    return m;
  }, [p.grid]);

  const [seret, setSeret] = useState<StateSeret | null>(null);
  const bersihRef = useRef<(() => void) | null>(null);
  const abaikanKlikRef = useRef(false);
  const konteksRef = useRef({
    petaSlot,
    sel,
    evaluasiSeret: p.evaluasiSeret,
    onJatuhSeret: p.onJatuhSeret,
  });

  useEffect(() => {
    konteksRef.current = {
      petaSlot,
      sel,
      evaluasiSeret: p.evaluasiSeret,
      onJatuhSeret: p.onJatuhSeret,
    };
  }, [petaSlot, sel, p.evaluasiSeret, p.onJatuhSeret]);

  const hentikanSeret = useCallback(() => {
    bersihRef.current?.();
    bersihRef.current = null;
    setSeret(null);
  }, []);

  useEffect(() => () => {
    bersihRef.current?.();
    bersihRef.current = null;
  }, []);

  useEffect(() => {
    if (!p.bisaSeret || p.sedangMenyimpan) {
      hentikanSeret();
    }
  }, [p.bisaSeret, p.sedangMenyimpan, hentikanSeret]);

  const evaluasiSemuaSlot = useMemo(() => {
    const peta = new Map<string, EvaluasiSeret>();
    if (!seret) return peta;
    for (const s of petaSlot.values()) {
      if (s.jenis !== 'PELAJARAN') continue;
      const isi = sel.get(s.id);
      const ev = p.evaluasiSeret
        ? p.evaluasiSeret(seret.sumber, s, isi)
        : s.id === seret.sumber.id_slot_jam
          ? ({ status: 'asal' } as const)
          : isi
            ? ({ status: 'tukar' } as const)
            : ({ status: 'pindah' } as const);
      peta.set(s.id, ev);
    }
    return peta;
  }, [seret, petaSlot, sel, p.evaluasiSeret]);

  const mulaiPotensiSeret = (e: ReactPointerEvent<HTMLElement>, sumber: JadwalPelajaran, dariPegangan: boolean) => {
    if (!p.bisaSeret || p.sedangMenyimpan) return;
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Pada layar sentuh, seret lewat pegangan sudut kanan atas agar gulir tabel tetap lancar dan ketukan membuka dialog.
    if (e.pointerType === 'touch' && !dariPegangan) return;
    if (dariPegangan) e.stopPropagation();

    bersihRef.current?.();
    const pointerId = e.pointerId;
    const asalX = e.clientX;
    const asalY = e.clientY;
    let aktif = false;
    let slotIdTerakhir: string | null = sumber.id_slot_jam;

    const bersihkan = () => {
      window.removeEventListener('pointermove', saatGerak);
      window.removeEventListener('pointerup', saatLepas);
      window.removeEventListener('pointercancel', saatBatal);
      window.removeEventListener('keydown', saatTombol);
      document.body.classList.remove('sedang-seret-jadwal');
      if (bersihRef.current === bersihkan) bersihRef.current = null;
      setSeret(null);
    };

    const saatGerak = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!aktif) {
        if (!melewatiAmbangSeret(ev.clientX - asalX, ev.clientY - asalY)) return;
        aktif = true;
        document.body.classList.add('sedang-seret-jadwal');
        window.getSelection?.()?.removeAllRanges?.();
      }
      ev.preventDefault();
      slotIdTerakhir = cariSlotDiTitik(ev.clientX, ev.clientY);
      setSeret({ sumber, x: ev.clientX, y: ev.clientY, slotIdTujuan: slotIdTerakhir });
    };

    const saatLepas = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const sempatAktif = aktif;
      const slotId = sempatAktif ? (cariSlotDiTitik(ev.clientX, ev.clientY) ?? slotIdTerakhir) : null;
      bersihkan();
      if (!sempatAktif) return;

      // Cegah event click sintetis sesudah pointerup agar dialog edit tidak ikut terbuka.
      abaikanKlikRef.current = true;
      window.setTimeout(() => { abaikanKlikRef.current = false; }, 0);

      if (!slotId) return;
      const { petaSlot: ps, sel: petaIsi, evaluasiSeret: evalFn, onJatuhSeret: jatuhFn } = konteksRef.current;
      const slotTujuan = ps.get(slotId);
      if (!slotTujuan || slotTujuan.jenis !== 'PELAJARAN' || slotTujuan.id === sumber.id_slot_jam) return;
      const isiTujuan = petaIsi.get(slotTujuan.id);
      const evaluasi: EvaluasiSeret = evalFn
        ? evalFn(sumber, slotTujuan, isiTujuan)
        : isiTujuan
          ? { status: 'tukar' }
          : { status: 'pindah' };
      jatuhFn?.({ sumber, slotTujuan, isiTujuan, evaluasi });
    };

    const saatBatal = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      bersihkan();
    };

    const saatTombol = (ev: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape') bersihkan();
    };

    bersihRef.current = bersihkan;
    window.addEventListener('pointermove', saatGerak, { passive: false });
    window.addEventListener('pointerup', saatLepas);
    window.addEventListener('pointercancel', saatBatal);
    window.addEventListener('keydown', saatTombol);
  };

  const slotTujuanAktif = seret?.slotIdTujuan ? petaSlot.get(seret.slotIdTujuan) : undefined;
  const isiTujuanAktif = slotTujuanAktif ? sel.get(slotTujuanAktif.id) : undefined;
  const evaluasiTujuanAktif = slotTujuanAktif ? evaluasiSemuaSlot.get(slotTujuanAktif.id) : undefined;
  const posGhost = seret
    ? posisiGhost(
      seret.x,
      seret.y,
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' ? window.innerHeight : 720,
    )
    : null;

  return (
    <div className="cetak-lanskap">
      <CTable bordered small responsive className="grid-jadwal mb-0 align-middle" style={{ tableLayout: 'fixed', minWidth: 80 + p.grid.hari.length * 105 }}>
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell className="grid-jadwal-jam" style={{ width: 70 }}>Jam ke</CTableHeaderCell>
            {p.grid.hari.map((h) => <CTableHeaderCell key={h} className="text-center">{namaHari(h)}</CTableHeaderCell>)}
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {p.grid.baris.map((b) => (
            <CTableRow key={b.jam_ke}>
              <CTableHeaderCell className="small text-center">{b.jam_ke}</CTableHeaderCell>
              {p.grid.hari.map((h) => {
                const s = b.slot[h];
                if (!s) {
                  return (
                    <CTableDataCell
                      key={h}
                      className="bg-white"
                      title={p.bisaKlik ? 'Tidak ada slot jam pelajaran' : undefined}
                    />
                  );
                }
                if (s.jenis === 'ISTIRAHAT') {
                  return (
                    <CTableDataCell
                      key={h}
                      className="bg-body-tertiary text-body-secondary small text-center fw-medium"
                      title={rentangJam(s)}
                    >
                      Istirahat
                    </CTableDataCell>
                  );
                }
                const isi = sel.get(s.id);
                const klik = p.bisaKlik && p.onKlik ? () => p.onKlik?.(s, isi) : undefined;
                const bisaSeretSel = Boolean(p.bisaSeret && isi && !p.sedangMenyimpan);
                const ev = seret ? evaluasiSemuaSlot.get(s.id) : undefined;
                const adalahAsal = seret !== null && isi?.id === seret.sumber.id;
                const sedangDiHover = seret !== null && seret.slotIdTujuan === s.id;
                const adalahBentrok = seret !== null && !adalahAsal && ev?.status === 'bentrok';

                const kelasSel = ['small'];
                if (!isi && !sedangDiHover && !adalahBentrok) kelasSel.push('bg-white');
                if (!seret && isi && p.sorot?.(isi)) kelasSel.push('table-success');
                if (bisaSeretSel) kelasSel.push('sel-jadwal-bisa-seret');
                if (adalahAsal) kelasSel.push('sel-jadwal-asal');
                if (adalahBentrok) {
                  kelasSel.push('table-danger', 'sel-jadwal-bentrok');
                  if (sedangDiHover) kelasSel.push('sel-jadwal-tujuan-bentrok');
                } else if (sedangDiHover && ev?.status === 'pindah') {
                  kelasSel.push('table-primary', 'sel-jadwal-tujuan-pindah');
                } else if (sedangDiHover && ev?.status === 'tukar') {
                  kelasSel.push('table-info', 'sel-jadwal-tujuan-tukar');
                }

                const judulSel = adalahBentrok && ev?.alasan ? ev.alasan : rentangJam(s);
                const tanganiKlik = klik
                  ? () => {
                    if (abaikanKlikRef.current) return;
                    klik();
                  }
                  : undefined;
                const tanganiKeyDown = klik
                  ? (e: KeyboardEvent<HTMLTableCellElement>) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      klik();
                    }
                  }
                  : undefined;

                return (
                  <CTableDataCell
                    key={h}
                    data-slot-id={s.id}
                    className={kelasSel.join(' ')}
                    onClick={tanganiKlik}
                    onKeyDown={tanganiKeyDown}
                    onPointerDown={bisaSeretSel && isi ? (e) => mulaiPotensiSeret(e, isi, false) : undefined}
                    role={klik ? 'button' : undefined}
                    tabIndex={klik ? 0 : undefined}
                    aria-label={klik
                      ? isi
                        ? `${namaHari(s.hari)} jam ke-${s.jam_ke}, ${isi.nama_mapel}, ${isi.nama_guru}. Klik atau tekan Enter untuk ubah${bisaSeretSel ? ', atau geser untuk memindahkan' : ''}.`
                        : `${namaHari(s.hari)} jam ke-${s.jam_ke}, kosong. Klik atau tekan Enter untuk isi.`
                      : undefined}
                    style={{ cursor: bisaSeretSel ? undefined : klik ? 'pointer' : undefined, height: 64 }}
                    title={judulSel}
                  >
                    {isi ? (
                      <>
                        {bisaSeretSel && (
                          <span
                            className="grid-jadwal-pegangan d-print-none"
                            aria-hidden="true"
                            title="Geser untuk pindah atau tukar jadwal"
                            onPointerDown={(e) => mulaiPotensiSeret(e, isi, true)}
                          >
                            <CIcon icon={cilMove} size="sm" />
                          </span>
                        )}
                        <div className={`fw-semibold text-truncate${bisaSeretSel ? ' pe-3' : ''}`}>{isi.nama_mapel}</div>
                        <div className="text-truncate">{p.sudut === 'rombel' ? isi.nama_guru : p.sudut === 'guru' ? isi.nama_rombel : `${isi.nama_rombel} · ${isi.nama_guru}`}</div>
                        <div className="text-body-secondary text-truncate">{isi.nama_ruangan ?? 'Ruang belum ditentukan'}</div>
                      </>
                    ) : adalahBentrok ? (
                      <span className="text-danger fw-semibold">Bentrok</span>
                    ) : sedangDiHover && ev?.status === 'pindah' ? (
                      <span className="text-primary fw-semibold">Lepas di sini</span>
                    ) : (
                      <span className="text-body-secondary">{klik ? '+ isi' : ''}</span>
                    )}
                  </CTableDataCell>
                );
              })}
            </CTableRow>
          ))}
        </CTableBody>
      </CTable>

      {seret && posGhost && (
        <div
          className={`grid-jadwal-ghost d-print-none ${
            evaluasiTujuanAktif?.status === 'bentrok'
              ? 'grid-jadwal-ghost-bentrok'
              : evaluasiTujuanAktif?.status === 'tukar'
                ? 'grid-jadwal-ghost-tukar'
                : ''
          }`}
          style={{ left: posGhost.left, top: posGhost.top }}
          aria-live="polite"
        >
          <div className="fw-semibold small text-truncate">{seret.sumber.nama_mapel}</div>
          <div className="small text-body-secondary text-truncate">{seret.sumber.nama_guru}</div>
          <div className="mt-1">
            {evaluasiTujuanAktif?.status === 'bentrok' ? (
              <CBadge color="danger" className="text-wrap text-start">
                Bentrok · {evaluasiTujuanAktif.alasan}
              </CBadge>
            ) : evaluasiTujuanAktif?.status === 'pindah' && slotTujuanAktif ? (
              <CBadge color="primary">
                Pindah ke {namaHari(slotTujuanAktif.hari)} jam ke-{slotTujuanAktif.jam_ke}
              </CBadge>
            ) : evaluasiTujuanAktif?.status === 'tukar' && isiTujuanAktif ? (
              <CBadge color="info">
                Tukar dengan {isiTujuanAktif.nama_mapel}
              </CBadge>
            ) : (
              <span className="small text-body-secondary">Geser ke sel tujuan (Esc batal)</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
