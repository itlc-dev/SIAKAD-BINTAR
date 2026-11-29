import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ResponseInterceptor } from './common/api-result';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JenjangScopeGuard, RolesGuard } from './common/guards/access';
import { JenjangMiddleware } from './common/middleware/jenjang.middleware';
import { AbsensiModule } from './modules/absensi/absensi.module';
import { ArsipModule } from './modules/arsip/arsip.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { GuruModule } from './modules/guru/guru.module';
import { HealthModule } from './modules/health/health.module';
import { ImportModule } from './modules/import/import.module';
import { InventarisModule } from './modules/inventaris/inventaris.module';
import { JadwalModule } from './modules/jadwal/jadwal.module';
import { KalenderModule } from './modules/kalender/kalender.module';
import { KelasModule } from './modules/kelas/kelas.module';
import { KeuanganModule } from './modules/keuangan/keuangan.module';
import { KurikulumModule } from './modules/kurikulum/kurikulum.module';
import { PengaduanModule } from './modules/pengaduan/pengaduan.module';
import { PengumumanModule } from './modules/pengumuman/pengumuman.module';
import { PenilaianModule } from './modules/penilaian/penilaian.module';
import { PerpustakaanModule } from './modules/perpustakaan/perpustakaan.module';
import { PpdbModule } from './modules/ppdb/ppdb.module';
import { PrestasiModule } from './modules/prestasi/prestasi.module';
import { QueueModule } from './modules/queue/queue.module';
import { RaporModule } from './modules/rapor/rapor.module';
import { SiswaModule } from './modules/siswa/siswa.module';
import { StorageModule } from './modules/storage/storage.module';
import { SuratModule } from './modules/surat/surat.module';
import { UjianModule } from './modules/ujian/ujian.module';
import { UserModule } from './modules/user/user.module';
import { YayasanModule } from './modules/yayasan/yayasan.module';
import { FiturDikunciGuard } from './common/guards/fitur-dikunci.guard';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard';
import { PrismaModule } from './prisma/prisma.module';

// Modul fitur: SATU baris import dan SATU entri di `imports`, urut abjad (docs/02_arsitektur/LOG_PERBAIKAN.md LP-09). Jangan ubah bagian lain.
@Module({
  imports: [AbsensiModule, ArsipModule, AuditModule, AuthModule, GuruModule, HealthModule, ImportModule, InventarisModule, JadwalModule, KalenderModule, KelasModule, KeuanganModule, KurikulumModule, PengaduanModule, PengumumanModule, PenilaianModule, PerpustakaanModule, PpdbModule, PrestasiModule, PrismaModule, QueueModule, RaporModule, SiswaModule, StorageModule, SuratModule, UjianModule, UserModule, YayasanModule],
  providers: [
    // Urutan APP_GUARD menentukan urutan eksekusi (CLAUDE.md §3.1): JWT, lalu jenjang, lalu role.
    // F3-14: fitur terkunci ditolak paling awal, termasuk route @Public().
    { provide: APP_GUARD, useClass: FiturDikunciGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: JenjangScopeGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // '{*path}' (bukan '*'): path-to-regexp v8 di Nest 12 menolak wildcard polos (LP-11).
    consumer.apply(JenjangMiddleware).forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
