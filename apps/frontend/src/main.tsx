import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { pasangTema } from './app/host';
import { Providers } from './app/providers';
import { router } from './app/router';
import './styles/theme.scss';
import '../../../design/tokens.css'; // token terpusat di design/ (F1-10)
import './styles/theme-jenjang.css';

async function boot() {
  // Mock hanya di dev (PLAN §3). Dimuat dinamis agar msw tidak ikut ke bundel produksi.
  if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_MSW === 'true') {
    const { worker } = await import('./mocks/browser');
    await worker.start({ onUnhandledFrame: 'bypass' });
  }
  pasangTema();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Providers>
        <Suspense fallback={null}>
          <RouterProvider router={router} />
        </Suspense>
      </Providers>
    </StrictMode>,
  );
}

void boot();
