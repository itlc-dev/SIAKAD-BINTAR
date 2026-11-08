import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api-client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Kesalahan 4xx tidak akan sembuh dengan diulang (PLAN §7.1).
      retry: (jumlah, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && jumlah < 2,
      refetchOnWindowFocus: false,
    },
  },
});
