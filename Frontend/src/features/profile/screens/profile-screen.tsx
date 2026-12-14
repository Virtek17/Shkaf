import { useSession, authMessage } from '@/entities/session';
import { useUser } from '@/entities/user';
import { TeremButton } from '@/shared/ui/terem-button';
import { useState } from 'react';
import { useThemePreference } from '@/shared/theme/theme-preference-context';
import { useTheme } from '@/shared/theme/use-theme';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { TeremChoiceGroup } from '@/shared/ui/terem-choice-group';
import { TeremText } from '@/shared/ui/terem-text';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { ProfileMenuRow } from '../components/profile-menu-row';
const themes = [{ value: 'light', label: 'Светлое' }, { value: 'dark', label: 'Тёмное' }, { value: 'system', label: 'Системное' }] as const;
export function ProfileScreen() {
 const { status, message, controller } = useSession(); const { preference, setPreference } = useThemePreference();
 const account = useUser();
 const [busy, setBusy] = useState(false); const [feedback, setFeedback] = useState('');
 const theme = useTheme(); const router = useRouter();
 async function action(logout: boolean) {
  if (busy) return;
  setBusy(true); setFeedback('');
  try { if (logout) await controller.logout(); else { await account.controller.reload(); if (account.controller.getSnapshot().status === 'ready') setFeedback('Профиль обновлён.'); } }
  catch (error) { setFeedback(authMessage(error)); }
  finally { setBusy(false); }
 }
 return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
  <TeremText variant="label">БЕРИ / ЛИЧНЫЙ КАБИНЕТ</TeremText>
  <ScreenHeader title="Профиль" />
  <View style={styles.identity}>
   <Svg width={80} height={80} viewBox="0 0 80 80"><Circle cx={40} cy={40} r={37} stroke={theme.text} strokeWidth={3} fill="none" /><Circle cx={40} cy={29} r={10} stroke={theme.text} strokeWidth={3} fill="none" /><Path d="M20 62v-5c0-20 40-20 40 0v5Z" stroke={theme.text} strokeWidth={3} fill="none" /></Svg>
   <View style={styles.name}><TeremText variant="cardTitle">{status === 'authenticated' ? account.profile?.name.toLocaleUpperCase('ru-RU') ?? 'МОЙ АККАУНТ' : 'ГОСТЬ'}</TeremText><TeremText style={{ color: theme.textSecondary }}>{status === 'loading' ? 'Восстанавливаем сессию…' : status === 'authenticated' ? account.status === 'loading' ? 'Загружаем профиль…' : 'Вы вошли в аккаунт' : 'Каталог доступен без входа'}</TeremText></View>
  </View>
  {message ? <TeremText accessibilityRole="alert">{message}</TeremText> : null}
  {account.status === 'error' ? <>
   <TeremText accessibilityRole="alert">{account.error}</TeremText>
   <TeremButton label="Повторить загрузку" onPress={() => void account.controller.reload()} />
  </> : null}
  {status === 'unavailable' ? <>
   <TeremButton label="Повторить подключение" disabled={busy} onPress={() => void controller.restore()} />
   <TeremButton label="Выйти из сессии" variant="secondary" disabled={busy} onPress={() => void action(true)} />
  </> : null}
  {status === 'guest' ? <TeremButton label="Войти / регистрация" variant="accent" onPress={() => router.push('/sign-in')} /> : null}
  {status === 'authenticated' ? <>
   <TeremButton label={busy ? 'Подождите…' : 'Обновить профиль'} variant="secondary" disabled={busy || account.saving || account.status === 'loading'} onPress={() => void action(false)} />
   <TeremButton label="Выйти из аккаунта" disabled={busy} onPress={() => void action(true)} />
  </> : null}
  {feedback ? <TeremText accessibilityLiveRegion="polite">{feedback}</TeremText> : null}
  <View style={{ borderTopWidth: 2, borderColor: theme.text }}>
   <ProfileMenuRow number="01" title="Личные данные" onPress={() => router.push('/profile/details')} />
   <ProfileMenuRow number="02" title="Уведомления" onPress={() => router.push('/profile/notifications')} />
   <ProfileMenuRow number="03" title="Мои аренды" onPress={() => router.navigate('/rental')} />
   <ProfileMenuRow number="04" title="Помощь и поддержка" onPress={() => router.push('/profile/help')} />
   <ProfileMenuRow number="05" title="Правила аренды" onPress={() => router.push('/profile/rules')} />
  </View>
  <TeremText variant="cardTitle">ОФОРМЛЕНИЕ</TeremText>
  <TeremChoiceGroup options={themes} value={preference} onChange={setPreference} accessibilityLabel="Тема приложения" />
  <TeremText variant="caption" style={{ color: theme.textSecondary }}>Личные данные и настройка напоминаний сохраняются в аккаунте. Тема выбирается на устройстве. Аренды пока демонстрационные.</TeremText>
  <TeremText variant="caption" style={styles.footer}>БЕРИ / Аренда вещей</TeremText>
 </ScrollView>;
}
const styles = StyleSheet.create({ content: { gap: 24, paddingBottom: 24 }, identity: { flexDirection: 'row', alignItems: 'center', gap: 16 }, name: { flex: 1, gap: 6 }, footer: { textAlign: 'center', marginTop: 8 } });
