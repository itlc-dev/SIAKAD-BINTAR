export interface PerambanMinimal {
  close(): Promise<void>;
  on(event: 'disconnected', listener: () => void): unknown;
}

/** Membaca bilangan bulat env dalam rentang [min, maks]. Kosong atau tidak sah jatuh ke bawaan. */
export function bacaAngkaEnv(nilai: string | undefined, bawaan: number, min: number, maks: number): number {
  const teks = nilai?.trim();
  if (!teks) return bawaan;
  const n = Number(teks);
  if (!Number.isInteger(n) || n < min) return bawaan;
  return Math.min(n, maks);
}

interface Slot<B extends PerambanMinimal> {
  janji: Promise<B>;
  aktif: number;
  dipakai: number;
  pensiun: boolean;
}

/**
 * Satu Chromium dipakai ulang antar job (peluncuran mahal), lalu didaur ulang otomatis setelah `maksJob` pemakaian
 * agar RSS Chromium tidak merayap naik saat cetak rapor massal. Aman untuk concurrency > 1: browser yang dipensiunkan
 * baru ditutup setelah seluruh job yang sedang memakainya selesai.
 */
export class SiklusPeramban<B extends PerambanMinimal> {
  private saatIni: Slot<B> | null = null;
  private readonly pensiunan = new Set<Slot<B>>();

  constructor(
    private readonly luncurkan: () => Promise<B>,
    private readonly maksJob = 200,
    private readonly catat: (pesan: string) => void = () => undefined,
  ) {}

  private ambilSlot(): Slot<B> {
    if (!this.saatIni) {
      const slot: Slot<B> = {
        janji: this.luncurkan()
          .then((b) => {
            b.on('disconnected', () => {
              if (this.saatIni === slot) this.saatIni = null;
              this.pensiunan.delete(slot);
            });
            return b;
          })
          .catch((e) => {
            if (this.saatIni === slot) this.saatIni = null;
            this.pensiunan.delete(slot);
            throw e;
          }),
        aktif: 0,
        dipakai: 0,
        pensiun: false,
      };
      this.saatIni = slot;
    }
    return this.saatIni;
  }

  async pakai<T>(fn: (browser: B) => Promise<T>): Promise<T> {
    const slot = this.ambilSlot();
    slot.aktif++;
    slot.dipakai++;
    if (this.maksJob > 0 && slot.dipakai >= this.maksJob && this.saatIni === slot) {
      slot.pensiun = true;
      this.saatIni = null;
      this.pensiunan.add(slot);
    }
    try {
      const b = await slot.janji;
      return await fn(b);
    } finally {
      slot.aktif--;
      if (slot.pensiun && slot.aktif === 0) {
        this.pensiunan.delete(slot);
        this.catat(`daur ulang Chromium setelah ${slot.dipakai} job`);
        await slot.janji.then((b) => b.close()).catch(() => undefined);
      }
    }
  }

  async tutupSemua(): Promise<void> {
    const semua = [this.saatIni, ...this.pensiunan].filter((s): s is Slot<B> => s !== null);
    this.saatIni = null;
    this.pensiunan.clear();
    await Promise.all(semua.map((s) => s.janji.then((b) => b.close()).catch(() => undefined)));
  }
}
