// Reuse the merchant wallet model and its existing top-up, credit and detail handlers.
(() => {
  const h5 = window.mrqH5;
  const { state, icon, go } = h5;
  const accountPage = window.__BP_PAGE_ID__ === 'beauty-h5-me';
  const bridge = `<svg viewBox="0 0 48 26" width="45" height="26" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.2" aria-hidden="true">
    <path d="M2 23Q24 2 46 23M2 17Q24 -4 46 17M2 13v10M9 8v9M17 4v9M24 2v10M31 4v9M39 8v9M46 13v10"/>
    <path d="M2 23h4Q24 7 42 23h4" stroke-width="3"/>
  </svg>`;
  const walletArt = `<svg viewBox="0 0 46 40" width="39" height="34" aria-hidden="true">
    <rect x="6" y="8" width="29" height="21" rx="3" fill="#cde597" transform="rotate(-15 6 8)"/>
    <rect x="6" y="9" width="34" height="22" rx="3" fill="#75cbd5" transform="rotate(-6 6 9)"/>
    <path d="M8 12 37 9" stroke="white" stroke-width="2"/>
    <rect x="3" y="13" width="39" height="24" rx="5" fill="#d0ebf7"/>
    <path d="M4 17q0-3 5-3h28q4 0 4 3" fill="#fff"/>
    <rect x="29" y="20" width="15" height="10" rx="4" fill="#ffbd39" stroke="#d59322"/>
    <circle cx="34" cy="25" r="2.2" fill="#fff"/>
  </svg>`;
  const creditArt = `<svg viewBox="0 0 46 40" aria-hidden="true">
    <path d="M3 15h25v17c0 7-25 7-25 0Z" fill="#f4a822"/>
    <path d="M3 19c0 7 25 7 25 0m-25 7c0 7 25 7 25 0" fill="none" stroke="#ffdc77" stroke-width="2"/>
    <ellipse cx="15.5" cy="15" rx="12.5" ry="5.5" fill="#ffe295"/>
    <ellipse cx="15.5" cy="15" rx="7.5" ry="2.5" fill="#ffbf39"/>
    <circle cx="32" cy="15" r="12" fill="#a6e8dc" stroke="#09181d" stroke-width="2"/>
    <path d="M32 21V9m-5 5 5-5 5 5" fill="none" stroke="#10514b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  const orderArt = `<svg viewBox="0 0 46 40" aria-hidden="true">
    <rect x="7" y="4" width="27" height="33" rx="4" fill="#8ed9ed"/>
    <rect x="10" y="8" width="21" height="25" rx="2" fill="#f3fcff"/>
    <rect x="14" y="2" width="13" height="7" rx="2" fill="#ffbd39"/>
    <path d="M14 15h13m-13 5h10m-10 5h6" fill="none" stroke="#529bb6" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="33" cy="28" r="10" fill="#ffbd39" stroke="#09181d" stroke-width="2"/>
    <path d="M33 24v8m-4-4h8" fill="none" stroke="#64330b" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
  const service = (symbol,label,attrs) =>
    `<button class="service-row" ${attrs}><span>${icon(symbol)}</span>${label}${icon('arrow')}</button>`;

  function entry(s, line) {
    const credit = creditForLedger(s,line);
    const attr = credit ? `data-credit-detail="${esc(credit.id)}"` : `data-detail="${esc(line.order)}"`;
    const frozen = line.frozenChange || 0;
    const change = line.amount || frozen;
    const signed = amount => (amount > 0 ? '+' : '') + fmt(amount);
    const note = !frozen ? '' : line.amount ? '冻结 ' + signed(frozen) : '可用余额不变';
    return `<button class="ledger-row" ${attr}>
      <span class="${change < 0 ? 'outflow' : ''}">${icon('income')}</span>
      <span>${esc(line.type==='钱包上分'?'钱包充值':line.type)}<time>${esc(line.time)}</time></span>
      <b>${signed(change)} ${esc(line.coin)}${note ? `<small>${note}</small>` : ''}</b>
    </button>`;
  }

  // Only enabled wallet assets belong here. Order currencies are independent.
  function walletAssets(m) {
    return [{unit:'USDT', symbol:'₮', available:m.usdt - m.frozen, frozen:m.frozen}];
  }

  function chooseCurrency(assets, active, onChange) {
    openModal('切换币种', `<div id="walletCurrencies">${assets.map(asset => `
      <button type="button" data-unit="${esc(asset.unit)}" aria-pressed="${asset.unit === active}">
        <span class="currency-symbol" aria-hidden="true">${esc(asset.symbol)}</span>
        <span class="currency-info"><strong>${esc(asset.unit)}</strong>
          <small>可用余额 ${state.masked ? '••••••' : fmt(asset.available)}</small>
        </span>
        ${asset.unit === active ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 12.5 3.5 3.5 7.5-8"/></svg>' : ''}
      </button>`).join('')}</div>`);
    $('walletCurrencies').onclick = event => {
      const unit = event.target.closest('button[data-unit]')?.dataset.unit;
      if (!assets.some(asset => asset.unit === unit)) return;
      closeModal();
      if (unit !== active) onChange(unit);
    };
  }

  function wallet(s,m) {
    const assets = walletAssets(m);
    const selected = state.walletUnitByMerchant ??= new Map();
    const asset = assets.find(item => item.unit === selected.get(m.id)) ?? assets[0];
    const rows = phaseOneRows(s,'ledger').filter(x=>x.merchant===m.id && x.coin===asset.unit).slice(0,5);
    const balance = fmt(asset.available);
    $('app').innerHTML = `
      <header class="wallet-hero">
        <h1>商户钱包</h1>
        <section class="bridge-card" aria-label="商户钱包卡">
          <span class="bridge-stripe"></span>
          <div class="bridge-mark">${bridge}<b>美人桥</b></div>
          <button id="balanceToggle" aria-label="隐藏可用余额"><strong></strong><small class="balance-unit">${asset.unit}</small><span></span></button>
          <div class="bridge-frozen">${icon('lock')}已冻结 <strong id="frozenBalance"></strong> ${asset.unit}</div>
          <div class="bridge-id"><strong>${esc(m.name)}</strong><span>工号 ${esc(merchantProfile(m).number)}</span></div>
          <button type="button" id="walletUnit" aria-haspopup="dialog" aria-controls="modalShade"
            aria-label="切换币种，当前 ${asset.unit}" class="bridge-unit">${asset.unit}${icon('chevron')}</button>
        </section>
      </header>
      <section class="wallet-sheet">
        <div class="wallet-actions" role="group" aria-label="钱包操作">
          <button type="button" data-topup="${asset.unit}">${walletArt}钱包充值</button>
          <button type="button" id="openWalletCredit">${creditArt}钱包上分</button>
          <button type="button" id="newOrder">${orderArt}创建订单</button>
        </div>
        <div class="ledger-title"><h2>最近流水</h2><button id="seeLedger">查看全部 ${icon('chevron')}</button></div>
        <div class="wallet-list">${rows.length ? rows.map(line=>entry(s,line)).join('') : '<p class="no-entries">暂无钱包流水</p>'}</div>
        <p class="wallet-hint">${asset.unit} 充值按实际收款数量全额入账，自动增加钱包余额。</p>
      </section>`;
    const toggle = $('balanceToggle');
    toggle.classList.toggle('long-amount',balance.length>10);
    function showBalance(){
      const text = state.masked ? '••••••' : balance;
      toggle.setAttribute('aria-label', state.masked?`显示 ${asset.unit} 可用余额`:`可用余额 ${text} ${asset.unit}，点按隐藏`);
      toggle.firstElementChild.textContent = text;
      $('frozenBalance').textContent = state.masked ? '••••••' : fmt(asset.frozen);
      toggle.lastElementChild.innerHTML = icon(state.masked?'hidden':'eye');
    }
    toggle.onclick = ()=>{state.masked=!state.masked;showBalance()};
    showBalance();
    $('walletUnit').onclick = () => chooseCurrency(assets, asset.unit, unit => {
      selected.set(m.id, unit);
      render();
      $('walletUnit').focus({preventScroll:true});
    });
    $('seeLedger').onclick = ()=>go('beauty-h5-records','ledger');
    $('newOrder').onclick = ()=>go('beauty-h5-orders','create');
  }

  function profile(s,m) {
    $('app').innerHTML = `<header class="wallet-hero">
      <h1>我的</h1>
      <div class="merchant-id"><span>${bridge}</span><div><strong>${esc(m.name)}</strong><p>工号 ${esc(merchantProfile(m).number)}</p></div></div>
      </header><section class="wallet-sheet">
      <div class="wallet-list">
        ${h5.accountLinks.map((item,i)=>service(['lock','link','clipboard'][i],esc(item.title),'data-account-link')).join('')}
        ${service('help','帮助','data-account-link')}
      </div>
      <label class="port-switch">切换商户<select id="demoMerchant">
        ${activeMerchants(s).map(item=>`<option value="${esc(item.id)}" ${item.id===m.id?'selected':''}>${esc(item.name)}</option>`).join('')}
      </select></label>
      <label class="port-switch">切换端口<select id="switchSurface">
        ${h5.modules.map(([id,label])=>`<option value="${esc(id)}" ${id===window.__BP_SURFACE__?'selected':''}>${esc(label)}</option>`).join('')}
      </select></label>
      <button class="logout-link" data-account-link>退出登录</button>
      </section>`;
    $('switchSurface').onchange = e=>h5.switchModule(e.target.value);
    h5.bindAccount();
  }

  h5.prepareWallet = (current,s) => {
    const m = merchant(s,currentMerchant);
    const screen = accountPage ? 'me' : current;
    if (document.body.dataset.view !== screen) window.scrollTo(0,0);
    document.body.dataset.view = screen;
    state.merchant = currentMerchant;
    if (screen==='records') h5.setRecordRoute(recordTab);
    h5.tabs(!['topup','receipt'].includes(screen));
    if (screen==='me') profile(s,m);
    else if(screen==='home') wallet(s,m);
    else window.prepareWalletView(screen,s);
  };
  if (activeMerchants(getState()).some(m=>m.id===state.merchant)) currentMerchant=state.merchant;
  if (['credits','ledger'].includes(h5.action)) recordTab=h5.action;
  render();
  // The shared merchant switch resets the wallet to home. Capture the event
  // before render removes the original select and changes the view.
  document.addEventListener('change',event=>{
    if(event.target.id!=='demoMerchant') return;
    state.merchant=event.target.value;
    if(view==='records') go('beauty-h5');
  },true);
})();
