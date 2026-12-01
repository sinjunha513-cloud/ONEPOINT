import {getFirestore,Timestamp} from 'firebase-admin/firestore';
import {onCall,HttpsError} from 'firebase-functions/v2/https';
import {authenticatedInput,activeMember} from './platform_access';
import {sellerReference} from './payout_service';
import {commercePolicyVersion} from './commerce_controls';
import {documentId} from './domain';
const options={region:'asia-northeast3',maxInstances:2};
export const getPayoutReadiness=onCall(options,async r=>{
 const {uid}=authenticatedInput(r,[]);
 return getFirestore().runTransaction(async tx=>{
  const actor=await activeMember(tx,uid),c=(await tx.get(getFirestore().doc('commerce_settings/active'))).data();
  const enabled=c?.contractVerified===true&&c.payoutsEnabled===true&&c.policyVersion===commercePolicyVersion&&c.policyApprovedAt instanceof Timestamp&&Number.isInteger(c.payoutHoldDays)&&c.payoutHoldDays>=0&&c.payoutHoldDays<=30;
  return {enabled,payoutHoldDays:enabled?c?.payoutHoldDays:null,...(actor.role==='admin'?{contractVerified:c?.contractVerified===true,policyApproved:c?.policyApprovedAt instanceof Timestamp,policyVersion:c?.policyVersion??null}:{})};
 });
});
export const getPayoutSeller=onCall(options,async r=>{
 const {uid,data}=authenticatedInput(r,['coachUid']);
 return getFirestore().runTransaction(async tx=>{
  const actor=await activeMember(tx,uid),target=data.coachUid===undefined?uid:documentId(data.coachUid,'coachUid');
  if(target!==uid&&actor.role!=='admin')throw new HttpsError('permission-denied','본인의 정산 정보만 확인할 수 있습니다.');
  const d=(await tx.get(getFirestore().doc('payout_sellers/'+target))).data();
  return {refSellerId:sellerReference(target),connected:!!d?.sellerId,status:d?.status??'NOT_LINKED',...(actor.role==='admin'?{sellerId:d?.sellerId??null}:{})};
 });
});
