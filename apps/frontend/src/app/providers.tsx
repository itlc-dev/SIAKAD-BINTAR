import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { DialogProvider } from '../components/ui/Dialogs';
import { useSesi } from '../features/auth/sesi';
import { queryClient } from '../lib/query-client';

export function Providers({ children }: { children: ReactNode }) {
  // Boot (PLAN §6.1): pulihkan sesi dari refresh token sekali saat aplikasi dimuat.
  useEffect(() => {
    void useSesi.getState().pulihkan();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <DialogProvider>{children}</DialogProvider>
    </QueryClientProvider>
  );
}
