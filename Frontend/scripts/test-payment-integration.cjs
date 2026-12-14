// Optional live integration: dedicated test DB only, never the configured local beri.
require('./test-register.cjs');
const assert=require('node:assert/strict');const path=require('node:path');const net=require('node:net');const {spawn,spawnSync}=require('node:child_process');
(async()=>{
 assert.equal(process.env.DATABASE_URL,process.env.TEST_DATABASE_URL);assert.match(new URL(process.env.DATABASE_URL).pathname,/^\/beri_c0[56]_test_[a-z0-9_]+$/);
 const backend=path.resolve(__dirname,'../../Backend');const {Client}=require(require.resolve('pg',{paths:[backend]}));const db=new Client({connectionString:process.env.DATABASE_URL});await db.connect();
 const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const env={...process.env,NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),AUTH_DEV_ENABLED:'true',AUTH_RATE_LIMIT_SECRET:'r095-integration-test-only-secret-not-production',TEST_PAYMENTS_ENABLED:'true',TEST_PAYMENT_SCENARIO:'unknown'};
 const child=spawn(process.execPath,['dist/main.js'],{cwd:backend,env,stdio:'ignore',windowsHide:true});let launchError;child.once('error',e=>{launchError=e;});const exited=new Promise(r=>child.once('exit',r));
 const root=`http://127.0.0.1:${port}`;process.env.EXPO_PUBLIC_API_URL=root;
 const records=new Map();global.localStorage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
 try{
  let ready=false;for(let i=0;i<200;i++){if(launchError)throw launchError;assert.equal(child.exitCode,null,'backend exited');try{if((await fetch(root+'/health')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,25));}assert.equal(ready,true,'backend readiness');
  const registered=await fetch(root+'/api/v1/auth/dev/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'r095_integration',password:'r095-integration-password-123'})});assert.equal(registered.status,201);const session=await registered.json();
  const authorized={authorized:work=>work(session.accessToken)};
  const {rentalApi,bookingKey}=require('../src/features/rentals/api/rental-api.ts');const {paymentApi}=require('../src/features/rentals/api/payment-api.ts');const {PaymentController}=require('../src/features/rentals/model/payment-controller.ts');const {paymentStorage}=require('../src/features/rentals/api/payment-storage.web.ts');
  const catalog=await (await fetch(root+'/api/v1/products')).json();const item=catalog.items.find(p=>p.availability.status==='available');assert.ok(item);
  const rentals=rentalApi(authorized);const proposal=await rentals.quote(item.id,'hour');const rentalId=await rentals.book({key:bookingKey(),quoteId:proposal.quoteId,acceptedTermsVersion:proposal.termsVersion,acceptedTerms:true});
  const api=paymentApi(authorized);const storage=paymentStorage(session.user.userId,rentalId);let first=true;const keys=[];
  const transport={...api,start:async(id,key)=>{keys.push(key);const data=await api.start(id,key);if(first){first=false;throw new Error('simulated lost response');}return data;}};
  const initial=new PaymentController(rentalId,transport,storage,bookingKey);await initial.load();await initial.start();assert.ok(initial.getSnapshot().error);initial.dispose();
  const restored=new PaymentController(rentalId,transport,paymentStorage(session.user.userId,rentalId),()=>assert.fail('restoration generated a new key'));
  await restored.load();assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
  for(let i=0;i<100&&restored.getSnapshot().attempt?.status!=='unresolved';i++){await new Promise(r=>setTimeout(r,25));await restored.load();}
  assert.equal(restored.getSnapshot().attempt.status,'unresolved');assert.equal((await db.query('SELECT count(*)::int AS n FROM payment_attempts')).rows[0].n,1);
  const attemptId=restored.getSnapshot().attempt.attemptId;
  const result=spawnSync(process.execPath,['scripts/test-payment-result.cjs',attemptId,'success'],{cwd:backend,env,encoding:'utf8',timeout:20000,windowsHide:true});assert.equal(result.status,0,result.stderr);
  await restored.load();assert.equal(restored.getSnapshot().attempt.status,'succeeded');assert.equal(restored.getSnapshot().attempt.applicationState,'applied');
  const current=await rentals.detail(rentalId);assert.equal(current.status,'waiting_pickup');assert.equal(current.paymentState,'confirmed');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM payment_attempts')).rows[0].n,1);
  assert.equal(await paymentStorage('another-user',rentalId).read(),null);
  console.log('R09.5 live integration passed: frontend adapters → quote/booking → lost payment response → restored key → unknown → trusted resolution → waiting_pickup; one attempt, isolated account.');
 }finally{if(child.exitCode===null&&!launchError){child.kill('SIGTERM');await exited;}await db.end();}
})().catch(error=>{console.error(error);process.exitCode=1;});
