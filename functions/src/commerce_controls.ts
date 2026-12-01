import {getFirestore,Timestamp} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';

export const commercePolicyVersion='2026-11-27-1';
export async function approvedCommerce(kind:'payments'|'payouts'){
  const config=(await getFirestore().doc('commerce_settings/active').get()).data();
  if(!config||config.policyVersion!==commercePolicyVersion||!(config.policyApprovedAt instanceof Timestamp)||config.contractVerified!==true||config[kind+'Enabled']!==true){
    throw new HttpsError('failed-precondition','서비스 운영 준비와 이용 조건 확인이 완료되지 않았습니다. 고객지원으로 문의해 주세요.');
  }
  return config;
}
export function assertGatewaySecret(secret:string,mode:'test'|'live'){
  if(!new RegExp('^'+mode+'_(sk|gsk)_').test(secret))throw new HttpsError('failed-precondition','결제 환경과 인증 설정이 일치하지 않습니다.');
  return secret;
}
