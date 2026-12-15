import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { authMessage, useSession } from '@/entities/session';
import { useUser } from '@/entities/user';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';
import { useThemePreference } from '@/shared/theme/theme-preference-context';
import { useTheme } from '@/shared/theme/use-theme';
import { RefreshButton } from '@/shared/ui/search-field';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { TeremCard } from '@/shared/ui/terem-card';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremChoiceGroup } from '@/shared/ui/terem-choice-group';
import { TeremText } from '@/shared/ui/terem-text';
import { ProfileMenuRow } from '../components/profile-menu-row';

const themes = [
  { value: 'light', label: 'Светлая' },
  { value: 'dark', label: 'Тёмная' },
  { value: 'system', label: 'Системная' },
] as const;

function ProfileBadge() {
  return (
    <View style={styles.badge}>
      <View style={styles.slot} />
      <Svg aria-hidden width={72} height={46} viewBox="0 18 72 46" fill={uiColors.ink}>
        <Path d="M26 25l5-5h10l5 5v10l-6 7h-8l-6-7zM14 61v-7l13-8h18l13 8v7z" />
      </Svg>
      <Svg aria-hidden width={72} height={10} viewBox="0 0 72 10" fill={uiColors.ink}>
        <Path d="M0 10V0h16L6 10zM13 10 23 0h10L23 10zM30 10 40 0h10L40 10zM47 10 57 0h10L57 10zM64 10l8-8v8z" />
      </Svg>
    </View>
  );
}

export function ProfileScreen() {
  const { status, message, controller } = useSession();
  const { preference, setPreference } = useThemePreference();
  const account = useUser();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const theme = useTheme();
  const router = useRouter();
  const authenticated = status === 'authenticated';

  async function action(logout: boolean) {
    if (busy) return;
    setBusy(true);
    setFeedback('');
    try {
      if (logout) await controller.logout();
      else {
        await account.controller.reload();
        if (account.controller.getSnapshot().status === 'ready') setFeedback('Профиль обновлён.');
      }
    } catch (error) {
      setFeedback(authMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const name = authenticated ? account.profile?.name || 'Мой аккаунт' : status === 'guest' ? 'Гость' : 'Аккаунт';
  const subtitle = {
    loading: 'Восстанавливаем сессию…',
    guest: 'Войдите или создайте аккаунт, чтобы брать вещи в аренду.',
    unavailable: 'Не удалось восстановить сессию.',
    authenticated: account.status === 'loading' ? 'Загружаем профиль…' : 'Вы вошли в аккаунт',
  }[status];

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
      <ScreenHeader title="Профиль" />
      <View style={styles.account}>
        <TeremCard style={styles.identity}>
          <ProfileBadge />
          <View style={styles.name}>
            <TeremText variant="cardTitle" style={styles.displayName} numberOfLines={2}>{name}</TeremText>
            <TeremText style={[styles.subtitle, { color: theme.textSecondary }]}>{subtitle}</TeremText>
          </View>
          {authenticated ? (
            <RefreshButton
              loading={busy || account.saving || account.status === 'loading'}
              onRefresh={() => void action(false)}
            />
          ) : null}
        </TeremCard>

        {message ? <TeremText accessibilityRole="alert">{message}</TeremText> : null}
        {account.status === 'error' ? (
          <>
            <TeremText accessibilityRole="alert">{account.error}</TeremText>
            <TeremButton label="Повторить загрузку" onPress={() => void account.controller.reload()} />
          </>
        ) : null}
        {status === 'unavailable' ? (
          <>
            <TeremButton label="Повторить подключение" disabled={busy} onPress={() => void controller.restore()} />
            <TeremButton label="Выйти из сессии" variant="secondary" disabled={busy} onPress={() => void action(true)} />
          </>
        ) : null}
        {status === 'guest' ? (
          <TeremButton label="Войти" trailingArrow variant="accent" onPress={() => router.push('/sign-in')} />
        ) : null}
        {feedback ? <TeremText accessibilityLiveRegion="polite">{feedback}</TeremText> : null}
      </View>

      <TeremCard>
        <ProfileMenuRow icon="details" title="Личные данные" onPress={() => router.push('/profile/details')} />
        <ProfileMenuRow icon="notifications" title="Уведомления" onPress={() => router.push('/profile/notifications')} />
        <ProfileMenuRow icon="rentals" title="Мои аренды" onPress={() => router.navigate('/rental')} />
        <ProfileMenuRow icon="help" title="Помощь и поддержка" onPress={() => router.push('/profile/help')} />
        <ProfileMenuRow last icon="rules" title="Правила аренды" onPress={() => router.push('/profile/rules')} />
      </TeremCard>

      <View style={styles.appearance}>
        <TeremText accessibilityRole="header" variant="cardTitle" style={styles.sectionTitle}>Тема приложения</TeremText>
        <TeremChoiceGroup options={themes} value={preference} onChange={setPreference} accessibilityLabel="Тема приложения" />
        <TeremText variant="caption" style={{ color: theme.textSecondary }}>Системная тема повторяет настройки устройства.</TeremText>
      </View>
      {authenticated ? (
        <TeremButton label="Выйти из аккаунта" variant="secondary" disabled={busy} onPress={() => void action(true)} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: uiSpacing.lg, paddingBottom: uiSpacing.xxl },
  account: { gap: uiSpacing.sm },
  identity: { flexDirection: 'row', alignItems: 'center' },
  badge: {
    alignSelf: 'stretch', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: uiSpacing.sm, minHeight: 80, backgroundColor: uiColors.orange,
  },
  slot: { height: 4, width: 22, backgroundColor: uiColors.ink },
  name: { flex: 1, gap: uiSpacing.xs, padding: uiSpacing.md },
  displayName: { fontSize: 20, lineHeight: 24, textTransform: 'uppercase' },
  subtitle: { fontSize: 14, lineHeight: 19 },
  appearance: { gap: uiSpacing.md },
  sectionTitle: { fontSize: 16, lineHeight: 21, textTransform: 'uppercase' },
});
