// The Debit Tracker screens: Monitor, Action plan, Transactions, Debts and
// Settings. Plain DOM, no framework; every change re-renders the current tab.
import {
  type Txn, type Debt, type Settings, type Action, type Strategy, DEFAULT_SETTINGS, CATEGORIES, METHODS, DEBT_PAYMENT,
  isoDate, monthKey, monthLabel, monthLabelLong, addMonths, lastMonths, forecastThisMonth, forecastNextMonths, categoryBreakdown,
  monthlyInterest, monthsToPayOff, simulatePayoff, buildActionPlan, importBankCsv
} from './calc';
import { type Store, LISTS } from './store';
import { CSS } from './styles';

type Tab = 'monitor' | 'plan' | 'txns' | 'debts' | 'settings';
const TABS: [Tab, string][] = [['monitor', 'Monitor'], ['plan', 'Action plan'], ['txns', 'Transactions'], ['debts', 'Debts'], ['settings', 'Settings']];

const esc = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const opt = (v: string, sel: string, label = v): string => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(label)}</option>`;

export interface AppOptions { title: string; height: number | 'fill' }

export class DebitApp {
  private tab: Tab = 'monitor';
  private txns: Txn[] = [];
  private debts: Debt[] = [];
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private month = '';
  private editTxn: Txn | null = null;
  private editDebt: Debt | null = null;
  private importPreview: Txn[] | null = null;
  private importMsg = '';
  private busy = '';
  private toast = '';
  private shell: HTMLElement;

  public constructor(private readonly root: HTMLElement, private readonly store: Store, private readonly opts: AppOptions) {
    root.innerHTML = `<style>${CSS}</style><div class="dtk"></div>`;
    this.shell = root.querySelector('.dtk') as HTMLElement;
    if (opts.height === 'fill') this.shell.classList.add('dtk-fill');
    else this.shell.style.minHeight = `${opts.height}px`;
    this.shell.addEventListener('click', (e) => this.onClick(e));
    this.shell.addEventListener('submit', (e) => this.onSubmit(e));
    this.shell.addEventListener('change', (e) => this.onChange(e));
  }

  public dispose(): void { this.root.innerHTML = ''; }

  // ---------- start-up ----------

  public async start(): Promise<void> {
    this.message('Loading…');
    try {
      const missing = await this.store.missingLists();
      if (missing.length) { await this.renderSetup(missing); return; }
      await this.reload();
    } catch (e) {
      this.message(`Could not load the Debit Tracker: ${(e as Error).message}`, true);
    }
  }

  private async reload(): Promise<void> {
    const [txns, debts, settings] = await Promise.all([this.store.loadTxns(), this.store.loadDebts(), this.store.loadSettings()]);
    this.txns = txns;
    this.debts = debts;
    this.settings = settings;
    if (!this.month) this.month = monthKey(new Date());
    this.render();
  }

  private message(text: string, error = false): void {
    this.shell.innerHTML = `<div class="dtk-center"><div class="dtk-card ${error ? 'dtk-err' : ''}">${esc(text)}</div></div>`;
  }

  private async renderSetup(missing: string[]): Promise<void> {
    const owner = await this.store.canManageLists();
    this.shell.innerHTML = `<div class="dtk-center"><div class="dtk-card dtk-setup">
      <h2>Set up the Debit Tracker on this site</h2>
      <p>The tracker keeps its data in SharePoint lists on this site. These lists are missing:</p>
      <ul>${missing.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
      ${owner ? `
        <label class="dtk-check"><input type="checkbox" data-id="private" checked> Make the lists private (only site owners can open them; recommended for personal finances)</label>
        <button class="dtk-btn dtk-primary" data-action="setup">Set up lists</button>
        <p class="dtk-muted" data-id="setup-progress"></p>`
      : '<p><b>Ask a site owner to open this page and click "Set up lists".</b></p>'}
    </div></div>`;
  }

  // ---------- rendering ----------

  private fmt = (n: number, dec = 0): string => {
    const v = (Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return `${this.settings.currency} ${v}`;
  };

  private render(): void {
    const scroll = this.shell.querySelector('.dtk-body')?.scrollTop || 0;
    const body = this.tab === 'monitor' ? this.monitor()
      : this.tab === 'plan' ? this.plan()
        : this.tab === 'txns' ? this.transactions()
          : this.tab === 'debts' ? this.debtsTab() : this.settingsTab();
    this.shell.innerHTML = `
      <header class="dtk-head">
        <div class="dtk-brand"><span class="dtk-logo">DT</span>${esc(this.opts.title || 'Debit Tracker')}</div>
        <nav class="dtk-tabs">${TABS.map(([k, l]) => `<button class="dtk-tab${k === this.tab ? ' on' : ''}" data-action="tab" data-tab="${k}">${l}</button>`).join('')}</nav>
      </header>
      ${this.toast ? `<div class="dtk-toast">${esc(this.toast)}</div>` : ''}
      ${this.busy ? `<div class="dtk-busy">${esc(this.busy)}</div>` : ''}
      <main class="dtk-body">${body}</main>`;
    const b = this.shell.querySelector('.dtk-body');
    if (b) b.scrollTop = scroll;
  }

  private kpi(label: string, value: string, note = '', tone = ''): string {
    return `<div class="dtk-kpi ${tone}"><div class="dtk-kpi-l">${esc(label)}</div><div class="dtk-kpi-v">${esc(value)}</div>${note ? `<div class="dtk-kpi-n">${esc(note)}</div>` : ''}</div>`;
  }

  private monitor(): string {
    const today = new Date();
    const f = forecastThisMonth(this.txns, today, true);
    const s = this.settings;
    const open = this.debts.filter((d) => d.balance > 0);
    const totalDebt = open.reduce((x, d) => x + d.balance, 0);
    const interest = open.reduce((x, d) => x + monthlyInterest(d), 0);
    const payoff = open.length ? simulatePayoff(open, s.extra, s.strategy) : null;
    const debtFree = !payoff ? 'No debts' : isFinite(payoff.months) ? monthLabelLong(monthKey(addMonths(today, payoff.months))) : 'Never';
    const budgetTone = !s.budget ? '' : f.forecast > s.budget ? 'bad' : f.forecast > s.budget * 0.9 ? 'warn' : 'good';

    const kpis = `<div class="dtk-kpis">
      ${this.kpi('Spent this month', this.fmt(f.spent), `day ${f.dayOfMonth} of ${f.daysInMonth}, without debt payments`)}
      ${this.kpi('Forecast for month end', this.fmt(f.forecast), s.budget ? `budget ${this.fmt(s.budget)}` : 'set a budget in Settings', budgetTone)}
      ${this.kpi('3-month average', this.fmt(f.average3), 'complete months')}
      ${this.kpi('Total debt', this.fmt(totalDebt), `${open.length} open debt${open.length === 1 ? '' : 's'}`, totalDebt ? 'warn' : 'good')}
      ${this.kpi('Interest per month', this.fmt(interest), 'what the debts cost you', interest > 0 ? 'bad' : '')}
      ${this.kpi('Debt-free', debtFree, payoff && isFinite(payoff.months) ? `in ${payoff.months} months, ${s.strategy}` : '', debtFree === 'Never' ? 'bad' : '')}
    </div>`;

    // 6 months of history + 3 months forecast
    const hist = lastMonths(this.txns, today, 6, true);
    const next = forecastNextMonths(this.txns, today, 3, true);
    const bars = [...hist, ...next];
    const max = Math.max(1, s.budget, f.forecast, ...bars.map((b) => b.total));
    const col = (label: string, parts: [number, string][], title: string): string => `
      <div class="dtk-col" title="${esc(title)}">
        <div class="dtk-col-stack">${parts.map(([v, c]) => `<div class="${c}" style="height:${(v / max) * 100}%"></div>`).join('')}</div>
        <div class="dtk-col-l">${esc(label)}</div>
      </div>`;
    const cols = bars.map((b, i) => {
      if (i === hist.length - 1) {
        return col(b.label, [[Math.max(0, f.forecast - f.spent), 'dtk-bar-fc'], [f.spent, 'dtk-bar']], `${b.label}: spent ${this.fmt(f.spent)}, forecast ${this.fmt(f.forecast)}`);
      }
      return col(b.label, [[b.total, b.forecast ? 'dtk-bar-fc' : 'dtk-bar']], `${b.label}: ${b.forecast ? 'forecast ' : ''}${this.fmt(b.total)}`);
    }).join('');
    const chart = `<section class="dtk-card">
      <h3>Spending: last 6 months and forecast</h3>
      <div class="dtk-chart">
        ${s.budget ? `<div class="dtk-budget" style="bottom:${(s.budget / max) * 100}%"><span>budget ${esc(this.fmt(s.budget))}</span></div>` : ''}
        ${cols}
      </div>
      <div class="dtk-legend"><span><i class="dtk-bar"></i>Spent</span><span><i class="dtk-bar-fc"></i>Forecast</span></div>
    </section>`;

    const cats = categoryBreakdown(this.txns.filter((t) => t.category !== DEBT_PAYMENT), today).slice(0, 8);
    const cmax = Math.max(1, ...cats.map((c) => Math.max(c.thisMonth, c.average3)));
    const catHtml = `<section class="dtk-card">
      <h3>This month by category</h3>
      ${cats.length ? cats.map((c) => `
        <div class="dtk-cat">
          <div class="dtk-cat-l">${esc(c.category)}</div>
          <div class="dtk-cat-track">
            <div class="dtk-cat-bar${c.average3 && c.thisMonth > c.average3 * 1.2 ? ' over' : ''}" style="width:${(c.thisMonth / cmax) * 100}%"></div>
            ${c.average3 ? `<div class="dtk-cat-avg" style="left:${(c.average3 / cmax) * 100}%" title="3-month average ${esc(this.fmt(c.average3))}"></div>` : ''}
          </div>
          <div class="dtk-cat-v">${esc(this.fmt(c.thisMonth))}</div>
        </div>`).join('') + '<div class="dtk-muted dtk-small">The thin line is the 3-month average.</div>' : '<p class="dtk-muted">No spending recorded yet.</p>'}
    </section>`;

    const actions = this.actions().slice(0, 4);
    const top = `<section class="dtk-card">
      <h3>Top actions</h3>
      ${this.actionList(actions)}
      <button class="dtk-btn" data-action="tab" data-tab="plan">See the full action plan</button>
    </section>`;

    return `${kpis}<div class="dtk-grid">${chart}${top}</div>${catHtml}`;
  }

  private actions(): Action[] {
    return buildActionPlan({ txns: this.txns, debts: this.debts, settings: this.settings, today: new Date(), fmt: (n) => this.fmt(n) });
  }

  private actionList(actions: Action[]): string {
    const icon = { urgent: '!', warn: '▲', tip: '→', good: '✓' };
    return `<ol class="dtk-actions">${actions.map((a) => `
      <li class="dtk-act ${a.level}"><span class="dtk-act-i">${icon[a.level]}</span>
        <div><b>${esc(a.title)}</b><div>${esc(a.detail)}</div></div></li>`).join('')}</ol>`;
  }

  private plan(): string {
    const today = new Date();
    const s = this.settings;
    const open = this.debts.filter((d) => d.balance > 0);
    let payoff = '';
    if (open.length) {
      const yours = simulatePayoff(open, s.extra, s.strategy);
      const minimum = simulatePayoff(open, 0, s.strategy, false);
      const when = (m: number): string => (isFinite(m) ? `${m} months (${monthLabelLong(monthKey(addMonths(today, m)))})` : 'never');
      const rows = yours.order.map((t, i) => {
        const d = open.find((x) => x.title === t) as Debt;
        const m = yours.payoffMonth.get(t);
        return `<tr><td>${i + 1}</td><td>${esc(t)}</td><td class="r">${esc(this.fmt(d.balance))}</td><td class="r">${d.apr}%</td>
          <td class="r">${esc(this.fmt(d.payment))}</td><td>${m ? esc(when(m)) : 'never'}</td></tr>`;
      }).join('');
      const bal = yours.balances;
      const step = Math.max(1, Math.ceil(bal.length / 40));
      const pts = bal.filter((_, i) => i % step === 0);
      const bmax = Math.max(1, open.reduce((x, d) => x + d.balance, 0));
      payoff = `<section class="dtk-card">
        <h3>Debt payoff plan (${s.strategy === 'avalanche' ? 'avalanche: highest interest first' : 'snowball: smallest balance first'})</h3>
        <div class="dtk-kpis dtk-kpis-3">
          ${this.kpi('Your plan', when(yours.months), `interest ${this.fmt(yours.totalInterest)}${s.extra ? `, with ${this.fmt(s.extra)} extra a month` : ''}`, isFinite(yours.months) ? 'good' : 'bad')}
          ${this.kpi('Minimum payments only', when(minimum.months), `interest ${this.fmt(minimum.totalInterest)}`)}
          ${this.kpi('You save', isFinite(minimum.months) && isFinite(yours.months) ? this.fmt(minimum.totalInterest - yours.totalInterest) : '—', isFinite(minimum.months) && isFinite(yours.months) ? `${minimum.months - yours.months} months sooner` : '')}
        </div>
        <table class="dtk-table"><thead><tr><th>#</th><th>Debt</th><th class="r">Balance</th><th class="r">Rate</th><th class="r">Payment</th><th>Paid off in</th></tr></thead><tbody>${rows}</tbody></table>
        ${pts.length > 1 ? `<h4>Total balance over time</h4><div class="dtk-spark">${pts.map((v, i) => `<div style="height:${(v / bmax) * 100}%" title="Month ${i * step + 1}: ${esc(this.fmt(v))}"></div>`).join('')}</div>` : ''}
        <p class="dtk-muted dtk-small">Each month: interest is added, every debt gets its payment, and the extra plus the payments of cleared debts go to the next debt in the list.</p>
      </section>`;
    }
    return `<section class="dtk-card"><h3>Action plan for ${esc(monthLabelLong(monthKey(today)))}</h3>${this.actionList(this.actions())}</section>${payoff}`;
  }

  private transactions(): string {
    const months = [...new Set([monthKey(new Date()), ...this.txns.map((t) => t.date.slice(0, 7))])].sort().reverse();
    const list = this.month === 'all' ? this.txns : this.txns.filter((t) => t.date.startsWith(this.month));
    const total = list.reduce((x, t) => x + t.amount, 0);
    const e = this.editTxn;
    const form = `<form class="dtk-card dtk-form" data-form="txn">
      <h3>${e?.id ? 'Edit transaction' : 'Add a debit'}</h3>
      <label>Date<input type="date" name="date" required value="${esc(e?.date || isoDate(new Date()))}"></label>
      <label class="w2">Description<input name="title" required maxlength="255" value="${esc(e?.title || '')}" placeholder="e.g. Carrefour groceries"></label>
      <label>Amount<input type="number" inputmode="decimal" name="amount" required min="0.01" step="0.01" value="${e ? e.amount : ''}"></label>
      <label>Category<select name="category">${CATEGORIES.map((c) => opt(c, e?.category || 'Food & groceries')).join('')}</select></label>
      <label>Paid by<select name="method">${METHODS.map((m) => opt(m, e?.method || 'Debit card')).join('')}</select></label>
      <div class="dtk-form-btns"><button class="dtk-btn dtk-primary" type="submit">${e?.id ? 'Save' : 'Add'}</button>${e ? '<button class="dtk-btn" type="button" data-action="cancel-txn">Cancel</button>' : ''}</div>
    </form>`;
    const imp = `<section class="dtk-card">
      <h3>Import a bank statement (CSV)</h3>
      <p class="dtk-muted dtk-small">Export your account history as CSV from online banking. The file needs a header row with a date, a description and an amount (or debit) column. Only money going out is imported; categories are guessed from the description and can be changed afterwards.</p>
      <input type="file" accept=".csv,text/csv" data-id="csv">
      ${this.importMsg ? `<p>${esc(this.importMsg)}</p>` : ''}
      ${this.importPreview?.length ? `
        <table class="dtk-table dtk-small"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="r">Amount</th></tr></thead><tbody>
        ${this.importPreview.slice(0, 8).map((t) => `<tr><td>${t.date}</td><td>${esc(t.title)}</td><td>${esc(t.category)}</td><td class="r">${esc(this.fmt(t.amount, 2))}</td></tr>`).join('')}
        </tbody></table>${this.importPreview.length > 8 ? `<p class="dtk-muted dtk-small">…and ${this.importPreview.length - 8} more</p>` : ''}
        <button class="dtk-btn dtk-primary" data-action="import">Import ${this.importPreview.length} transactions</button>
        <button class="dtk-btn" data-action="cancel-import">Cancel</button>` : ''}
    </section>`;
    const table = `<section class="dtk-card">
      <div class="dtk-row"><h3>Transactions</h3>
        <select data-id="month">${opt('all', this.month, 'All months')}${months.map((m) => opt(m, this.month, monthLabel(m))).join('')}</select>
        <span class="dtk-muted">${list.length} items, total ${esc(this.fmt(total, 2))}</span></div>
      ${list.length ? `<table class="dtk-table"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Paid by</th><th class="r">Amount</th><th></th></tr></thead><tbody>
        ${list.slice(0, 500).map((t) => `<tr><td>${t.date}</td><td>${esc(t.title)}</td><td>${esc(t.category)}</td><td>${esc(t.method)}</td><td class="r">${esc(this.fmt(t.amount, 2))}</td>
          <td class="r nowrap"><button class="dtk-link" data-action="edit-txn" data-id="${t.id}">Edit</button> <button class="dtk-link danger" data-action="del-txn" data-id="${t.id}">Delete</button></td></tr>`).join('')}
      </tbody></table>` : '<p class="dtk-muted">No transactions for this month.</p>'}
    </section>`;
    return `<div class="dtk-grid">${form}${imp}</div>${table}`;
  }

  private debtsTab(): string {
    const e = this.editDebt;
    const form = `<form class="dtk-card dtk-form" data-form="debt">
      <h3>${e?.id ? 'Edit debt' : 'Add a debt'}</h3>
      <label class="w2">Name<input name="title" required maxlength="255" value="${esc(e?.title || '')}" placeholder="e.g. Credit card, Personal loan, Car loan"></label>
      <label>Lender<input name="lender" maxlength="255" value="${esc(e?.lender || '')}" placeholder="Bank"></label>
      <label>Balance owed<input type="number" inputmode="decimal" name="balance" required min="0" step="0.01" value="${e ? e.balance : ''}"></label>
      <label>Interest rate (% a year)<input type="number" inputmode="decimal" name="apr" required min="0" max="200" step="0.01" value="${e ? e.apr : ''}"></label>
      <label>Monthly payment<input type="number" inputmode="decimal" name="payment" required min="0" step="0.01" value="${e ? e.payment : ''}"></label>
      <label>Due day of month<input type="number" inputmode="numeric" name="dueDay" min="0" max="31" value="${e?.dueDay || ''}" placeholder="1–31"></label>
      <div class="dtk-form-btns"><button class="dtk-btn dtk-primary" type="submit">${e?.id ? 'Save' : 'Add'}</button>${e ? '<button class="dtk-btn" type="button" data-action="cancel-debt">Cancel</button>' : ''}</div>
      <p class="dtk-muted dtk-small w-all">Update the balance from your statement every month so the forecast stays right. A debt with balance 0 counts as paid off.</p>
    </form>`;
    const rows = this.debts.map((d) => {
      const m = monthsToPayOff(d);
      return `<tr class="${d.balance <= 0 ? 'dtk-done' : ''}"><td>${esc(d.title)}<div class="dtk-muted dtk-small">${esc(d.lender)}</div></td>
        <td class="r">${esc(this.fmt(d.balance, 2))}</td><td class="r">${d.apr}%</td><td class="r">${esc(this.fmt(d.payment, 2))}</td>
        <td class="r">${esc(this.fmt(monthlyInterest(d), 2))}</td><td>${d.dueDay || '—'}</td>
        <td class="${m === Infinity ? 'bad' : ''}">${d.balance <= 0 ? 'Paid off ✓' : m === Infinity ? 'Never: payment below interest' : `${m} months`}</td>
        <td class="r nowrap"><button class="dtk-link" data-action="edit-debt" data-id="${d.id}">Edit</button> <button class="dtk-link danger" data-action="del-debt" data-id="${d.id}">Delete</button></td></tr>`;
    }).join('');
    const tot = this.debts.reduce((x, d) => x + Math.max(0, d.balance), 0);
    return `${form}<section class="dtk-card"><h3>Your debts: ${esc(this.fmt(tot, 2))}</h3>
      ${this.debts.length ? `<table class="dtk-table"><thead><tr><th>Debt</th><th class="r">Balance</th><th class="r">Rate</th><th class="r">Payment</th><th class="r">Interest / month</th><th>Due day</th><th>On its own payment</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="dtk-muted">No debts yet.</p>'}
    </section>`;
  }

  private settingsTab(): string {
    const s = this.settings;
    return `<form class="dtk-card dtk-form" data-form="settings">
      <h3>Settings</h3>
      <label>Currency<input name="currency" maxlength="5" required value="${esc(s.currency)}"></label>
      <label>Monthly income (take-home)<input type="number" inputmode="decimal" name="income" min="0" step="0.01" value="${s.income || ''}"></label>
      <label>Monthly spending budget<input type="number" inputmode="decimal" name="budget" min="0" step="0.01" value="${s.budget || ''}"><span class="dtk-muted dtk-small">without debt payments</span></label>
      <label>Extra towards debts each month<input type="number" inputmode="decimal" name="extra" min="0" step="0.01" value="${s.extra || ''}"></label>
      <label class="w2">Payoff strategy<select name="strategy">
        ${opt('avalanche', s.strategy, 'Avalanche: highest interest first (saves the most)')}
        ${opt('snowball', s.strategy, 'Snowball: smallest balance first (quick wins)')}
      </select></label>
      <div class="dtk-form-btns"><button class="dtk-btn dtk-primary" type="submit">Save settings</button></div>
      <p class="dtk-muted dtk-small w-all">Data is kept in the SharePoint lists ${Object.values(LISTS).map(esc).join(', ')} on this site.</p>
    </form>`;
  }

  // ---------- events ----------

  private async run(label: string, fn: () => Promise<void>, done = ''): Promise<void> {
    this.busy = label;
    this.toast = '';
    this.render();
    try {
      await fn();
      this.toast = done;
    } catch (e) {
      this.toast = `Error: ${(e as Error).message}`;
    }
    this.busy = '';
    try { await this.reload(); } catch (e) { this.toast = `Error: ${(e as Error).message}`; this.render(); }
  }

  private onClick(ev: Event): void {
    const el = (ev.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
    if (!el) return;
    const id = Number(el.dataset.id);
    switch (el.dataset.action) {
      case 'tab': this.tab = el.dataset.tab as Tab; this.toast = ''; this.render(); break;
      case 'setup': this.doSetup().catch(() => undefined); break;
      case 'edit-txn': this.editTxn = this.txns.find((t) => t.id === id) || null; this.render(); break;
      case 'cancel-txn': this.editTxn = null; this.render(); break;
      case 'del-txn': {
        const t = this.txns.find((x) => x.id === id);
        if (t && window.confirm(`Delete "${t.title}" (${this.fmt(t.amount, 2)})?`)) this.run('Deleting…', () => this.store.deleteTxn(id), 'Deleted').catch(() => undefined);
        break;
      }
      case 'edit-debt': this.editDebt = this.debts.find((d) => d.id === id) || null; this.render(); break;
      case 'cancel-debt': this.editDebt = null; this.render(); break;
      case 'del-debt': {
        const d = this.debts.find((x) => x.id === id);
        if (d && window.confirm(`Delete the debt "${d.title}"?`)) this.run('Deleting…', () => this.store.deleteDebt(id), 'Deleted').catch(() => undefined);
        break;
      }
      case 'import': {
        const list = this.importPreview || [];
        this.run(`Importing 0 of ${list.length}…`, () => this.store.addTxns(list, (n) => {
          const b = this.shell.querySelector('.dtk-busy');
          if (b) b.textContent = `Importing ${n} of ${list.length}…`;
        }), `${list.length} transactions imported`).catch(() => undefined);
        this.importPreview = null;
        this.importMsg = '';
        break;
      }
      case 'cancel-import': this.importPreview = null; this.importMsg = ''; this.render(); break;
    }
  }

  private async doSetup(): Promise<void> {
    const priv = (this.shell.querySelector('[data-id="private"]') as HTMLInputElement | null)?.checked ?? true;
    const p = this.shell.querySelector('[data-id="setup-progress"]') as HTMLElement;
    const btn = this.shell.querySelector('[data-action="setup"]') as HTMLButtonElement;
    btn.disabled = true;
    try {
      await this.store.setup(priv, (m) => { p.textContent = m; });
      await this.reload();
    } catch (e) {
      p.textContent = `Setup failed: ${(e as Error).message}`;
      btn.disabled = false;
    }
  }

  private onChange(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    if (el.dataset.id === 'month') { this.month = el.value; this.render(); return; }
    if (el.dataset.id === 'csv' && el.files?.[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        const r = importBankCsv(String(reader.result || ''));
        // leave out rows that are already in the list (same date, amount and description)
        const have = new Set(this.txns.map((t) => `${t.date}|${t.amount}|${t.title}`));
        const fresh = r.txns.filter((t) => !have.has(`${t.date}|${t.amount}|${t.title}`));
        const dup = r.txns.length - fresh.length;
        this.importPreview = fresh;
        this.importMsg = r.message + (dup ? ` ${dup} already in your list and left out.` : '');
        this.render();
      };
      reader.readAsText(el.files[0]);
    }
  }

  private onSubmit(ev: Event): void {
    const form = ev.target as HTMLFormElement;
    ev.preventDefault();
    const f = new FormData(form);
    const g = (k: string): string => String(f.get(k) ?? '').trim();
    const n = (k: string): number => Number(g(k)) || 0;
    switch (form.dataset.form) {
      case 'txn': {
        const t: Txn = { id: this.editTxn?.id, date: g('date'), title: g('title'), amount: n('amount'), category: g('category'), method: g('method') };
        this.editTxn = null;
        this.run('Saving…', () => this.store.saveTxn(t), 'Saved').catch(() => undefined);
        break;
      }
      case 'debt': {
        const d: Debt = { id: this.editDebt?.id, title: g('title'), lender: g('lender'), balance: n('balance'), apr: n('apr'), payment: n('payment'), dueDay: Math.min(31, Math.max(0, Math.round(n('dueDay')))) };
        this.editDebt = null;
        this.run('Saving…', () => this.store.saveDebt(d), 'Saved').catch(() => undefined);
        break;
      }
      case 'settings': {
        const s: Settings = { currency: g('currency').toUpperCase() || 'AED', income: n('income'), budget: n('budget'), extra: n('extra'), strategy: g('strategy') as Strategy };
        this.run('Saving…', () => this.store.saveSettings(s), 'Settings saved').catch(() => undefined);
        break;
      }
    }
  }
}
