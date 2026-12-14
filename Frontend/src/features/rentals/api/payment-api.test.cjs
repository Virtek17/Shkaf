const {test}=require('node:test');const assert=require('node:assert/strict');
const {paymentApi,testPayment,paymentIntent}=require('./payment-api.ts');
const id='12345678-1234-4234-8234-123456789abc';const attempt='22345678-1234-4234-8234-123456789abc';const key='32345678-1234-4234-8234-123456789abc';
const dto={attemptId:attempt,rentalId:id,status:'pending',applicationState:'none',needsReview:false,amountMinor:42123,currency:'RUB',createdAt:'2026-12-01T10:00:00.000Z',acceptedAt:null,testMode:true};
test('R09.5 HTTP start sends only empty body/key, validates test mode, ownership and amount',async()=>{
 const old=global.fetch;const oldUrl=process.env.EXPO_PUBLIC_API_URL;process.env.EXPO_PUBLIC_API_URL='https://example.invalid';const calls=[];const api=paymentApi({authorized:work=>work('access')});
 try{global.fetch=async(url,options)=>{calls.push({url,options});return Response.json(dto);};const data=await api.start(id,key);assert.equal(data.amountMinor,42123);assert.equal(calls[0].options.body,'{}');assert.equal(calls[0].options.headers.get('Idempotency-Key'),key);assert.equal(calls[0].options.headers.get('Authorization'),'Bearer access');
 await api.read(id,attempt);assert.equal(calls[1].options.body,undefined);
 for(const body of [{...dto,testMode:false},{...dto,rentalId:attempt},{...dto,amountMinor:1.2},{...dto,needsReview:'false'},{...dto,status:'succeeded'},{...dto,applicationState:'late'}])assert.throws(()=>testPayment(body,id));
 assert.throws(()=>testPayment({...dto,attemptId:key},id,attempt));assert.throws(()=>paymentIntent({rentalId:id,key:'bad'},id));
 global.fetch=async()=>Response.json({code:'TEST_PAYMENTS_DISABLED'},{status:404});await assert.rejects(api.start(id,key),e=>e.code==='TEST_PAYMENTS_DISABLED');
 }finally{global.fetch=old;if(oldUrl===undefined)delete process.env.EXPO_PUBLIC_API_URL;else process.env.EXPO_PUBLIC_API_URL=oldUrl;}
});
test('R09.5 persisted web intent is isolated by API, user and rental; no tokens stored',async()=>{
 const {paymentStorage}=require('./payment-storage.web.ts');const previous=global.localStorage;const oldUrl=process.env.EXPO_PUBLIC_API_URL;const records=new Map();global.localStorage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
 process.env.EXPO_PUBLIC_API_URL='https://one.invalid';
 try{const first=paymentStorage('user-one',id);await first.write({rentalId:id,key});assert.equal((await first.read()).key,key);assert.equal(await paymentStorage('user-two',id).read(),null);assert.equal(await paymentStorage('user-one',attempt).read(),null);
 process.env.EXPO_PUBLIC_API_URL='https://two.invalid';assert.equal(await paymentStorage('user-one',id).read(),null);for(const value of records.values())assert.deepEqual(Object.keys(JSON.parse(value)).sort(),['key','rentalId']);
 }finally{global.localStorage=previous;if(oldUrl===undefined)delete process.env.EXPO_PUBLIC_API_URL;else process.env.EXPO_PUBLIC_API_URL=oldUrl;}
});
