import { UserProvider, ProfileController, createHttpProfileRepository } from '@/entities/user';
import { ThemePreferenceProvider } from '@/shared/theme/theme-preference-provider';
import { StatusBar } from 'expo-status-bar';
import { PickupPointProvider, httpPickupPointRepository } from '@/entities/pickup-point';
import type { ReactNode } from 'react';
import { AppErrorBoundary } from '@/shared/diagnostics/error-boundary';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { ProductProvider, demoProductRepository, getInitialProducts, CatalogProvider, httpCatalogRepository } from '@/entities/product';
import { RentalSessionProvider, createDemoRentalService } from '@/features/rentals';
import { useColorScheme } from '@/shared/hooks/use-color-scheme';
import { SessionController, SessionProvider, httpSessionApi, sessionStorage, useSession } from '@/entities/session';

const rentalService = createDemoRentalService(demoProductRepository);
const sessionController = new SessionController(httpSessionApi, sessionStorage);
const profileController = new ProfileController(createHttpProfileRepository(sessionController.authorized));

export function AppProviders({ children }: { children: ReactNode }) {
 return <ThemePreferenceProvider><SessionProvider controller={sessionController}><AccountProviders>{children}</AccountProviders></SessionProvider></ThemePreferenceProvider>;
}
function AccountProviders({ children }: { children: ReactNode }) {
 const { status, user } = useSession();
 const owner = status === 'authenticated' && user ? `${user.userId}:${user.sessionId}` : null;
 return <UserProvider controller={profileController} owner={owner}><ThemedProviders>{children}</ThemedProviders></UserProvider>;
}
function ThemedProviders({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  return <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
    <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    <AppErrorBoundary><CatalogProvider repository={httpCatalogRepository}><ProductProvider repository={demoProductRepository} initialProducts={getInitialProducts()}>
      <PickupPointProvider repository={httpPickupPointRepository}><RentalSessionProvider service={rentalService}>{children}</RentalSessionProvider></PickupPointProvider>
    </ProductProvider></CatalogProvider></AppErrorBoundary>
  </ThemeProvider>;
}

