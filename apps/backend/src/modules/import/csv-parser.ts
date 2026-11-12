/**
 * Parser CSV bertahap (RFC 4180 dengan pemisah , ; atau tab). Menerima potongan teks, memanggil `onBaris` per baris utuh.
 * Menangani BOM, CRLF, sel berkutip dengan pemisah/baris baru di dalamnya, dan tanda kutip ganda ("") di dalam kutipan.
 * Baris kosong dilewati. Pemisah dikenali dari baris pertama (header).
 *
 * `noBaris` adalah nomor baris FISIK tempat rekaman dimulai (header = 1), seperti yang dilihat operator di Excel atau editor
 * teks: baris kosong yang dilewati dan baris baru di dalam sel berkutip ikut dihitung (BUG-021). `\r\n`, `\n`, dan `\r`
 * masing-masing satu baris, juga saat `\r` dan `\n` terpotong di dua potongan berbeda.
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
  /** Nomor baris fisik posisi baca sekarang. */
  private garis = 1;
  /** Nomor baris fisik tempat rekaman yang sedang dibaca dimulai. */
  private awalRekaman = 1;
  /** Belum ada karakter rekaman yang terbaca sejak baris baru terakhir. */
  private rekamanBaru = true;
  /** Karakter sebelumnya `\r`: `\n` berikutnya adalah pasangan CRLF, bukan baris baru kedua. */
  private crSebelumnya = false;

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
      const barisBaru = c === '\r' || c === '\n';
      // LF setelah CR (di potongan yang sama atau berikutnya) = satu baris baru CRLF, tidak dihitung dua kali.
      const lfPasanganCr = c === '\n' && this.crSebelumnya;
      this.crSebelumnya = c === '\r';
      if (this.rekamanBaru && !barisBaru) {
        this.rekamanBaru = false;
        this.awalRekaman = this.garis;
      }
      if (this.kutipTertunda) {
        this.kutipTertunda = false;
        if (c === '"') { this.sel += '"'; continue; }
        this.dalamKutip = false; // kutip tadi penutup
      }
      if (this.dalamKutip) {
        if (c === '"') this.kutipTertunda = true;
        else {
          this.sel += c;
          if (barisBaru && !lfPasanganCr) this.garis++;
        }
        continue;
      }
      if (c === '"' && this.sel === '') { this.dalamKutip = true; continue; }
      if (c === d) { this.baris.push(this.sel); this.sel = ''; continue; }
      if (barisBaru) {
        if (lfPasanganCr) continue;
        this.akhiriBaris();
        this.garis++;
        this.rekamanBaru = true;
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
    this.onBaris(cells, this.awalRekaman);
  }
}

export class CsvError extends Error {}
