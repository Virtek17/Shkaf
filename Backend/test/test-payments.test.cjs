const {test}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');
const {expiryFixture}=require('./support/expiry-fixture.cjs');const url=process.env.TEST_DATABASE_URL;
test('R09.4 simulator disabled by default, forbidden in production and deterministic',async()=>{
 const {readTestPaymentConfig}=await import('../dist/modules/payments/infrastructure/test-payment-config.js');
 assert.equal(readTestPaymentConfig({}).enabled,false);
 assert.throws(()=>readTestPaymentConfig({NODE_ENV:'production',TEST_PAYMENTS_ENABLED:'true'}));
 assert.throws(()=>readTestPaymentConfig({TEST_PAYMENT_SCENARIO:'paid'}));
 assert.throws(()=>readTestPaymentConfig({NODE_ENV:'prod',TEST_PAYMENTS_ENABLED:'true'}));
 const {SimulatedPaymentAdapter}=await import('../dist/modules/payments/infrastructure/test-adapter.js');const adapter=new SimulatedPaymentAdapter();
 const input={attemptId:randomUUID(),amountMinor:12345,currency:'RUB',scenario:'unknown'};
 assert.deepEqual(await adapter.execute(input),await adapter.execute(input));
});
test('R09.4 result at deadline is late; unknown and conflicts never grant pickup',async()=>{
 const {classifyTestPayment}=await import('../dist/modules/payments/domain/test-payment.js');
 const deadline=new Date('2026-11-30T12:00:00.000Z');const a={status:'pending',needsReview:false,amountMinor:100,currency:'RUB'};const r={status:'reserved',reservationExpiresAt:deadline};const m={attemptId:randomUUID(),eventId:'test',outcome:'success',amountMinor:100,currency:'RUB'};
 assert.equal(classifyTestPayment(a,r,m,new Date(+deadline-1),false),'applied');assert.equal(classifyTestPayment(a,r,m,deadline,false),'late');
 assert.equal(classifyTestPayment(a,r,{...m,outcome:'unknown'},deadline,false),'unknown');assert.equal(classifyTestPayment(a,r,{...m,amountMinor:1},deadline,false),'conflict');
 assert.equal(classifyTestPayment({...a,status:'rejected'},r,m,deadline,false),'conflict');assert.equal(classifyTestPayment(a,{...r,status:'expired'},m,new Date(+deadline-1),false),'late');
});
test('R09.4 HTTP isolation and durable simulation lifecycle', {skip:!url&&'Requires dedicated PostgreSQL'}, async t=>{
 assert.match(new URL(url).pathname,/^\/beri_c0[56]_test_[a-z0-9_]+$/);
 process.env.DATABASE_URL=url;process.env.AUTH_DEV_ENABLED='true';process.env.AUTH_RATE_LIMIT_SECRET='r094-test-secret-only-not-for-production';process.env.TEST_PAYMENTS_ENABLED='true';process.env.TEST_PAYMENT_SCENARIO='unknown';
 const {createApp}=await import('../dist/create-app.js');const {DatabaseService}=await import('../dist/database/database.service.js');const {AuthService}=await import('../dist/modules/identity/index.js');
 const {PrismaTestPayments}=await import('../dist/modules/payments/infrastructure/prisma-test-payments.js');
 const {PrismaExpiryQueue}=await import('../dist/modules/rentals/infrastructure/prisma-expiry-queue.js');const {reconcileExpiredItem}=await import('../dist/modules/rentals/infrastructure/reservation-expiry.js');
 const {testRentalTerms}=await import('../dist/modules/policies/index.js');const app=await createApp();app.useLogger(false);await app.listen(0,'127.0.0.1');const base=await app.getUrl();
 const db=new DatabaseService();const c=db.getClient();const store=app.get(PrismaTestPayments);let a,b;
 const clock=async()=>{const [r]=await c.$queryRaw`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`;return r.now;};
 const fixture=options=>expiryFixture(c,testRentalTerms,{past:false,userId:a.user.userId,...options});
 const graph=id=>c.rental.findUniqueOrThrow({where:{id},include:{claims:true,events:{orderBy:{sequence:'asc'}},jobs:true}});
 const start=(id,key=randomUUID(),token=a.accessToken,body={})=>fetch(base+`/api/v1/rentals/${id}/test-payment-attempts`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Idempotency-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const read=(id,token=a.accessToken)=>fetch(base+'/api/v1/test-payment-attempts/'+id,{headers:{Authorization:`Bearer ${token}`}});
 async function expect(r,status,code){const body=await r.json();assert.equal(r.status,status,JSON.stringify(body));assert.equal(r.headers.get('cache-control'),'no-store');if(code)assert.equal(body.code,code);return body;}
 const msg=(attempt,outcome,eventId=randomUUID())=>({attemptId:attempt.attemptId,outcome,eventId,amountMinor:attempt.amountMinor,currency:attempt.currency});
 async function waitPast(date){for(let i=0;i<200;i++){if(await clock()>=date)return;await new Promise(r=>setTimeout(r,20));}assert.fail('deadline');}
 const scenario=(name,work)=>t.test(name,async()=>{await c.$executeRawUnsafe('TRUNCATE payment_results,payment_dispatch_jobs,payment_attempts,rental_events,rental_jobs,rental_requests,inventory_claims,rentals,rental_quotes CASCADE');await work();});
 try{
  for(const login of ['payment_a','payment_b']){const r=await fetch(base+'/api/v1/auth/dev/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login,password:'r094-test-password-123'})});assert.equal(r.status,201);const s=await r.json();if(!a)a=s;else b=s;}
  await scenario('own start, strict body, unknown ownership, concurrent keys and durable replay',async()=>{
   const f=await fixture();const key=randomUUID();
   await expect(await start(f.rental.id,key,a.refreshToken),401,'AUTH_REQUIRED');
   await expect(await start(f.rental.id,key,a.accessToken,{scenario:'success'}),400,'INVALID_REQUEST');
   await expect(await start(f.rental.id,key,b.accessToken),404,'RENTAL_NOT_FOUND');
   const replies=await Promise.all([start(f.rental.id,key),start(f.rental.id,key)]);const one=await expect(replies[0],201);const two=await expect(replies[1],201);assert.equal(one.attemptId,two.attemptId);assert.equal(one.testMode,true);
   await expect(await read(one.attemptId,b.accessToken),404,'PAYMENT_NOT_FOUND');
   await expect(await start(f.rental.id),409,'PAYMENT_PENDING');
   const other=await fixture();await expect(await start(other.rental.id,key),409,'IDEMPOTENCY_CONFLICT');
   const r=await graph(f.rental.id);assert.equal(r.paymentState,'unresolved');assert.equal(r.version,2);assert.equal(await c.paymentAttempt.count(),1);assert.equal(await c.paymentDispatchJob.count(),1);assert.equal(r.jobs.filter(j=>j.status==='pending').length,1);
   const restarted=await createApp();restarted.useLogger(false);try{const replay=await restarted.get(PrismaTestPayments).start(a.accessToken,f.rental.id,key);assert.equal(replay.attemptId,one.attemptId);}finally{await restarted.close();}
   await c.user.update({where:{id:a.user.userId},data:{status:'blocked',blockedAt:await clock()}});await expect(await read(one.attemptId),401,'AUTH_REQUIRED');await c.user.update({where:{id:a.user.userId},data:{status:'active',blockedAt:null}});
  });
  await scenario('unknown dispatch survives restart and resolves once with ten minutes to pickup',async()=>{
   const f=await fixture();const p=await expect(await start(f.rental.id),201);const lease=await store.claim(randomUUID());await store.dispatch(lease);
   assert.equal((await expect(await read(p.attemptId),200)).status,'unresolved');assert.equal((await graph(f.rental.id)).paymentState,'unresolved');
   const success=msg(p,'success');await store.accept(success);const first=await graph(f.rental.id);assert.equal(first.status,'waiting_pickup');assert.equal(+first.pickupExpiresAt-+first.paymentConfirmedAt,600000);assert.equal(first.openedAt,null);assert.equal(first.startedAt,null);assert.equal(first.claims[0].releasedAt,null);
   await store.accept(success);await store.accept({...success,eventId:randomUUID()});const after=await graph(f.rental.id);assert.equal(after.version,first.version);assert.equal(+after.pickupExpiresAt,+first.pickupExpiresAt);assert.equal(after.events.length,3);assert.equal(await c.paymentResult.count(),3);
  });
  await scenario('rejection permits another attempt without extending the reservation',async()=>{
   const f=await fixture();const p=await expect(await start(f.rental.id),201);await store.accept(msg(p,'rejected'));const r=await graph(f.rental.id);assert.equal(r.paymentState,'rejected');assert.equal(+r.reservationExpiresAt,+f.rental.reservationExpiresAt);
   const next=await expect(await start(f.rental.id),201);assert.notEqual(next.attemptId,p.attemptId);await store.accept(msg(next,'success'));assert.equal((await graph(f.rental.id)).status,'waiting_pickup');
  });
  await scenario('late success enters review without releasing claim or granting pickup',async()=>{
   const f=await fixture({at:new Date(+await clock()-298500)});const p=await expect(await start(f.rental.id),201);await waitPast(f.rental.reservationExpiresAt);
   const result=await store.accept(msg(p,'success'));assert.equal(result.applicationState,'late');assert.equal(result.needsReview,true);const r=await graph(f.rental.id);assert.equal(r.status,'review');assert.equal(r.pickupExpiresAt,null);assert.equal(r.claims[0].releasedAt,null);
  });
  await scenario('closed rejected rental and new owner remain unchanged after contradictory success',async()=>{
   const f=await fixture({at:new Date(+await clock()-298500)});const p=await expect(await start(f.rental.id),201);await store.accept(msg(p,'rejected'));await waitPast(f.rental.reservationExpiresAt);await reconcileExpiredItem(db,f.item.id);
   const newer=await fixture({userId:b.user.userId});assert.equal(newer.item.id,f.item.id);
   const result=await store.accept(msg(p,'success'));assert.equal(result.status,'rejected');assert.equal(result.needsReview,true);assert.equal((await graph(f.rental.id)).status,'expired');assert.equal((await graph(newer.rental.id)).claims[0].releasedAt,null);
  });
  await scenario('conflicting event payload is preserved and cannot silently turn unknown into success',async()=>{
   const f=await fixture();const p=await expect(await start(f.rental.id),201);const unknown=msg(p,'unknown');await store.accept(unknown);await store.accept({...unknown,outcome:'success'});await store.accept({...unknown,outcome:'success'});
   assert.equal(await c.paymentResult.count(),2);assert.equal((await graph(f.rental.id)).status,'review');const r=await expect(await read(p.attemptId),200);assert.equal(r.status,'unresolved');assert.equal(r.needsReview,true);
  });
  await scenario('expired delivery lease is fenced; a delayed authentic result is still deduplicated',async()=>{
   const f=await fixture();const p=await expect(await start(f.rental.id),201);const first=await store.claim(randomUUID());
   await c.paymentDispatchJob.update({where:{id:first.id},data:{lockedUntil:new Date(+await clock()-1)}});const next=await store.claim(randomUUID());assert.equal(next.token,first.token+1);
   await store.complete(first,true);assert.equal((await c.paymentDispatchJob.findUniqueOrThrow({where:{id:first.id}})).status,'running');await store.dispatch(next);await store.dispatch(first);
   assert.equal(await c.paymentResult.count(),1);assert.equal((await expect(await read(p.attemptId),200)).status,'unresolved');
  });
  await scenario('technical adapter failure has finite retries and never becomes rejected or releases the item',async()=>{
   const f=await fixture();await expect(await start(f.rental.id),201);
   const broken=new PrismaTestPayments(db,app.get(AuthService),{enabled:true,scenario:'unknown'},{execute:async()=>{throw new Error('test adapter unavailable');}});
   let last;for(let i=0;i<5;i++){const lease=await broken.claim(randomUUID());last=lease.id;await assert.rejects(broken.dispatch(lease));await broken.complete(lease,true);const job=await c.paymentDispatchJob.findUniqueOrThrow({where:{id:last}});if(i<4)await c.paymentDispatchJob.update({where:{id:last},data:{runAt:await clock()}});else assert.equal(job.status,'failed');}
   assert.equal((await graph(f.rental.id)).claims[0].releasedAt,null);assert.equal((await graph(f.rental.id)).paymentState,'unresolved');assert.equal(await c.paymentResult.count(),0);
  });
  await scenario('pickup deadline uses durable worker and read fallback, retaining the paid claim',async()=>{
   const f=await fixture({past:true,at:new Date(+await clock()-1200000)});const at=new Date(+f.rental.reservedAt+1000);const deadline=new Date(+at+600000);
   await c.$transaction(async tx=>{await tx.rental.update({where:{id:f.rental.id},data:{status:'waiting_pickup',paymentState:'confirmed',paymentConfirmedAt:at,pickupExpiresAt:deadline,version:2}});await tx.rentalEvent.create({data:{rentalId:f.rental.id,sequence:2,type:'state_changed',fromStatus:'reserved',toStatus:'waiting_pickup',actorKind:'system',occurredAt:at,effectiveAt:at}});await tx.rentalJob.update({where:{id:f.job.id},data:{status:'obsolete',finishedAt:await clock()}});await tx.rentalJob.create({data:{rentalId:f.rental.id,kind:'pickup_expire',expectedVersion:2,expectedDeadline:deadline,runAt:deadline,maxAttempts:3,createdAt:at,updatedAt:at}});});
   const queue=new PrismaExpiryQueue(db);assert.equal(await queue.process(await queue.claim(randomUUID())),'review');const r=await graph(f.rental.id);assert.equal(r.reviewReason,'PICKUP_EXPIRED');assert.equal(r.claims[0].releasedAt,null);
  });
  await scenario('receipt write failure rolls back projection and the same result can retry',async()=>{
   const f=await fixture();const p=await expect(await start(f.rental.id),201);const success=msg(p,'success');
   await c.$executeRawUnsafe("CREATE FUNCTION r094_result_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected result failure'; END $$");
   await c.$executeRawUnsafe('CREATE TRIGGER r094_result_failure BEFORE INSERT ON payment_results FOR EACH ROW EXECUTE FUNCTION r094_result_failure()');
   try{await assert.rejects(store.accept(success));}finally{await c.$executeRawUnsafe('DROP TRIGGER r094_result_failure ON payment_results');await c.$executeRawUnsafe('DROP FUNCTION r094_result_failure()');}
   const original=await graph(f.rental.id);assert.equal(original.status,'reserved');assert.equal(original.version,2);assert.equal(original.claims[0].releasedAt,null);assert.equal(await c.paymentResult.count(),0);
   await store.accept(success);assert.equal((await graph(f.rental.id)).status,'waiting_pickup');assert.equal(await c.paymentResult.count(),1);
  });
  await scenario('deadline worker and result race commits one review and never grants late pickup',async()=>{
   const f=await fixture({at:new Date(+await clock()-298500)});const p=await expect(await start(f.rental.id),201);await waitPast(f.rental.reservationExpiresAt);
   const queue=new PrismaExpiryQueue(db);const lease=await queue.claim(randomUUID());assert.ok(lease);
   await Promise.all([queue.process(lease),store.accept(msg(p,'success'))]);
   const r=await graph(f.rental.id);assert.equal(r.status,'review');assert.equal(r.version,3);assert.equal(r.events.length,3);assert.equal(r.claims[0].releasedAt,null);assert.equal(r.pickupExpiresAt,null);
  });
  await scenario('real main starts delivery worker; trusted CLI resolves unknown without a public result route',async()=>{
   const f=await fixture();const p=await expect(await start(f.rental.id),201);
   const denied=await fetch(base+'/api/v1/test-payment-attempts/'+p.attemptId+'/results',{method:'POST',headers:{Authorization:`Bearer ${a.accessToken}`,'Content-Type':'application/json'},body:JSON.stringify({paid:true})});assert.equal(denied.status,404);
   const net=require('node:net');const {spawn,spawnSync}=require('node:child_process');const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
   const child=spawn(process.execPath,['dist/main.js'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1'},stdio:'ignore',windowsHide:true});let launchError;child.once('error',e=>{launchError=e;});const exited=new Promise(r=>child.once('exit',r));
   try{for(let n=0;n<200;n++){if(launchError)throw launchError;const current=await c.paymentAttempt.findUniqueOrThrow({where:{id:p.attemptId}});if(current.status==='unresolved')break;assert.equal(child.exitCode,null);await new Promise(r=>setTimeout(r,25));}assert.equal((await expect(await read(p.attemptId),200)).status,'unresolved');}
   finally{if(child.exitCode===null&&!launchError){child.kill('SIGTERM');await exited;}}
   const resolved=spawnSync(process.execPath,['scripts/test-payment-result.cjs',p.attemptId,'success'],{env:process.env,encoding:'utf8',timeout:20000,windowsHide:true});assert.equal(resolved.status,0,resolved.stderr);
   const r=await graph(f.rental.id);assert.equal(r.status,'waiting_pickup');assert.equal(r.openedAt,null);
   const repeated=spawnSync(process.execPath,['scripts/test-payment-result.cjs',p.attemptId,'success'],{env:process.env,encoding:'utf8',timeout:20000,windowsHide:true});assert.equal(repeated.status,0,repeated.stderr);assert.equal((await graph(f.rental.id)).version,r.version);
  });
  await scenario('disabled simulator has no usable start/read routes',async()=>{
   process.env.TEST_PAYMENTS_ENABLED='false';const disabled=await createApp();disabled.useLogger(false);try{await disabled.listen(0,'127.0.0.1');const root=await disabled.getUrl();const r=await fetch(root+'/api/v1/test-payment-attempts/'+randomUUID(),{headers:{Authorization:`Bearer ${a.accessToken}`}});await expect(r,404,'TEST_PAYMENTS_DISABLED');}finally{await disabled.close();process.env.TEST_PAYMENTS_ENABLED='true';}
  });
 }finally{await app.close();await c.$executeRawUnsafe('TRUNCATE payment_results,payment_dispatch_jobs,payment_attempts,rental_events,rental_jobs,rental_requests,inventory_claims,rentals,rental_quotes,users CASCADE');await db.onModuleDestroy();delete process.env.AUTH_DEV_ENABLED;delete process.env.AUTH_RATE_LIMIT_SECRET;delete process.env.TEST_PAYMENTS_ENABLED;delete process.env.TEST_PAYMENT_SCENARIO;}
});
