import { CsvError, CsvStreamParser } from './csv-parser';

function urai(...potongan: string[]): string[][] {
  const hasil: string[][] = [];
  const p = new CsvStreamParser((cells) => hasil.push(cells));
  for (const t of potongan) p.write(t);
  p.end();
  return hasil;
}

describe('CsvStreamParser', () => {
  it('membaca baris sederhana dengan pemisah koma, CRLF, dan tanpa baris baru di akhir', () => {
    expect(urai('a,b,c\r\n1,2,3\r\n4,5,6')).toEqual([['a', 'b', 'c'], ['1', '2', '3'], ['4', '5', '6']]);
  });

  it('mengenali pemisah titik koma (Excel Indonesia) dan tab dari baris header', () => {
    expect(urai('nisn;nama\n1;Budi, S.\n')).toEqual([['nisn', 'nama'], ['1', 'Budi, S.']]);
    expect(urai('nisn\tnama\n1\tBudi\n')).toEqual([['nisn', 'nama'], ['1', 'Budi']]);
  });

  it('membuang BOM UTF-8 di awal berkas', () => {
    expect(urai('\uFEFFnisn,nama\n1,Budi')).toEqual([['nisn', 'nama'], ['1', 'Budi']]);
  });

  it('sel berkutip: pemisah, baris baru, dan kutip ganda di dalamnya', () => {
    expect(urai('a,b\n"x,y","baris1\nbaris2"\n"dia bilang ""halo""",z\n')).toEqual([
      ['a', 'b'], ['x,y', 'baris1\nbaris2'], ['dia bilang "halo"', 'z'],
    ]);
  });

  it('sel kosong dipertahankan dan baris kosong dilewati', () => {
    expect(urai('a,b,c\n\n1,,3\n,,\n\n')).toEqual([['a', 'b', 'c'], ['1', '', '3'], ['', '', '']]);
    expect(urai('a,b\n"",x\n')).toEqual([['a', 'b'], ['', 'x']]);
  });

  it('tahan terhadap pemotongan di mana pun, termasuk di tengah kutip dan di antara CR dan LF', () => {
    const teks = 'nisn,nama,ket\r\n1,"Bu""di","a\r\nb"\r\n2,Sari,\r\n';
    const utuh = urai(teks);
    for (let i = 1; i < teks.length; i++) expect(urai(teks.slice(0, i), teks.slice(i))).toEqual(utuh);
    for (let i = 0; i < teks.length; i++) expect(urai(...teks.split('').slice(0, i), teks.slice(i))).toEqual(utuh);
    expect(utuh).toEqual([['nisn', 'nama', 'ket'], ['1', 'Bu"di', 'a\r\nb'], ['2', 'Sari', '']]);
  });

  it('nomor baris dihitung dari header = 1 dan melewati baris kosong', () => {
    const nomor: number[] = [];
    const p = new CsvStreamParser((_c, n) => nomor.push(n));
    p.write('a\n\n1\n2\n');
    p.end();
    expect(nomor).toEqual([1, 2, 3]);
  });

  it('kutip yang tidak ditutup sampai akhir berkas ditolak', () => {
    expect(() => urai('a,b\n1,"tidak ditutup\n2,3')).toThrow(CsvError);
  });

  it('berkas kosong atau hanya spasi baris tidak menghasilkan baris', () => {
    expect(urai('')).toEqual([]);
    expect(urai('\n\r\n')).toEqual([]);
  });
});
