import { useLocalSearchParams, useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenFrame } from '@/shared/layout/screen-frame';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { BackButton } from '@/shared/ui/back-button';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { TeremText } from '@/shared/ui/terem-text';
import { AccountSection } from '../components/account-section';

const titles: Record<string, string> = {
  details: 'Личные данные',
  notifications: 'Уведомления',
  help: 'Помощь',
  rules: 'Правила аренды',
};

export function ProfileSectionScreen() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const title = typeof section === 'string' ? titles[section] : undefined;
  return (
    <ScreenFrame>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + uiSpacing.xl }]}
        >
          <View style={styles.top}>
            <BackButton label="Профиль" onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} />
            <ScreenHeader title={title ?? 'Раздел не найден'} />
          </View>
          {section === 'details' || section === 'notifications' ? <AccountSection section={section} /> : null}
          {section === 'help' ? (
            <>
              <Info
                title="Как получить вещь?"
                text="Откройте карточку товара, выберите срок и нажмите «Взять в аренду». Следуйте шагам оформления и получения."
              />
              <Info
                title="Не открывается ячейка"
                text="На экране получения повторите попытку. Если это не помогло, выберите «Сообщить о проблеме». Не открывайте дверцу силой."
              />
              <Info
                title="Не хватает предмета в комплекте"
                text="Отметьте проблему на шаге проверки комплекта до подтверждения получения."
              />
              <Note>В деморежиме обращения в поддержку не отправляются.</Note>
            </>
          ) : null}
          {section === 'rules' ? (
            <>
              <Note>Памятка для демоверсии. Окончательные условия сервиса появятся перед запуском.</Note>
              <Info
                step="01"
                title="Перед получением"
                text="Проверьте пункт выдачи, срок, стоимость и состав комплекта в карточке товара."
              />
              <Info
                step="02"
                title="Получение"
                text="Заберите вещь, закройте дверцу и проверьте комплект и состояние. Если есть проблема, отметьте её в приложении."
              />
              <Info
                step="03"
                title="Использование"
                text="Пользуйтесь вещью по назначению и соблюдайте инструкции изготовителя."
              />
              <Info
                step="04"
                title="Возврат"
                text="Верните вещь и весь комплект в пункт получения в срок, указанный в аренде."
              />
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenFrame>
  );
}

function Note({ children }: { children: string }) {
  const theme = useTheme();
  return <TeremText style={[styles.note, { color: theme.textSecondary }]}>{children}</TeremText>;
}

function Info({ step, title, text }: { step?: string; title: string; text: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.info, { borderTopColor: theme.border }]}>
      {step ? <TeremText variant="label" style={[styles.step, { color: theme.accentText }]}>{step}</TeremText> : null}
      <View style={styles.copy}>
        <TeremText accessibilityRole="header" variant="label" style={styles.title}>{title}</TeremText>
        <TeremText style={{ color: theme.textSecondary }}>{text}</TeremText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: uiSpacing.lg,
    paddingTop: uiSpacing.sm,
    gap: uiSpacing.lg,
  },
  top: { gap: uiSpacing.lg, marginBottom: uiSpacing.sm },
  info: { flexDirection: 'row', gap: uiSpacing.md, borderTopWidth: 1, paddingTop: uiSpacing.lg },
  step: { lineHeight: 22, fontVariant: ['tabular-nums'] },
  copy: { flex: 1, gap: uiSpacing.sm },
  title: { fontSize: 17, lineHeight: 22 },
  note: { fontSize: 14, lineHeight: 20, borderLeftWidth: 3, borderLeftColor: uiColors.orange, paddingLeft: uiSpacing.md },
});
