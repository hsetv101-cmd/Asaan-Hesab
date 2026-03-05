/* ════════════════════════════════════════════════════
   آسان حساب — App.js
   IndexedDB + Full App Logic (Offline-First PWA)
   ════════════════════════════════════════════════════ */

'use strict';

/* ════════════════════════════════
   IndexedDB Manager
   ════════════════════════════════ */
class AsaanDB {
  constructor() {
    this.db = null;
    this.DB_NAME = 'AsaanHisaabDB';
    this.DB_VERSION = 1;
  }

  init() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);

      req.onupgradeneeded = (e) => {
        const db = e.target.result;

        /* ── Customers ── */
        if (!db.objectStoreNames.contains('customers')) {
          const s = db.createObjectStore('customers', { keyPath: 'id', autoIncrement: true });
          s.createIndex('phone', 'phone', { unique: false });
          s.createIndex('createdAt', 'createdAt', { unique: false });
        }

        /* ── Transactions (udhar + payments) ── */
        if (!db.objectStoreNames.contains('transactions')) {
          const s = db.createObjectStore('transactions', { keyPath: 'id', autoIncrement: true });
          s.createIndex('customerId', 'customerId', { unique: false });
          s.createIndex('date', 'date', { unique: false });
          s.createIndex('type', 'type', { unique: false });
        }

        /* ── Sales ── */
        if (!db.objectStoreNames.contains('sales')) {
          const s = db.createObjectStore('sales', { keyPath: 'id', autoIncrement: true });
          s.createIndex('date', 'date', { unique: false });
          s.createIndex('paymentType', 'paymentType', { unique: false });
        }

        /* ── Expenses ── */
        if (!db.objectStoreNames.contains('expenses')) {
          const s = db.createObjectStore('expenses', { keyPath: 'id', autoIncrement: true });
          s.createIndex('date', 'date', { unique: false });
        }
      };

      req.onsuccess  = (e) => { this.db = e.target.result; resolve(); };
      req.onerror    = (e) => reject(e.target.error);
      req.onblocked  = ()  => reject(new Error('Database blocked'));
    });
  }

  _tx(stores, mode = 'readonly') {
    return this.db.transaction(stores, mode);
  }

  add(store, data) {
    return new Promise((res, rej) => {
      const req = this._tx(store, 'readwrite').objectStore(store).add(data);
      req.onsuccess = () => res(req.result);
      req.onerror   = () => rej(req.error);
    });
  }

  getAll(store) {
    return new Promise((res, rej) => {
      const req = this._tx(store).objectStore(store).getAll();
      req.onsuccess = () => res(req.result || []);
      req.onerror   = () => rej(req.error);
    });
  }

  get(store, id) {
    return new Promise((res, rej) => {
      const req = this._tx(store).objectStore(store).get(id);
      req.onsuccess = () => res(req.result);
      req.onerror   = () => rej(req.error);
    });
  }

  put(store, data) {
    return new Promise((res, rej) => {
      const req = this._tx(store, 'readwrite').objectStore(store).put(data);
      req.onsuccess = () => res(req.result);
      req.onerror   = () => rej(req.error);
    });
  }

  delete(store, id) {
    return new Promise((res, rej) => {
      const req = this._tx(store, 'readwrite').objectStore(store).delete(id);
      req.onsuccess = () => res();
      req.onerror   = () => rej(req.error);
    });
  }

  getByIndex(store, indexName, value) {
    return new Promise((res, rej) => {
      const idx = this._tx(store).objectStore(store).index(indexName);
      const req = idx.getAll(value);
      req.onsuccess = () => res(req.result || []);
      req.onerror   = () => rej(req.error);
    });
  }
}


/* ════════════════════════════════
   App Controller
   ════════════════════════════════ */
class App {
  constructor() {
    this.db            = new AsaanDB();
    this.currentScreen = 'home';
    this.navHistory    = ['home'];
    this.deferredPrompt = null;
    this.reportPeriod  = 'today';
    this._currentCustomerId = null;
  }

  /* ─── Initialise ─── */
  async init() {
    try {
      await this.db.init();
    } catch (err) {
      console.error('DB init failed:', err);
      this._showFatalError();
      return;
    }

    this._registerSW();
    this._listenInstall();
    await this.navigate('home');
  }

  _showFatalError() {
    document.getElementById('screenContainer').innerHTML = `
      <div class="empty-state" style="padding-top:80px;">
        <div class="empty-emoji">⚠️</div>
        <p class="empty-text">ڈیٹا بیس لوڈ نہیں ہوا</p>
        <p class="empty-sub">صفحہ دوبارہ کھولیں</p>
      </div>`;
  }

  _registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('service-worker.js')
        .then(r => console.log('[SW] Registered:', r.scope))
        .catch(e => console.warn('[SW] Registration failed:', e));
    }
  }

  _listenInstall() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      // Banner shown inside home screen render
    });
  }

  /* ─── Navigation ─── */
  async navigate(screen, data = {}) {
    const mainScreens = ['home', 'udhar', 'sales', 'expenses', 'report'];
    const isMain = mainScreens.includes(screen);

    this.currentScreen = screen;

    const nav    = document.getElementById('bottomNav');
    const btnBack = document.getElementById('btnBack');
    const logoMark = document.getElementById('headerLogoMark');

    if (isMain) {
      nav.style.display = 'flex';
      btnBack.classList.add('hidden');
      logoMark.classList.remove('hidden');
      this.navHistory = [screen];
      this._setActiveNav(screen);
    } else {
      nav.style.display = 'none';
      btnBack.classList.remove('hidden');
      logoMark.classList.add('hidden');
    }

    // Render
    switch (screen) {
      case 'home':         await this._renderHome();                 break;
      case 'udhar':        await this._renderUdhar();                break;
      case 'udhar-detail': await this._renderUdharDetail(data.id);  break;
      case 'sales':        await this._renderSales();                break;
      case 'expenses':     await this._renderExpenses();             break;
      case 'report':       await this._renderReport();               break;
      default: await this._renderHome();
    }
  }

  goBack() {
    this.navHistory.pop();
    const prev = this.navHistory[this.navHistory.length - 1] || 'home';
    this.navigate(prev);
  }

  _setActiveNav(screen) {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    const btn = document.getElementById(`nav-${screen}`);
    if (btn) btn.classList.add('active');
  }

  /* ─── Helpers ─── */
  _today() {
    return new Date().toISOString().split('T')[0];
  }

  _fmt(amount) {
    const n = Number(amount) || 0;
    if (n >= 100000) return '₨ ' + (n / 100000).toFixed(1) + ' لاکھ';
    return '₨ ' + n.toLocaleString('en-PK');
  }

  _fmtDate(dateStr) {
    const today     = this._today();
    const yesterday = (() => {
      const d = new Date(); d.setDate(d.getDate() - 1);
      return d.toISOString().split('T')[0];
    })();
    if (dateStr === today)     return 'آج';
    if (dateStr === yesterday) return 'کل';
    const d = new Date(dateStr);
    const months = ['جنوری','فروری','مارچ','اپریل','مئی','جون','جولائی','اگست','ستمبر','اکتوبر','نومبر','دسمبر'];
    return `${d.getDate()} ${months[d.getMonth()]}`;
  }

  _fmtTime(isoStr) {
    const d = new Date(isoStr);
    let h = d.getHours(), m = d.getMinutes();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${String(m).padStart(2,'0')} ${ampm}`;
  }

  _todayUrdu() {
    const days   = ['اتوار','پیر','منگل','بدھ','جمعرات','جمعہ','ہفتہ'];
    const months = ['جنوری','فروری','مارچ','اپریل','مئی','جون','جولائی','اگست','ستمبر','اکتوبر','نومبر','دسمبر'];
    const now = new Date();
    return `${days[now.getDay()]}، ${now.getDate()} ${months[now.getMonth()]}`;
  }

  _paymentIcon(type) {
    return { cash: '💵', easypaisa: '📱', jazzcash: '🎵', bank: '🏦' }[type] || '💰';
  }

  _paymentLabel(type) {
    return { cash: 'نقد', easypaisa: 'ایزی پیسہ', jazzcash: 'جاز کیش', bank: 'بینک' }[type] || type;
  }

  async _getBalance(customerId) {
    const txs = await this.db.getByIndex('transactions', 'customerId', customerId);
    return txs.reduce((sum, t) => t.type === 'udhar' ? sum + t.amount : sum - t.amount, 0);
  }

  _getDateRange(period) {
    const dates = [];
    const n = period === 'today' ? 0 : period === 'week' ? 6 : 29;
    for (let i = n; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      dates.push(d.toISOString().split('T')[0]);
    }
    return dates;
  }

  _setHeader(title) {
    document.getElementById('headerTitle').textContent = title;
  }

  _setScreen(html) {
    const c = document.getElementById('screenContainer');
    c.innerHTML = html;
  }

  /* ════════════════════════════════
     HOME SCREEN
     ════════════════════════════════ */
  async _renderHome() {
    this._setHeader('آسان حساب');
    this._setScreen(`<div class="app-loader"><div class="loader-spinner"></div></div>`);

    const today = this._today();
    const [sales, expenses, customers] = await Promise.all([
      this.db.getAll('sales'),
      this.db.getAll('expenses'),
      this.db.getAll('customers'),
    ]);

    const todaySales    = sales.filter(s => s.date === today);
    const todayExpenses = expenses.filter(e => e.date === today);

    const totalSales    = todaySales.reduce((s, i) => s + i.amount, 0);
    const totalExpenses = todayExpenses.reduce((s, i) => s + i.amount, 0);
    const todayProfit   = totalSales - totalExpenses;

    // Total udhar across all customers
    let totalUdhar = 0;
    for (const c of customers) {
      totalUdhar += await this._getBalance(c.id);
    }

    // Recent 3 sales
    const recentSales = [...sales]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 3);

    const installBanner = this.deferredPrompt ? `
      <div class="install-banner">
        <div class="install-banner-text">
          <div class="install-banner-title">📲 ایپ انسٹال کریں</div>
          <div class="install-banner-sub">فون پر شارٹ کٹ بنائیں</div>
        </div>
        <button class="install-btn" onclick="app._installPWA()">انسٹال</button>
      </div>` : '';

    const recentHTML = recentSales.length > 0
      ? `
        <div class="recent-section">
          <div class="section-title-row">
            <span class="section-label">حالیہ سیلز</span>
          </div>
          <div class="activity-list">
            ${recentSales.map(s => `
            <div class="activity-item">
              <div class="activity-icon">${this._paymentIcon(s.paymentType)}</div>
              <div class="activity-details">
                <div class="activity-amount">${this._fmt(s.amount)}</div>
                <div class="activity-meta">${this._paymentLabel(s.paymentType)} · ${this._fmtDate(s.date)} ${this._fmtTime(s.createdAt)}</div>
              </div>
            </div>`).join('')}
          </div>
        </div>` : '';

    this._setScreen(`
      <div class="screen">

        <!-- Top Green Hero -->
        <div class="home-top">
          <div class="greeting-row">
            <h2 class="greeting-text">السلام علیکم 🌙</h2>
            <span class="date-badge">${this._todayUrdu()}</span>
          </div>
          <p class="today-label">آج کا خلاصہ</p>
        </div>

        <!-- Summary Cards -->
        <div class="summary-grid">
          <div class="summary-card card-sales">
            <span class="card-emoji">💰</span>
            <div class="card-amount">${this._fmt(totalSales)}</div>
            <div class="card-label">کل سیلز</div>
          </div>
          <div class="summary-card card-expense">
            <span class="card-emoji">💸</span>
            <div class="card-amount">${this._fmt(totalExpenses)}</div>
            <div class="card-label">کل خرچہ</div>
          </div>
          <div class="summary-card ${todayProfit >= 0 ? 'card-profit' : 'card-loss'}">
            <span class="card-emoji">${todayProfit >= 0 ? '📈' : '📉'}</span>
            <div class="card-amount">${this._fmt(Math.abs(todayProfit))}</div>
            <div class="card-label">منافع</div>
          </div>
        </div>

        <!-- Udhar Banner -->
        <div class="udhar-banner" onclick="app.navigate('udhar')" role="button" tabindex="0">
          <div class="udhar-banner-left">
            <span class="udhar-banner-icon">📋</span>
            <div>
              <div class="udhar-banner-label">کل باقی ادھار</div>
              <div class="udhar-banner-amount">${this._fmt(totalUdhar)}</div>
            </div>
          </div>
          <span class="udhar-banner-arrow">←</span>
        </div>

        ${installBanner}

        <!-- Quick Actions -->
        <div class="quick-actions-section">
          <div class="section-title-row">
            <span class="section-label">فوری اندراج</span>
          </div>
          <div class="quick-grid">
            <button class="quick-btn qb-udhar" onclick="app.navigate('udhar')">
              <span class="quick-btn-icon">👥</span>
              <span>ادھار</span>
            </button>
            <button class="quick-btn qb-sales" onclick="app.navigate('sales')">
              <span class="quick-btn-icon">🛒</span>
              <span>سیلز</span>
            </button>
            <button class="quick-btn qb-expense" onclick="app.navigate('expenses')">
              <span class="quick-btn-icon">💳</span>
              <span>خرچہ</span>
            </button>
            <button class="quick-btn qb-report" onclick="app.navigate('report')">
              <span class="quick-btn-icon">📊</span>
              <span>رپورٹ</span>
            </button>
          </div>
        </div>

        ${recentHTML}

        <div style="height: 24px;"></div>
      </div>
    `);
  }

  async _installPWA() {
    if (!this.deferredPrompt) return;
    this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      this.deferredPrompt = null;
      this.showToast('ایپ انسٹال ہو گئی ✓', 'success');
    }
  }

  /* ════════════════════════════════
     UDHAR SCREEN
     ════════════════════════════════ */
  async _renderUdhar() {
    this._setHeader('ادھار کھاتہ');
    this._setScreen(`<div class="app-loader"><div class="loader-spinner"></div></div>`);

    const customers = await this.db.getAll('customers');
    const withBal = [];

    for (const c of customers) {
      const bal = await this._getBalance(c.id);
      withBal.push({ ...c, balance: bal });
    }

    withBal.sort((a, b) => b.balance - a.balance);
    const totalUdhar = withBal.reduce((s, c) => s + c.balance, 0);

    const listHTML = withBal.length === 0
      ? `<div class="empty-state">
           <div class="empty-emoji">👥</div>
           <p class="empty-text">کوئی گاہک نہیں</p>
           <p class="empty-sub">نیچے بٹن دبا کر پہلا گاہک شامل کریں</p>
         </div>`
      : `<div class="list-container">
          ${withBal.map(c => `
          <div class="customer-card ${c.balance <= 0 ? 'settled' : ''}"
               onclick="app._openCustomer(${c.id})" role="button" tabindex="0">
            <div class="customer-avatar">${this._initial(c.name)}</div>
            <div class="customer-info">
              <div class="customer-name">${this._esc(c.name)}</div>
              <div class="customer-phone">${c.phone || 'کوئی نمبر نہیں'}</div>
            </div>
            <div class="customer-balance">
              <div class="balance-amount">${this._fmt(c.balance)}</div>
              <div class="balance-arrow">←</div>
            </div>
          </div>`).join('')}
         </div>`;

    this._setScreen(`
      <div class="screen">
        <div class="screen-top-banner">
          <div class="banner-label">کل باقی ادھار</div>
          <div class="banner-amount">${this._fmt(totalUdhar)}</div>
          <div class="banner-sub">${withBal.length} گاہک</div>
        </div>

        <button class="btn-add-full" onclick="app._showAddCustomer()">
          <span class="btn-add-plus">+</span>
          نیا گاہک شامل کریں
        </button>

        <div class="divider"></div>
        ${listHTML}
        <div style="height: 20px;"></div>
      </div>
    `);
  }

  _openCustomer(id) {
    this._currentCustomerId = id;
    this.navHistory.push('udhar-detail');
    this.navigate('udhar-detail', { id });
  }

  _showAddCustomer() {
    this.showModal('نیا گاہک شامل کریں', `
      <div class="form-group">
        <label class="form-label">گاہک کا نام <span class="required">*</span></label>
        <input type="text" id="inpCustName" class="form-input" placeholder="مثال: محمد علی" autocomplete="off" />
      </div>
      <div class="form-group">
        <label class="form-label">موبائل نمبر</label>
        <input type="tel" id="inpCustPhone" class="form-input" placeholder="0300-1234567"
               inputmode="numeric" style="direction:ltr; text-align:right;" />
      </div>
      <button class="btn-primary" onclick="app._saveCustomer()">
        گاہک شامل کریں ✓
      </button>
    `);
    setTimeout(() => document.getElementById('inpCustName')?.focus(), 350);
  }

  async _saveCustomer() {
    const name  = document.getElementById('inpCustName')?.value?.trim();
    const phone = document.getElementById('inpCustPhone')?.value?.trim();
    if (!name) { this.showToast('نام ضروری ہے', 'error'); return; }

    await this.db.add('customers', {
      name, phone: phone || '', createdAt: new Date().toISOString()
    });
    this.closeModal();
    this.showToast('گاہک شامل ہو گیا ✓');
    await this._renderUdhar();
  }

  /* ════════════════════════════════
     UDHAR DETAIL SCREEN
     ════════════════════════════════ */
  async _renderUdharDetail(customerId) {
    const id = Number(customerId);
    this._currentCustomerId = id;

    const customer = await this.db.get('customers', id);
    if (!customer) { this.navigate('udhar'); return; }

    this._setHeader(customer.name);

    const balance = await this._getBalance(id);
    const txs = await this.db.getByIndex('transactions', 'customerId', id);
    txs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const txHTML = txs.length === 0
      ? `<div class="empty-state" style="padding: 32px 0;">
           <div class="empty-emoji">📄</div>
           <p class="empty-text">کوئی لین دین نہیں</p>
         </div>`
      : `<div class="tx-list">
           ${txs.map(t => `
           <div class="tx-item ${t.type}">
             <div class="tx-icon">${t.type === 'udhar' ? '📤' : '📥'}</div>
             <div class="tx-details">
               <div class="tx-type">${t.type === 'udhar' ? 'ادھار' : 'ادائیگی'}</div>
               ${t.note ? `<div class="tx-note">${this._esc(t.note)}</div>` : ''}
               <div class="tx-date">${this._fmtDate(t.date)} · ${this._fmtTime(t.createdAt)}</div>
             </div>
             <div class="tx-amount">
               ${t.type === 'udhar' ? '+' : '−'}${this._fmt(t.amount)}
             </div>
           </div>`).join('')}
         </div>`;

    this._setScreen(`
      <div class="screen">

        <!-- Hero -->
        <div class="detail-hero">
          <div class="detail-avatar-large">${this._initial(customer.name)}</div>
          <div class="detail-info">
            <div class="detail-name">${this._esc(customer.name)}</div>
            ${customer.phone
              ? `<div class="detail-phone">📞 ${customer.phone}</div>`
              : `<div class="detail-phone">کوئی نمبر نہیں</div>`}
          </div>
          <button class="detail-delete-btn" onclick="app._confirmDeleteCustomer(${id})"
                  aria-label="گاہک حذف کریں">🗑️</button>
        </div>

        <!-- Balance Card -->
        <div class="balance-card ${balance <= 0 ? 'settled' : ''}">
          <div class="balance-card-left">
            <div class="balance-card-label">باقی ادھار</div>
            <div class="balance-card-amount">${this._fmt(balance > 0 ? balance : 0)}</div>
            <div class="balance-card-status">${balance > 0 ? 'ادائیگی باقی ہے' : 'تمام ادائیگی ہو گئی ✓'}</div>
          </div>
          <span class="balance-badge ${balance > 0 ? 'due' : 'clear'}">
            ${balance > 0 ? 'باقی' : 'صاف ✓'}
          </span>
        </div>

        <!-- Action Buttons -->
        <div class="action-pair">
          <button class="action-large-btn btn-udhar-add" onclick="app._showAddUdhar(${id})">
            <span class="action-btn-icon">➕</span>
            <span>ادھار دیں</span>
          </button>
          <button class="action-large-btn btn-payment" onclick="app._showAddPayment(${id})"
                  ${balance <= 0 ? 'disabled' : ''}>
            <span class="action-btn-icon">✅</span>
            <span>ادائیگی</span>
          </button>
        </div>

        <div class="divider"></div>

        <!-- Transaction History -->
        <div class="section-header-row">
          <span class="section-header-title">لین دین کی تاریخ</span>
          <span style="font-size:.7rem; color: var(--text-soft);">${txs.length} اندراج</span>
        </div>

        ${txHTML}

        <div style="height: 24px;"></div>
      </div>
    `);
  }

  _showAddUdhar(customerId) {
    this.showModal('ادھار دیں', `
      <div class="form-group">
        <label class="form-label">رقم <span class="required">*</span></label>
        <input type="number" id="inpUdharAmt" class="form-input input-xl"
               placeholder="0" inputmode="numeric" min="1" />
      </div>
      <div class="form-group">
        <label class="form-label">نوٹ (اختیاری)</label>
        <input type="text" id="inpUdharNote" class="form-input"
               placeholder="مثال: آٹا، چینی، کپڑے..." autocomplete="off" />
      </div>
      <button class="btn-primary" style="background: var(--orange); "
              onclick="app._saveUdhar(${customerId})">
        ادھار محفوظ کریں ✓
      </button>
    `);
    setTimeout(() => document.getElementById('inpUdharAmt')?.focus(), 350);
  }

  async _saveUdhar(customerId) {
    const amount = parseFloat(document.getElementById('inpUdharAmt')?.value);
    const note   = document.getElementById('inpUdharNote')?.value?.trim() || '';
    if (!amount || amount <= 0) { this.showToast('رقم درج کریں', 'error'); return; }

    await this.db.add('transactions', {
      customerId: Number(customerId),
      type: 'udhar', amount, note,
      date: this._today(), createdAt: new Date().toISOString()
    });

    this.closeModal();
    this.showToast('ادھار درج ہو گیا ✓');
    await this._renderUdharDetail(customerId);
  }

  _showAddPayment(customerId) {
    this.showModal('ادائیگی درج کریں', `
      <div class="form-group">
        <label class="form-label">رقم <span class="required">*</span></label>
        <input type="number" id="inpPayAmt" class="form-input input-xl"
               placeholder="0" inputmode="numeric" min="1" />
      </div>
      <div class="form-group">
        <label class="form-label">نوٹ (اختیاری)</label>
        <input type="text" id="inpPayNote" class="form-input"
               placeholder="مثال: آج کی ادائیگی..." autocomplete="off" />
      </div>
      <button class="btn-success" onclick="app._savePayment(${customerId})">
        ادائیگی محفوظ کریں ✓
      </button>
    `);
    setTimeout(() => document.getElementById('inpPayAmt')?.focus(), 350);
  }

  async _savePayment(customerId) {
    const amount = parseFloat(document.getElementById('inpPayAmt')?.value);
    const note   = document.getElementById('inpPayNote')?.value?.trim() || '';
    if (!amount || amount <= 0) { this.showToast('رقم درج کریں', 'error'); return; }

    await this.db.add('transactions', {
      customerId: Number(customerId),
      type: 'payment', amount, note,
      date: this._today(), createdAt: new Date().toISOString()
    });

    this.closeModal();
    this.showToast('ادائیگی درج ہو گئی ✓', 'success');
    await this._renderUdharDetail(customerId);
  }

  _confirmDeleteCustomer(id) {
    document.getElementById('confirmMessage').textContent =
      'کیا آپ یقیناً اس گاہک کو حذف کرنا چاہتے ہیں؟ تمام لین دین بھی ختم ہو جائے گا۔';
    document.getElementById('confirmYes').onclick = () => this._deleteCustomer(id);
    document.getElementById('confirmOverlay').classList.remove('hidden');
  }

  async _deleteCustomer(id) {
    this.closeConfirm();
    const txs = await this.db.getByIndex('transactions', 'customerId', id);
    for (const t of txs) await this.db.delete('transactions', t.id);
    await this.db.delete('customers', id);
    this.showToast('گاہک حذف ہو گیا');
    await this.navigate('udhar');
  }

  /* ════════════════════════════════
     SALES SCREEN
     ════════════════════════════════ */
  async _renderSales() {
    this._setHeader('روزانہ سیلز');
    this._setScreen(`<div class="app-loader"><div class="loader-spinner"></div></div>`);

    const today    = this._today();
    const allSales = await this.db.getAll('sales');
    const tSales   = allSales.filter(s => s.date === today)
                             .sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt));

    const total   = tSales.reduce((s,i) => s + i.amount, 0);
    const byType  = { cash:0, easypaisa:0, jazzcash:0, bank:0 };
    tSales.forEach(s => { if (byType[s.paymentType] !== undefined) byType[s.paymentType] += s.amount; });

    const listHTML = tSales.length === 0
      ? `<div class="empty-state">
           <div class="empty-emoji">🛒</div>
           <p class="empty-text">آج کی کوئی سیل نہیں</p>
           <p class="empty-sub">اوپر بٹن دبا کر سیل شامل کریں</p>
         </div>`
      : `<div class="section-header-row mt-12">
           <span class="section-header-title">آج کی سیلز</span>
           <span style="font-size:.7rem; color:var(--text-soft);">${tSales.length} اندراج</span>
         </div>
         <div class="sales-list">
           ${tSales.map(s => `
           <div class="sale-item">
             <div class="sale-icon">${this._paymentIcon(s.paymentType)}</div>
             <div class="item-details">
               <div class="item-type">${this._paymentLabel(s.paymentType)}</div>
               ${s.note ? `<div class="item-note">${this._esc(s.note)}</div>` : ''}
               <div class="item-time">${this._fmtTime(s.createdAt)}</div>
             </div>
             <div class="item-amount">${this._fmt(s.amount)}</div>
             <button class="btn-delete-item" onclick="app._deleteSale(${s.id})" aria-label="حذف">✕</button>
           </div>`).join('')}
         </div>`;

    this._setScreen(`
      <div class="screen">

        <!-- Banner -->
        <div class="screen-top-banner green-banner">
          <div class="banner-label">آج کی کل سیلز</div>
          <div class="banner-amount">${this._fmt(total)}</div>
          <div class="banner-sub">${tSales.length} اندراج</div>
        </div>

        <!-- Payment Type Chips -->
        <div class="payment-type-row">
          ${[['cash','💵','نقد'],['easypaisa','📱','ایزی پیسہ'],['jazzcash','🎵','جاز کیش'],['bank','🏦','بینک']]
            .map(([type, icon, label]) => `
            <div class="pt-chip">
              <span class="pt-chip-emoji">${icon}</span>
              <span>${label}</span>
              <span class="pt-chip-amount">${byType[type] > 0 ? this._fmt(byType[type]) : '—'}</span>
            </div>`).join('')}
        </div>

        <!-- Add Button -->
        <button class="btn-add-full btn-add-green" onclick="app._showAddSale()">
          <span class="btn-add-plus">+</span>
          نئی سیل شامل کریں
        </button>

        <div class="divider"></div>
        ${listHTML}
        <div style="height: 20px;"></div>
      </div>
    `);
  }

  _showAddSale() {
    this.showModal('نئی سیل', `
      <div class="form-group">
        <label class="form-label">رقم <span class="required">*</span></label>
        <input type="number" id="inpSaleAmt" class="form-input input-xl"
               placeholder="0" inputmode="numeric" min="1" />
      </div>
      <div class="form-group">
        <label class="form-label">ادائیگی کا طریقہ</label>
        <div class="pt-selector">
          ${[['cash','💵','نقد'],['easypaisa','📱','ایزی پیسہ'],['jazzcash','🎵','جاز کیش'],['bank','🏦','بینک']]
            .map(([val, icon, label], i) => `
            <label class="pt-option ${i === 0 ? 'selected' : ''}">
              <input type="radio" name="saleType" value="${val}" ${i === 0 ? 'checked' : ''}
                     onchange="this.closest('.pt-selector').querySelectorAll('.pt-option').forEach(o=>o.classList.remove('selected')); this.closest('.pt-option').classList.add('selected');" />
              <span class="pt-emoji">${icon}</span>
              <span>${label}</span>
            </label>`).join('')}
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">نوٹ (اختیاری)</label>
        <input type="text" id="inpSaleNote" class="form-input"
               placeholder="مثال: گروسری، برتن..." autocomplete="off" />
      </div>
      <button class="btn-primary" onclick="app._saveSale()">
        سیل محفوظ کریں ✓
      </button>
    `);
    setTimeout(() => document.getElementById('inpSaleAmt')?.focus(), 350);
  }

  async _saveSale() {
    const amount      = parseFloat(document.getElementById('inpSaleAmt')?.value);
    const paymentType = document.querySelector('input[name="saleType"]:checked')?.value || 'cash';
    const note        = document.getElementById('inpSaleNote')?.value?.trim() || '';
    if (!amount || amount <= 0) { this.showToast('رقم درج کریں', 'error'); return; }

    await this.db.add('sales', {
      amount, paymentType, note,
      date: this._today(), createdAt: new Date().toISOString()
    });

    this.closeModal();
    this.showToast('سیل درج ہو گئی ✓');
    await this._renderSales();
  }

  async _deleteSale(id) {
    await this.db.delete('sales', id);
    this.showToast('سیل حذف ہو گئی');
    await this._renderSales();
  }

  /* ════════════════════════════════
     EXPENSES SCREEN
     ════════════════════════════════ */
  async _renderExpenses() {
    this._setHeader('روزانہ خرچہ');
    this._setScreen(`<div class="app-loader"><div class="loader-spinner"></div></div>`);

    const today       = this._today();
    const allExpenses = await this.db.getAll('expenses');
    const tExp        = allExpenses.filter(e => e.date === today)
                                   .sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = tExp.reduce((s,i) => s + i.amount, 0);

    const listHTML = tExp.length === 0
      ? `<div class="empty-state">
           <div class="empty-emoji">💳</div>
           <p class="empty-text">آج کا کوئی خرچہ نہیں</p>
           <p class="empty-sub">اوپر بٹن دبا کر خرچہ شامل کریں</p>
         </div>`
      : `<div class="section-header-row mt-12">
           <span class="section-header-title">آج کے خرچے</span>
           <span style="font-size:.7rem; color:var(--text-soft);">${tExp.length} اندراج</span>
         </div>
         <div class="expense-list">
           ${tExp.map(e => `
           <div class="expense-item">
             <div class="sale-icon expense-icon-bg">💸</div>
             <div class="item-details">
               <div class="item-type">${this._esc(e.title)}</div>
               <div class="item-time">${this._fmtTime(e.createdAt)}</div>
             </div>
             <div class="item-amount" style="color:var(--red-dark);">${this._fmt(e.amount)}</div>
             <button class="btn-delete-item" onclick="app._deleteExpense(${e.id})" aria-label="حذف">✕</button>
           </div>`).join('')}
         </div>`;

    this._setScreen(`
      <div class="screen">

        <!-- Banner -->
        <div class="screen-top-banner red-banner">
          <div class="banner-label">آج کا کل خرچہ</div>
          <div class="banner-amount">${this._fmt(total)}</div>
          <div class="banner-sub">${tExp.length} اندراج</div>
        </div>

        <!-- Add Button -->
        <button class="btn-add-full btn-add-red" onclick="app._showAddExpense()">
          <span class="btn-add-plus">+</span>
          نیا خرچہ شامل کریں
        </button>

        <div class="divider"></div>
        ${listHTML}
        <div style="height: 20px;"></div>
      </div>
    `);
  }

  _showAddExpense() {
    this.showModal('نیا خرچہ', `
      <div class="form-group">
        <label class="form-label">خرچے کا عنوان <span class="required">*</span></label>
        <input type="text" id="inpExpTitle" class="form-input"
               placeholder="مثال: کرایہ، بجلی، آٹا..." autocomplete="off" />
      </div>
      <div class="form-group">
        <label class="form-label">رقم <span class="required">*</span></label>
        <input type="number" id="inpExpAmt" class="form-input input-xl"
               placeholder="0" inputmode="numeric" min="1" />
      </div>
      <button class="btn-danger" onclick="app._saveExpense()">
        خرچہ محفوظ کریں ✓
      </button>
    `);
    setTimeout(() => document.getElementById('inpExpTitle')?.focus(), 350);
  }

  async _saveExpense() {
    const title  = document.getElementById('inpExpTitle')?.value?.trim();
    const amount = parseFloat(document.getElementById('inpExpAmt')?.value);
    if (!title)            { this.showToast('عنوان درج کریں', 'error'); return; }
    if (!amount || amount <= 0) { this.showToast('رقم درج کریں', 'error'); return; }

    await this.db.add('expenses', {
      title, amount,
      date: this._today(), createdAt: new Date().toISOString()
    });

    this.closeModal();
    this.showToast('خرچہ درج ہو گیا ✓');
    await this._renderExpenses();
  }

  async _deleteExpense(id) {
    await this.db.delete('expenses', id);
    this.showToast('خرچہ حذف ہو گیا');
    await this._renderExpenses();
  }

  /* ════════════════════════════════
     REPORT SCREEN
     ════════════════════════════════ */
  async _renderReport() {
    this._setHeader('رپورٹ');
    this._setScreen(`<div class="app-loader"><div class="loader-spinner"></div></div>`);

    const period    = this.reportPeriod || 'today';
    const dates     = this._getDateRange(period);
    const dateSet   = new Set(dates);

    const [allSales, allExpenses, customers] = await Promise.all([
      this.db.getAll('sales'),
      this.db.getAll('expenses'),
      this.db.getAll('customers'),
    ]);

    const pSales    = allSales.filter(s => dateSet.has(s.date));
    const pExpenses = allExpenses.filter(e => dateSet.has(e.date));

    const totalSales    = pSales.reduce((s,i) => s + i.amount, 0);
    const totalExpenses = pExpenses.reduce((s,i) => s + i.amount, 0);
    const netProfit     = totalSales - totalExpenses;

    const byType = { cash:0, easypaisa:0, jazzcash:0, bank:0 };
    pSales.forEach(s => { if (byType[s.paymentType] !== undefined) byType[s.paymentType] += s.amount; });

    let totalUdhar = 0;
    for (const c of customers) totalUdhar += await this._getBalance(c.id);

    const periodLabel = { today: 'آج', week: 'یہ ہفتہ', month: 'یہ مہینہ' }[period];

    const breakdownHTML = Object.entries(byType).map(([type, amount]) => {
      const pct = totalSales > 0 ? Math.round(amount / totalSales * 100) : 0;
      return `
        <div class="breakdown-item">
          <div class="breakdown-header">
            <span class="breakdown-label">${this._paymentIcon(type)} ${this._paymentLabel(type)}</span>
            <span class="breakdown-val">${this._fmt(amount)} (${pct}٪)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>
        </div>`;
    }).join('');

    this._setScreen(`
      <div class="screen">

        <!-- Period Tabs -->
        <div class="period-tabs">
          ${[['today','آج'],['week','ہفتہ'],['month','مہینہ']].map(([p, l]) => `
          <button class="period-tab ${period === p ? 'active' : ''}"
                  onclick="app._setReportPeriod('${p}')">${l}</button>`).join('')}
        </div>

        <!-- Cards -->
        <div class="report-cards-grid">
          <div class="report-card rc-sales">
            <div class="rc-emoji">💰</div>
            <div class="rc-label">کل سیلز</div>
            <div class="rc-amount">${this._fmt(totalSales)}</div>
            <div class="rc-count">${pSales.length} اندراج</div>
          </div>
          <div class="report-card rc-expense">
            <div class="rc-emoji">💸</div>
            <div class="rc-label">کل خرچہ</div>
            <div class="rc-amount">${this._fmt(totalExpenses)}</div>
            <div class="rc-count">${pExpenses.length} اندراج</div>
          </div>
          <div class="report-card ${netProfit >= 0 ? 'rc-profit' : 'rc-loss'}">
            <div class="rc-emoji">${netProfit >= 0 ? '📈' : '📉'}</div>
            <div class="rc-label">خالص ${netProfit >= 0 ? 'منافع' : 'نقصان'} — ${periodLabel}</div>
            <div class="rc-amount">${this._fmt(Math.abs(netProfit))}</div>
            <div class="rc-count">${netProfit >= 0 ? 'منافع ✓' : 'نقصان ✗'}</div>
          </div>
          <div class="report-card rc-udhar">
            <div class="rc-emoji">📋</div>
            <div class="rc-label">کل باقی ادھار</div>
            <div class="rc-amount">${this._fmt(totalUdhar)}</div>
            <div class="rc-count">${customers.length} گاہک</div>
          </div>
        </div>

        <!-- Sales Breakdown -->
        <div class="section-header-row">
          <span class="section-header-title">ادائیگی کی تفصیل</span>
        </div>
        <div class="breakdown-section">
          ${breakdownHTML}
        </div>

        <div style="height: 24px;"></div>
      </div>
    `);
  }

  _setReportPeriod(p) {
    this.reportPeriod = p;
    this._renderReport();
  }

  /* ════════════════════════════════
     MODAL
     ════════════════════════════════ */
  showModal(title, bodyHTML) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML   = bodyHTML;
    document.getElementById('modalOverlay').classList.add('active');
    document.getElementById('modalSheet').classList.add('active');
  }

  closeModal() {
    document.getElementById('modalOverlay').classList.remove('active');
    document.getElementById('modalSheet').classList.remove('active');
  }

  /* ════════════════════════════════
     CONFIRM
     ════════════════════════════════ */
  closeConfirm() {
    document.getElementById('confirmOverlay').classList.add('hidden');
  }

  /* ════════════════════════════════
     TOAST
     ════════════════════════════════ */
  showToast(msg, type = 'success') {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = `toast ${type} show`;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  /* ─── Tiny Helpers ─── */
  _esc(str) {
    return String(str)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  _initial(name) {
    const s = String(name || '?').trim();
    // Return first Urdu/Arabic char or latin char
    return s.charAt(0) || '?';
  }
}

/* ════════════════════════════════
   Bootstrap
   ════════════════════════════════ */
const app = new App();

document.addEventListener('DOMContentLoaded', () => {
  app.init();
});

/* Close modal on overlay tap (already wired in HTML, but belt-and-suspenders) */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { app.closeModal(); app.closeConfirm(); }
});
