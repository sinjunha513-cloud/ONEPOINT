import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../tool/generate-public-policies.mjs',import.meta.url),'utf8')
 .replace("import fs from 'node:fs';",'').replaceAll('import.meta.url','baseUrl');
function generate(extra={}){
 const writes=new Map();
 const mock={readFileSync(path){const name=String(path);const data=JSON.parse(fs.readFileSync(new URL(name),'utf8'));return JSON.stringify(name.endsWith('commerce-policy.json')?{...data,...extra}:data);},writeFileSync(file,text){writes.set(file,text);}};
 vm.runInNewContext(source,{fs:mock,URL,baseUrl:new URL('../tool/generate-public-policies.mjs',import.meta.url).href,process:{argv:[]},console:{log(){}}});
 return writes;
}
test('draft policy publishes contact and prelaunch support without activating draft refunds',()=>{
 const files=generate();assert.equal(files.size,6);
 const refund=files.get('web/refund.html');assert.match(refund,/content="prelaunch"/);assert.doesNotMatch(refund,/수강생 시작 전 취소: 전액 환불/);
 for(const file of ['support','privacy','terms','account-deletion']){const html=files.get(`web/${file}.html`);assert.match(html,/Seo&amp;Junny/);assert.match(html,/tlswnsgk15@naver.com/);assert.match(html,/010-9983-1975/);assert.doesNotMatch(html,/\?\?\?/);}
});
test('explicitly approved policy generates readable dated refund conditions',()=>{
 const files=generate({status:'approved',approvalRequired:false,effectiveOn:'2027-01-01'});
 const refund=files.get('web/refund.html');assert.match(refund,/content="2026-11-27-1"/);assert.match(refund,/수강생 시작 전 취소: 전액 환불/);assert.match(refund,/2027-01-01/);assert.doesNotMatch(refund,/\?\?\?/);
 assert.doesNotMatch(files.get('web/terms.html'),/현재 유료 결제 서비스는 준비 중/);
});
test('an incomplete approval cannot be published as an active policy',()=>{
 assert.throws(()=>generate({status:'approved'}),/explicit approval/);
});
