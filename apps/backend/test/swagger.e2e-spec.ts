import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupSwagger, swaggerAktif } from '../src/common/swagger';

async function buatApp(env: string, pasang = true): Promise<INestApplication> {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication();
  app.setGlobalPrefix('api/v1');
  if (pasang) setupSwagger(app, env);
  await app.init();
  return app;
}

describe('Swagger (F1-07)', () => {
  it('hanya aktif bila NODE_ENV bukan production', () => {
    expect(swaggerAktif('production')).toBe(false);
    expect(swaggerAktif('development')).toBe(true);
    expect(swaggerAktif('test')).toBe(true);
    expect(swaggerAktif(undefined)).toBe(true);
  });

  describe('di luar production', () => {
    let app: INestApplication;
    let doc: {
      paths: Record<string, Record<string, { description?: string; security?: unknown[]; tags?: string[]; summary?: string }>>;
      components: { securitySchemes: Record<string, unknown>; schemas: Record<string, unknown> };
    };

    beforeAll(async () => {
      app = await buatApp('development');
      doc = (await request(app.getHttpServer()).get('/docs-json').expect(200)).body;
    });
    afterAll(async () => app.close());

    it('mendokumentasikan route /auth, /users, dan /health dengan prefix api/v1', () => {
      const route = Object.keys(doc.paths);
      for (const p of ['/api/v1/auth/login', '/api/v1/auth/refresh', '/api/v1/auth/logout', '/api/v1/auth/me',
        '/api/v1/users', '/api/v1/users/{id}', '/api/v1/users/{id}/roles', '/api/v1/health']) {
        expect(route).toContain(p);
      }
    });

    it('setiap operasi memuat objek SQL di deskripsi', () => {
      const ops = Object.values(doc.paths).flatMap((m) => Object.values(m));
      expect(ops.length).toBeGreaterThanOrEqual(10);
      for (const op of ops) expect(op.description).toMatch(/^SQL: /);
    });

    it('setiap operasi bertag, dan judul berbentuk "METHOD /path" cocok dengan route aslinya (BUG-022)', () => {
      const salah: string[] = [];
      for (const [path, ops] of Object.entries(doc.paths)) {
        for (const [method, op] of Object.entries(ops)) {
          if (!op.tags?.length) salah.push(`${method.toUpperCase()} ${path}: tanpa tag`);
          const judul = op.summary?.match(/^(GET|POST|PUT|PATCH|DELETE) (\/\S*)/);
          if (!judul) continue;
          const asli = path.replace(/^\/api\/v1/, '').replace(/\{(\w+)\}/g, ':$1');
          if (judul[1] !== method.toUpperCase() || judul[2] !== asli) salah.push(`${method.toUpperCase()} ${path}: judul "${op.summary}"`);
        }
      }
      expect(salah).toEqual([]);
    });

    it('route jenjang baru USL-025 terdokumentasi dengan X-Jenjang; referensi role dan unit jenjang tanpa X-Jenjang', () => {
      const keamanan = (p: string, m: string) => doc.paths[p]?.[m]?.security;
      for (const [p, m] of [['/api/v1/rombel/{id}', 'get'], ['/api/v1/rombel/{id}/siswa', 'get'], ['/api/v1/orang-tua/{id}', 'patch']] as const) {
        expect(keamanan(p, m)).toEqual(expect.arrayContaining([{ bearer: [] }, { 'X-Jenjang': [] }]));
      }
      expect(keamanan('/api/v1/roles', 'get')).toEqual([{ bearer: [] }]);
      expect(keamanan('/api/v1/unit-jenjang', 'get')).toEqual([{ bearer: [] }]);
    });

    it('mendeklarasikan skema bearer dan X-Jenjang, dan route terlindungi memakai bearer', () => {
      expect(Object.keys(doc.components.securitySchemes)).toEqual(expect.arrayContaining(['bearer', 'X-Jenjang']));
      expect(doc.paths['/api/v1/auth/me'].get.security).toEqual([{ bearer: [] }]);
      expect(doc.paths['/api/v1/users'].get.security).toEqual([{ bearer: [] }]);
      expect(doc.paths['/api/v1/auth/login'].post.security).toBeUndefined();
    });

    it('menggambarkan envelope dan meta paginasi pada daftar user', () => {
      const ok = (doc.paths['/api/v1/users'].get as unknown as { responses: Record<string, { content: Record<string, { schema: { properties: Record<string, unknown> } }> }> })
        .responses['200'].content['application/json'].schema.properties;
      expect(Object.keys(ok)).toEqual(expect.arrayContaining(['success', 'message', 'data', 'meta', 'errors']));
      expect(JSON.stringify(ok.meta)).toContain('MetaDoc');
    });

    it('UI Swagger terbuka di /docs', async () => {
      await request(app.getHttpServer()).get('/docs').expect(200);
    });
  });

  describe('di production', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await buatApp('production');
    });
    afterAll(async () => app.close());

    it('tidak memasang /docs maupun /docs-json', async () => {
      await request(app.getHttpServer()).get('/docs').expect(404);
      await request(app.getHttpServer()).get('/docs-json').expect(404);
    });
  });
});
