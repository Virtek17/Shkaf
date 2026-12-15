import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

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
    <Svg aria-hidden={true} width={64} height={64} viewBox="0 0 64 64">
      <Path fill={uiColors.orange} d="M0 0h54l10 10v54H0z" />
      <Path fill="none" stroke={uiColors.ink} strokeWidth={2} d="M7 16V7h9m41 41v9h-9" />
      <Circle cx={32} cy={24} r={9} fill={uiColors.ink} />
      <Path d="M15 50v-3c0-15 34-15 34 0v3Z" fill={uiColors.ink} />
    </Svg>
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
        <View style={styles.identity}>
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
        </View>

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

      <TeremCard style={styles.menu}>
        <ProfileMenuRow icon="details" title="Личные данные" onPress={() => router.push('/profile/details')} />
        <ProfileMenuRow icon="notifications" title="Уведомления" onPress={() => router.push('/profile/notifications')} />
        <ProfileMenuRow icon="rentals" title="Мои аренды" onPress={() => router.navigate('/rental')} />
        <ProfileMenuRow icon="help" title="Помощь и поддержка" onPress={() => router.push('/profile/help')} />
        <ProfileMenuRow last icon="rules" title="Правила аренды" onPress={() => router.push('/profile/rules')} />
      </TeremCard>

      <View style={styles.appearance}>
        <TeremText accessibilityRole="header" variant="label" style={styles.sectionTitle}>Тема приложения</TeremText>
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
  content: { gap: uiSpacing.xl, paddingBottom: uiSpacing.xxl },
  account: { gap: uiSpacing.lg },
  identity: { flexDirection: 'row', alignItems: 'center', gap: uiSpacing.lg },
  name: { flex: 1, gap: uiSpacing.xs },
  displayName: { fontSize: 19, lineHeight: 24, textTransform: 'uppercase' },
  subtitle: { fontSize: 14, lineHeight: 20 },
  menu: { paddingHorizontal: uiSpacing.lg },
  appearance: { gap: uiSpacing.md },
  sectionTitle: { fontSize: 17, lineHeight: 22 },
});
