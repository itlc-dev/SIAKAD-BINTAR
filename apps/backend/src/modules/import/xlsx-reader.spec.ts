import { deflateRawSync } from 'node:zlib';
import { buatXlsx, buatZip } from '../../../test/xlsx-fixture';
import { bacaXlsx, XlsxError } from './xlsx-reader';

describe('bacaXlsx', () => {
  it('membaca sel per kolom dengan nomor baris Excel yang asli', () => {
    const hasil = bacaXlsx(buatXlsx([['Judul'], [], ['No', 'Nama', 'NISN'], ['1', 'Siswa Uji Satu', '0102136638']], { barisAwal: 3 }));
    expect(hasil.map((b) => b.no)).toEqual([3, 5, 6]); // baris kosong (4) dibuang, nomor tetap nomor Excel
    expect(hasil[2]!.sel).toEqual(['1', 'Siswa Uji Satu', '0102136638']);
  });

  it('sel kosong di tengah mempertahankan posisi kolom', () => {
    const [b] = bacaXlsx(buatXlsx([['A', null, 'C', null, 'E']]));
    expect(b!.sel).toEqual(['A', '', 'C', '', 'E']);
  });

  it('membuka entitas XML dan membaca teks inline', () => {
    const [b] = bacaXlsx(buatXlsx([['Toko "Maju" & Jaya <1>']], { inline: true }));
    expect(b!.sel[0]).toBe('Toko "Maju" & Jaya <1>');
  });

  it('menandai sel bertipe angka (nol di depan NISN hilang di Excel)', () => {
    const [b] = bacaXlsx(buatXlsx([['102136638', 102136638]]));
    expect([...b!.angka]).toEqual([1]); // kolom B angka; kolom A teks
    expect(b!.sel).toEqual(['102136638', '102136638']);
  });

  it('memakai lembar pertama yang tidak tersembunyi', () => {
    const [b] = bacaXlsx(buatXlsx([['data nyata']], { lembarPertamaTersembunyi: true }));
    expect(b!.sel[0]).toBe('data nyata');
  });

  it('bagian ZIP tanpa kompresi (stored) tetap terbaca', () => {
    const zip = buatZip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>ok</t></is></c></row></sheetData></worksheet>',
    }, { simpan: true });
    expect(bacaXlsx(zip)[0]!.sel).toEqual(['ok']);
  });

  it.each([
    ['kosong', Buffer.alloc(0), /kosong/],
    ['bukan xlsx', Buffer.from('nisn,nama\n1,a\n'), /bukan \.xlsx/],
    ['.xls lama', Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]), /bukan \.xlsx/],
  ])('menolak berkas %s dengan pesan yang bisa dibaca', (_nama, buf, pola) => {
    expect(() => bacaXlsx(buf)).toThrow(XlsxError);
    expect(() => bacaXlsx(buf)).toThrow(pola);
  });

  it('menolak ZIP tanpa buku kerja', () => {
    expect(() => bacaXlsx(buatZip({ 'readme.txt': 'halo' }))).toThrow(/buku kerja/);
  });

  it('menolak bagian yang isinya jauh melebihi ukuran yang diumumkan (zip bomb)', () => {
    const bom = Buffer.alloc(3 * 1024 * 1024); // 3 MB nol, terkompresi menjadi beberapa KB
    expect(deflateRawSync(bom).length).toBeLessThan(10_000);
    const berkas = buatZip({ 'xl/workbook.xml': bom }, { ukuranAsliPalsu: 100 });
    expect(() => bacaXlsx(berkas)).toThrow(/rusak atau terlalu besar/);
  });

  it('lembar tanpa sel berisi ditolak', () => {
    expect(() => bacaXlsx(buatXlsx([[null], []]))).toThrow(/kosong/);
  });
});
