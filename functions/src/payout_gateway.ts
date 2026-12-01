import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {HttpsError} from 'firebase-functions/v2/https';

type Data=Record<string,any>;
const b64=(v:Buffer|string)=>Buffer.from(v).toString('base64url');
function keyBytes(key:string){if(!/^[a-fA-F0-9]{64}$/.test(key))throw new HttpsError('failed-precondition','지급대행 보안 설정이 필요합니다.');return Buffer.from(key,'hex');}
export function encryptPayout(value:unknown,key:string){
  const header=b64(JSON.stringify({alg:'dir',enc:'A256GCM',iat:new Date().toISOString().replace('Z','+00:00'),nonce:randomUUID()}));
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',keyBytes(key),iv);
  cipher.setAAD(Buffer.from(header));
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
  return [header,'',b64(iv),b64(encrypted),b64(cipher.getAuthTag())].join('.');
}
export function decryptPayout(token:string,key:string):Data{
  try{
    if(token.length>2*1024*1024)throw Error('large');
    const p=token.split('.');if(p.length!==5||p[1]!==''||p.some((s,i)=>i!==1&&!/^[a-zA-Z0-9_-]+$/.test(s)))throw Error('format');
    const header=JSON.parse(Buffer.from(p[0],'base64url').toString('utf8'));
    if(header.alg!=='dir'||header.enc!=='A256GCM'||header.crit||header.zip)throw Error('header');
    const iv=Buffer.from(p[2],'base64url'),tag=Buffer.from(p[4],'base64url');if(iv.length!==12||tag.length!==16)throw Error('parameters');
    const decipher=createDecipheriv('aes-256-gcm',keyBytes(key),iv);decipher.setAAD(Buffer.from(p[0]));decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(p[3],'base64url')),decipher.final()]).toString('utf8'));
  }catch{throw new HttpsError('data-loss','지급대행 응답을 검증하지 못했습니다. 상태를 재확인해 주세요.');}
}
export interface PayoutResult {id:string;refPayoutId:string;destination:string;amount:{currency:string;value:number};status:string;}
export interface SellerResult {id:string;refSellerId:string;status:string;}
export interface PayoutGateway {
  readonly mode:'test'|'live';
  seller(id:string):Promise<SellerResult>;
  request(input:{refPayoutId:string;destination:string;amount:{currency:'KRW';value:number};scheduleType:'EXPRESS';transactionDescription:string},idempotencyKey:string):Promise<PayoutResult>;
  get(id:string):Promise<PayoutResult>;
  find(ref:string):Promise<PayoutResult|null>;
}
export function checkedPayout(d:Data):PayoutResult{
  if(typeof d.id!=='string'||typeof d.refPayoutId!=='string'||typeof d.destination!=='string'||d.amount?.currency!=='KRW'||!Number.isSafeInteger(d.amount.value)||d.amount.value<=0||!['REQUESTED','IN_PROGRESS','COMPLETED','FAILED','CANCELED','REJECTED','DELETED'].includes(d.status))throw new HttpsError('data-loss','지급대행 내역 형식이 올바르지 않습니다.');
  return {id:d.id,refPayoutId:d.refPayoutId,destination:d.destination,amount:d.amount,status:d.status};
}
export class TossPayoutGateway implements PayoutGateway {
  constructor(private secret:string,private securityKey:string,readonly mode:'test'|'live',private transport:typeof fetch=fetch){
    if(!new RegExp('^'+mode+'_sk_').test(secret))throw new HttpsError('failed-precondition','지급대행은 해당 환경의 API 개별 연동 인증이 필요합니다.');keyBytes(securityKey);
  }
  private async api(path:string,body?:unknown,idempotency?:string):Promise<Data>{
    let response:Response;
    try{response=await this.transport('https://api.tosspayments.com/v2'+path,{method:body?'POST':'GET',headers:{Authorization:'Basic '+Buffer.from(this.secret+':').toString('base64'),...(body?{'Content-Type':'text/plain','TossPayments-api-security-mode':'ENCRYPTION'}:{}),...(idempotency?{'Idempotency-Key':idempotency}:{})},...(body?{body:encryptPayout(body,this.securityKey)}:{}),signal:AbortSignal.timeout(20000)});}
    catch{throw new HttpsError('unavailable','지급 결과를 확인하지 못했습니다. 새 지급을 요청하지 말고 상태를 확인해 주세요.');}
    const text=await response.text();let data:Data;
    if(body)data=decryptPayout(text.trim(),this.securityKey);
    else{try{data=JSON.parse(text);}catch{throw new HttpsError('data-loss','지급대행 응답을 확인하지 못했습니다.');}}
    if(!response.ok)throw new HttpsError(response.status>=500||response.status===429?'unavailable':'failed-precondition','지급대행 요청이 처리되지 않았습니다. 운영자 확인이 필요합니다.');
    return data.entityBody??data;
  }
  async seller(id:string){const d=await this.api('/sellers/'+encodeURIComponent(id));if(typeof d.id!=='string'||typeof d.refSellerId!=='string'||typeof d.status!=='string')throw new HttpsError('data-loss','셀러 정보를 확인하지 못했습니다.');return {id:d.id,refSellerId:d.refSellerId,status:d.status};}
  async request(input:Parameters<PayoutGateway['request']>[0],idempotency:string){const d=await this.api('/payouts',[input],idempotency);if(!Array.isArray(d.items)||d.items.length!==1)throw new HttpsError('data-loss','지급 요청 내역을 재확인해 주세요.');return checkedPayout(d.items[0]);}
  async get(id:string){return checkedPayout(await this.api('/payouts/'+encodeURIComponent(id)));}
  async find(ref:string){
    let cursor:string|undefined;
    for(let page=0;page<5;page++){
      const d=await this.api('/payouts?limit=1000'+(cursor?'&startingAfter='+encodeURIComponent(cursor):''));
      if(!Array.isArray(d.items))throw new HttpsError('data-loss','지급 조회 내역이 올바르지 않습니다.');
      const match=d.items.find((p:Data)=>p.refPayoutId===ref);if(match)return checkedPayout(match);
      if(!d.hasMore)return null;if(typeof d.nextCursor!=='string'||d.nextCursor===cursor)throw new HttpsError('data-loss','지급 조회 위치를 확인해 주세요.');cursor=d.nextCursor;
    }
    return null;
  }
}
