import { useSession } from '@/entities/session';
import { useUser, validateProfile, profileMessage } from '@/entities/user';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { TeremCard } from '@/shared/ui/terem-card';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremInput } from '@/shared/ui/terem-input';
import { TeremText } from '@/shared/ui/terem-text';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

export function AccountSection({ section }: { section: 'details' | 'notifications' }) {
  const session = useSession(); const account = useUser(); const router = useRouter();
  if (session.status === 'loading') return <TeremText>Восстанавливаем сессию…</TeremText>;
  if (session.status !== 'authenticated') return <>
    <TeremText>{session.status === 'unavailable' ? 'Не удалось восстановить сессию. Повторите подключение в профиле.' : 'Войдите, чтобы посмотреть и изменить свои данные.'}</TeremText>
    <TeremButton variant="accent" trailingArrow label={session.status === 'unavailable' ? 'В профиль' : 'Войти'} onPress={() => router.push(session.status === 'unavailable' ? '/profile' : '/sign-in')} />
  </>;
  if (account.status === 'loading') return <TeremText>Загружаем профиль…</TeremText>;
  if (!account.profile) return <>
    <TeremText accessibilityRole="alert">{account.error ?? 'Не удалось загрузить профиль.'}</TeremText>
    <TeremButton label="Повторить загрузку" onPress={() => void account.controller.reload()} />
  </>;
  return section === 'details' ? <DetailsForm key={account.owner} /> : <RemindersForm key={account.owner} />;
}

function DetailsForm() {
  const theme = useTheme();
  const { profile, saving, error, controller } = useUser();
  const [name, setName] = useState(profile!.name); const [email, setEmail] = useState(profile!.email);
  const [message, setMessage] = useState(''); const [localError, setLocalError] = useState('');
  async function save() {
    if (saving) return;
    setMessage(''); setLocalError('');
    const invalid = validateProfile({ name, email });
    if (invalid) { setLocalError(invalid); return; }
    try {
      await controller.saveProfile({ name, email });
      setName(name.trim()); setEmail(email.trim()); setMessage('Данные сохранены на сервере.');
    } catch (cause) { setLocalError(profileMessage(cause)); }
  }
  return <>
    <TeremInput label="Имя" value={name} maxLength={100} editable={!saving} autoComplete="given-name" onChangeText={value => { setName(value); setMessage(''); setLocalError(''); }} />
    <TeremInput label="Электронная почта (необязательно)" value={email} maxLength={254} editable={!saving} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" onChangeText={value => { setEmail(value); setMessage(''); setLocalError(''); }} />
    <TeremText variant="caption" style={{ color: theme.textSecondary }}>Адрес нужен для связи. Логин для входа не изменится.</TeremText>
    {localError || error ? <TeremText accessibilityRole="alert">{localError || error}</TeremText> : null}
    <TeremButton variant="accent" label={saving ? 'Сохраняем…' : 'Сохранить'} disabled={saving} onPress={() => void save()} />
    {message ? <TeremText accessibilityLiveRegion="polite" style={{ color: theme.positiveText }}>{message}</TeremText> : null}
  </>;
}
function RemindersForm() {
  const { profile, saving, error, controller } = useUser(); const theme = useTheme();
  const [message, setMessage] = useState('');
  async function save(enabled: boolean) {
    if (saving) return;
    setMessage('');
    try { await controller.saveReminders(enabled); setMessage('Настройка сохранена на сервере.'); }
    catch { /* Controller retains the previous value and exposes the safe error. */ }
  }
  return <>
    <TeremCard style={styles.row}>
      <View style={styles.flex}><TeremText variant="label">Напоминания о возврате</TeremText><TeremText style={[styles.helper, { color: theme.textSecondary }]}>{saving ? 'Сохраняем…' : 'Ваш выбор сохраняется в аккаунте.'}</TeremText></View>
      <Switch accessibilityLabel="Напоминания о возврате" disabled={saving} value={profile!.reminders} onValueChange={enabled => void save(enabled)} trackColor={{ true: uiColors.orange }} />
    </TeremCard>
    {error ? <TeremText accessibilityRole="alert">{error}</TeremText> : null}
    {message ? <TeremText accessibilityLiveRegion="polite" style={{ color: theme.positiveText }}>{message}</TeremText> : null}
    <TeremText style={[styles.helper, { color: theme.textSecondary }]}>Отправка уведомлений ещё не подключена. Этот выбор не включает push-уведомления и рекламные рассылки.</TeremText>
  </>;
}
const styles = StyleSheet.create({
  flex: { flex: 1, gap: uiSpacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: uiSpacing.md,
    padding: uiSpacing.lg,
  },
  helper: { fontSize: 14, lineHeight: 20 },
});
