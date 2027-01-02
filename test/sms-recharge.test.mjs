import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../src/pages/M3短信充值/M3短信充值-demo.html',import.meta.url),'utf8');
const api=vm.runInNewContext(html.split('<script id="sms-model">')[1].split('</script>')[0]+';({initial,balances,quote,submit,review,settle,addExamples,merchantFunds,loadBalances,loadRates,sources,orderTimes,tgVote,parseConfirmation})');
const {initial,balances,quote,submit,review,settle}=api;
test('三类账户、两个币种分别冻结，拒绝重复提交、跨账户透支和未绑定目标',()=>{
 for(const currency of ['CNY','USDT'])for(const src of [0,1,2]){
  const s=initial(),before=balances(s,currency,src),q=quote(s,currency,src,'200','10035');
  const o=submit(s,q,'LSMS000001');
  assert.equal(balances(s,currency,src).frozen,q.amount);
  assert.equal(balances(s,currency,src).available,before.available-q.amount);
  assert.equal(balances(s,currency,(src+1)%3).frozen,0);
  assert.throws(()=>submit(s,q,o.orderNo));
  assert.throws(()=>quote(s,currency,src,'999999999','10035'));
  assert.throws(()=>quote(s,currency,src,'1','10034'));
  assert.throws(()=>quote(s,currency,src,'0','10035'));
  review(s,o,false,'不通过');assert.deepEqual(balances(s,currency,src),before);
  assert.throws(()=>review(s,o,true,''));
 }
});
test('USDT 锁定原汇率，确认即扣款，超时不退款，同单重复回执不再扣款',()=>{
 const s=initial(),q=quote(s,'USDT',1,'100','10035');
 const o=submit(s,q,'LSMS000002');
 s.rate='6.1234';
 const data=review(s,o,true,'');assert.equal(data.amount,'729.53');
 assert.equal(balances(s,'USDT',1).book,1500000000);
 assert.equal(balances(s,'USDT',1).frozen,0);
 settle(s,o,{code:'UNKNOWN'});assert.equal(o.status,'待核实');
 settle(s,o,{code:'OK',...data,amount:'42.00',serial:'A'});assert.equal(o.status,'待核实');
 settle(s,o,{code:'OK',...data,serial:'A'});assert.equal(o.status,'已到账');
 assert.throws(()=>settle(s,o,{code:'DECLINED'}));
 assert.throws(()=>review(s,o,true,''));
 assert.equal(balances(s,'USDT',1).book,1500000000);
});
test('正式扣款后明确失败，只按原账户、原币、原数量补偿一次',()=>{
 const s=initial(),o=submit(s,quote(s,'USDT',2,'17.555555','10035'),'LSMS000003');
 review(s,o,true,'');s.rate='8.5000';settle(s,o,{code:'DECLINED'});
 assert.equal(o.status,'已补偿');assert.throws(()=>settle(s,o,{code:'DECLINED'}));
 assert.equal(balances(s,'USDT',2).available,300000000);
 assert.equal(quote(s,'CNY',0,'0.01','10035').cents,1);
 assert.throws(()=>quote(s,'USDT',1,'0.000001','10035'));
});

test('默认充值记录包含可操作的待审核订单和对应的模拟入账、冻结及历史流水',()=>{
 const s=initial();
 api.addExamples(s);
 assert.equal(s.orders.length,8);
 assert.equal(s.orders.filter(o=>o.status==='待审核').length,2);
 assert.equal(balances(s,'CNY',0).frozen,50000);
 assert.equal(balances(s,'USDT',1).frozen,80000000);
 assert.equal(s.exampleReceipts.length,3);
 assert.equal(s.exampleReceipts.at(-1).after,100000);
 for(const o of s.orders){
  assert.equal(o.steps.length,s.events.filter(e=>e.orderNo===o.orderNo).length);
  const receipt=s.exampleReceipts.find(r=>r.orderNo===o.orderNo);
  if(o.status==='已到账'){
   assert.equal(receipt.after-receipt.before,o.cents);
   assert.equal(receipt.serial,o.serial);
  }else assert.equal(receipt,undefined);
 }
 review(s,s.orders[0],false,'退回');api.addExamples(s);
 assert.equal(s.orders.length,8);assert.equal(balances(s,'CNY',0).frozen,0);
});
test('已有手动订单的用户只补充历史示例，不改原余额和冻结额',()=>{
 const s=initial(),o=submit(s,quote(s,'CNY',0,'9.99','10035'),'LSMSMANUAL1');
 const before=balances(s,'CNY',0);
 api.addExamples(s);api.addExamples(s);
 assert.equal(s.orders[0],o);assert.equal(s.orders.length,7);
 assert.deepEqual(balances(s,'CNY',0),before);
});

test('扣款账户与后台同一商户同币种的可用额一致，保留旧订单和旧余额',()=>{
 const original=initial();
 const order=submit(original,quote(original,'CNY',2,'6.01','10035'),'LSMS000004');
 original.examplesVersion=1;
 const s=api.loadBalances({getItem:()=>JSON.stringify(original)},'demo');
 const funds=api.merchantFunds(s);
 assert.deepEqual([...api.sources('CNY')],['代收剩余预付','代付剩余预付','预付服务费余额']);
 assert.equal(api.sources('USDT')[2],'USDT 代付手续费可用余额');
 assert.equal(s.orders[0].orderNo,order.orderNo);
 assert.equal(funds.CNY.fee.available,'993.99');
 assert.equal(funds.CNY.collect.available,'36000.00');
 assert.equal(funds.USDT.payout.available,'1600.000000');
 assert.deepEqual(Object.keys(s.accounts),['CNY','USDT']);
});
test('各币种只发给 M3 三个字段，锁定人民币金额，原币原账户补偿',()=>{
 for(const [c,amt] of [['CNY','729.53'],['USDT','100']]){
  for(const src of [0,1,2]){
   const s=initial(),before=balances(s,c,src);
   const o=submit(s,quote(s,c,src,amt,'10035'),'LSMS000005');
   s.rate='8.0000';
   const body=review(s,o,true,'');
   assert.deepEqual({...body},{orderNo:o.orderNo,merchantNo:'10035',amount:'729.53'});
   assert.equal(balances(s,c,src).book,before.book-o.amount);
   settle(s,o,{code:'DECLINED'});
   assert.deepEqual(balances(s,c,src),before);
  }
 }
});
test('更新报价需重新确认，禁止使用无效汇率、超精度及不足一分的原币金额',()=>{
 const s=initial(),preview=quote(s,'USDT',0,'100','10035');
 api.loadRates(s,{getItem:key=>key.includes('cny')?'{"effective":"7.5000","quoteStatus":"已获取"}':null});
 assert.throws(()=>submit(s,preview,'LSMS000006'),/报价已更新/);
 assert.equal(quote(s,'USDT',0,'100','10035').cents,75000);
 assert.throws(()=>quote(s,'CNY',0,'1.111','10035'));
 assert.throws(()=>quote(s,'USDT',0,'1.1234567','10035'));
 assert.throws(()=>quote(s,'USDT',0,'0.001','10035'));
 s.rate='不可用';assert.throws(()=>quote(s,'USDT',0,'100','10035'));
 assert.equal(quote(s,'CNY',0,'1.01','10035').cents,101);
});

test('申请、审核和扣款时间合并为一列逐行展示，历史记录兼容，驳回不扣款，到账与补偿不改扣款时间',()=>{
 const s=initial();
 api.addExamples(s);
 for(const o of s.orders){
  const t=api.orderTimes(o);
  assert.equal(t.申请时间,o.steps[0].time);
  assert.equal(t.审核时间,o.steps[1]?.time??null);
  assert.equal(t.扣款时间,['待审核','已驳回'].includes(o.status)?null:o.steps[1].time);
  const legacy={...o};delete legacy.reviewedAt;delete legacy.debitedAt;
  assert.deepEqual(api.orderTimes(legacy),t);
 }
 const fresh=submit(s,quote(s,'CNY',1,'20','10035'),'LSMSTIMES001');
 review(s,fresh,true,'');
 assert.ok(fresh.reviewedAt&&fresh.debitedAt);
 const times=api.orderTimes(fresh);
 settle(s,fresh,{code:'UNKNOWN'});settle(s,fresh,{code:'DECLINED'});
 assert.deepEqual(api.orderTimes(fresh),times);
 const rejected=submit(s,quote(s,'CNY',2,'30','10035'),'LSMSTIMES002');
 review(s,rejected,false,'申请有误');
 assert.ok(rejected.reviewedAt);assert.equal(api.orderTimes(rejected).扣款时间,null);
 assert.ok(html.includes("'蓝盛订单号','订单时间'"));
 const cell=vm.runInNewContext(html.slice(html.indexOf(' const timeCell='),html.indexOf(' const rows=orders.map'))+';timeCell',{orderTimes:api.orderTimes,esc:String});
 const rendered=cell(rejected);
 assert.equal(rendered.match(/<td/g).length,1);
 assert.equal(rendered.match(/<div>/g).length,3);
 assert.match(rendered,/申请时间.*审核时间.*扣款时间.*—/s);
 assert.equal(cell(fresh).match(/<time>/g).length,3);
});

test('TG 确认按下单配置去重，达标前不扣款，达标后手动确认和重复回调不能二次扣款',()=>{
 const s=initial(),rule=api.parseConfirmation('示例机器人','-123','@AA, @bb, @aa',2);
 assert.equal(rule.reviewers.length,2);
 assert.throws(()=>api.parseConfirmation('示例机器人','-123','@AA, @aa',2));
 const o=submit(s,quote(s,'USDT',0,'100','10035'),'LSMSTG00001',rule);
 rule.reviewers.length=0;rule.required=1;
 assert.throws(()=>api.tgVote(s,o,'@other',''));
 assert.equal(api.tgVote(s,o,'@aa',''),null);
 assert.throws(()=>api.tgVote(s,o,'@aa',''));
 assert.equal(o.status,'待审核');assert.equal(o.reviewedAt,undefined);
 assert.equal(balances(s,'USDT',0).frozen,100000000);
 assert.equal(balances(s,'USDT',0).book,5000000000);
 const req=api.tgVote(s,o,'@bb','已核对');
 assert.equal(o.method,'TG 确认');assert.equal(req.amount,'729.53');
 assert.equal(balances(s,'USDT',0).book,4900000000);
 assert.throws(()=>review(s,o,true,''));
 assert.throws(()=>api.tgVote(s,o,'@bb',''));
 settle(s,o,{...req,code:'OK',serial:'M3TEST'});
 assert.equal(o.status,'已到账');assert.equal(o.confirmation.votes.length,2);
});
test('手动确认与 TG 共享终态，驳回释放冻结，不接受迟到确认',()=>{
 for(const pass of [true,false]){
  const s=initial(),o=submit(s,quote(s,'CNY',2,'100','10035'),'LSMSTG00002');
  api.tgVote(s,o,'@review_a','');
  review(s,o,pass,'已核实');
  assert.throws(()=>api.tgVote(s,o,'@review_b',''));
  assert.equal(o.method,pass?'手动确认':'后台驳回');
  assert.equal(balances(s,'CNY',2).frozen,0);
  assert.equal(balances(s,'CNY',2).book,pass?90000:100000);
 }
});

test('历史账户保留，停用币种不能试算、提交或新扣款',()=>{
 const s=initial(),q=quote(s,'CNY',0,'1','10035');
 for(const currency of ['TRX','VND','USD']){
  s.accounts[currency]=[100000000,0,0];
  assert.throws(()=>quote(s,currency,0,'1','10035'),/仅支持/);
  assert.throws(()=>submit(s,{...q,currency},'LSMSOTHER'),/仅支持/);
  assert.throws(()=>review(s,{status:'待审核',currency},true,''),/仅支持/);
  assert.equal(s.accounts[currency][0],100000000);
 }
 assert.equal(s.orders.length,0);
});
