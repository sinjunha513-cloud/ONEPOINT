import {DocumentData,DocumentReference,getFirestore,Timestamp,Transaction} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {documentId} from './domain';

export type LessonPayment={ref:DocumentReference;data:DocumentData};
// Every workflow reads the same payment and operation documents, so a refund,
// payment approval or payout cannot race a schedule/completion transaction.
export async function lessonPayment(tx:Transaction,id:string,lesson:DocumentData,purpose:'schedule'|'complete'):Promise<LessonPayment|null>{
  const db=getFirestore();
  if(!lesson.paymentId){
    const orphan=await tx.get(db.collection('payments').where('lessonId','==',id).limit(1));
    if(!orphan.empty)throw new HttpsError('failed-precondition','연결되지 않은 결제 기록을 먼저 확인해 주세요.');
    return null;
  }
  const ref=db.doc(`payments/${documentId(lesson.paymentId,'paymentId')}`),payment=(await tx.get(ref)).data();
  const operation=(await tx.get(db.doc(`payment_gateway_records/${ref.id}`))).data();
  if(!payment||payment.paymentId!==ref.id||payment.lessonId!==id||payment.studentUid!==lesson.studentUid||payment.instructorUid!==lesson.instructorUid||payment.amount!==lesson.price||payment.currency!=='KRW'){
    throw new HttpsError('failed-precondition','레슨과 결제 연결 정보를 확인해 주세요.');
  }
  if(['confirming','refunding'].includes(operation?.operation))throw new HttpsError('failed-precondition','결제·환불 확인이 끝난 뒤 다시 시도해 주세요.');
  const disputed=lesson.completionReview?.status==='disputed';
  if(payment.refundStatus==='requested'||payment.payoutStatus==='completed'||payment.payoutStatus==='processing'||(payment.payoutStatus==='held'&&!disputed))throw new HttpsError('failed-precondition','환불 또는 정산 보류 상태를 먼저 처리해 주세요.');
  if(purpose==='complete'&&(!['paid','partial_refunded'].includes(payment.paymentStatus)||!(payment.paidAt instanceof Timestamp)))throw new HttpsError('failed-precondition','결제가 확인된 레슨만 완료를 요청할 수 있습니다.');
  if(purpose==='schedule'&&!['pending','paid','partial_refunded'].includes(payment.paymentStatus))throw new HttpsError('failed-precondition','현재 결제 상태에서는 일정을 변경할 수 없습니다.');
  return {ref,data:payment};
}
