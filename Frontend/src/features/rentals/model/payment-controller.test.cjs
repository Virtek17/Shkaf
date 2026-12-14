const {test}=require('node:test');const assert=require('node:assert/strict');
const {PaymentController}=require('./payment-controller.ts');
const rentalId='12345678-1234-4234-8234-123456789abc';const attemptId='22345678-1234-4234-8234-123456789abc';const key='32345678-1234-4234-8234-123456789abc';
const pending={attemptId,rentalId,status:'pending',applicationState:'none',needsReview:false,amountMinor:12345,currency:'RUB',createdAt:'2026-12-01T10:00:00.000Z',acceptedAt:null,testMode:true};
function memory(){let value=null;return {read:async()=>value,write:async next=>{value=JSON.parse(JSON.stringify(next));}};}
test('R09.5 lost start response restores the same durable key after restart; unknown never starts another attempt',async()=>{
 const storage=memory();const calls=[];let first=true;let reads=0;
 const api={start:async(id,k)=>{calls.push([id,k]);if(first){first=false;throw new Error('response lost');}return pending;},read:async()=>{reads++;return {...pending,status:'unresolved'};}};
 const original=new PaymentController(rentalId,api,storage,()=>key);await original.load();await original.start();assert.ok(original.getSnapshot().error);assert.equal(calls.length,1);
 original.dispose();const restored=new PaymentController(rentalId,api,storage,()=>assert.fail('must reuse saved key'));await restored.load();assert.deepEqual(calls,[[rentalId,key],[rentalId,key]]);assert.equal(restored.getSnapshot().attempt.attemptId,attemptId);
 await restored.load();await restored.retryRejected();assert.equal(reads,1);assert.equal(calls.length,2);assert.equal(restored.getSnapshot().attempt.status,'unresolved');
});
test('R09.5 persists before POST; storage failure prevents payment and parallel clicks share one start',async()=>{
 let calls=0;const api={start:async()=>{calls++;return pending;},read:async()=>pending};
 const broken=new PaymentController(rentalId,api,{read:async()=>null,write:async()=>{throw new Error('storage unavailable');}},()=>key);
 await broken.load();await broken.start();assert.equal(calls,0);assert.ok(broken.getSnapshot().error);
 const storage=memory();let release;const gate=new Promise(r=>{release=r;});
 const good=new PaymentController(rentalId,{...api,start:async()=>{assert.equal((await storage.read()).key,key);calls++;await gate;return pending;}},storage,()=>key);
 await good.load();const one=good.start();const two=good.start();await new Promise(r=>setImmediate(r));assert.equal(calls,1);release();await Promise.all([one,two]);assert.equal(good.getSnapshot().attempt.attemptId,attemptId);
});
test('R09.5 account switch before storage completes prevents POST; obsolete completions cannot expose data',async()=>{
 let current=true;let release;let calls=0;const gate=new Promise(r=>{release=r;});
 const c=new PaymentController(rentalId,{start:async()=>{calls++;return pending;},read:async()=>pending},{read:async()=>null,write:async()=>gate},()=>key,()=>current);
 await c.load();const started=c.start();current=false;release();await started;assert.equal(calls,0);assert.equal(c.getSnapshot().attempt,null);
});
test('R09.5 only an explicit final rejection permits a new key; late success remains review',async()=>{
 const storage=memory();await storage.write({rentalId,key,attemptId});let starts=0;let failRead=false;
 let result={...pending,status:'succeeded',applicationState:'late',needsReview:true,acceptedAt:'2026-12-01T10:01:00.000Z'};
 const c=new PaymentController(rentalId,{read:async()=>{if(failRead)throw new Error('network');return result;},start:async()=>{starts++;return pending;}},storage,()=>key.replace(/^3/,'4'));
 await c.load();await c.retryRejected();assert.equal(starts,0);assert.equal(c.getSnapshot().attempt.needsReview,true);
 result={...pending,status:'rejected',applicationState:'applied',acceptedAt:'2026-12-01T10:01:00.000Z'};await c.load();failRead=true;await c.load();await c.retryRejected();assert.equal(starts,0);failRead=false;await c.load();await c.retryRejected();assert.equal(starts,1);assert.equal((await storage.read()).key,key.replace(/^3/,'4'));
});
