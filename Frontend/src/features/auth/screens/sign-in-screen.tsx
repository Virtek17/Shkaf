import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { authMessage, useSession } from '@/entities/session';
import { ScreenFrame } from '@/shared/layout/screen-frame';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { BackButton } from '@/shared/ui/back-button';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremChoiceGroup } from '@/shared/ui/terem-choice-group';
import { TeremInput } from '@/shared/ui/terem-input';
import { TeremText } from '@/shared/ui/terem-text';

const modes = [
  { value: 'sign-in', label: 'Вход' },
  { value: 'register', label: 'Регистрация' },
] as const;

type FormError = { field?: 'login' | 'password'; message: string };

export function SignInScreen() {
  const { status, controller } = useSession();
  const [register, setRegister] = useState(false);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError>();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  if (status === 'authenticated' || status === 'unavailable') return <Redirect href="/profile" />;

  function changeMode(mode: typeof modes[number]['value']) {
    const nextRegister = mode === 'register';
    if (busy || nextRegister === register) return;
    setRegister(nextRegister);
    setError(undefined);
    setPassword('');
  }

  async function submit() {
    if (busy) return;
    if (!/^[a-z0-9_.-]{3,32}$/.test(login.trim().toLowerCase())) {
      setError({ field: 'login', message: 'От 3 до 32 символов. Подойдут латинские буквы, цифры, точка, дефис и подчёркивание.' });
      return;
    }
    if ([...password].length < 12 || [...password].length > 128) {
      setError({ field: 'password', message: 'Введите от 12 до 128 символов.' });
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await controller.signIn(login, password, register);
      setPassword('');
    } catch (cause) {
      setError({ message: authMessage(cause) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenFrame>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + uiSpacing.xl }]}
        >
          <View style={styles.top}>
            <BackButton label="В каталог" onPress={() => router.replace('/')} />
            <ScreenHeader title="Аккаунт" />
          </View>
          <TeremChoiceGroup
            accessibilityLabel="Вход или регистрация"
            options={modes}
            value={register ? 'register' : 'sign-in'}
            onChange={changeMode}
          />
          <View style={styles.form}>
            <TeremInput
              label="Логин"
              value={login}
              onChangeText={value => {
                setLogin(value);
                if (error?.field !== 'password') setError(undefined);
              }}
              error={error?.field === 'login' ? error.message : undefined}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              maxLength={32}
              editable={!busy}
            />
            <View style={styles.password}>
              <TeremInput
                label="Пароль"
                value={password}
                onChangeText={value => {
                  setPassword(value);
                  if (error?.field !== 'login') setError(undefined);
                }}
                error={error?.field === 'password' ? error.message : undefined}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={register ? 'new-password' : 'current-password'}
                maxLength={256}
                editable={!busy}
                onSubmitEditing={() => void submit()}
                returnKeyType="go"
              />
              {error?.field !== 'password' ? (
                <TeremText variant="caption" style={{ color: theme.textSecondary }}>
                  Минимум 12 символов. Пробелы учитываются.
                </TeremText>
              ) : null}
            </View>
            {error && !error.field ? (
              <TeremText accessibilityRole="alert" style={[styles.alert, { color: theme.errorText }]}>{error.message}</TeremText>
            ) : null}
          </View>
          <TeremButton
            label={busy ? 'Подождите…' : register ? 'Создать аккаунт' : 'Войти'}
            variant="accent"
            trailingArrow={!register}
            disabled={busy || status === 'loading'}
            onPress={() => void submit()}
          />
          <TeremText variant="caption" style={{ color: theme.textSecondary }}>
            Тестовый вход по логину и паролю без подтверждения по SMS.
            {Platform.OS === 'web' ? ' В браузере сессия действует до обновления страницы.' : ''}
          </TeremText>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: uiSpacing.lg,
    paddingTop: uiSpacing.sm,
    gap: uiSpacing.xl,
  },
  top: { gap: uiSpacing.lg },
  form: { gap: uiSpacing.lg },
  password: { gap: uiSpacing.sm },
  alert: { borderLeftWidth: 3, borderLeftColor: uiColors.danger, paddingLeft: uiSpacing.md },
});
