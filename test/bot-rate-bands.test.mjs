import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../src/pages/机器人设置/机器人设置-demo.html', import.meta.url), 'utf8');
const model = html.split('// BOT_RATE_MODEL_START')[1].split('// BOT_RATE_MODEL_END')[0];
const {units, displayRate, compileBands, broadcastRate, loadBands, firstInvalidBand} =
  runInNewContext(model + '\n({units,displayRate,compileBands,broadcastRate,loadBands,firstInvalidBand})');
const band = {low:'6.50',high:'7.00',direction:'down',amount:'0.05'};
const lower = {low:'6.00',high:'6.50',direction:'up',amount:'0.01'};
const quote = (rules, value) => displayRate(broadcastRate(rules, units(value)).price);

test('代收和代付共用同一汇率播报设置窗口', () => {
  assert.equal(html.match(/aria-controls="quoteDialog"/g).length, 2);
  assert.equal(html.match(/id="quoteDialog"/g).length, 1);
  for (const name of ['代收', '代付']) assert.ok(html.includes(name + '机器人 汇率播报设置'));
});
test('各来源独立，报价逐条匹配，相同价格无论位置都一致', () => {
  const okx = compileBands([band]).rules;
  const binance = compileBands([{...band,direction:'up'}]).rules;
  assert.deepEqual(['6.63','7.12','6.63'].map(p=>quote(okx,p)), ['6.58','7.12','6.58']);
  assert.equal(quote(binance,'6.63'),'6.68');
  assert.equal(quote([],'6.63'),'6.63');
});
test('相邻档位含下限不含上限，保留四位精度，不跨档重复调整', () => {
  const {rules} = compileBands([band,lower]);
  assert.equal(quote(rules,'6.4999'),'6.5099');
  assert.equal(quote(rules,'6.50'),'6.45');
  assert.equal(quote(rules,'7.00'),'7.00');
  assert.equal(quote(rules,'6.6001'),'6.5501');
});
test('拒绝重叠、反向区间、无效方向、过量下调和不合规金额', () => {
  for (const amount of ['0','-1','1e1','0.001','6.5','']) assert.ok(compileBands([{...band,amount}]).error);
  for (const low of ['7.00','7.01','-5','6.50111']) assert.ok(compileBands([{...band,low}]).error);
  assert.ok(compileBands([{...band,direction:'random'}]).error);
  assert.match(compileBands([band,{...lower,high:'6.51'}]).error,/重叠/);
  assert.match(compileBands([band,{...lower,high:'7.51'}]).error,/重叠/);
});

test('旧来源数据只归入 USDT / CNY，不污染 TRX 或其他来源', () => {
  const config = loadBands({okx:[band], binance:[]});
  assert.equal(config.okx.CNY.length,1);
  assert.equal(config.okx.TRX.length,0);
  config.okx.TRX.push({...band,direction:'up'});
  assert.equal(config.binance.TRX.length,0);
  const restored = loadBands(JSON.parse(JSON.stringify(config)));
  assert.equal(quote(compileBands(restored.okx.TRX).rules,'6.63'),'6.68');
  assert.equal(quote(compileBands(restored.okx.CNY).rules,'6.63'),'6.58');
  assert.equal(firstInvalidBand(restored),undefined);
});
test('保存校验覆盖隐藏的交易所和交易对，并定位重叠区间', () => {
  const config = loadBands({okx:[], binance:[]});
  config.binance.TRX.push(band,band);
  const error = firstInvalidBand(config);
  assert.equal(error.id,'binance');
  assert.equal(error.currency,'TRX');
  assert.throws(()=>loadBands(config),/无效的档位/);
});
