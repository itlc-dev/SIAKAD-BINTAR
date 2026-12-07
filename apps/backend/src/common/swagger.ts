import type { INestApplication } from '@nestjs/common';
import { applyDecorators } from '@nestjs/common';
import { ApiDefaultResponse, ApiExtraModels, ApiOkResponse, ApiProperty, DocumentBuilder, SwaggerModule, getSchemaPath } from '@nestjs/swagger';
import type { Type } from '@nestjs/common';

/** Nama skema keamanan di dokumen OpenAPI. Dipakai @ApiBearerAuth() dan @ApiSecurity(). */
export const SKEMA_BEARER = 'bearer';
export const SKEMA_JENJANG = 'X-Jenjang';

/** Swagger tidak boleh terbuka di production (F1-07). Nilai env dibaca saat dipanggil agar mudah diuji. */
export const swaggerAktif = (env: string | undefined = process.env.NODE_ENV) => env !== 'production';

/** Skema envelope `ApiResponse<T>` (CLAUDE.md §3.1). */
const envelope = (data: Record<string, unknown>, withMeta: boolean) => ({
  type: 'object',
  required: ['success', 'message', 'data', 'meta', 'errors'],
  properties: {
    success: { type: 'boolean', example: true },
    message: { type: 'string', example: 'OK' },
    data,
    meta: withMeta ? { $ref: getSchemaPath(MetaDoc) } : { nullable: true, example: null },
    errors: { nullable: true, example: null },
  },
});

/** Dokumen untuk `ApiMeta` (paginasi), hanya untuk skema OpenAPI. */
export class MetaDoc {
  @ApiProperty({ example: 1 }) page!: number;
  @ApiProperty({ example: 20 }) limit!: number;
  @ApiProperty({ example: 0 }) total!: number;
  @ApiProperty({ example: 0 }) total_pages!: number;
}

interface OpsiEnvelope {
  /** Kelas dokumen payload. Larik: `[Kelas]`. Tanpa isi = `data: null`. */
  data?: Type<unknown> | [Type<unknown>];
  /** Tambahkan `meta` paginasi (untuk daftar). */
  paged?: boolean;
  description?: string;
}

/** Respons sukses berbentuk envelope, ditambah respons galat standar. */
export function ApiEnvelope({ data, paged = false, description = 'Berhasil' }: OpsiEnvelope = {}) {
  const isArray = Array.isArray(data);
  const cls = isArray ? data[0] : data;
  const dataSchema: Record<string, unknown> = cls
    ? isArray
      ? { type: 'array', items: { $ref: getSchemaPath(cls) } }
      : { $ref: getSchemaPath(cls) }
    : { nullable: true, example: null };
  return applyDecorators(
    ApiExtraModels(MetaDoc, ...(cls ? [cls] : [])),
    ApiOkResponse({ description, schema: envelope(dataSchema, paged) }),
    ApiDefaultResponse({
      description: 'Galat (400, 401, 403, 404, 409, 422, 423, 429, 503). `errors[]` terisi untuk validasi per field.',
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Validasi gagal' },
          data: { nullable: true, example: null },
          meta: { nullable: true, example: null },
          errors: {
            nullable: true,
            type: 'array',
            items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } },
          },
        },
      },
    }),
  );
}

/** Pasang Swagger UI di `/docs` (JSON di `/docs-json`). Tidak melakukan apa pun di production. */
export function setupSwagger(app: INestApplication, env?: string): boolean {
  if (!swaggerAktif(env)) return false;
  const config = new DocumentBuilder()
    .setTitle('SIAKAD-BINTAR API')
    .setVersion('3.0.0')
    .setDescription(
      [
        'Semua respons memakai envelope `{ success, message, data, meta, errors }`.',
        '',
        '- **Autentikasi:** `Authorization: Bearer <access_token>` (dari `POST /auth/login`).',
        '- **Jenjang:** route data jenjang wajib header `X-Jenjang` (SD, SMP, MTS, SMA, SMKTR, SMKBM, DEMO) dan user harus punya akses ke jenjang itu. Route yayasan (`/auth`, `/users`, `/health`) tidak memakainya.',
        '- **Objek SQL:** deskripsi tiap operasi diawali `SQL:` dan menyebut tabel, fungsi, atau trigger yang dipakai (peta layar → endpoint → objek SQL, `docs/02_arsitektur/API_AND_DB_LOGIC.md` §1).',
      ].join('\n'),
    )
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, SKEMA_BEARER)
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-Jenjang', description: 'Jenjang aktif: SD | SMP | MTS | SMA | SMKTR | SMKBM | DEMO' }, SKEMA_JENJANG)
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config), {
    swaggerOptions: { persistAuthorization: true },
  });
  return true;
}
