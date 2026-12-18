(() => {
  const mobile = window.mrqH5;
  const header = document.querySelector('.page-head');
  const app = document.getElementById('riskApp');
  const shade = document.getElementById('modalShade');
  let inDetail = false;
  let listOffset = 0;
  let lastCase = '';
  let lastModal;

  function button(label, glyph, action) {
    const node = document.createElement('button');
    node.type = 'button';
    node.setAttribute('aria-label', label);
    node.innerHTML = mobile.icon(glyph);
    node.onclick = action;
    return node;
  }

  const back = button('返回通报列表', 'back', () => {
    inDetail = false;
    setView();
    window.scrollTo(0, listOffset);
    const row = Array.from(app.querySelectorAll('[data-case]')).find(b => b.dataset.case === lastCase);
    (row || document.getElementById('filterKeyword'))?.focus({preventScroll:true});
  });
  back.className = 'risk-back';
  header.prepend(back);

  function setView() {
    inDetail = inDetail && Boolean(app.querySelector('article.detail'));
    document.body.classList.toggle('risk-detail', inDetail);
    document.getElementById('pageTitle').textContent = inDetail ? '通报详情' : '骗子库';
    back.hidden = !inDetail;
  }

  // Capture the list position before the desktop handler replaces the results.
  app.addEventListener('click', e => {
    const row = e.target.closest('[data-case]');
    if (!row) return;
    lastCase = row.dataset.case;
    listOffset = window.scrollY;
    inDetail = true;
    requestAnimationFrame(() => {
      if (!inDetail) return;
      window.scrollTo(0, 0);
      back.focus({preventScroll:true});
    });
  }, true);

  function prepareFilters(fields) {
    const search = fields.querySelector('.keywords');
    const input = search.querySelector('input');
    input.type = 'search';
    input.enterKeyHint = 'search';
    input.placeholder = '搜索 APPID、事件或手法';
    const submit = button('搜索', 'search', () => document.getElementById('query').click());
    const toggle = button('筛选', 'filter', () => {
      fields.hidden = !fields.hidden;
      toggle.setAttribute('aria-expanded', String(!fields.hidden));
    });
    fields.id = 'riskAdvanced';
    fields.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', fields.id);
    toggle.append('筛选');
    const bar = document.createElement('div');
    bar.className = 'risk-search';
    const query = document.createElement('div');
    query.className = 'risk-keyword';
    query.append(submit, search);
    bar.append(query, toggle);
    fields.before(bar);
    const applied = Array.from(fields.querySelectorAll('select'))
      .filter(s => s.value).map(s => s.selectedOptions[0].text);
    if (highOnly && !app.querySelector('#highRisk')) applied.push('仅高风险');
    if (applied.length || input.value) {
      const summary = document.createElement('div');
      summary.className = 'risk-applied';
      const reset = document.createElement('button');
      reset.className = 'link';
      reset.textContent = '清空筛选';
      reset.onclick = () => document.getElementById('clear').click();
      summary.append(applied.join(' · ') || '按关键词筛选', reset);
      fields.after(summary);
      toggle.classList.add('applied');
    }
  }

  function prepareList() {
    const names = mobile.testData.merchants;
    const actor = currentActor();
    document.getElementById('accountName').textContent = names[actor.merchant] || actor.name;
    const picker = app.querySelector('#demoIdentity');
    if (picker) for (const option of picker.options) {
      if (names[option.value]) option.textContent = names[option.value];
    }
    const fields = app.querySelector('.filters');
    header.querySelector('.stats')?.remove();
    if (fields) {
      header.append(app.querySelector('#submitCase'), app.querySelector('.stats'));
      prepareFilters(fields);
      const heading = app.querySelector('.list-heading');
      heading.querySelector('h3').append(app.querySelector('.list-head > .help'));
      app.querySelector('.list-head').append(app.querySelector('.list-sort'));
      for (const row of app.querySelectorAll('[data-case]')) {
        row.removeAttribute('aria-pressed');
        row.classList.toggle('active', row.dataset.case === lastCase);
        row.insertAdjacentHTML('beforeend', mobile.icon('chevron'));
      }
    }
    setView();
  }

  function prepareDialog() {
    const open = !shade.hidden;
    if (lastModal !== open) {
      lastModal = open;
      header.inert = app.inert = open;
      mobile.tabs(!open);
      if (!open && lastActive?.isConnected) lastActive.focus({preventScroll:true});
    }
    if (!open) return;
    const field = document.getElementById('caseAppid');
    if (field) field.inputMode = 'numeric';
    const error = document.getElementById('formError');
    const footer = shade.querySelector('.modal-footer');
    if (error && footer) footer.prepend(error);
    const side = shade.querySelector('.submit-side');
    if (side) {
      const tips = document.createElement('details');
      const title = document.createElement('summary');
      title.textContent = side.querySelector('h3').textContent;
      title.tabIndex = 0;
      tips.className = 'risk-tips';
      tips.append(title, ...side.querySelectorAll('p'));
      side.replaceWith(tips);
    }
  }

  // The original renderer binds #submitCase by ID. Clear the moved instance
  // before each render so the new control receives its original click handler.
  const renderDesktop = renderMerchant;
  renderMerchant = function renderMobileLibrary() {
    header.querySelector('#submitCase')?.remove();
    renderDesktop();
    prepareList();
  };
  const dialogs = new MutationObserver(prepareDialog);
  dialogs.observe(shade, {attributes:true, attributeFilter:['hidden']});
  dialogs.observe(document.getElementById('modalBody'), {childList:true});
  if (mobile.state.merchant && mobile.state.merchant !== demoIdentity) {
    demoIdentity = mobile.state.merchant;
    render();
  } else prepareList();
  prepareDialog();
})();
