import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const pages = ['商户代收流水记录', '商户代付流水记录'];
const source = await Promise.all(pages.map(name => readFile(`src/pages/${name}/${name}-demo.html`, 'utf8')));
const block = html => html.split('// MERCHANT_LEDGER_START')[1].split('// MERCHANT_LEDGER_END')[0];

function ledgerApi(html) {
  const orders = html.match(/    const transferOrders = \[[\s\S]*?\n    \];/)[0];
  const money = html.match(/    function transferMoney[\s\S]*?\n    }/)[0];
  return vm.runInNewContext(`${orders}\n${money}\n${block(html)}
    const ledgerCurrency = { 'payout-record': 'USDT' };
    const pageMeta = { 'payout-record': { title: '商户代付流水记录' } };
    const field = (label, control) => control;
    ({ ledgerFee, ledgerCsv, ledgerRows, ledgerRowRecord, ledgerTime, filterLedgerRows,
      ledgerColumns, ledgerQuery, accountLedgerPage })`);
}

test('两页使用相同的手续费、时间与导出规则', () => {
  assert.equal(block(source[0]), block(source[1]));
  const api = ledgerApi(source[0]);
  const currency = 'USDT';
  const remark = '代付金额：1,000.00 USDT；本账户手续费：2.001234 USDT；订单总手续费：5.00 USDT；合计扣款：1,002.001234 USDT';
  const fee = row => api.ledgerFee({ currency, ...row });
  assert.equal(fee({ remark }), '2.001234');
  assert.equal(fee({ remark, fee: 0 }), '0');
  assert.equal(fee({ remark: '手续费：1,000.056 USDT' }), '1000.056');
  assert.equal(fee({ remark: '手续费：1，000.056 USDT' }), '1000.056');
  assert.equal(fee({ remark: '手续费：1,000.056 EUR' }), '');
  assert.equal(fee({ remark: '手续费：1,000.056%' }), '');
  assert.equal(fee({ remark: '手续费：1,00 USDT' }), '');
  assert.equal(fee({ remark: '本账户手续费：不明；手续费：3 USDT' }), '');
  assert.equal(fee({ remark: '手续费：2.00 TRX' }), '');
  assert.equal(fee({ remark: '手续费：2%；金额：100.00 USDT' }), '');
  assert.equal(fee({ remark: '手续费：3 USDT；手续费：4 USDT' }), '');
  assert.equal(fee({ remark: '后台调整' }), '');
  assert.equal(fee({ remark: '本账户手续费：2 TRX；手续费：3 USDT' }), '');
  const [row] = api.ledgerRows('payout-record', currency);
  assert.equal(api.ledgerRowRecord({ ...row, remark }).fee, '2.001234 USDT');
});

test('同一组列和显示值用于流水表格与完整 CSV，时间统一转为 UTC+8', () => {
  const api = ledgerApi(source[1]);
  const headers = ['序号','商户名称','商户号','平台订单号 / 划转单号','商户订单号','类型','币种','原金额','变动金额','手续费','变动后金额','变动时间','备注','操作'];
  assert.deepEqual(Array.from(api.ledgerColumns, column => column[1]), headers);
  assert.equal(api.ledgerTime('2026-08-17T21:12:36Z'), '2026-08-18 05:12:36');
  assert.equal(api.ledgerTime('2026-08-18T02:12:36-04:00'), '2026-08-18 14:12:36');
  assert.equal(api.ledgerTime('2026-08-18 18:23:37'), '2026-08-18 18:23:37');
  for (const kind of ['collect-record', 'payout-record']) {
    const rows = api.ledgerRows(kind, 'USDT');
    const csv = api.ledgerCsv(rows);
    const [header, ...lines] = csv.replace(/^\uFEFF/, '').split('\r\n');
    assert.equal(header, headers.map(field => '"' + field + '"').join(','));
    assert.equal(lines.length, rows.length);
    for (const [index, row] of rows.entries()) {
      const record = api.ledgerRowRecord(row);
      assert.equal(lines[index], Array.from(api.ledgerColumns, ([key]) => '"' + String(record[key]).replaceAll('"', '""') + '"').join(','));
    }
    assert.match(csv, /"2\.00 USDT"/);
    assert.match(csv, /"2026-08-18 01:12:36"/);
    assert.match(csv, /"资金划转转[入出]"/);
    assert.ok(rows.some(row => typeof row.type === 'number'));
    assert.match(csv, /"查看划转订单"/);
  }
});

test('筛选后的导出使用当前币种及类型并覆盖全部匹配行', () => {
  const api = ledgerApi(source[0]);
  const payout = api.ledgerRows('payout-record', 'USDT');
  assert.equal(api.ledgerRowRecord({ ...payout[0], type: 999 }).type, '未知类型');
  assert.ok(api.filterLedgerRows(payout, { type: '资金划转转出' }).every(row => row.type === 26));
  const [payment] = api.filterLedgerRows(payout, {
    type: '代付', merchant: 'M00000901', platformOrder: 'BP-DEMO-DF',
    start: '2026-08-18T01:12:36', end: '2026-08-18T01:12:36',
  });
  assert.equal(payment.type, '代付');
  assert.equal(api.filterLedgerRows(payout, { end: '2026-08-18T01:12:35' }).some(row => row === payment), false);
  const matching = api.filterLedgerRows(Array.from({ length: 12 }, () => payment), { type: '代付', merchantOrder: 'M-DEMO-DF' });
  assert.equal(api.ledgerCsv(matching).split('\r\n').length, 13);
  assert.ok(api.ledgerRows('collect-record', 'TRX').every(row => row.currency === 'TRX'));
});

const merchantSource = await readFile('src/pages/TRX代收通道/TRX代收通道-demo.html', 'utf8');
const accountFixtures = merchantSource.match(/const MERCHANT_COLLECT_ACCOUNT = \{[\s\S]*?\n(?=const ORDERS)/)[0];
const accountModel = merchantSource.split('// MERCHANT_ACCOUNT_EXPORT_START')[1].split('// MERCHANT_ACCOUNT_EXPORT_END')[0];
const merchant = vm.runInNewContext(`${accountFixtures}\n${accountModel}
  ({ merchantAccountLedgers, merchantLedgerCsv, merchantLedgerRecord, filterMerchantLedger })`);

test('商户代收与代付使用同一 CSV 栏位和前端类型名称', () => {
  const expected = ['序号','平台订单号','商户订单号','币种','类型','账变前余额','变动金额','手续费','账变后余额','变动时间','备注'];
  for (const account of Object.values(merchant.merchantAccountLedgers)) {
    const rows = account.data.USDT;
    const [header, ...data] = merchant.merchantLedgerCsv(rows).slice(1).split('\r\n');
    assert.equal(header, expected.map(column => `"${column}"`).join(','));
    assert.equal(data.length, rows.length);
    assert.equal(typeof rows[0].type, 'number');
    assert.ok(!/^\d+$/.test(merchant.merchantLedgerRecord(rows[0]).type));
    assert.match(data[0], /"资金划转(入账|转出)"/);
    const feeRow = rows.find(row => row.remark.includes('手续费'));
    const fee = merchant.merchantLedgerRecord(feeRow);
    assert.equal(fee.fee, '2.000000');
    assert.equal(fee.time.includes('/'), false);
  }
  const [row] = merchant.merchantAccountLedgers['merchant-collect-account'].data.USDT;
  assert.equal(merchant.merchantLedgerRecord({ ...row, type: 999 }).type, '未知类型');
});

test('商户流水筛选、导出和列表共用类型文字、UTC+8 与手续费', () => {
  const rows = merchant.merchantAccountLedgers['merchant-collect-account'].data.USDT;
  const transfers = merchant.filterMerchantLedger(rows, { type: '资金划转入账' });
  assert.equal(transfers.length, 1);
  assert.match(merchant.merchantLedgerCsv(transfers), /"资金划转入账"/);
  assert.equal(merchant.merchantLedgerRecord(transfers[0]).fee, '—');

  const payments = merchant.filterMerchantLedger(rows, { type: '代收', start: '2026-08-16T09:30:18', end: '2026-08-16T09:30:18' });
  assert.equal(payments.length, 1);
  assert.match(merchant.merchantLedgerCsv(payments), /"2\.000000","1500\.000000","2026-08-16 09:30:18"/);
  const [cny] = merchant.merchantAccountLedgers['merchant-collect-account'].data.CNY;
  assert.equal(merchant.merchantLedgerRecord(cny).fee, '0.00');
  assert.equal(merchant.merchantLedgerCsv(Array(12).fill(cny)).split('\r\n').length, 13);
});


test('后台流水重绘时继续显示应用中的查询条件', () => {
  const api = ledgerApi(source[1]);
  Object.assign(api.ledgerQuery, {
    platformOrder: 'BP-DEMO-DF', type: '代付', start: '2026-08-18T01:12:36',
  });
  const view = api.accountLedgerPage('payout-record');
  assert.match(view, /name="platformOrder"[^>]+value="BP-DEMO-DF"/);
  assert.match(view, /<option selected>代付<\/option>/);
  assert.match(view, /name="start"[^>]+value="2026-08-18T01:12:36"/);
  assert.match(view, /共 1 条/);
});
