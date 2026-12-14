import { View } from 'react-native';
import { useEffect } from 'react';
import { TeremText } from '@/shared/ui/terem-text';
import { TeremButton } from '@/shared/ui/terem-button';
import { RentalPanel } from './presentation';
import { useTestPayment } from '../hooks/use-test-payment';
import type { Rental } from '../api/rental-api';
export function TestPaymentPanel({rental,onUpdated}:{rental:Rental;onUpdated:()=>Promise<void>}){
  const p=useTestPayment(rental.rentalId);const attempt=p.attempt;
  const status=attempt?.status;const application=attempt?.applicationState;const needsReview=attempt?.needsReview;
  useEffect(()=>{if(status)void onUpdated();},[status,application,needsReview,onUpdated]);
  const allowed=rental.status==='reserved'&&['none','rejected'].includes(rental.paymentState??'');
  const text=rental.status==='review'||needsReview||application==='late'||application==='conflict'?'Результат требует проверки. Получение не разрешено.'
    :status==='succeeded'?'Тестовая оплата подтверждена. Срок получения и разрешённые действия определяет сервер.'
    :status==='rejected'?'Тестовая оплата отклонена.'
    :status==='unresolved'?'Результат пока неизвестен. Новую оплату не запускаем; продолжаем проверять эту попытку.'
    :status==='pending'?'Тестовый платёж обрабатывается.'
    :p.intent?'Запрос сохранён. Нужно проверить его результат с прежним ключом.'
    :rental.paymentState==='unresolved'?'У аренды есть незавершённая попытка. Новую оплату не запускаем.'
    :allowed?'Можно проверить оплату в тестовом режиме.':'Оплата в текущем состоянии недоступна.';
  return <RentalPanel><View style={{padding:12,gap:12}}><TeremText variant="section">ТЕСТОВАЯ ОПЛАТА</TeremText><TeremText>Деньги не списываются. Ячейка не открывается.</TeremText><TeremText>{text}</TeremText>
    {attempt?<TeremText>Сумма попытки: {(attempt.amountMinor/100).toLocaleString('ru-RU')} ₽</TeremText>:null}
    {p.error?<TeremText>{p.error}</TeremText>:null}
    {!p.intent&&allowed?<TeremButton label={p.busy?'Проверяем…':'Оплатить · тест'} disabled={!p.loaded||p.busy} onPress={()=>void p.controller.start()}/>:null}
    {p.intent||p.error?<TeremButton label={p.busy?'Проверяем…':'Проверить попытку'} variant="secondary" disabled={p.busy} onPress={()=>void p.controller.load()}/>:null}
    {!p.error&&allowed&&status==='rejected'&&application==='applied'&&!needsReview?<TeremButton label="Повторить · тест" disabled={p.busy} onPress={()=>void p.controller.retryRejected()}/>:null}
  </View></RentalPanel>;
}
