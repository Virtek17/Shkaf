import { authMessage, useSession } from '@/entities/session';
import { ScreenFrame } from '@/shared/layout/screen-frame';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremInput } from '@/shared/ui/terem-input';
import { TeremText } from '@/shared/ui/terem-text';
import { useTheme } from '@/shared/theme/use-theme';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function SignInScreen() {
  const { status, controller } = useSession();
  const [register, setRegister] = useState(false);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (status === 'authenticated') return <Redirect href="/profile" />;
  if (status === 'unavailable') return <Redirect href="/profile" />;
  async function submit() {
    if (busy) return;
    if (!/^[a-z0-9_.-]{3,32}$/.test(login.trim().toLowerCase())) { setError('Логин: 3–32 латинских символа, цифры, _, . или -.'); return; }
    if ([...password].length < 12 || [...password].length > 128) { setError('Пароль: от 12 до 128 символов.'); return; }
    setBusy(true); setError('');
    try { await controller.signIn(login, password, register); setPassword(''); }
    catch (cause) { setError(authMessage(cause)); }
    finally { setBusy(false); }
  }
  return <ScreenFrame><KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      <TeremButton label="В каталог" compact variant="secondary" onPress={() => router.replace('/')} />
      <TeremText variant="label">БЕРИ / АККАУНТ</TeremText>
      <TeremText variant="section">{register ? 'СОЗДАТЬ\nАККАУНТ.' : 'С ВОЗВРАЩЕНИЕМ.'}</TeremText>
      <TeremText style={{ color: theme.textSecondary }}>Вход для разработки по логину и паролю. Без SMS и подтверждений.</TeremText>
      <View style={styles.form}>
        <TeremInput label="Логин" value={login} onChangeText={setLogin} autoCapitalize="none" autoCorrect={false} autoComplete="username" maxLength={32} editable={!busy} />
        <TeremInput label="Пароль" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={register ? 'new-password' : 'current-password'} maxLength={256} editable={!busy} onSubmitEditing={() => void submit()} returnKeyType="go" />
        <TeremText variant="caption" style={{ color: theme.textSecondary }}>Минимум 12 символов. Пробелы в пароле учитываются.</TeremText>
        {Platform.OS === 'web' ? <TeremText variant="caption">В веб-превью вход сохраняется до обновления страницы. На телефоне сессия сохраняется безопасно.</TeremText> : null}
        {error ? <TeremText accessibilityRole="alert">{error}</TeremText> : null}
        <TeremButton label={busy ? 'Подождите…' : register ? 'Создать аккаунт' : 'Войти'} variant="accent" disabled={busy || status === 'loading'} onPress={() => void submit()} />
        <TeremButton label={register ? 'Уже есть аккаунт' : 'Регистрация'} variant="secondary" disabled={busy} onPress={() => { setRegister(!register); setError(''); setPassword(''); }} />
      </View>
    </ScrollView>
  </KeyboardAvoidingView></ScreenFrame>;
}
const styles = StyleSheet.create({ flex: { flex: 1 }, content: { padding: 16, gap: 24 }, form: { gap: 16 } });

