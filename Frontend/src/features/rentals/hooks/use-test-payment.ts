import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession } from '@/entities/session';
import { paymentApi, paymentMessage } from '../api/payment-api';
import { paymentStorage } from '../api/payment-storage';
import { bookingKey } from '../api/rental-api';
import { PaymentController } from '../model/payment-controller';
export function useTestPayment(rentalId:string){
  const session=useSession();const userId=session.user?.userId??'';const sessionId=session.user?.sessionId;
  const controller=useMemo(()=>new PaymentController(rentalId,paymentApi(session.controller),paymentStorage(userId,rentalId),bookingKey,()=>!!sessionId&&session.controller.getSnapshot().user?.sessionId===sessionId,paymentMessage),[rentalId,userId,sessionId,session.controller]);
  const state=useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  useFocusEffect(useCallback(()=>{void controller.load();const listener=AppState.addEventListener('change',value=>{if(value==='active')void controller.load();});
    const timer=setInterval(()=>{const s=controller.getSnapshot();if(AppState.currentState==='active'&&s.attempt&&['pending','unresolved'].includes(s.attempt.status))void controller.load();},5000);
    return()=>{listener.remove();clearInterval(timer);};},[controller]));
  return {...state,controller};
}
