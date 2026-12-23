import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import qrcode from 'qrcode-generator';

const orders = await readFile('src/h5/orders.js', 'utf8');
const account = await readFile('src/h5/account.js', 'utf8');
const orderModel = orders.slice(orders.indexOf('  function orderSummary('), orders.indexOf('  function openOrder('));
const api = vm.runInNewContext(orderModel + '({ orderSummary, submitProof })');
const example = { no:'local', method:'人民币', rate:6.68, payAmount:1.05, creditCny:7, merchant:'LUMA', feeFactor:1, status:'pending' };

test('H5 已有订单按原有汇率和金额展示 PC Web 公式，不使用当前报价或浮动数量', () => {
  const quote = api.orderSummary({...example, floatAmount:0.5});
  assert.equal(quote.rateValue, '6.68 + 0 = 6.68');
  assert.equal(quote.calculation, '= 7 / 6.68000 / 1 = 1.05U');
  assert.equal(api.orderSummary({...example, floatRate:0.02}).rateValue, '6.66 + 0.02 = 6.68');
  assert.equal(api.orderSummary({...example, creditCny:67.1, payAmount:10, rate:6.71}).calculation, '= 67.1 / 6.71000 / 1 = 10U');
  const trx = api.orderSummary({method:'TRX', feeFactor:1, rate:0.95, payAmount:1000, creditCny:950});
  assert.equal(trx.calculation, '= 1000 × 0.95000 × 1 ≈ 950 CNY');
  assert.equal(quote.currency, 'USDT');
  assert.equal(api.orderSummary({...example, method:'USDT'}).calculation, '= 1.05 × 6.68000 × 1 ≈ 7 CNY');
  assert.equal(api.submitProof({...example, redacted:true}, '禁止补交', {}), false);
});

test('补交订单只改截图、备注和待处理状态，两项均可留空', () => {
  const proof = {type:'image/png'};
  for (const status of ['pending', 'waiting']) {
    const item = {...example, status, expiresAt:Date.now()+60000};
    assert.ok(api.submitProof(item, '  演示  ', proof));
    assert.deepEqual(item, {...example, expiresAt:item.expiresAt, remark:'演示', transferScreenshot:proof});
    assert.ok(api.submitProof(item, '', undefined));
    assert.equal(item.remark, '');
    assert.equal(item.transferScreenshot, undefined);
  }
});

test('已处理、拒绝、过期、已超时和未知状态订单禁止补交', () => {
  for (const status of ['done','rejected','expired','waiting','unknown']) {
    const item = Object.freeze({...example, status, expiresAt:Date.now()-1});
    assert.equal(api.submitProof(item, '不应写入', {}), false);
  }
});

test('H5 编辑订单和添加订单使用独立入口', () => {
  assert.match(orders, /if \(edit\) openOrder\(/);
  assert.match(orders, /openEditor\(\);/);
  assert.doesNotMatch(orders, /openEditor\(item/);
  for (const key of ['商户名称','美人桥工号','实际到账金额','复制地址','上传转账截图','请输入备注（可选）','温馨提示']) {
    assert.ok(orders.includes(key), key);
  }
});

const shieldSource=account.slice(account.indexOf('  function shieldLoginRow('),account.indexOf('  function urls('));
function mountShield(state) {
  const nodes={};
  let body='',message='';
  const get=id=>nodes[id]??={};
  const attach=vm.runInNewContext(shieldSource+'shieldLoginRow',{
    h5:{state},$:get,icon:()=>'',crypto:{randomUUID},qrcode,
    openModal:(_,html)=>{body=html},closeModal:()=>{body=''},toast:text=>{message=text}
  });
  attach({insertAdjacentHTML(){}});
  return {get,click:id=>get(id).onclick(),body:()=>body,message:()=>message};
}
test('H5 不继承旧绑定，取消扫码不绑定，重绑后当前账号仍须同意及临时码',()=>{
  const state={merchant:'a',googleLoginByMerchant:new Map([['a',{enabled:true}]])};
  const ui=mountShield(state);
  ui.click('shieldLogin');
  assert.match(ui.body(),/<svg/);
  assert.doesNotMatch(ui.body(),/密钥|otpauth/);
  ui.click('dismissShield');
  assert.equal(state.shieldBindings.size,0);
  ui.click('shieldLogin');ui.click('nextShield');
  assert.match(ui.body(),/允许本次登录/);
  ui.click('denyShield');
  assert.match(ui.message(),/拒绝/);
  ui.click('shieldLogin');ui.click('nextShield');
  ui.get('shieldOtp').value='000000';ui.click('nextShield');
  assert.match(ui.get('shieldError').textContent,/错误/);
  ui.get('shieldOtp').value=ui.body().match(/演示码 (\d{6})/)[1];ui.click('nextShield');
  assert.equal(ui.message(),'模拟登录成功');
});
test('H5 安全盾绑定按商户隔离，切换身份后不处理旧确认',()=>{
  const state={merchant:'a'};
  const ui=mountShield(state);
  ui.click('shieldLogin');state.merchant='b';ui.click('nextShield');
  assert.equal(state.shieldBindings.size,0);
  state.shieldBindings.add('a');
  assert.equal(mountShield(state).get('shieldHint').textContent,'待绑定');
  state.merchant='a';
  assert.equal(mountShield(state).get('shieldHint').textContent,'已绑定');
});

test('H5 钱包记录只修改充值和上分页签显示名称', async () => {
  const source = await readFile('src/h5/wallet-views.js', 'utf8');
  const labels = {topups:'充值订单', credits:'上分订单', ledger:'钱包流水'};
  const sheet = {querySelector(selector) {
    const id = selector.match(/data-record-tab="([^"]+)"/)[1];
    return {set textContent(name){labels[id]=name;}};
  }};
  const update = source.split("sheet.querySelector('.card-title').remove();")[1].split('prepareFilters(')[0];
  vm.runInNewContext(update,{sheet});
  assert.deepEqual(labels,{topups:'钱包充值',credits:'钱包上分',ledger:'钱包流水'});
});

test('H5 首页余额和卡面共享当前币种，隐藏金额后单位仍显示', async () => {
  const source = await readFile('src/h5/wallet.js', 'utf8');
  const nodes = {app:{},balanceToggle:{
    classList:{toggle(){}}, firstElementChild:{}, lastElementChild:{},
    setAttribute(k,v){this[k]=v;}
  }};
  const wallet = vm.runInNewContext(source.slice(source.indexOf('  function walletAssets('),source.indexOf('  function profile('))+'wallet',{
    phaseOneRows:()=>[], fmt:n=>String(n), esc:v=>v, merchantProfile:()=>({number:'demo'}),
    $:id=>nodes[id]??={}, icon:()=>'', state:{}, bridge:'', walletArt:'', creditArt:'', orderArt:''
  });
  wallet({}, {usdt:100,frozen:2,name:'演示商户'});
  const actions = nodes.app.innerHTML.split('class="wallet-actions"')[1].split('</div>')[0];
  assert.deepEqual(Array.from(actions.matchAll(/>([^<]+)<\/button>/g), match=>match[1]), ['钱包充值','钱包上分','创建订单']);
  assert.doesNotMatch(nodes.app.innerHTML, /常用服务|id="walletRecords"/);
  assert.match(nodes.app.innerHTML, /最近流水/);
  const button = nodes.balanceToggle;
  assert.match(nodes.app.innerHTML, /id="balanceToggle"[^>]*>.*<small class="balance-unit">USDT<\/small>/);
  assert.match(nodes.app.innerHTML, /class="bridge-unit">USDT/);
  assert.equal(button.firstElementChild.textContent, '98');
  assert.equal(nodes.frozenBalance.textContent, '2');
  button.onclick();
  assert.equal(button.firstElementChild.textContent, '••••••');
  assert.equal(nodes.frozenBalance.textContent, '••••••');
  assert.match(button['aria-label'], /USDT/);
  button.onclick();
  assert.equal(button.firstElementChild.textContent, '98');
});

test('H5 币种面板只显示已开放的资产，隐藏余额不泄露金额，点当前币种仅关闭', async () => {
  const source = await readFile('src/h5/wallet.js','utf8');
  const state = {masked:true};
  const list = {};
  let body, changed, closed = 0;
  const {walletAssets,chooseCurrency} = vm.runInNewContext(
    source.slice(source.indexOf('  function walletAssets('),source.indexOf('  function wallet(')) + '({walletAssets,chooseCurrency})',
    {state, $:()=>list, fmt:String, esc:String, openModal:(_,content)=>{body=content;}, closeModal:()=>closed++}
  );
  const assets = walletAssets({usdt:1290,frozen:2,trx:300});
  assert.equal(assets.length,1);
  assert.equal(assets[0].unit,'USDT');
  const click = unit => list.onclick({target:{closest:()=>({dataset:{unit}})}});
  chooseCurrency(assets, 'USDT', unit=>{changed=unit;});
  assert.match(body,/data-unit="USDT" aria-pressed="true"/);
  assert.match(body,/可用余额 ••••••/);
  assert.doesNotMatch(body,/1288|1290|TRX/);
  click('unknown');
  assert.equal(closed,0);
  click('USDT');
  assert.equal(closed,1);
  assert.equal(changed,undefined);
  assert.equal(state.masked,true);
  state.masked=false;
  chooseCurrency([...assets,{unit:'TEST',symbol:'T',available:7}], 'USDT', unit=>{changed=unit;});
  assert.match(body,/可用余额 1288/);
  assert.match(body,/data-unit="TEST" aria-pressed="false"/);
  click('TEST');
  assert.equal(changed,'TEST');
  assert.equal(closed,2);
});

const testData = JSON.parse(await readFile('src/h5/test-data.json', 'utf8'));
const walletDocument = await readFile('src/pages/美人桥商户钱包/美人桥商户钱包-demo.html', 'utf8');
const walletData = await readFile('src/h5/wallet-data.js','utf8');
function mobileWallet() {
  const model = walletDocument.split('// MODEL_START')[1].split('// MODEL_END')[0];
  const rows = walletDocument.split('\n').filter(line => /^function (phaseOneRows|currentCreditRule|filtered)\(/.test(line)).join('\n');
  const storage = new Map([['bluepay.beauty-wallet.v1','desktop']]);
  return vm.runInNewContext(model + rows + '\n' + walletData + `
    ({getState, saveState, merchant, units, storage, filtered, creditForLedger, creditMethod, updateCreditResult,
      createTopup, receiveTopup, creditPreview, createWalletCredit, currentCreditRule, creditNames, statusNames,
      filter(id, query='') {currentMerchant=id;search=query;}})`, {
      window:{mrqH5:{testData}}, __BP_SURFACE__:'BEAUTY_H5_MERCHANT', statusNames:{}, creditNames:{success:'上分成功'},
      storage, localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
      currentMerchant:'beauty-a', isAdmin:false, search:'', coinFilter:'', statusFilter:'', creditMethodFilter:''
    });
}

test('H5 测试快照保留 123 个长订单号，人民币订单与上分记录分别入表', () => {
  const rows = testData.orders;
  assert.equal(rows.length,123);
  assert.equal(new Set(rows.map(r=>r[0])).size,123);
  assert.ok(rows.every(r=>typeof r[0]==='string' && /^\d{18}$/.test(r[0])));
  assert.equal(rows.filter(r=>r[2]==='LUMA4').length,1);
  assert.deepEqual(['已处理','已过期','拒绝'].map(status=>rows.filter(r=>r[11]===status).length),[60,43,20]);
  const paid = rows.find(r=>r[0]==='879404530315263298');
  assert.equal(paid[4],'CNY');
  assert.equal(testData.orderFeeFactors[paid[0]],1);
  assert.deepEqual(paid.slice(7),['7','1.05','6.68','0','已处理']);
  assert.doesNotMatch(JSON.stringify(testData),/演示商户|DEMO|https?:|address|txHash/i);
});

test('H5 两笔上分对应三条冻结流水，充值入账、可用与冻结余额逐笔一致', () => {
  const a=mobileWallet(), s=a.getState(), m=a.merchant(s,'beauty-a');
  const points=a.filtered(s,'credits');
  assert.equal(a.filtered(s,'topups').length,2);
  assert.deepEqual(Array.from(points,o=>a.creditNames[o.status]||o.status),['结果待核实','上分成功']);
  assert.ok(points.every(o=>a.creditMethod(s,o)==='wallet' && o.amount===a.units(1) && o.cny===a.units(6)));
  const rows=a.filtered(s,'ledger');
  assert.equal(rows.length,5);
  let available=0, frozen=0;
  for (const row of rows.slice().reverse()) {
    available+=row.amount;
    frozen+=row.frozenChange;
    assert.equal(available,row.balance);
    assert.ok(frozen>=0);
    if (row.order.startsWith('WP')) assert.equal(a.creditForLedger(s,row).id,row.order);
    else assert.equal(s.topups.find(o=>o.id===row.order).net,row.amount);
  }
  assert.equal(frozen,a.units(1));
  assert.equal(m.frozen,frozen);
  assert.equal(available,a.units(2));
  assert.equal(m.usdt - m.frozen,available);
  a.filter('beauty-a',points[1].id);
  assert.equal(a.filtered(s,'ledger').length,2);
  a.filter('beauty-b');
  for (const kind of ['credits','topups','ledger']) assert.equal(a.filtered(s,kind).length,0);
});

test('H5 历史记录保持只读，新增本机订单与 PC 存储、冻结余额分离', () => {
  const a=mobileWallet(), s=a.getState(), m=s.merchants[0], before=JSON.stringify(s);
  assert.equal(a.updateCreditResult(s,s.creditOrders[0].id,'failed'),false);
  assert.equal(JSON.stringify(s),before);
  const rule=a.currentCreditRule(), preview=a.creditPreview(s,m.id,a.units(1),rule);
  assert.equal(preview.cny,a.units(6));
  const order=a.createWalletCredit(s,m.id,a.units(1),preview,'request',rule);
  assert.match(order.id,/^WP\d+$/);
  assert.equal(s.ledger[0].balance,a.units(1));
  assert.equal(a.updateCreditResult(s,order.id,'failed'),true);
  assert.equal(s.ledger[0].balance,a.units(2));
  const topup=a.createTopup(s,m.id,'USDT',a.units(3));
  assert.match(topup.id,/^WR\d+$/);
  a.receiveTopup(s,topup.id);
  assert.equal(s.ledger[0].balance,a.units(5));
  a.filter(m.id,topup.id);
  assert.equal(a.filtered(s,'ledger').length,1);
  assert.equal(m.frozen,a.units(1));
  a.saveState(s);
  assert.equal(a.getState().creditOrders.length,3);
  assert.equal(a.getState().directCreditOrders.length,0);
  assert.equal(a.storage.get('bluepay.beauty-wallet.v1'),'desktop');
});
