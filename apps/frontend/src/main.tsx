import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Jenjang } from '@siakad/shared-types';
import { jenjangAwal, pasangTema } from './app/tema';
import { AppShell } from './components/ui/AppShell';
import { SiswaDaftarPage } from './features/siswa/pages/SiswaDaftarPage';
import './styles/theme.scss';
import './styles/tokens.css';
import './styles/theme-jenjang.css';

pasangTema(jenjangAwal());

function Spike() {
  const [jenjang, setJenjang] = useState<Jenjang>(jenjangAwal);
  return (
    <AppShell
      jenjang={jenjang}
      onJenjang={(j) => { pasangTema(j); setJenjang(j); }}
      breadcrumb={['Beranda', 'Data Master', 'Siswa']}
    >
      <SiswaDaftarPage />
    </AppShell>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Spike />
  </StrictMode>,
);
