import { ScreenFrame } from '@/shared/layout/screen-frame';
import { useTheme } from '@/shared/theme/use-theme';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremText } from '@/shared/ui/terem-text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountSection } from '../components/account-section';
const titles: Record<string, string> = { details: 'Личные данные', notifications: 'Уведомления', help: 'Помощь', rules: 'Правила аренды' };
export function ProfileSectionScreen() {
 const { section } = useLocalSearchParams<{ section?: string }>();
 const router = useRouter(); const theme = useTheme(); const insets = useSafeAreaInsets();
 const title = typeof section === 'string' ? titles[section] : undefined;
 return <ScreenFrame><KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
  <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
   <TeremButton compact label="Назад" variant="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} />
   <TeremText variant="section">{(title ?? 'Раздел не найден').toLocaleUpperCase('ru-RU')}</TeremText>
   {section === 'details' || section === 'notifications' ? <AccountSection section={section} /> : null}
   {section === 'help' ? <>
    <Info title="Как получить вещь?" text="Откройте товар, выберите срок и нажмите «Взять в аренду». Затем следуйте шагам оформления и получения." />
    <Info title="Не открывается ячейка" text="На экране получения повторите попытку. Если проблема сохраняется, выберите «Сообщить о проблеме». Не пытайтесь открыть дверцу силой." />
    <Info title="Не хватает предмета в комплекте" text="Отметьте проблему на шаге проверки комплекта, прежде чем подтверждать получение." />
    <TeremText style={{ color: theme.textSecondary }}>Поддержка пока не подключена: обращения в деморежиме подготавливаются, но сотрудникам не отправляются.</TeremText>
   </> : null}
   {section === 'rules' ? <>
    <TeremText accent>Памятка для демоверсии. Окончательные условия сервиса будут добавлены перед запуском.</TeremText>
    <Info title="01 / Перед получением" text="Проверьте пункт выдачи, срок, стоимость и состав комплекта в карточке товара." />
    <Info title="02 / Получение" text="Заберите вещь, закройте дверцу и проверьте комплект и состояние. При обнаружении проблемы отметьте её в приложении." />
    <Info title="03 / Использование" text="Пользуйтесь вещью по назначению и соблюдайте инструкции изготовителя." />
    <Info title="04 / Возврат" text="Верните вещь и весь комплект в пункт получения в срок, указанный в аренде." />
   </> : null}
  </ScrollView>
 </KeyboardAvoidingView></ScreenFrame>;
}
function Info({ title, text }: { title: string; text: string }) {
 return <View style={styles.info}><TeremText variant="label">{title}</TeremText><TeremText>{text}</TeremText></View>;
}
const styles = StyleSheet.create({ flex: { flex: 1 }, content: { padding: 16, gap: 24 }, switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1 }, info: { gap: 8 }, buttonLabel: { fontSize: 16 } });
