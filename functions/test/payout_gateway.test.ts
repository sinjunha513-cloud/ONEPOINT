import assert from 'node:assert/strict';
import {test} from 'node:test';
import {HttpsError} from 'firebase-functions/v2/https';
import {TossGateway} from '../src/toss_gateway';
import {encryptPayout,decryptPayout,TossPayoutGateway} from '../src/payout_gateway';
const key='ab'.repeat(32),input={refPayoutId:'op_example',destination:'seller_example',amount:{currency:'KRW' as const,value:8800},scheduleType:'EXPRESS' as const,transactionDescription:'원포인트'};
const result={id:'payout_example',...input,status:'IN_PROGRESS'};
const code=(c:string)=>(e:unknown)=>e instanceof HttpsError&&e.code===c;
test('test and live payment keys cannot cross environments',()=>{
 for(const [secret,mode]of [['test_sk_example','live'],['live_gsk_example','test'],['','test']] as const)assert.throws(()=>new TossGateway(secret,mode),code('failed-precondition'));
 assert.equal(new TossGateway('live_sk_example','live').mode,'live');
});
test('payout encryption uses independent nonces and authenticates the entire payload',()=>{
 const a=encryptPayout([input],key),b=encryptPayout([input],key);assert.notEqual(a,b);assert.deepEqual(decryptPayout(a,key),[input]);
 const header=JSON.parse(Buffer.from(a.split('.')[0],'base64url').toString());assert.equal(header.alg,'dir');assert.equal(header.enc,'A256GCM');assert.match(header.nonce,/^[a-f0-9-]{36}$/);assert.match(header.iat,/\+00:00$/);
 const parts=a.split('.');parts[3]=(parts[3][0]==='A'?'B':'A')+parts[3].slice(1);
 assert.throws(()=>decryptPayout(parts.join('.'),key),code('data-loss'));assert.throws(()=>decryptPayout(a,'cd'.repeat(32)),code('data-loss'));
});
test('payout rejects public/widget keys and missing security configuration',()=>{
 for(const secret of ['test_gsk_example','live_sk_example','test_ck_example',''])assert.throws(()=>new TossPayoutGateway(secret,key,'test'),code('failed-precondition'));
 assert.throws(()=>new TossPayoutGateway('test_sk_example','short','test'),code('failed-precondition'));
});
test('payout POST transmits only encrypted bytes and preserves idempotency',async()=>{
 const transport=async(url:unknown,options?:RequestInit)=>{
  assert.equal(url,'https://api.tosspayments.com/v2/payouts');assert.equal(options?.method,'POST');
  const h=options?.headers as Record<string,string>;assert.equal(h['Content-Type'],'text/plain');assert.equal(h['TossPayments-api-security-mode'],'ENCRYPTION');assert.equal(h['Idempotency-Key'],'stable');assert.deepEqual(decryptPayout(options?.body as string,key),[input]);
  return new Response(encryptPayout({entityBody:{items:[result]}},key));
 };
 assert.equal((await new TossPayoutGateway('test_sk_example',key,'test',transport as typeof fetch).request(input,'stable')).id,result.id);
});
test('payout GET validates authoritative currency, amount and status',async()=>{
 for(const bad of [{...result,amount:{currency:'USD',value:8800}},{...result,amount:{currency:'KRW',value:1.5}},{...result,status:'UNKNOWN'}]){
  const transport=async()=>new Response(JSON.stringify({entityBody:bad}));
  await assert.rejects(new TossPayoutGateway('test_sk_example',key,'test',transport as typeof fetch).get('id'),code('data-loss'));
 }
});
test('payout timeout and unencrypted responses never report successful transfer',async()=>{
 const timeout=async()=>{throw Error('network');};
 await assert.rejects(new TossPayoutGateway('test_sk_example',key,'test',timeout as typeof fetch).request(input,'stable'),code('unavailable'));
 const invalid=async()=>new Response(JSON.stringify(result));
 await assert.rejects(new TossPayoutGateway('test_sk_example',key,'test',invalid as typeof fetch).request(input,'stable'),code('data-loss'));
});
