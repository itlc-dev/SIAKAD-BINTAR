import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DataTable, halamanTerkoreksi, type DataTableProps } from './DataTable';

interface Baris { id: string; nama: string }
const kolom = [{ judul: 'Nama', sel: (b: Baris) => b.nama }];
const dasar: DataTableProps<Baris> = {
  kolom, baris: [], total: 0, halaman: 1, batas: 10, cari: '', kunci: (b) => b.id,
  onHalaman: () => undefined, onBatas: () => undefined, onCari: () => undefined,
};
const html = (p: Partial<DataTableProps<Baris>>) => renderToStaticMarkup(<DataTable {...dasar} {...p} />);

describe('DataTable', () => {
  it('data kosong menampilkan pesan dan ringkasan 0', () => {
    const h = html({});
    expect(h).toContain('Tidak ada data yang ditampilkan');
    expect(h).toContain('Menampilkan 0 sampai 0 dari 0 data');
  });

  it('nomor urut mengikuti halaman (halaman 3, 10 per halaman → mulai 21)', () => {
    const h = html({ baris: [{ id: 'a', nama: 'Adit' }, { id: 'b', nama: 'Bima' }], total: 57, halaman: 3 });
    expect(h).toContain('Menampilkan 21 sampai 30 dari 57 data');
    expect(h).toContain('>21<');
    expect(h).toContain('>22<');
    expect(h).toContain('Adit');
  });

  it('halaman terakhir: akhir dibatasi total', () => {
    const h = html({ baris: [{ id: 'a', nama: 'Adit' }], total: 57, halaman: 6 });
    expect(h).toContain('Menampilkan 51 sampai 57 dari 57 data');
  });

  it('tanpaCari menyembunyikan kolom cari', () => {
    expect(html({})).toContain('Cari:');
    expect(html({ tanpaCari: true })).not.toContain('Cari:');
  });

  it('BUG-018: halamanTerkoreksi memindahkan halaman yang melewati jumlah halaman ke halaman terakhir', () => {
    expect(halamanTerkoreksi(2, 10, 10)).toBe(1); // 11 data → 10 data setelah hapus, halaman 2 tidak ada lagi
    expect(halamanTerkoreksi(5, 57, 10)).toBe(5);
    expect(halamanTerkoreksi(9, 57, 10)).toBe(6);
  });

  it('BUG-018: total 0 tidak dikoreksi (data belum dimuat atau memang kosong)', () => {
    expect(halamanTerkoreksi(3, 0, 10)).toBe(3);
  });
});
