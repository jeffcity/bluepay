import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const data = JSON.parse(await readFile('src/admin/beauty-test-data.json','utf8'));
const page = name => readFile(`src/pages/${name}/${name}-demo.html`,'utf8');
const wallet = (await page('美人桥商户钱包')).split('// MODEL_START')[1].split('// MODEL_END')[0];
const admin = vm.runInNewContext(wallet + `
  ({seedState, units, WALLET_KEY, creditBusinessOrders, creditForLedger,
    adjustAdminWallet, resolveAdminCredit, resendAdminCredit})`,
  {__BP_SURFACE__:'ADMIN', __MRQ_ADMIN__:data});

test('美人桥后台的独立快照保留完整订单号并屏蔽敏感字段',()=>{
  for (const [key,count,width] of [
    ['orders',457,22],['merchants',20,19],['reports',21,12],['ownerReports',0,6],
    ['topups',8,8],['points',15,11],['ledger',40,13],['topupDetails',8,7],['pointDetails',15,9]
  ]) {
    assert.equal(data[key].length,count,key);
    assert.ok(data[key].every(r=>r.length===width && r.every(v=>typeof v==='string')),key);
  }
  assert.equal(new Set(data.orders.map(r=>r[0])).size,457);
  assert.ok(data.orders.every(r=>/^\d{18}$/.test(r[0])));
  const masked = cell => ['已脱敏','','—','-'].includes(cell);
  assert.ok(data.orders.every(r=>[4,14,15,16,17,18].every(i=>masked(r[i]))));
  assert.ok(data.merchants.every(r=>[2,7,12,13].every(i=>masked(r[i]))));
  assert.doesNotMatch(JSON.stringify(data), /https?:|TDEMO|演示商户|DEMO2026/);
  assert.match(admin.WALLET_KEY,/wallet\.admin\./);
});

test('订单管理按整个筛选结果汇总，人民币订单的应转数量计入 USDT',async()=>{
  const source=await page('美人桥订单管理');
  const logic=source.slice(source.indexOf('    const orders='),source.indexOf('    function fields(item)'));
  const model=vm.runInNewContext(logic+'({select(q){filters=q;return filtered()},totalsFor})',{window:{__MRQ_ADMIN__:data}});
  const all=model.select({});
  const {credit,usdt,trx}=model.totalsFor(all);
  assert.deepEqual([credit,usdt,trx],[1845609,254362.60,5088]);
  assert.equal(model.select({status:'已处理'}).length,116);
  assert.equal(model.select({status:'无收款地址'}).length,179);
  const one=model.select({orderNo:'802782770731567536',merchantName:'LUMA',currency:'CNY',startAt:'2026-12-16',endAt:'2026-12-16'});
  assert.equal(one.length,1);
  assert.equal(model.totalsFor(one).usdt,1.51);
  assert.equal(model.totalsFor(one).trx,0);
});

test('美人桥钱包全量流水逐笔对账，按商户关联充值、上分及详情',()=>{
  const s=admin.seedState(), balances=new Map();
  assert.equal(admin.creditBusinessOrders(s).length,15);
  assert.equal(s.directCreditOrders.length,0);
  for(const row of s.ledger.slice().reverse()){
    const [before,frozen]=balances.get(row.merchant)||[0,0];
    assert.equal(row.before,before);
    assert.equal(before+row.amount,row.balance);
    assert.equal(frozen+row.frozenChange,row.frozenBalance);
    if(row.order.startsWith('WP'))assert.equal(admin.creditForLedger(s,row).id,row.order);
    if(row.order.startsWith('WR'))assert.ok(s.topups.some(o=>o.id===row.order&&o.merchant===row.merchant&&o.net===row.amount));
    balances.set(row.merchant,[row.balance,row.frozenBalance]);
  }
  for(const [id,[available,frozen]] of balances){
    const m=s.merchants.find(m=>m.id===id);
    assert.deepEqual([m.usdt-m.frozen,m.frozen],[available,frozen]);
  }
  for (const [records,details] of [[s.topups,data.topupDetails],[s.creditOrders,data.pointDetails]]) {
    for (const record of records) assert.equal(details.filter(r=>r[0]===record.id).length,1);
  }
});

test('后台快照调整沿用本次安全盾临时码和请求号，正确记录可用余额与冻结余额', () => {
  const {seedState, adjustAdminWallet, units} = admin;
  const s = seedState(), m = s.merchants.find(row => row.frozen > 0);
  const available = m.usdt - m.frozen, frozen = m.frozen, length = s.ledger.length;
  const adjust = (raw, code) => adjustAdminWallet(s, m.id, 'increase', raw, '核对', code, 'adjust-1', '432109');
  assert.throws(() => adjustAdminWallet(s, m.id, 'increase', '1', '核对', '123456'), /调整请求无效/);
  assert.throws(() => adjust('1', '123456'), /安全盾临时码不正确/);
  const row = adjust('1', '432109');
  assert.equal(row.before, available);
  assert.equal(row.balance, available + units(1));
  assert.equal(row.frozenChange, 0);
  assert.equal(row.frozenBalance, frozen);
  assert.equal(row.code, undefined);
  assert.equal(row.challenge, undefined);
  assert.equal(adjust('1', '432109'), row);
  assert.throws(() => adjust('2', '432109'), /不一致/);
  assert.equal(s.ledger.length, length + 1);
  assert.equal(m.usdt, available + units(1) + frozen);
});

test('钱包本机操作保留冻结余额，重复确认不会二次结算',()=>{
  const {seedState,units,adjustAdminWallet,resolveAdminCredit,resendAdminCredit}=admin;
  const s=seedState(), m=s.merchants.find(m=>m.name==='LUMA'), o=s.creditOrders.find(o=>o.merchant===m.id&&o.status==='unknown');
  assert.equal(m.usdt-m.frozen,units(2));
  assert.equal(m.frozen,units(1));
  assert.throws(()=>adjustAdminWallet(s,m.id,'decrease','3','核对','123456','wallet-test','123456'),/可用余额不足/);
  assert.throws(()=>adjustAdminWallet(s,m.id,'increase','1','核对','000000','wallet-test','123456'),/安全盾临时码不正确/);
  assert.equal(s.ledger.length,40);
  adjustAdminWallet(s,m.id,'increase','1','核对','123456','wallet-test','123456');
  assert.equal(m.frozen,units(1));
  resolveAdminCredit(s,o.id,'success','核对','123456');
  assert.equal(m.frozen,0);
  assert.equal(m.usdt,units(3));
  assert.throws(()=>resolveAdminCredit(s,o.id,'success','核对','123456'));
  assert.equal(s.ledger.length,42);
  const other=seedState();
  resendAdminCredit(other,o.id,'123456');
  assert.equal(other.ledger.length,40);
  assert.equal(other.merchants.find(row=>row.id===m.id).frozen,units(1));
  const failed=seedState();
  resolveAdminCredit(failed,o.id,'failed','核对','123456');
  assert.equal(failed.ledger[0].balance,units(3));
  assert.equal(failed.ledger[0].frozenBalance,0);
});

test('统计报表按日期筛选，充值数量分币种合计，空归属报表不补入虚构数据',async()=>{
  const source=await page('美人桥统计报表');
  const logic=source.slice(source.indexOf('    function filterMerchantRows'),source.indexOf('    function renderPage'));
  const {filterMerchantRows,rangeSummary}=vm.runInNewContext(logic+'({filterMerchantRows,rangeSummary})');
  const rows=filterMerchantRows(data.reports,{start:'2026-09-09',end:'2026-09-09'});
  assert.equal(rows.length,3);
  assert.match(rangeSummary(rows),/51 CNY.*16 TRX.*4\.98 USDT/);
  assert.equal(data.ownerReports.length,0);
});
