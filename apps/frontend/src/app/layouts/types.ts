import type { ReactNode } from 'react';
import type { RouteDef } from '../routes.config';

/** Semua layout portal menerima halaman yang dibuka (untuk menu dan breadcrumb) dan isinya. */
export interface LayoutProps {
  def: RouteDef;
  children: ReactNode;
}
