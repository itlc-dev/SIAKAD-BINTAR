import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';

const COST = 10;

/** bcryptjs (JS murni): tidak butuh build native di image Docker (DEPLOYMENT.md §2 no. 13). */
@Injectable()
export class PasswordService {
  private dummy?: string;

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, COST);
  }

  verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  /**
   * Dipanggil saat user tidak ada atau tidak punya kata sandi, supaya waktu respons tidak membocorkan
   * apakah username terdaftar.
   */
  async tolakDenganWaktuSama(plain: string): Promise<false> {
    this.dummy ??= await bcrypt.hash('bukan-kata-sandi-siapa-pun', COST);
    await bcrypt.compare(plain, this.dummy);
    return false;
  }
}
