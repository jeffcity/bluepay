// Local H5 snapshot. Order numbers stay strings and amounts use the shared six-decimal model.
(() => {
  const data = window.mrqH5.testData;
  const primary = 'beauty-a';
  const name = data.merchants[primary];
  const common = {snapshot:true, merchant:primary, coin:'USDT'};
  const signedUnits = value => Math.sign(value) * units(Math.abs(value));
  const sharedSeed = seedState;

  seedState = function mobileWalletSeed() {
    const {globalFees, quote} = sharedSeed();
    // Most recent first. Reconcile from the five movements instead of adding top-ups twice.
    const ledger = data.ledger.map(([time,type,order,change,frozen,balance]) => ({
      ...common, time, type, order, amount:signedUnits(change), frozenChange:signedUnits(frozen), balance:units(balance)
    }));
    const frozen = ledger.reduce((sum,row) => sum + row.frozenChange, 0);
    const merchants = Object.entries(data.merchants).map(([id, alias]) => ({
      id, name:alias, profile:{number:alias,owner:'',contact:''}, fees:null, trx:0,
      usdt:id === primary ? ledger[0].balance + frozen : 0, frozen:id === primary ? frozen : 0
    }));
    const topups = data.topups.map(row => ({
      ...common, ...row, amount:units(row.amount), net:units(row.amount), fee:0, feeSource:'不收手续费',
      feeRule:{mode:'fixed',value:'0'}, status:'success', collection:{redacted:true}
    }));
    const creditOrders = data.points.map(row => ({
      ...common, ...row, merchantName:name, merchantAccount:name, paymentSource:'wallet',
      amount:units(row.amount), cny:units(row.cny), rate:units(row.rate), floating:0, bps:0
    }));
    return {version:1, seq:0, merchantDemoVersion:1, exchangeMode:'instant-v1', merchants, globalFees, quote,
      topups, creditOrders, directCreditOrders:[], exchanges:[], ledger};
  };

  const localDebit = walletCreditDebit;
  walletCreditDebit = (s,o) => o?.snapshot
    ? o.paymentSource === 'wallet' && s.ledger.some(row => row.snapshot && row.order === o.id &&
        row.merchant === o.merchant && row.coin === o.coin && row.type === '上分冻结' &&
        row.amount === -o.amount && row.frozenChange === o.amount)
    : localDebit(s,o);
  const localCredit = creditForLedger;
  creditForLedger = (s,row) => row.snapshot
    ? s.creditOrders.find(o => o.id === row.order && o.merchant === row.merchant && walletCreditDebit(s,o)) || null
    : localCredit(s,row);
  const sharedRows = phaseOneRows;
  phaseOneRows = (s,kind) => kind === 'ledger' ? s.ledger.filter(row => row.coin === 'USDT') : sharedRows(s,kind);

  // New local actions keep the existing workflow and never resolve historical records.
  const localResult = updateCreditResult;
  updateCreditResult = (s,id,status) => {
    if (s.creditOrders.some(o => o.id === id && o.snapshot)) return false;
    return localResult(s,id,status);
  };
  const localTime = now;
  now = () => localTime().replaceAll('-', '.');
  nextId = (s,prefix) => (prefix === 'W' ? 'WR' : prefix === 'SF' ? 'WP' : prefix) +
    Date.now() + String(++s.seq).padStart(5,'0');
  const sharedAdd = addLedger;
  addLedger = (s,m,order,type,coin,amount) => {
    sharedAdd(s,m,order,type,coin,amount);
    const row = s.ledger[0];
    if (coin === 'USDT') row.balance -= m.frozen;
    // The H5 ledger is searched by the associated order, not the internal movement number.
    row.movementId = row.id;
    delete row.id;
  };
  const latest = data.points[0];
  const configuredRule = currentCreditRule;
  currentCreditRule = () => localStorage.getItem('bluepay.beauty-merchant-cny-rates.v3')
    ? configuredRule() : {rate:latest.rate,source:'最近一笔钱包上分汇率'};
  statusNames.success = '已入账';
  creditNames.unknown = '结果待核实';
})();
