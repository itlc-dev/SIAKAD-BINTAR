/**
 * Parser CSV bertahap (RFC 4180 dengan pemisah , ; atau tab). Menerima potongan teks, memanggil `onBaris` per baris utuh.
 * Menangani BOM, CRLF, sel berkutip dengan pemisah/baris baru di dalamnya, dan tanda kutip ganda ("") di dalam kutipan.
 * Baris kosong dilewati. Pemisah dikenali dari baris pertama (header).
 */
export class CsvStreamParser {
  private delimiter: string | null = null;
  private sel = '';
  private baris: string[] = [];
  private dalamKutip = false;
  /** Kutip penutup baru saja terbaca: karakter berikutnya yang `"` berarti kutip ganda (literal). */
  private kutipTertunda = false;
  private awal = true;
  private belumDecide = '';
  private noBaris = 0;

  constructor(private readonly onBaris: (cells: string[], noBaris: number) => void) {}

  write(teks: string): void {
    if (!teks) return;
    if (this.delimiter === null) {
      this.belumDecide += teks;
      // Pemisah ditentukan setelah header utuh (sampai baris baru pertama) atau pada end() untuk berkas satu baris.
      if (!/[\r\n]/.test(this.belumDecide)) return;
      const lengkap = this.belumDecide;
      this.belumDecide = '';
      this.delimiter = CsvStreamParser.kenaliPemisah(lengkap);
      this.proses(lengkap);
      return;
    }
    this.proses(teks);
  }

  end(): void {
    if (this.delimiter === null) {
      const sisa = this.belumDecide;
      this.belumDecide = '';
      this.delimiter = CsvStreamParser.kenaliPemisah(sisa);
      this.proses(sisa);
    }
    if (this.dalamKutip) throw new CsvError('Tanda kutip dibuka tetapi tidak ditutup sampai akhir berkas');
    this.akhiriBaris();
  }

  private static kenaliPemisah(awal: string): string {
    const header = awal.split(/\r\n|\n|\r/, 1)[0] ?? '';
    const hitung = (c: string) => header.split(c).length - 1;
    const kandidat: [string, number][] = [[',', hitung(',')], [';', hitung(';')], ['\t', hitung('\t')]];
    kandidat.sort((a, b) => b[1] - a[1]);
    return kandidat[0]![1] > 0 ? kandidat[0]![0] : ',';
  }

  private proses(teks: string): void {
    const d = this.delimiter!;
    for (let i = 0; i < teks.length; i++) {
      const c = teks[i]!;
      if (this.awal) {
        this.awal = false;
        if (c === '\uFEFF') continue; // BOM
      }
      if (this.kutipTertunda) {
        this.kutipTertunda = false;
        if (c === '"') { this.sel += '"'; continue; }
        this.dalamKutip = false; // kutip tadi penutup
      }
      if (this.dalamKutip) {
        if (c === '"') this.kutipTertunda = true;
        else this.sel += c;
        continue;
      }
      if (c === '"' && this.sel === '') { this.dalamKutip = true; continue; }
      if (c === d) { this.baris.push(this.sel); this.sel = ''; continue; }
      if (c === '\r' || c === '\n') {
        if (c === '\r' && teks[i + 1] === '\n') i++;
        // CR di ujung potongan dan LF di potongan berikutnya menghasilkan satu baris kosong tambahan, yang dilewati.
        this.akhiriBaris();
        continue;
      }
      this.sel += c;
    }
  }

  private akhiriBaris(): void {
    // Kutip penutup di ujung berkas atau baris.
    if (this.kutipTertunda) { this.kutipTertunda = false; this.dalamKutip = false; }
    if (this.baris.length === 0 && this.sel === '') return; // baris kosong
    this.baris.push(this.sel);
    this.sel = '';
    const cells = this.baris;
    this.baris = [];
    this.noBaris++;
    this.onBaris(cells, this.noBaris);
  }
}

export class CsvError extends Error {}
