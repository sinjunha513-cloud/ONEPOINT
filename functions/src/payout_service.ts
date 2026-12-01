import {createHash} from 'node:crypto';
import {Firestore,FieldValue,Timestamp} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {PayoutGateway,PayoutResult} from './payout_gateway';
import {commercePolicyVersion} from './commerce_controls';

export const sellerReference=(uid:string)=>'coach_'+createHash('sha256').update(uid).digest('hex').slice(0,40);
const stamp=()=>FieldValue.serverTimestamp();
export class PayoutService {
  constructor(private db:Firestore,private gateway:PayoutGateway){}
  private async controls(tx:FirebaseFirestore.Transaction){
    const c=(await tx.get(this.db.doc('commerce_settings/active'))).data();
    if(!c||c.contractVerified!==true||c.payoutsEnabled!==true||c.policyVersion!==commercePolicyVersion||!(c.policyApprovedAt instanceof Timestamp)||!Number.isInteger(c.payoutHoldDays)||c.payoutHoldDays<0||c.payoutHoldDays>30)throw new HttpsError('failed-precondition','정산 운영 기준 확인이 필요합니다.');
    return c;
  }
  async linkSeller(coachUid:string,sellerId:string){
    const seller=await this.gateway.seller(sellerId);
    if(seller.id!==sellerId||seller.refSellerId!==sellerReference(coachUid)||!['APPROVED','PARTIALLY_APPROVED'].includes(seller.status))throw new HttpsError('failed-precondition','해당 코치의 본인확인이 완료된 셀러를 연결해 주세요.');
    await this.db.runTransaction(async tx=>{
      await this.controls(tx);const coach=(await tx.get(this.db.doc('users/'+coachUid))).data(),profile=(await tx.get(this.db.doc('instructors/'+coachUid))).data();
      if(coach?.role!=='coach'||coach.profileCompleted!==true||(coach.accountStatus??'active')!=='active'||profile?.status!=='approved')throw new HttpsError('failed-precondition','활성 승인 코치만 정산 정보를 연결할 수 있습니다.');
      tx.set(this.db.doc('payout_sellers/'+coachUid),{coachUid,sellerId:seller.id,refSellerId:seller.refSellerId,status:seller.status,mode:this.gateway.mode,updatedAt:stamp()});
    });return {linked:true,status:seller.status};
  }
  async request(paymentId:string,confirmedFailedId?:string){
    const paymentRef=this.db.doc('payments/'+paymentId),jobRef=this.db.doc('payout_jobs/'+paymentId);
    const claim=await this.db.runTransaction(async tx=>{
      const config=await this.controls(tx),payment=(await tx.get(paymentRef)).data(),prior=(await tx.get(jobRef)).data();
      if(prior&&!confirmedFailedId)return {existing:true};
      if(prior&&(prior.status!=='failed'||prior.providerPayoutId!==confirmedFailedId))throw new HttpsError('failed-precondition','기존 지급의 실패 확인이 필요합니다.');
      if(!payment||payment.mode!==this.gateway.mode||!['paid','partial_refunded'].includes(payment.paymentStatus)||payment.payoutStatus!==(prior?'held':'ready')||payment.refundStatus==='requested')throw new HttpsError('failed-precondition','정산 가능한 결제 내역이 아닙니다.');
      const lesson=(await tx.get(this.db.doc('lesson_requests/'+payment.lessonId))).data(),coach=(await tx.get(this.db.doc('users/'+payment.instructorUid))).data(),seller=(await tx.get(this.db.doc('payout_sellers/'+payment.instructorUid))).data(),operation=(await tx.get(this.db.doc('payment_gateway_records/'+paymentId))).data(),profile=(await tx.get(this.db.doc('instructors/'+payment.instructorUid))).data();
      if(!lesson||lesson.paymentId!==paymentId||lesson.status!=='completed'||!['confirmed','resolved'].includes(lesson.completionReview?.status)||!(lesson.completedAt instanceof Timestamp)||!(lesson.scheduledEndAt instanceof Timestamp)||lesson.scheduledEndAt.toMillis()>Date.now()||Date.now()<lesson.completedAt.toMillis()+config.payoutHoldDays*86400000||coach?.role!=='coach'||(coach.accountStatus??'active')!=='active')throw new HttpsError('failed-precondition','레슨 참여 확인과 정산 대기 기간을 확인해 주세요.');
      if(profile?.status!=='approved'||coach.profileCompleted!==true||!seller||seller.refSellerId!==sellerReference(payment.instructorUid)||seller.mode!==this.gateway.mode||!['APPROVED','PARTIALLY_APPROVED'].includes(seller.status)||['confirming','refunding'].includes(operation?.operation))throw new HttpsError('failed-precondition','코치 승인, 셀러 본인확인 또는 결제 처리를 먼저 확인해 주세요.');
      const amount=payment.netCoachAmount??payment.coachAmount;if(!Number.isSafeInteger(amount)||amount<=0||amount>=1000000000)throw new HttpsError('failed-precondition','정산 금액을 확인해 주세요.');
      const revision=prior?Number(prior.revision??0)+1:0;
      const refPayoutId='op_'+createHash('sha256').update(paymentId+'/'+revision).digest('hex').slice(0,40);
      const job={paymentId,revision,coachUid:payment.instructorUid,sellerId:seller.sellerId,amount,refPayoutId,idempotencyKey:refPayoutId,mode:this.gateway.mode,status:'submitting',createdAt:stamp(),updatedAt:stamp()};
      if(prior){tx.create(jobRef.collection('attempts').doc(String(prior.revision??0)),prior);tx.set(jobRef,job);}else tx.create(jobRef,job);
      tx.update(paymentRef,{payoutStatus:'processing',updatedAt:stamp()});return {existing:false,job};
    });
    if(claim.existing)return this.reconcile(paymentId);
    const job=claim.job!;
    try{
      // Recheck provider-side KYC immediately before a transfer request.
      const seller=await this.gateway.seller(job.sellerId);if(seller.refSellerId!==sellerReference(job.coachUid)||!['APPROVED','PARTIALLY_APPROVED'].includes(seller.status))throw new HttpsError('failed-precondition','셀러 본인확인을 다시 완료해 주세요.');
      const result=await this.gateway.request({refPayoutId:job.refPayoutId,destination:job.sellerId,amount:{currency:'KRW',value:job.amount},scheduleType:'EXPRESS',transactionDescription:'원포인트'},job.idempotencyKey);
      return this.commit(paymentId,result);
    }catch(error){
      // No second POST after an ambiguous outcome, even beyond PG idempotency TTL.
      await jobRef.set({status:'verification_required',updatedAt:stamp()},{merge:true});throw error;
    }
  }
  async retry(paymentId:string){
    const job=(await this.db.doc('payout_jobs/'+paymentId).get()).data();
    if(!job?.providerPayoutId)throw new HttpsError('failed-precondition','기존 지급의 확정된 실패 내역을 먼저 확인해 주세요.');
    const verified=await this.gateway.get(job.providerPayoutId);
    const current=await this.commit(paymentId,verified);
    if(current.status!=='failed')throw new HttpsError('failed-precondition','실패가 확정된 지급만 다시 요청할 수 있습니다.');
    return this.request(paymentId,verified.id);
  }
  async reconcile(paymentId:string,providerId?:string){
    const job=(await this.db.doc('payout_jobs/'+paymentId).get()).data();if(!job||job.mode!==this.gateway.mode)throw new HttpsError('not-found','조회할 지급 내역이 없습니다.');
    if(job.status==='completed')return {paymentId,status:'completed'};
    if(providerId&&job.providerPayoutId&&providerId!==job.providerPayoutId)throw new HttpsError('failed-precondition','기존 지급 식별자와 일치하지 않습니다.');
    const id=job.providerPayoutId??providerId;
    const result=id?await this.gateway.get(id):await this.gateway.find(job.refPayoutId);
    if(!result)return {paymentId,status:'verification_required'};
    return this.commit(paymentId,result);
  }
  private async commit(paymentId:string,result:PayoutResult){
    return this.db.runTransaction(async tx=>{
      const ref=this.db.doc('payout_jobs/'+paymentId),job=(await tx.get(ref)).data(),paymentRef=this.db.doc('payments/'+paymentId),payment=(await tx.get(paymentRef)).data();
      if(!job||!payment||payment.mode!==job.mode||job.mode!==this.gateway.mode||(job.providerPayoutId&&job.providerPayoutId!==result.id)||result.refPayoutId!==job.refPayoutId||result.destination!==job.sellerId||result.amount.currency!=='KRW'||result.amount.value!==job.amount||payment.instructorUid!==job.coachUid||(payment.netCoachAmount??payment.coachAmount)!==job.amount)throw new HttpsError('data-loss','지급 대상·금액 검증에 실패했습니다. 운영자 확인이 필요합니다.');
      if(job.status==='completed')return {paymentId,status:'completed'};
      const failed=['FAILED','CANCELED','REJECTED','DELETED'].includes(result.status),done=result.status==='COMPLETED';
      const status=done?'completed':failed?'failed':'processing';
      tx.update(ref,{providerPayoutId:result.id,providerStatus:result.status,status,updatedAt:stamp()});
      tx.update(paymentRef,{payoutStatus:done?'completed':failed?'held':'processing',...(done?{payoutPaidAt:stamp()}:{}),updatedAt:stamp()});
      if(done)tx.set(this.db.doc('payment_stats/summary'),{coachPaidTotal:FieldValue.increment(job.amount),payoutCompletedCount:FieldValue.increment(1),updatedAt:stamp()},{merge:true});
      return {paymentId,status};
    });
  }
}
