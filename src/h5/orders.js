// Only injected in the merchant H5 iframe, after the desktop order script.
(() => {
  const mobile = window.mrqH5;
  const { icon, state } = mobile;
  const byMerchant = state.ordersByMerchant ??= new Map();
  const merchantId = state.merchant || 'beauty-a';
  const statuses = {已过期:'expired', 已处理:'done', 拒绝:'rejected'};
  const merchants = new Map();
  const history = new Map();
  const numeric = value => Number(String(value).replaceAll(',', ''));
  const escape = value => String(value).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);

  // Preserve the list order, full-length string identifiers and posted amounts from the PC capture.
  for (const row of mobile.testData.orders) {
    const [no, staff, merchant, hasProcessor, coin, submitted, processed, credit, pay, base, floating, status] = row;
    if ((merchantId !== 'beauty-a' && merchant !== mobile.testData.merchants[merchantId]) || history.has(no)) continue;
    if (!merchants.has(merchant)) merchants.set(merchant, staff);
    const creditCny = numeric(credit), payAmount = numeric(pay), floatRate = numeric(floating);
    const rate = Number((numeric(base) + floatRate).toFixed(10));
    // Only the captured LUMA edit screen supplies a fee factor. Never derive it from rounded amounts.
    const feeFactor = mobile.testData.orderFeeFactors[no] ?? null;
    history.set(no, {
      no, staff, merchant, submitted, processed:processed || '—', creditCny, payAmount, rate, floatRate,
      feeFactor, method:coin === 'CNY' ? '人民币' : coin,
      status:statuses[status], processor:hasProcessor ? '已脱敏' : '—', redacted:true
    });
  }
  // Rebuild the captured list on each mount. Only locally added orders carry over between iframe visits.
  const added = (byMerchant.get(merchantId) || []).filter(row => row.local && !history.has(row.no));
  orders.splice(0, orders.length, ...added, ...history.values());
  byMerchant.set(merchantId, orders);
  statusText.waiting = '待付款';

  const list = $('listView');
  const filters = list.querySelector('.filters');
  const pager = list.querySelector('.pager');
  const editor = $('createView');
  const merchantPicker = $('createMerchant');
  const preferred = mobile.testData.merchants[merchantId];
  merchantPicker.replaceChildren(...Array.from(merchants.keys(), name => new Option(name, name, name === preferred, name === preferred)));
  const query = $('orderNo');
  const pageSize = pager.querySelector('.page-size');
  const jump = pager.querySelector('.jump');
  let page = 1;
  let listTop = 0;

  // Keep the original form controls, including their values and accessible labels.
  $('addBtn').innerHTML = icon('plus') + '添加订单';
  $('addBtn').setAttribute('aria-label', '添加订单');
  list.insertAdjacentHTML('beforeend', `
    <div class="order-sheet">
      <div class="order-tools">
        <label class="order-search">${icon('search')}</label>
        <button id="filterOrders" aria-expanded="false" aria-controls="orderFilters">${icon('filter')}筛选</button>
      </div>
      <div class="order-states" role="group" aria-label="订单状态">
        ${Array.from($('status').options, o => `<button data-state="${o.value}">${o.value ? o.text : '全部'}</button>`).join('')}
      </div>
      <div id="orderCards"></div>
    </div>`);
  query.type = 'search';
  query.enterKeyHint = 'search';
  query.placeholder = '搜索订单号';
  const sheet = list.querySelector('.order-sheet');
  sheet.querySelector('.order-search').append(query);
  filters.firstElementChild.remove();
  filters.id = 'orderFilters';
  filters.hidden = true;
  $('startAt').type = $('endAt').type = 'date';
  $('status').closest('.field').hidden = true;
  sheet.querySelector('.order-states').before(filters);
  list.querySelector('.table-wrap').remove();
  $('orderCards').id = 'rows';
  pager.replaceChildren($('total'), pageSize, pager.querySelector('[aria-label="上一页"]'), jump,
    document.createElement('span'), pager.querySelector('[aria-label="下一页"]'));
  sheet.append(pager);
  const prev = jump.previousElementSibling;
  const next = pager.lastElementChild;
  prev.innerHTML = icon('back');
  next.innerHTML = icon('chevron');
  jump.inputMode = 'numeric';
  jump.enterKeyHint = 'go';

  function card(item) {
    const currency = methodConfig[item.method].currency;
    const transferUnit = currency === 'TRX' ? 'TRX' : 'USDT';
    const quantity = item.payAmount.toLocaleString('zh-CN', {minimumFractionDigits:2,maximumFractionDigits:6}) + ' ' + transferUnit;
    const fields = [
      ['美人桥工号', item.staff], ['处理人', item.processor || '—'],
      ['充值币种', currency], ['应转数量', quantity],
      ['兑 CNY 汇率', `1 ${transferUnit} ≈ ${item.rate} CNY`], ['浮动汇率', item.floatRate],
      ['提交时间', item.submitted], ['处理时间', item.processed], ['收款地址', item.redacted ? '已脱敏' : item.address]
    ];
    return `<article class="order-card">
      <div class="order-line"><strong>${escape(item.merchant)}</strong>
        <span class="order-flag ${item.status}">${statusText[item.status]}</span>
      </div>
      <div class="order-value"><div>上分金额（CNY）<b>${money(item.creditCny)}</b></div>
        <div>${currency} 充值 · 应转数量<b>${quantity}</b></div>
      </div>
      <div class="order-line">
        <button data-copy="${escape(item.no)}" aria-label="复制订单号 ${escape(item.no)}">${escape(item.no)} ${icon('copy')}</button>
        <button data-edit="${escape(item.no)}">${canSubmitProof(item) ? '编辑' : '查看'}</button>
      </div>
      <details>
        <summary><time>${escape(item.submitted)}</time><span>详情 ${icon('chevron')}</span></summary>
        <dl>${fields.map(([key, value]) => `<dt>${key}</dt><dd>${escape(value)}</dd>`).join('')}</dl>
      </details>
    </article>`;
  }

  // The original query, save and cancel handlers all call render().
  render = function renderMobileOrders() {
    const start = $('startAt').value;
    const end = $('endAt').value;
    const result = selected().filter(item => {
      const day = item.submitted.slice(0, 10).replaceAll('.', '-');
      return (!start || day >= start) && (!end || day <= end);
    });
    const size = parseInt(pageSize.value, 10);
    const last = Math.max(1, Math.ceil(result.length / size));
    page = Math.max(1, Math.min(page, last));
    jump.value = page;
    jump.max = last;
    jump.nextElementSibling.textContent = '/ ' + last;
    prev.disabled = page === 1;
    next.disabled = page === last;
    $('total').textContent = `共 ${result.length} 条`;
    $('rows').innerHTML = result.slice((page - 1) * size, page * size).map(card).join('') ||
      `<div class="order-empty">${icon('order')}暂无符合条件的订单<button id="clearSearch">重置筛选</button></div>`;
    $('filterOrders').classList.toggle('filtered', Boolean(start || end || $('merchantName').value || $('method').value));
    for (const button of sheet.querySelectorAll('[data-state]')) {
      button.setAttribute('aria-pressed', String(button.dataset.state === $('status').value));
    }
  };

  function applyFilters() {
    if ($('startAt').value && $('endAt').value && $('startAt').value > $('endAt').value) {
      toast('开始日期不能晚于结束日期');
      return;
    }
    page = 1;
    render();
    filters.hidden = true;
    $('filterOrders').setAttribute('aria-expanded', 'false');
  }

  $('filterOrders').onclick = () => {
    filters.hidden = !filters.hidden;
    $('filterOrders').setAttribute('aria-expanded', String(!filters.hidden));
  };
  sheet.querySelector('.order-states').onclick = event => {
    const button = event.target.closest('[data-state]');
    if (!button) return;
    $('status').value = button.dataset.state;
    applyFilters();
  };
  query.oninput = () => { page = 1; render(); };
  list.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('.control') && !event.isComposing) {
      event.stopPropagation();
      event.preventDefault();
      event.target.blur();
      applyFilters();
    }
  }, true);
  $('queryBtn').onclick = applyFilters;
  const reset = $('resetBtn').onclick;
  $('resetBtn').onclick = () => { page = 1; reset(); filters.hidden = true; $('filterOrders').setAttribute('aria-expanded', 'false'); };
  const goPage = value => {
    page = parseInt(value, 10) || 1;
    render();
    window.scrollTo(0, 0);
  };
  prev.onclick = () => goPage(page - 1);
  next.onclick = () => goPage(page + 1);
  pageSize.onchange = () => goPage(1);
  jump.onchange = () => goPage(jump.value);
  jump.onkeydown = event => { if (event.key === 'Enter') jump.blur(); };

  async function copyText(value, container = document.body) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      const input = document.createElement('input');
      input.value = value;
      input.readOnly = true;
      input.style.cssText = 'position:fixed;opacity:0;top:0';
      container.append(input);
      input.select();
      try { return document.execCommand('copy'); }
      catch { return false; }
      finally { input.remove(); }
    }
  }
  $('rows').onclick = async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { copy, edit } = button.dataset;
    if (copy) toast(await copyText(copy) ? '已复制订单号 ' + copy : '复制失败，请长按订单号复制');
    if (edit) openOrder(orders.find(item => item.no === edit));
    if (button.id === 'clearSearch') $('resetBtn').click();
  };

  // Existing orders use their stored amounts, never the current create-form quote.
  function orderSummary(item) {
    const { method, rate, payAmount, creditCny, floatRate = 0, feeFactor } = item;
    const isCny = method === '人民币';
    const currency = isCny ? 'USDT' : method;
    const fixed = rate.toFixed(5);
    const factor = feeFactor ?? '手续费系数';
    return {
      currency,
      rateLabel:method === 'TRX' ? 'TRX 兑 CNY 汇率' : '欧易上浮汇率',
      rateValue:method === 'TRX' ? fixed : `${Number((rate - floatRate).toFixed(10))} + ${floatRate} = ${rate}`,
      formula:isCny ? 'USDT数量 = 输入金额 / 汇率 / 手续费系数' : `实际到账金额 = ${currency} 数量 × 汇率 × 手续费系数`,
      calculation:isCny
        ? `= ${creditCny} / ${fixed} / ${factor} ${feeFactor == null ? '≈' : '='} ${payAmount}U`
        : `= ${payAmount} × ${fixed} × ${factor} ≈ ${creditCny} CNY`
    };
  }

  function canSubmitProof(item) {
    return !item.redacted && (item.status === 'pending' || (item.status === 'waiting' && item.expiresAt > Date.now()));
  }

  function submitProof(item, remark, transferScreenshot) {
    if (!canSubmitProof(item)) return false;
    item.remark = remark.trim();
    item.transferScreenshot = transferScreenshot;
    item.status = 'pending';
    return true;
  }

  function openOrder(item) {
    if (!item) return;
    const editable = canSubmitProof(item);
    const summary = orderSummary(item);
    const hasAddress = !item.redacted && item.address && !item.address.startsWith('等待');
    const dialog = document.createElement('dialog');
    dialog.className = 'order-dialog';
    dialog.setAttribute('aria-labelledby', 'orderHeading');
    dialog.innerHTML = `
      <header>
        <div><h2 id="orderHeading">${editable ? '编辑订单' : '订单详情'}</h2><span id="orderReference"></span></div>
        <span class="order-flag ${item.status}">${statusText[item.status]}</span>
        <button id="dismissOrder" aria-label="关闭订单" autofocus>${icon('close')}</button>
      </header>
      <div class="order-body">
        <dl class="order-facts">
          <div><dt>商户名称</dt><dd id="orderMerchant"></dd></div>
          <div><dt>美人桥工号</dt><dd id="orderStaff"></dd></div>
          <div><dt>充值币种</dt><dd>${methodConfig[item.method].currency}</dd></div>
          <div><dt>处理人</dt><dd>${escape(item.processor || '—')}</dd></div>
          <div><dt>${item.method === '人民币' ? '应转数量' : '充值数量'}</dt><dd>${item.payAmount} <small>${summary.currency}</small></dd></div>
          <div><dt>实际到账金额</dt><dd>${money(item.creditCny)} <small>CNY</small></dd></div>
        </dl>
        <dl class="order-math">
          ${summary.rateLabel ? `<div><dt>${summary.rateLabel}</dt><dd>${summary.rateValue}</dd></div>` : ''}
          <dt>计算公式</dt><dd>${summary.formula}<br>${summary.calculation}</dd>
        </dl>
        <div>
          <strong>收款地址</strong>
          <div class="order-address"><span id="orderAddress"></span>
            ${hasAddress ? `<button id="copyAddress">${icon('copy')}<span>复制地址</span></button>` : ''}
          </div>
          <div id="copyNotice" role="status"></div>
        </div>
        <div>
          <strong>上传转账截图</strong>
          <div class="order-proof">
            <button id="openProof" aria-label="预览转账截图" hidden><img alt="转账截图"></button>
            ${editable ? `<label class="proof-picker">${icon('plus')}<span>上传图片</span><input type="file" id="orderUpload" accept="image/*" aria-label="上传转账截图"></label>
              <button id="removeProof" hidden>移除</button>` : '<span id="noProof">未导入</span>'}
          </div>
          <div id="proofError" role="alert"></div>
        </div>
        <label for="orderRemark">备注<textarea id="orderRemark" rows="2" ${editable ? 'placeholder="请输入备注（可选）"' : 'readonly placeholder="未导入"'}></textarea></label>
        ${item.redacted ? '<aside><strong>温馨提示</strong>历史金额以原订单为准。收款地址和处理人已脱敏，截图与备注未导入。</aside>' : '<aside><strong>温馨提示</strong>本地试算使用手续费系数 1。地址仅供测试复制，请勿转账。</aside>'}
        ${editable ? '<button id="saveProof">提交</button>' : ''}
      </div>
      <dialog class="order-image" aria-label="转账截图预览"><img alt="转账截图大图"><button aria-label="关闭预览">${icon('close')}</button></dialog>`;
    document.body.append(dialog);
    $('orderReference').textContent = item.no;
    $('orderMerchant').textContent = item.merchant;
    $('orderStaff').textContent = item.staff;
    $('orderAddress').textContent = item.redacted ? '已脱敏' : item.address || '暂无收款地址';
    const remark = $('orderRemark');
    remark.value = item.remark || '';
    $('dismissOrder').onclick = () => dialog.close();
    if (hasAddress) {
      const notice = $('copyNotice');
      const copy = $('copyAddress');
      copy.onclick = async () => {
        const ok = await copyText(item.address, dialog);
        if (ok) copy.querySelector('span').textContent = '已复制';
        notice.textContent = ok ? '' : '请长按收款地址复制';
      };
    }

    let file = item.transferScreenshot;
    let previewUrl;
    const thumb = $('openProof');
    const viewer = dialog.querySelector('.order-image');
    function preview() {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      thumb.hidden = !file;
      if (editable) {
        $('removeProof').hidden = !file;
        dialog.querySelector('.proof-picker span').textContent = file ? '更换图片' : '上传图片';
      } else {
        $('noProof').hidden = Boolean(file);
      }
      if (!file) return;
      previewUrl = URL.createObjectURL(file);
      thumb.querySelector('img').src = previewUrl;
      viewer.querySelector('img').src = previewUrl;
    }
    preview();
    thumb.onclick = () => viewer.showModal();
    viewer.onclick = () => viewer.close();
    dialog.onclose = () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      dialog.remove();
    };
    if (editable) {
      const error = $('proofError');
      $('orderUpload').onchange = event => {
        const image = event.target.files[0];
        event.target.value = '';
        if (!image) return;
        if (!image.type.startsWith('image/')) {
          error.textContent = '请选择图片文件';
          return;
        }
        error.textContent = '';
        file = image;
        preview();
      };
      $('removeProof').onclick = () => {
        file = undefined;
        error.textContent = '';
        preview();
      };
      $('saveProof').onclick = () => {
        if (!submitProof(item, remark.value, file)) {
          error.textContent = '订单状态已变化，无法提交';
          return;
        }
        dialog.close();
        toast('订单资料已更新');
      };
    }
    dialog.showModal();
  }

  // Reuse the PC method switch, decimal rules and rate settings. CNY collects USDT.
  editor.querySelector('.create-head').insertAdjacentHTML('afterbegin',
    `<button id="backToOrders" aria-label="返回订单列表">${icon('back')}</button>`);
  $('rateCard').insertAdjacentHTML('afterend',
    '<div class="credit-preview"><span id="previewLabel"></span><output id="creditPreview" for="createAmount"></output></div>');
  // Use the latest captured order as the offline default. Explicit rate settings still take priority.
  const recentUsdt = Array.from(history.values()).find(o => o.method !== 'TRX' && o.rate > 0);
  const originalQuote = updateQuote;
  updateQuote = function updateMobileQuote() {
    const isCny = activeMethod === '人民币';
    const quote = quoteFor(isCny ? 'USDT' : activeMethod);
    if (quote.currency === 'USDT' && recentUsdt && !localStorage.getItem(beautyRateStorageKey)) {
      quote.effective = recentUsdt.rate;
      quote.source = '最近订单';
    }
    const raw = $('createAmount').value;
    const input = Number(raw);
    const valid = quote.effective > 0 && input > 0 && Number.isFinite(input)
      && decimalPlaces(raw) <= methodConfig[activeMethod].digits;
    const feeFactor = 1;
    const rate = quote.effective;
    const payAmount = isCny && rate
      ? Math.round(Math.round(input / rate * 1e6) / 1e4 / feeFactor) / 100 : input;
    const creditCny = isCny ? input : Number((input * rate * feeFactor).toFixed(10));
    $('rateCard').classList.toggle('rate-error', !rate);
    $('rateValue').textContent = rate ? `1 ${quote.currency} ≈ ${money(rate,5)} CNY` : quote.error;
    $('rateMeta').textContent = quote.source === '最近订单' ? quote.source : '';
    $('previewLabel').textContent = isCny ? '应转数量（USDT）' : '上分金额（CNY）';
    const preview = isCny ? payAmount : creditCny;
    $('creditPreview').textContent = valid && Number.isFinite(preview) ? money(preview) : '—';
    return {quote, payAmount, creditCny, feeFactor};
  };
  $('createAmount').removeEventListener('input', originalQuote);
  $('createAmount').addEventListener('input', updateQuote);
  $('createAmount').enterKeyHint = 'done';
  $('createAmount').onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) $('saveOrder').click();
  };
  function createOrder() {
    listTop = window.scrollY;
    mobile.tabs(false);
    openEditor();
    merchantPicker.value = preferred;
    window.scrollTo(0, 0);
  }
  $('addBtn').onclick = createOrder;
  $('backToOrders').onclick = () => $('cancelOrder').click();
  $('cancelOrder').addEventListener('click', () => {
    mobile.tabs(true);
    window.scrollTo(0, listTop);
  });
  $('saveOrder').onclick = () => {
    const merchant = merchantPicker.value;
    const config = methodConfig[activeMethod];
    const raw = $('createAmount').value;
    const error = $('formError');
    const {quote, payAmount, creditCny, feeFactor} = updateQuote();
    if (!merchants.has(merchant)) return error.textContent = '请选择充值子商户';
    if (!(Number(raw) > 0)) return error.textContent = '请输入大于 0 的充值金额或数量';
    if (decimalPlaces(raw) > config.digits) {
      return error.textContent = `${config.currency} 最多支持 ${config.digits} 位小数，且不支持科学计数法`;
    }
    if (!quote.effective) return error.textContent = quote.error;
    if (![creditCny, payAmount].every(Number.isFinite)) return error.textContent = '输入数量超出范围';
    if (!payAmount) return error.textContent = '应转数量不足 0.01 USDT，请调整充值金额';
    const submitted = new Date().toLocaleString('sv-SE').replaceAll('-', '.');
    const no = 'MB' + submitted.replace(/\D/g, '') + String(orders.length + 1).padStart(4, '0');
    orders.unshift({
      local:true, no,
      merchant, staff:merchants.get(merchant), processor:'', method:activeMethod, submitted,
      processed:'—', creditCny, payAmount, rate:quote.effective, floatRate:0, feeFactor,
      status:'pending', address:`LOCAL-${quote.currency}-${no}`
    });
    showList();
    mobile.tabs(true);
    $('resetBtn').click();
    window.scrollTo(0, 0);
    toast(`订单已创建，应转 ${money(payAmount,config.digits)} ${quote.currency}，上分 ${money(creditCny)} CNY`);
  };

  render();
  if (mobile.action === 'create') createOrder();
})();
