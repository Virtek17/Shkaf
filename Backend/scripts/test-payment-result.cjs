// Trusted local developer tool; there is deliberately no public result-injection endpoint.
(async()=>{
 const [id,outcome,event]=process.argv.slice(2);
 if(!/^[a-f0-9-]{36}$/i.test(id??'')||!['success','rejected','unknown'].includes(outcome)||event && !/^[A-Za-z0-9._:-]{1,128}$/.test(event))throw new Error('Usage: npm run payment:resolve -- attemptId success|rejected|unknown [eventId]');
 const {createApp}=await import('../dist/create-app.js');
 const {DatabaseService}=await import('../dist/database/database.service.js');
 const {PrismaPaymentResults}=await import('../dist/modules/payments/infrastructure/prisma-payment-results.js');
 const app=await createApp();app.useLogger(false);
 try{
  const a=await app.get(DatabaseService).getClient().paymentAttempt.findUniqueOrThrow({where:{id:id.toLowerCase()}});
  const result=await app.get(PrismaPaymentResults).accept({attemptId:a.id,eventId:event??`test:manual:${a.id}:${outcome}`,outcome,amountMinor:a.amountMinor,currency:a.currency});
  console.log(JSON.stringify(result));
 }finally{await app.close();}
})().catch(()=>{console.error('Test payment resolution failed. Check IDs, build, database and TEST_PAYMENTS_ENABLED; production is forbidden.');process.exitCode=1;});
