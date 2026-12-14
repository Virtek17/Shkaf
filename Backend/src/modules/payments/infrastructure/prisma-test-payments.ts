import { classifyTestPayment } from '../domain/test-payment.js';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../../../database/database.service.js';
import { OperationError } from '../../../common/errors/operation-error.js';
import { AuthService, PrismaAuthTransaction } from '../../identity/index.js';
import { lockExpiryRental, expiryClock, paymentStarted, paymentApplied, paymentConflict, settlePaymentDeadline } from '../../rentals/index.js';
import type { TestAdapter, TestPaymentConfig, PaymentMessage } from '../domain/test-payment.js';
import type { PaymentAttempt } from '../../../generated/prisma/client.js';
export interface DeliveryLease { id: string; owner: string; token: number; }
function dto(a: PaymentAttempt) { return { attemptId: a.id, rentalId: a.rentalId, status: a.status, applicationState: a.applicationState, needsReview: a.needsReview, amountMinor: a.amountMinor, currency: a.currency, createdAt: a.createdAt, acceptedAt: a.acceptedAt, testMode: true }; }
export class PrismaTestPayments {
  constructor(private readonly database: DatabaseService, private readonly auth: AuthService, private readonly config: TestPaymentConfig, private readonly adapter: TestAdapter) {}
  private gate() { if (!this.config.enabled) throw new OperationError('TEST_PAYMENTS_DISABLED'); }
  async start(token: string, rentalId: string, key: string) {
    this.gate();
    const caller = await this.auth.current(token); await this.auth.limit('test-payment-start',caller.userId,30,60000);
    const hash = createHash('sha256').update(JSON.stringify(['test-payment-start:v1',rentalId,'test'])).digest('hex');
    const result = await this.database.getClient().$transaction(async tx => {
      const owner = await this.auth.authorize(new PrismaAuthTransaction(tx),token);
      const previous = await tx.paymentAttempt.findUnique({ where: { userId_idempotencyKey: { userId: owner.userId, idempotencyKey: key } } });
      if (previous) { if (previous.requestHash !== hash) throw new OperationError('IDEMPOTENCY_CONFLICT'); return dto(previous); }
      const own = await tx.rental.findFirst({where:{id:rentalId,userId:owner.userId},select:{id:true}});
      if (!own) throw new OperationError('RENTAL_NOT_FOUND');
      let r = await lockExpiryRental(tx,rentalId);
      await tx.$queryRaw`SELECT id FROM payment_attempts WHERE rental_id=${rentalId}::uuid ORDER BY id FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM rental_jobs WHERE rental_id=${rentalId}::uuid ORDER BY id FOR UPDATE`;
      const now=await expiryClock(tx); r=await settlePaymentDeadline(tx,r,now);
      if (r.status==='expired') return {failure:'RESERVATION_EXPIRED' as const};
      if (r.status!=='reserved') return {failure:'INVALID_RENTAL_STATE' as const};
      const blocked=await tx.paymentAttempt.findFirst({where:{rentalId,OR:[{status:{in:['pending','unresolved','succeeded']}},{needsReview:true}]}});
      if (blocked) return {failure:'PAYMENT_PENDING' as const};
      if (!['none','rejected'].includes(r.paymentState)) return {failure:'INVALID_RENTAL_STATE' as const};
      const id=randomUUID(); await paymentStarted(tx,r,id,now);
      const attempt=await tx.paymentAttempt.create({data:{id,rentalId,userId:owner.userId,idempotencyKey:key,requestHash:hash,amountMinor:r.amountMinor,currency:r.currency,createdAt:now,updatedAt:now}});
      await tx.paymentDispatchJob.create({data:{attemptId:id,scenario:this.config.scenario,maxAttempts:5,runAt:now,createdAt:now,updatedAt:now}});
      return dto(attempt);
    },{timeout:15000});
    if ('failure' in result) throw new OperationError(result.failure); return result;
  }
  async read(token:string,id:string) {
    this.gate(); return this.database.getClient().$transaction(async tx=>{
      const owner=await this.auth.authorize(new PrismaAuthTransaction(tx),token);
      const attempt=await tx.paymentAttempt.findFirst({where:{id,userId:owner.userId}});
      if(!attempt)throw new OperationError('PAYMENT_NOT_FOUND'); return dto(attempt);
    });
  }
  async accept(message:PaymentMessage) {
    this.gate();
    const hash=createHash('sha256').update(JSON.stringify([1,message.attemptId,message.eventId,message.outcome,message.amountMinor,message.currency])).digest('hex');
    return this.database.getClient().$transaction(async tx=>{
      // Serialize event identity before resource locks; conflicting event IDs never become a second canonical message.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`test-payment-event:${message.eventId}`},0))`;
      const initial=await tx.paymentAttempt.findUnique({where:{id:message.attemptId}});
      if(!initial)throw new OperationError('PAYMENT_NOT_FOUND');
      let r=await lockExpiryRental(tx,initial.rentalId);
      await tx.$queryRaw`SELECT id FROM payment_attempts WHERE id=${initial.id}::uuid FOR UPDATE`;
      let a=await tx.paymentAttempt.findUniqueOrThrow({where:{id:initial.id}});
      const repeated=await tx.paymentResult.findUnique({where:{adapter_eventId_payloadHash:{adapter:'test',eventId:message.eventId,payloadHash:hash}}});
      if(repeated)return dto(a);
      const canonical=await tx.paymentResult.findFirst({where:{adapter:'test',eventId:message.eventId,isCanonical:true}});
      await tx.$queryRaw`SELECT id FROM rental_jobs WHERE rental_id=${r.id}::uuid ORDER BY id FOR UPDATE`;
      const now=await expiryClock(tx); r=await settlePaymentDeadline(tx,r,now);
      const decision=classifyTestPayment(a,r,message,now,!!canonical);
      const conflict=decision==='conflict';
      let disposition:'conflict'|'observed'|'late'|'applied'='observed'; const id=randomUUID(); let appliedVersion:number|null=null;
      if(conflict) {
        disposition='conflict';
        if(!a.needsReview)a=await tx.paymentAttempt.update({where:{id:a.id},data:{needsReview:true,version:a.version+1,updatedAt:now}});
        await paymentConflict(tx,r,now);
      } else if(decision==='unknown') {
        if(a.status!=='unresolved')a=await tx.paymentAttempt.update({where:{id:a.id},data:{status:'unresolved',version:a.version+1,updatedAt:now}});
      } else if(decision==='applied'||decision==='late') {
        const eligible=decision==='applied';
        disposition=eligible?'applied':'late';
        a=await tx.paymentAttempt.update({where:{id:a.id},data:{status:message.outcome==='success'?'succeeded':'rejected',applicationState:disposition,needsReview:!eligible||a.needsReview,acceptedAt:now,version:a.version+1,updatedAt:now}});
        if(eligible) { const next=await paymentApplied(tx,r,id,message.outcome as 'success'|'rejected',now); appliedVersion=next.version; }
      }
      await tx.paymentResult.create({data:{id,attemptId:a.id,adapter:'test',eventId:message.eventId,payloadHash:hash,outcome:message.outcome,amountMinor:message.amountMinor,currency:message.currency,isCanonical:!canonical,disposition,
        reasonCode:conflict?'PAYMENT_MESSAGE_CONFLICT':disposition==='late'?'LATE_PAYMENT_RESULT':null,receivedAt:now,appliedAt:disposition==='applied'?now:null,appliedRentalVersion:appliedVersion}});
      return dto(a);
    },{timeout:15000});
  }
  async claim(owner:string):Promise<DeliveryLease|null> {
    this.gate(); return this.database.getClient().$transaction(async tx=>{
      const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM payment_dispatch_jobs WHERE run_at<=clock_timestamp() AND (status='pending' OR (status='running' AND locked_until<=clock_timestamp())) ORDER BY run_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if(!rows.length)return null;
      const job=await tx.paymentDispatchJob.findUniqueOrThrow({where:{id:rows[0].id}}); const now=await expiryClock(tx);
      if(job.attempts>=job.maxAttempts) { await tx.paymentDispatchJob.update({where:{id:job.id},data:{status:'failed',finishedAt:now,updatedAt:now,leaseOwner:null,lockedUntil:null,lastErrorCode:'ATTEMPTS_EXHAUSTED'}});return null; }
      const next=await tx.paymentDispatchJob.update({where:{id:job.id},data:{status:'running',attempts:job.attempts+1,leaseToken:job.leaseToken+1,leaseOwner:owner,lockedUntil:new Date(+now+30000),updatedAt:now}});
      return {id:next.id,owner,token:next.leaseToken};
    });
  }
  async dispatch(lease:DeliveryLease) {
    this.gate(); const job=await this.database.getClient().paymentDispatchJob.findUniqueOrThrow({where:{id:lease.id},include:{attempt:true}});
    if(job.status!=='running'||job.leaseOwner!==lease.owner||job.leaseToken!==lease.token)return;
    // Adapter invocation happens outside any database transaction. Its key and scenario are immutable.
    const result=await this.adapter.execute({attemptId:job.attemptId,scenario:job.scenario,amountMinor:job.attempt.amountMinor,currency:job.attempt.currency});
    await this.accept(result); await this.complete(lease,false);
  }
  async complete(lease:DeliveryLease,failed:boolean) {
    this.gate(); await this.database.getClient().$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM payment_dispatch_jobs WHERE id=${lease.id}::uuid FOR UPDATE`;
      const job=await tx.paymentDispatchJob.findUniqueOrThrow({where:{id:lease.id}}); const now=await expiryClock(tx);
      if(job.status!=='running'||job.leaseOwner!==lease.owner||job.leaseToken!==lease.token||!job.lockedUntil||now>=job.lockedUntil)return;
      const saved=await tx.paymentResult.count({where:{attemptId:job.attemptId,isCanonical:true}});
      const exhausted=failed && job.attempts>=job.maxAttempts;
      const status=failed?(exhausted?'failed':'pending'):(saved?'succeeded':'failed');
      await tx.paymentDispatchJob.update({where:{id:job.id},data:{status,leaseOwner:null,lockedUntil:null,updatedAt:now,finishedAt:status==='pending'?null:now,
        ...(status==='pending'?{runAt:new Date(+now+Math.min(30000,1000*2**(job.attempts-1)))}:{}),lastErrorCode:failed?'PAYMENT_DISPATCH_FAILED':saved?null:'PAYMENT_RESULT_CONFLICT'}});
    });
  }
}
