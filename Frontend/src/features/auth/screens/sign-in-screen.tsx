import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { authMessage, useSession } from '@/entities/session';
import { ScreenFrame } from '@/shared/layout/screen-frame';
import { uiColors, uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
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

type Field = 'login' | 'password';
type FormError = { field?: Field; message: string };

const fieldIcons: Record<Field, string> = {
  login: 'M8 5l2-2h4l2 2v4l-2 2h-4L8 9zM3 21v-3l5-4h8l5 4v3z',
  password: 'M4 10h16v11H4zM7 10V6l3-3h4l3 3v4M12 14v3',
};

function FieldIcon({ field }: { field: Field }) {
  const theme = useTheme();
  return (
    <View pointerEvents="none" style={[styles.icon, { borderRightColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <Svg aria-hidden width={22} height={22} viewBox="0 0 24 24">
        <Path d={fieldIcons[field]} fill="none" stroke={theme.text} strokeWidth={2} strokeLinecap="square" />
      </Svg>
    </View>
  );
}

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
              leading={<FieldIcon field="login" />}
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
                leading={<FieldIcon field="password" />}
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
          <TeremText variant="caption" style={[styles.note, { color: theme.textSecondary }]}>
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
    gap: uiSpacing.lg,
  },
  top: { gap: uiSpacing.lg },
  form: { gap: uiSpacing.lg },
  icon: {
    width: uiSizes.touch, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center',
    borderRightWidth: 1,
  },
  password: { gap: uiSpacing.sm },
  note: { borderLeftWidth: 3, borderLeftColor: uiColors.orange, paddingLeft: uiSpacing.md, fontSize: 13, lineHeight: 18 },
  alert: { borderLeftWidth: 3, borderLeftColor: uiColors.danger, paddingLeft: uiSpacing.md },
});
