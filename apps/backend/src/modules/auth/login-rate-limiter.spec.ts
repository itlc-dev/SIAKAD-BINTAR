import { LoginRateLimiter } from './login-rate-limiter';

describe('LoginRateLimiter', () => {
  it('mengizinkan 5 percobaan per menit per kunci, yang ke-6 ditolak', () => {
    const l = new LoginRateLimiter();
    let t = 0;
    l.sekarang = () => t;
    for (let i = 0; i < 5; i++) expect(l.izinkan('1.1.1.1|budi')).toBe(true);
    expect(l.izinkan('1.1.1.1|budi')).toBe(false);
    expect(l.izinkan('1.1.1.1|siti')).toBe(true); // kunci lain tidak terpengaruh
    t = 60_001;
    expect(l.izinkan('1.1.1.1|budi')).toBe(true); // jendela bergeser
  });
});
