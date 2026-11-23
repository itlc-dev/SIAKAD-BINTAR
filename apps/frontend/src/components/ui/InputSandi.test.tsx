import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormBuilder } from './FormBuilder';
import { InputSandi } from './InputSandi';

describe('InputSandi (BUG-090)', () => {
  it('merender input tipe password dengan tombol Tampilkan dan awalan opsional', () => {
    const html = renderToStaticMarkup(
      <InputSandi id="sandi" value="rahasia" onChange={() => undefined} awalan={<span>ikon</span>} placeholder="Kata sandi" />,
    );
    expect(html).toContain('type="password"');
    expect(html).toContain('Tampilkan');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('<span>ikon</span>');
  });

  it('FormBuilder tipe password memakai InputSandi dengan tombol Tampilkan', () => {
    const html = renderToStaticMarkup(
      <FormBuilder
        fields={[{ nama: 'password', label: 'Kata Sandi', tipe: 'password', wajib: true }]}
        nilai={{ password: '' }}
        onUbah={() => undefined}
      />,
    );
    expect(html).toContain('type="password"');
    expect(html).toContain('Tampilkan');
  });
});
