// Pure calculations for the Debit Tracker: monthly totals, the spending
// forecast, the debt payoff simulation and the action plan. No SharePoint or
// browser code here, so it can be tested on its own (calc.test.ts).

export interface Txn {
  id?: number;
  title: string;
  date: string; // YYYY-MM-DD
  amount: number; // always positive (money going out)
  category: string;
  method: string;
}

export interface Debt {
  id?: number;
  title: string;
  lender: string;
  balance: number;
  apr: number; // yearly interest, percent
  payment: number; // monthly payment
  dueDay: number; // day of month, 0 = not set
}

export type Strategy = 'avalanche' | 'snowball';

export interface Settings {
  currency: string;
  income: number; // monthly take-home income
  budget: number; // monthly spending budget (without debt payments)
  extra: number; // extra paid towards debts each month
  strategy: Strategy;
}

export const CATEGORIES = [
  'Rent & housing', 'Food & groceries', 'Transport & fuel', 'Bills & utilities', 'Phone & internet',
  'Shopping', 'Health', 'Education', 'Family & remittance', 'Entertainment', 'Travel',
  'Debt payment', 'Savings', 'Other'
];

export const METHODS = ['Debit card', 'Bank transfer', 'Cash', 'Credit card', 'Cheque', 'Other'];

export const DEBT_PAYMENT = 'Debt payment';

export const DEFAULT_SETTINGS: Settings = { currency: 'AED', income: 0, budget: 0, extra: 0, strategy: 'avalanche' };

// ---------- dates ----------

export function pad2(n: number): string { return n < 10 ? `0${n}` : String(n); }
export function isoDate(d: Date): string { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
export function monthKey(d: Date): string { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; }
export function daysInMonth(year: number, month0: number): number { return new Date(year, month0 + 1, 0).getDate(); }
export function addMonths(d: Date, n: number): Date { return new Date(d.getFullYear(), d.getMonth() + n, 1); }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Jul 2028", for dates further away such as the debt-free month. */
export function monthLabelLong(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}

// ---------- spending ----------

export interface MonthTotal { key: string; label: string; total: number; forecast?: boolean }

function totalsByMonth(txns: Txn[], excludeDebt: boolean): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of txns) {
    if (excludeDebt && t.category === DEBT_PAYMENT) continue;
    const k = t.date.slice(0, 7);
    m.set(k, (m.get(k) || 0) + t.amount);
  }
  return m;
}

/** Totals of the last `n` months, oldest first, the current month last. */
export function lastMonths(txns: Txn[], today: Date, n: number, excludeDebt = false): MonthTotal[] {
  const m = totalsByMonth(txns, excludeDebt);
  const out: MonthTotal[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = monthKey(addMonths(today, -i));
    out.push({ key: k, label: monthLabel(k), total: m.get(k) || 0 });
  }
  return out;
}

/** Average of the last `n` complete months that have any spending (0 if none). */
export function averageCompleteMonths(txns: Txn[], today: Date, n = 3, excludeDebt = false): number {
  const months = lastMonths(txns, today, n + 1, excludeDebt).slice(0, n).filter((x) => x.total > 0);
  return months.length ? months.reduce((s, x) => s + x.total, 0) / months.length : 0;
}

export interface MonthForecast {
  spent: number;
  dayOfMonth: number;
  daysInMonth: number;
  daily: number; // expected spend per remaining day
  forecast: number; // expected total at month end
  average3: number; // average of the last 3 complete months
}

/**
 * Month-end forecast. Big bills such as rent usually come early in the month,
 * so a straight line from today's pace overshoots. Instead: from the last 3
 * complete months, how much of a month's spending is usually done by this day
 * (`share`)? What is still to come is the usual rest of the month, scaled by
 * how this month compares with usual so far; the more of the month is behind
 * us, the more that comparison counts. Without history it falls back to the
 * daily pace.
 */
export function forecastThisMonth(txns: Txn[], today: Date, excludeDebt = false): MonthForecast {
  const key = monthKey(today);
  const use = (t: Txn): boolean => !excludeDebt || t.category !== DEBT_PAYMENT;
  const spent = txns.filter((t) => t.date.startsWith(key) && use(t)).reduce((s, t) => s + t.amount, 0);
  const dim = daysInMonth(today.getFullYear(), today.getMonth());
  const day = today.getDate();
  const remainingDays = dim - day;
  const average3 = averageCompleteMonths(txns, today, 3, excludeDebt);
  let forecast: number;
  if (average3 > 0) {
    const prev = [1, 2, 3].map((i) => addMonths(today, -i));
    let before = 0;
    let all = 0;
    for (const t of txns) {
      if (!use(t)) continue;
      const m = prev.find((d) => t.date.startsWith(monthKey(d)));
      if (!m) continue;
      all += t.amount;
      // the same point in a shorter month: scale the day to that month's length
      const cut = Math.round(day / dim * daysInMonth(m.getFullYear(), m.getMonth()));
      if (Number(t.date.slice(8, 10)) <= cut) before += t.amount;
    }
    const share = all > 0 ? before / all : day / dim;
    const expectedSoFar = average3 * share;
    const ratio = expectedSoFar > 0 ? spent / expectedSoFar : 1;
    const factor = share * ratio + (1 - share);
    forecast = spent + average3 * (1 - share) * factor;
  } else {
    forecast = day ? spent / day * dim : spent;
  }
  const daily = remainingDays > 0 ? (forecast - spent) / remainingDays : 0;
  return { spent, dayOfMonth: day, daysInMonth: dim, daily, forecast, average3 };
}

/**
 * Forecast of the next `n` months from the trend of the last 6 complete
 * months (least squares line), never below zero; falls back to the average
 * when there are fewer than 3 months of history.
 */
export function forecastNextMonths(txns: Txn[], today: Date, n = 3, excludeDebt = false): MonthTotal[] {
  const hist = lastMonths(txns, today, 7, excludeDebt).slice(0, 6);
  const firstData = hist.findIndex((x) => x.total > 0);
  const pts = firstData < 0 ? [] : hist.slice(firstData);
  const out: MonthTotal[] = [];
  let a = 0;
  let b = 0;
  if (pts.length >= 3) {
    const xs = pts.map((_, i) => i);
    const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
    const my = pts.reduce((s, p) => s + p.total, 0) / pts.length;
    let num = 0;
    let den = 0;
    xs.forEach((x, i) => { num += (x - mx) * (pts[i].total - my); den += (x - mx) ** 2; });
    b = den ? num / den : 0;
    a = my - b * mx;
  } else if (pts.length) {
    a = pts.reduce((s, p) => s + p.total, 0) / pts.length;
  }
  // the current month counts as step pts.length
  for (let i = 1; i <= n; i++) {
    const k = monthKey(addMonths(today, i));
    const x = pts.length + i;
    out.push({ key: k, label: monthLabel(k), total: Math.max(0, a + b * x), forecast: true });
  }
  return out;
}

export interface CategoryRow { category: string; thisMonth: number; average3: number; change: number }

/** This month's spending per category against the 3-month average, biggest first. */
export function categoryBreakdown(txns: Txn[], today: Date): CategoryRow[] {
  const key = monthKey(today);
  const prev = [1, 2, 3].map((i) => monthKey(addMonths(today, -i)));
  const now = new Map<string, number>();
  const past = new Map<string, number>();
  const monthsWithData = new Set<string>();
  for (const t of txns) {
    const k = t.date.slice(0, 7);
    if (k === key) now.set(t.category, (now.get(t.category) || 0) + t.amount);
    else if (prev.includes(k)) { past.set(t.category, (past.get(t.category) || 0) + t.amount); monthsWithData.add(k); }
  }
  const nMonths = monthsWithData.size || 1;
  const cats = new Set([...now.keys(), ...past.keys()]);
  return [...cats].map((c) => {
    const thisMonth = now.get(c) || 0;
    const average3 = (past.get(c) || 0) / nMonths;
    return { category: c, thisMonth, average3, change: average3 ? (thisMonth - average3) / average3 : 0 };
  }).sort((x, y) => y.thisMonth - x.thisMonth || y.average3 - x.average3);
}

// ---------- debts ----------

export function monthlyInterest(d: Debt): number { return d.balance * d.apr / 1200; }

/** Months to pay off one debt on its own payment, or Infinity if the payment doesn't cover the interest. */
export function monthsToPayOff(d: Debt): number {
  if (d.balance <= 0) return 0;
  const r = d.apr / 1200;
  if (d.payment <= 0) return Infinity;
  if (r === 0) return Math.ceil(d.balance / d.payment);
  if (d.payment <= r * d.balance) return Infinity;
  return Math.ceil(-Math.log(1 - r * d.balance / d.payment) / Math.log(1 + r));
}

export function payoffOrder(debts: Debt[], strategy: Strategy): Debt[] {
  const open = debts.filter((d) => d.balance > 0);
  return strategy === 'avalanche'
    ? open.sort((a, b) => b.apr - a.apr || a.balance - b.balance)
    : open.sort((a, b) => a.balance - b.balance || b.apr - a.apr);
}

export interface PayoffResult {
  months: number; // Infinity if never paid off within 50 years
  totalInterest: number;
  totalPaid: number;
  order: string[];
  payoffMonth: Map<string, number>; // debt title -> month number it is cleared
  balances: number[]; // total balance at the end of each month (first 120 months)
}

/**
 * Month by month: interest is added, every debt gets its payment, and the
 * extra plus the payments of debts already cleared go to the first open debt
 * in strategy order. With rollover=false the payments of cleared debts are not
 * reused (what happens if you just keep paying the minimums).
 */
export function simulatePayoff(debts: Debt[], extra: number, strategy: Strategy, rollover = true): PayoffResult {
  const order = payoffOrder(debts.map((d) => ({ ...d })), strategy);
  const bal = order.map((d) => d.balance);
  const payoffMonth = new Map<string, number>();
  const balances: number[] = [];
  let totalInterest = 0;
  let totalPaid = 0;
  let month = 0;
  const MAX = 600;
  while (bal.some((b) => b > 0.005) && month < MAX) {
    month++;
    order.forEach((d, i) => {
      if (bal[i] > 0) { const int = bal[i] * d.apr / 1200; bal[i] += int; totalInterest += int; }
    });
    let pool = extra;
    order.forEach((d, i) => {
      if (bal[i] <= 0) { if (rollover) pool += d.payment; return; }
      const pay = Math.min(d.payment, bal[i]);
      bal[i] -= pay; totalPaid += pay;
      if (rollover) pool += d.payment - pay;
    });
    for (let i = 0; i < order.length && pool > 0.005; i++) {
      if (bal[i] <= 0) continue;
      const pay = Math.min(pool, bal[i]);
      bal[i] -= pay; totalPaid += pay; pool -= pay;
    }
    order.forEach((d, i) => {
      if (bal[i] <= 0.005 && !payoffMonth.has(d.title)) { bal[i] = 0; payoffMonth.set(d.title, month); }
    });
    if (month <= 120) balances.push(bal.reduce((s, b) => s + Math.max(0, b), 0));
  }
  const done = !bal.some((b) => b > 0.005);
  return { months: done ? month : Infinity, totalInterest, totalPaid, order: order.map((d) => d.title), payoffMonth, balances };
}

// ---------- action plan ----------

export type Level = 'urgent' | 'warn' | 'tip' | 'good';
export interface Action { level: Level; title: string; detail: string }

export interface PlanInput { txns: Txn[]; debts: Debt[]; settings: Settings; today: Date; fmt: (n: number) => string }

export function buildActionPlan({ txns, debts, settings, today, fmt }: PlanInput): Action[] {
  const actions: Action[] = [];
  const open = debts.filter((d) => d.balance > 0);
  const spend = forecastThisMonth(txns, today, true);
  const debtPayments = open.reduce((s, d) => s + d.payment, 0);

  // 1. Debts that never shrink
  for (const d of open) {
    if (monthsToPayOff(d) === Infinity) {
      const need = Math.ceil(monthlyInterest(d) * 1.1 + d.balance * 0.01);
      actions.push({
        level: 'urgent',
        title: `${d.title}: the payment doesn't cover the interest`,
        detail: `Interest is about ${fmt(monthlyInterest(d))} a month but you pay ${fmt(d.payment)}, so the balance never goes down. Raise the payment to at least ${fmt(need)}, or ask the lender for a lower rate or a balance transfer.`
      });
    }
  }

  // 2. Cash flow: income against spending and debt payments
  if (settings.income > 0) {
    const out = spend.forecast + debtPayments + settings.extra;
    const left = settings.income - out;
    if (left < 0) {
      actions.push({
        level: 'urgent',
        title: `You are on track to spend ${fmt(-left)} more than you earn this month`,
        detail: `Income ${fmt(settings.income)}; forecast spending ${fmt(spend.forecast)}, debt payments ${fmt(debtPayments)}${settings.extra ? ` and extra ${fmt(settings.extra)}` : ''}. Cut spending in the biggest categories below and avoid new borrowing.`
      });
    } else if (open.length && left > 0) {
      const suggest = Math.floor(left * 0.5 / 10) * 10;
      if (suggest > 0) {
        const now = simulatePayoff(open, settings.extra, settings.strategy);
        const more = simulatePayoff(open, settings.extra + suggest, settings.strategy);
        const saved = now.totalInterest - more.totalInterest;
        actions.push({
          level: 'tip',
          title: `Put ${fmt(suggest)} more a month towards your debts`,
          detail: `You should have about ${fmt(left)} left this month. Paying half of it as extra clears your debts ${isFinite(now.months) && isFinite(more.months) ? `${now.months - more.months} months sooner and saves ${fmt(saved)} in interest` : 'much sooner'}. Keep the other half as an emergency buffer.`
        });
      }
    }
    if (debtPayments > 0) {
      const ratio = debtPayments / settings.income;
      if (ratio > 0.36) {
        actions.push({
          level: ratio > 0.5 ? 'urgent' : 'warn',
          title: `Debt payments take ${Math.round(ratio * 100)}% of your income`,
          detail: 'Above 36% is considered high. Avoid new loans or card spending until this is below 36%, and focus every spare amount on the focus debt.'
        });
      }
    }
  } else {
    actions.push({ level: 'tip', title: 'Enter your monthly income in Settings', detail: 'With your income, the plan can tell you how much you can safely put towards debts each month.' });
  }

  // 3. Budget
  if (settings.budget > 0) {
    const remainingDays = spend.daysInMonth - spend.dayOfMonth;
    if (spend.forecast > settings.budget) {
      const room = settings.budget - spend.spent;
      actions.push({
        level: spend.spent > settings.budget ? 'urgent' : 'warn',
        title: `Forecast ${fmt(spend.forecast)} is ${fmt(spend.forecast - settings.budget)} over your budget of ${fmt(settings.budget)}`,
        detail: room > 0 && remainingDays > 0
          ? `To stay within budget, keep spending to ${fmt(room / remainingDays)} a day for the remaining ${remainingDays} days.`
          : `The budget is already used up. Only essentials for the rest of the month.`
      });
    } else {
      actions.push({ level: 'good', title: `On track: ${fmt(settings.budget - spend.forecast)} under budget`, detail: `You can spend about ${fmt(remainingDays ? (settings.budget - spend.spent) / remainingDays : 0)} a day for the rest of the month.` });
    }
  } else {
    actions.push({ level: 'tip', title: 'Set a monthly spending budget in Settings', detail: spend.average3 ? `Your average over the last 3 months is ${fmt(spend.average3)}. A budget 10% below that (${fmt(spend.average3 * 0.9)}) is a good start.` : 'Without a budget the tracker can only show trends.' });
  }

  // 4. Categories running above their usual level
  const cats = categoryBreakdown(txns.filter((t) => t.category !== DEBT_PAYMENT), today)
    .filter((c) => c.average3 > 0 && c.thisMonth > c.average3 * 1.2 && c.thisMonth - c.average3 > 50)
    .slice(0, 3);
  for (const c of cats) {
    actions.push({ level: 'warn', title: `${c.category} is ${Math.round(c.change * 100)}% above usual`, detail: `${fmt(c.thisMonth)} so far this month against an average of ${fmt(c.average3)}. Review these entries.` });
  }

  // 5. Debt payoff focus
  if (open.length) {
    const plan = simulatePayoff(open, settings.extra, settings.strategy);
    const focus = plan.order[0];
    const free = isFinite(plan.months) ? monthLabelLong(monthKey(addMonths(today, plan.months))) : null;
    actions.push({
      level: 'tip',
      title: `Focus debt: ${focus}`,
      detail: `Pay the agreed payment on every debt and put every extra ${settings.currency} on ${focus} (${settings.strategy === 'avalanche' ? 'highest interest rate first: saves the most interest' : 'smallest balance first: quick wins'}). ${free ? `On this plan you are debt-free in ${plan.months} months (${free}), paying ${fmt(plan.totalInterest)} in interest.` : 'On the current payments the debts are never paid off.'}`
    });
    const other: Strategy = settings.strategy === 'avalanche' ? 'snowball' : 'avalanche';
    const alt = simulatePayoff(open, settings.extra, other);
    if (settings.strategy === 'snowball' && isFinite(alt.months) && plan.totalInterest - alt.totalInterest > 100) {
      actions.push({ level: 'tip', title: `Avalanche would save ${fmt(plan.totalInterest - alt.totalInterest)}`, detail: 'Paying the highest interest rate first costs less overall. Change the strategy in Settings if you prefer savings over quick wins.' });
    }
  }

  // 6. Payments due in the next 7 days
  const day = today.getDate();
  const dim = daysInMonth(today.getFullYear(), today.getMonth());
  for (const d of open) {
    if (!d.dueDay) continue;
    const due = Math.min(d.dueDay, dim);
    const inDays = due >= day ? due - day : dim - day + d.dueDay;
    if (inDays <= 7) {
      actions.push({ level: inDays <= 2 ? 'warn' : 'tip', title: `${d.title}: ${fmt(d.payment)} due ${inDays === 0 ? 'today' : `in ${inDays} day${inDays === 1 ? '' : 's'}`}`, detail: 'Pay on time to avoid late fees and damage to your credit score.' });
    }
  }

  if (!txns.length) {
    actions.push({ level: 'tip', title: 'Add your transactions', detail: 'Add them one by one or import a CSV export from your bank on the Transactions tab. The forecast gets better with 3 months of history.' });
  }

  const rank: Record<Level, number> = { urgent: 0, warn: 1, tip: 2, good: 3 };
  return actions.sort((a, b) => rank[a.level] - rank[b.level]);
}

// ---------- CSV import ----------

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Accepts 2026-12-31, 31/12/2026, 31-12-2026, 31.12.26 and 31 Dec 2026 (day first, as UAE and UK banks write it). */
export function parseDate(s: string): string | undefined {
  const t = s.trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${pad2(+m[2])}-${pad2(+m[3])}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${pad2(+m[2])}-${pad2(+m[1])}`; }
  m = t.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-,]+(\d{2,4})/);
  if (m && MON[m[2].toLowerCase()]) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${pad2(MON[m[2].toLowerCase()])}-${pad2(+m[1])}`; }
  return undefined;
}

export function parseAmount(s: string): number {
  const t = s.replace(/[^\d.,()-]/g, '');
  if (!t) return NaN;
  const neg = /^\(.*\)$/.test(t) || t.includes('-');
  let n = t.replace(/[()-]/g, '');
  // 1.234,56 -> 1234.56 ; 1,234.56 -> 1234.56
  if (/,\d{1,2}$/.test(n) && n.includes('.')) n = n.replace(/\./g, '').replace(',', '.');
  else if (/,\d{1,2}$/.test(n)) n = n.replace(',', '.');
  else n = n.replace(/,/g, '');
  const v = parseFloat(n);
  return neg ? -v : v;
}

const GUESS: [RegExp, string][] = [
  [/rent|ejari|landlord|housing/i, 'Rent & housing'],
  [/carrefour|lulu|spinneys|grocery|supermarket|restaurant|cafe|coffee|talabat|deliveroo|careem food|noon food|kfc|mcdonald|food/i, 'Food & groceries'],
  [/adnoc|enoc|eppco|petrol|fuel|salik|rta|nol|taxi|uber|careem|parking/i, 'Transport & fuel'],
  [/dewa|sewa|addc|fewa|electric|water|gas|utility/i, 'Bills & utilities'],
  [/etisalat|\be&|du\b|mobile|internet|telecom/i, 'Phone & internet'],
  [/amazon|noon|mall|ikea|store|shop/i, 'Shopping'],
  [/pharmacy|clinic|hospital|medical|health/i, 'Health'],
  [/school|tuition|course|university|education/i, 'Education'],
  [/exchange|remit|western union|transfer to family|al ansari/i, 'Family & remittance'],
  [/netflix|cinema|vox|spotify|game|osn/i, 'Entertainment'],
  [/emirates|flydubai|air arabia|hotel|booking|airline/i, 'Travel'],
  [/loan|emi|credit card payment|card payment|instalment|installment/i, 'Debt payment']
];

export function guessCategory(text: string): string {
  for (const [re, c] of GUESS) if (re.test(text)) return c;
  return 'Other';
}

export interface ImportResult { txns: Txn[]; skipped: number; message: string }

/**
 * Reads a bank CSV export. Finds the date, description and amount columns
 * from the header; with separate debit and credit columns only debits are
 * taken; with one signed amount column only negative amounts (money out)
 * are taken, unless every amount is positive.
 */
export function importBankCsv(text: string): ImportResult {
  const rows = parseCsv(text);
  if (rows.length < 2) return { txns: [], skipped: 0, message: 'The file has no rows.' };
  const headerIdx = rows.findIndex((r) => r.some((c) => /date/i.test(c)));
  if (headerIdx < 0) return { txns: [], skipped: 0, message: 'No "Date" column found in the header.' };
  const h = rows[headerIdx].map((c) => c.trim().toLowerCase());
  const find = (re: RegExp): number => h.findIndex((c) => re.test(c));
  const iDate = find(/date/);
  const iDesc = find(/desc|detail|narration|particular|merchant|payee|remark|title/);
  const iCat = find(/^category$/);
  const iDebit = find(/debit|withdraw|money out|paid out/);
  const iAmount = find(/^amount|amount$|value/);
  if (iDebit < 0 && iAmount < 0) return { txns: [], skipped: 0, message: 'No "Amount" or "Debit" column found in the header.' };
  const body = rows.slice(headerIdx + 1);
  const signed = iDebit < 0 ? body.map((r) => parseAmount(r[iAmount] || '')) : [];
  const anyNegative = signed.some((v) => v < 0);
  const txns: Txn[] = [];
  let skipped = 0;
  body.forEach((r, k) => {
    const date = parseDate(r[iDate] || '');
    let amount: number;
    if (iDebit >= 0) amount = Math.abs(parseAmount(r[iDebit] || ''));
    else { const v = signed[k]; amount = anyNegative ? (v < 0 ? -v : NaN) : v; }
    if (!date || !isFinite(amount) || amount <= 0) { skipped++; return; }
    const title = (iDesc >= 0 ? r[iDesc] : '').trim().slice(0, 255) || 'Imported';
    const cat = iCat >= 0 && CATEGORIES.includes((r[iCat] || '').trim()) ? r[iCat].trim() : guessCategory(title);
    txns.push({ title, date, amount: Math.round(amount * 100) / 100, category: cat, method: 'Debit card' });
  });
  return { txns, skipped, message: `${txns.length} debit${txns.length === 1 ? '' : 's'} found${skipped ? `, ${skipped} row${skipped === 1 ? '' : 's'} skipped (credits, blanks or unreadable)` : ''}.` };
}
