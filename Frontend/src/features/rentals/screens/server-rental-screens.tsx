import { RefreshButton } from '@/shared/ui/search-field';
import { TeremChoiceGroup } from '@/shared/ui/terem-choice-group';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { RentalEmptyState } from '../components/rental-empty-state';
import { RentalListCard } from '../components/rental-list-card';
import { TestPaymentPanel } from '../components/test-payment-panel';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useCatalogProduct } from '@/entities/product';
import { useSession } from '@/entities/session';
import { ScreenFrame } from '@/shared/layout/screen-frame';
import { TeremText } from '@/shared/ui/terem-text';
import { TeremButton } from '@/shared/ui/terem-button';
import { ApiError } from '@/shared/api/client';
import { RentalHeading, RentalPanel, RentalTableRow } from '../components/presentation';
import { bookingKey, rentalApi, type Rental, type Pending } from '../api/rental-api';
import { bookingStorage } from '../api/booking-storage';
const money = (amount: number) => `${(amount / 100).toLocaleString('ru-RU')} ₽`;
const labels: Record<string, string> = { waiting_pickup: 'Оплачено · ожидает получения', reserved: 'Бронь · ожидает оплаты', expired: 'Бронь истекла', cancelled: 'Отменена', completed: 'Завершена', review: 'На проверке', active: 'В аренде' };
function message(e: unknown) {
  if (e instanceof ApiError) {
    if (['QUOTE_STALE', 'QUOTE_EXPIRED', 'TERMS_MISMATCH'].includes(e.code ?? '')) return 'Условия изменились или предложение истекло. Получите новую цену и подтвердите условия заново.';
    if (e.code === 'ITEM_UNAVAILABLE') return 'Вещь сейчас недоступна.';
    if (e.status === 404) return 'Запись не найдена или недоступна этому аккаунту.';
  }
  return 'Не удалось проверить результат. Проверьте сеть и повторите запрос. Новая бронь при повторе не создаётся.';
}
function Frame({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  return <ScreenFrame><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}><RentalHeading step={1} header="АРЕНДА" code="БЕРИ / RENTAL" title={title} onBack={() => router.canGoBack() ? router.back() : router.replace('/')} />{children}</ScrollView></ScreenFrame>;
}
function Guard({ children, tab = false }: { children: ReactNode; tab?: boolean }) {
  const session = useSession(); const router = useRouter();
  if (tab && session.status !== 'authenticated') return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.list}>
    <ScreenHeader title="Мои аренды" />
    {session.status === 'loading' ? (
      <TeremText accessibilityLiveRegion="polite">Восстанавливаем сессию…</TeremText>
    ) : (
      <RentalEmptyState mode="guest">
        <TeremButton label="Войти" variant="accent" trailingArrow onPress={() => router.push('/sign-in')} />
      </RentalEmptyState>
    )}
  </ScrollView>;
  if (session.status !== 'authenticated') return <Frame title="ВОЙДИТЕ."><TeremText>{session.status === 'loading' ? 'Восстанавливаем сессию…' : 'Для аренды нужен аккаунт.'}</TeremText><TeremButton label="Войти" onPress={() => router.push('/sign-in')} /></Frame>;
  return <View key={session.user?.sessionId} style={{ flex: 1 }}>{children}</View>;
}
function useApi() {
  const session = useSession(); const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const owner = session.user!.userId; const sessionId = session.user!.sessionId;
  const current = () => alive.current && session.controller.getSnapshot().user?.sessionId === sessionId;
  return { api: useMemo(() => rentalApi(session.controller), [session.controller]), owner, current };
}
export function LiveCheckoutScreen() { const p = useLocalSearchParams(); return <Guard><Checkout key={JSON.stringify([p.id, p.period])} /></Guard>; }
function Checkout() {
  const { id, period = 'hour' } = useLocalSearchParams<{ id: string; period?: string }>();
  const { api, owner, current } = useApi(); const router = useRouter();
  const product = useCatalogProduct(typeof id === 'string' ? id : '');
  const [quote, setQuote] = useState<Awaited<ReturnType<typeof api.quote>> | null>(null);
  const [saved, setSaved] = useState<Pending | null>(null); const [agreed, setAgreed] = useState(false); const [read, setRead] = useState(false);
  const [busy, setBusy] = useState(false); const lock = useRef(false); const [error, setError] = useState('');
  const execute = async (work: () => Promise<void>) => {
    if (lock.current) return; lock.current = true; setBusy(true); setError('');
    try { await work(); } catch (e) { if (current()) setError(message(e)); } finally { lock.current = false; if (current()) setBusy(false); }
  };
  const load = () => execute(async () => {
    const p = await bookingStorage.read(owner); if (!current()) return; setSaved(p);
    if (!p) { setQuote(null); setAgreed(false); setRead(false); const q = await api.quote(id, period); if (current()) setQuote(q); }
  });
  // Quote creation is explicit: mounting/re-rendering never creates a reservation.
  const confirm = () => execute(async () => {
    let p = saved;
    if (!p) {
      if (!quote || !agreed || !read) return;
      p = { key: bookingKey(), quoteId: quote.quoteId, acceptedTermsVersion: quote.termsVersion, acceptedTerms: true };
      await bookingStorage.write(owner, p); if (!current()) return; setSaved(p);
    }
    try {
      const rentalId = await api.book(p);
      await bookingStorage.write(owner, null);
      if (current()) router.replace({ pathname: '/rental-flow/[id]', params: { id: rentalId, rentalId } });
    } catch (e) {
      if (e instanceof ApiError && [400, 404, 409, 410].includes(e.status)) { await bookingStorage.write(owner, null); if (current()) { setSaved(null); setQuote(null); setAgreed(false); setRead(false); } }
      throw e;
    }
  });
  return <Frame title="ПРОВЕРЬТЕ\nАРЕНДУ.">
    {product.data ? <RentalPanel><TeremText variant="section">{product.data.name}</TeremText><TeremText>{product.data.pickupPoint.name} · {product.data.pickupPoint.address}</TeremText><TeremText>{product.data.description}</TeremText>{product.data.kit.map(k => <TeremText key={k.id}>{k.name} × {k.quantity}</TeremText>)}</RentalPanel> : <TeremText>Загружаем информацию о выбранной вещи…</TeremText>}
    <TeremText>Цена и срок подтверждаются сервером. Списаний и открытия шкафа пока нет.</TeremText>
    {error ? <TeremText>{error}</TeremText> : null}
    {!quote && !saved ? <TeremButton label={busy ? 'Загрузка…' : 'Получить предложение'} disabled={busy} onPress={load} /> : null}
    {quote && !saved ? <>
      <RentalPanel><RentalTableRow label="Срок" value={`${quote.durationMinutes} мин`} /><RentalTableRow label="Итого" value={money(quote.amountMinor)} /><RentalTableRow label="Предложение до" value={new Date(quote.expiresAt).toLocaleTimeString()} last /></RentalPanel>
      <TeremText>{quote.terms}</TeremText>
      <TeremButton label={read ? 'Условия прочитаны' : 'Я прочитал условия'} variant="secondary" onPress={() => setRead(true)} />
      <TeremButton label={agreed ? '✓ Принимаю условия' : 'Принять условия'} variant="secondary" disabled={!read || busy} onPress={() => setAgreed(v => !v)} />
      <TeremButton label="Обновить предложение" variant="secondary" disabled={busy} onPress={load} />
    </> : null}
    {saved ? <TeremText>Сохранён незавершённый запрос. Повторим его с тем же ключом, чтобы узнать результат.</TeremText> : null}
    <TeremButton label={busy ? 'Проверяем…' : saved ? 'Проверить результат' : 'Забронировать'} disabled={busy || (!saved && (!quote || !agreed || !read))} onPress={confirm} />
    <TeremButton label="Мои аренды" variant="secondary" onPress={() => router.push('/rental')} />
  </Frame>;
}
export function LiveRentalsScreen() { return <Guard tab><RentalList /></Guard>; }
function RentalList() {
  const { api, owner, current } = useApi(); const router = useRouter();
  const [filter, setFilter] = useState('active'); const [data, setData] = useState<{ owner: string; filter: string; items: Rental[]; nextCursor: string | null } | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [saved, setSaved] = useState<Pending | null>(null); const lock = useRef(false);
  const load = useCallback(async () => {
    setBusy(true); setError('');
    try { const result = await api.list(filter); const p = await bookingStorage.read(owner); if (current()) { setData({ ...result, owner, filter }); setSaved(p); } }
    catch (e) { if (current()) setError(message(e)); } finally { if (current()) setBusy(false); }
  // current checks the session at completion; no private state is shared between mounts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, owner, filter]);
  useFocusEffect(useCallback(() => { void load(); const sub = AppState.addEventListener('change', state => { if (state === 'active') void load(); }); return () => sub.remove(); }, [load]));
  const shown = data?.filter === filter && data.owner === owner ? data : null;
  const recover = async () => { if (!saved || lock.current) return; lock.current = true; setBusy(true); try { const rentalId = await api.book(saved); await bookingStorage.write(owner, null); if (current()) router.push({ pathname: '/rental-flow/[id]', params: { id: rentalId, rentalId } }); } catch (e) { if (e instanceof ApiError && [400,404,409,410].includes(e.status)) { await bookingStorage.write(owner, null); if (current()) setSaved(null); } if (current()) setError(message(e)); } finally { lock.current = false; if (current()) setBusy(false); } };
  return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.list}>
    <View style={s.listHeader}>
      <View style={{ flex: 1 }}><ScreenHeader title="Мои аренды" /></View>
      <RefreshButton loading={busy} onRefresh={() => void load()} />
    </View>
    <TeremChoiceGroup accessibilityLabel="Список аренд" value={filter} onChange={setFilter}
      options={[{ value: 'active', label: 'Активные' }, { value: 'history', label: 'История' }]} />
    {saved ? <TeremButton label="Восстановить запрос брони" disabled={busy} onPress={() => void recover()} /> : null}
    {error ? <TeremText accessibilityRole="alert">{error}</TeremText> : null}
    {!busy && !error && shown?.items.length === 0 ? (
      <RentalEmptyState mode={filter === 'history' ? 'history' : 'active'} />
    ) : null}
    {shown?.items.map(r => (
      <RentalListCard
        key={r.rentalId}
        rental={r}
        statusLabel={labels[r.status] ?? r.status}
        price={money(r.amountMinor)}
        onOpen={() => router.push({ pathname: '/rental-flow/[id]', params: { id: r.rentalId, rentalId: r.rentalId } })}
      />
    ))}
    {shown?.nextCursor ? <TeremButton label="Ещё" disabled={busy} onPress={async () => { setBusy(true); try { const page = await api.list(filter, shown.nextCursor!); if (current()) setData({ owner, filter, items: [...shown.items, ...page.items], nextCursor: page.nextCursor }); } catch(e) { if (current()) setError(message(e)); } finally { if (current()) setBusy(false); } }} /> : null}
  </ScrollView>;
}
export function LiveRentalFlowScreen() { const p = useLocalSearchParams(); return <Guard><Detail key={JSON.stringify([p.id, p.rentalId])} /></Guard>; }
function Detail() {
  const params = useLocalSearchParams<{ id: string; rentalId?: string }>(); const id = params.rentalId ?? params.id;
  const { api, current } = useApi(); const [data, setData] = useState<{ id: string; rental: Rental } | null>(null); const [error, setError] = useState('');
  const load = useCallback(async () => { try { const rental = await api.detail(id); if (current()) { setData({ id, rental }); setError(''); } } catch(e) { if (current()) { setError(message(e)); setData(null); } }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, id]);
  useFocusEffect(useCallback(() => { void load(); const timer = setInterval(() => void load(), 15000); const sub = AppState.addEventListener('change', state => { if (state === 'active') void load(); }); return () => { clearInterval(timer); sub.remove(); }; }, [load]));
  const r = data?.id === id ? data.rental : null;
  return <Frame title={r?.product.name ?? 'АРЕНДА'}>{error ? <TeremText>{error}</TeremText> : null}
    {r ? <><TeremText>{labels[r.status] ?? r.status}</TeremText><RentalPanel><RentalTableRow label="Стоимость" value={money(r.amountMinor)} /><RentalTableRow label="Бронь до" value={new Date(r.reservationExpiresAt).toLocaleString()} last /></RentalPanel><TeremText>{r.snapshot?.inventoryItem.description}</TeremText>{r.snapshot?.kit.map((k,i) => <TeremText key={i}>{k.name} × {k.quantity}</TeremText>)}<TeremText>{r.snapshot?.terms.text}</TeremText>{r.pickupExpiresAt?<RentalTableRow label="Получить до" value={new Date(r.pickupExpiresAt).toLocaleString()} last/>:null}<TestPaymentPanel rental={r} onUpdated={load}/></> : <TeremText>Загружаем запись…</TeremText>}
    <TeremButton label="Обновить" onPress={() => void load()} />
  </Frame>;
}
const s = StyleSheet.create({
  listHeader: { flexDirection: 'row', alignItems: 'center' },
  list: { flexGrow: 1, gap: 16, paddingBottom: 32 },
  content: { padding: 16, gap: 16, paddingBottom: 40, width: '100%', maxWidth: 480, alignSelf: 'center' },
});
