import {getApps,initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {defineSecret,defineString,defineBoolean} from 'firebase-functions/params';
import {onCall,HttpsError,onRequest} from 'firebase-functions/v2/https';
import {onSchedule} from 'firebase-functions/v2/scheduler';
import {authenticatedInput,activeMember} from './platform_access';
import {documentId} from './domain';
import {approvedCommerce} from './commerce_controls';
import {TossPayoutGateway} from './payout_gateway';
import {PayoutService} from './payout_service';
if(!getApps().length)initializeApp();
const secret=defineSecret('TOSS_PAYOUT_SECRET_KEY'),security=defineSecret('TOSS_PAYOUT_SECURITY_KEY'),mode=defineString('PAYOUT_GATEWAY_MODE',{default:'test'}),enabled=defineBoolean('PAYOUTS_ENABLED',{default:false});
const options={region:'asia-northeast3',maxInstances:2,timeoutSeconds:120,secrets:[secret,security]};
async function service(readOnly=false){if(!['test','live'].includes(mode.value())||(!readOnly&&!enabled.value()))throw new HttpsError('failed-precondition','정산 서비스가 준비 중입니다.');if(!readOnly)await approvedCommerce('payouts');return new PayoutService(getFirestore(),new TossPayoutGateway(secret.value(),security.value(),mode.value() as 'test'|'live'));}
async function administrator(r:any,keys:string[]){const input=authenticatedInput(r,keys);await getFirestore().runTransaction(async tx=>{if((await activeMember(tx,input.uid)).role!=='admin')throw new HttpsError('permission-denied','관리자만 지급을 요청할 수 있습니다.');});const authTime=Number(r.auth?.token.auth_time)*1000;if(!Number.isFinite(authTime)||Math.abs(Date.now()-authTime)>300000)throw new HttpsError('failed-precondition','다시 로그인한 뒤 지급 업무를 진행해 주세요.');return input.data;}
export const linkPayoutSeller=onCall(options,async r=>{const d=await administrator(r,['coachUid','sellerId']);if(typeof d.sellerId!=='string'||!d.sellerId.trim()||d.sellerId.length>100)throw new HttpsError('invalid-argument','셀러 식별자를 확인해 주세요.');return (await service()).linkSeller(documentId(d.coachUid,'coachUid'),d.sellerId);});
export const requestCoachPayout=onCall(options,async r=>{const d=await administrator(r,['paymentId']);return (await service()).request(documentId(d.paymentId,'paymentId'));});
export const retryCoachPayout=onCall(options,async r=>{const d=await administrator(r,['paymentId']);return (await service()).retry(documentId(d.paymentId,'paymentId'));});
export const reconcileCoachPayout=onCall(options,async r=>{const d=await administrator(r,['paymentId','providerPayoutId']);if(d.providerPayoutId!==undefined&&(typeof d.providerPayoutId!=='string'||!d.providerPayoutId||d.providerPayoutId.length>100))throw new HttpsError('invalid-argument','지급 식별자를 확인해 주세요.');return (await service(true)).reconcile(documentId(d.paymentId,'paymentId'),d.providerPayoutId as string|undefined);});
export const payoutWebhook=onRequest(options,async(r,response)=>{
  if(r.method!=='POST'){response.sendStatus(405);return;}
  try{const id=r.body?.data?.id;if(typeof id!=='string'||id.length>100){response.sendStatus(400);return;}const jobs=await getFirestore().collection('payout_jobs').where('providerPayoutId','==',id).limit(1).get();if(jobs.empty){response.sendStatus(202);return;}await(await service(true)).reconcile(jobs.docs[0].id);response.status(200).json({received:true});}catch{response.status(503).json({code:'PAYOUT_VERIFICATION_PENDING'});}
});
export const reconcilePendingPayouts=onSchedule({...options,schedule:'every 15 minutes'},async()=>{
  let api:PayoutService;try{api=await service(true);}catch{return;}
  const jobs=await getFirestore().collection('payout_jobs').where('status','in',['submitting','processing','verification_required']).limit(25).get();
  for(const job of jobs.docs){try{await api.reconcile(job.id);}catch{/* Retain the claim and reference for operator verification. */}}
});
