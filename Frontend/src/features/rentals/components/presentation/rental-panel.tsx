import { type ReactNode } from 'react';
import { TeremCard } from '@/shared/ui/terem-card';

export function RentalPanel({ children }: { children: ReactNode }) {
  return <TeremCard>{children}</TeremCard>;
}
