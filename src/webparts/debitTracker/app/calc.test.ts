import {
  type Txn, type Debt, DEFAULT_SETTINGS, monthsToPayOff, simulatePayoff, forecastThisMonth, forecastNextMonths,
  lastMonths, buildActionPlan, importBankCsv, parseDate, parseAmount, categoryBreakdown
} from './calc';

const tx = (date: string, amount: number, category = 'Food & groceries'): Txn => ({ title: 'x', date, amount, category, method: 'Debit card' });
const fmt = (n: number): string => `AED ${Math.round(n)}`;

describe('debts', () => {
  const card: Debt = { title: 'Card', lender: '', balance: 10000, apr: 36, payment: 500, dueDay: 5 };
  const loan: Debt = { title: 'Loan', lender: '', balance: 20000, apr: 8, payment: 1000, dueDay: 20 };

  it('works out months to pay off with the annuity formula', () => {
    expect(monthsToPayOff({ ...card })).toBe(31);
    expect(monthsToPayOff({ ...card, apr: 0 })).toBe(20);
    expect(monthsToPayOff({ ...card, payment: 300 })).toBe(Infinity); // 300 = the interest
  });

  it('simulates one debt the same as the formula', () => {
    expect(simulatePayoff([card], 0, 'avalanche').months).toBe(31);
  });

  it('pays the highest rate first with avalanche and the smallest balance first with snowball', () => {
    expect(simulatePayoff([loan, card], 0, 'avalanche').order).toEqual(['Card', 'Loan']);
    expect(simulatePayoff([{ ...loan, balance: 5000 }, card], 0, 'snowball').order).toEqual(['Loan', 'Card']);
  });

  it('extra money and rollover clear debts sooner and cost less interest', () => {
    const min = simulatePayoff([card, loan], 0, 'avalanche', false);
    const plan = simulatePayoff([card, loan], 500, 'avalanche');
    expect(plan.months).toBeLessThan(min.months);
    expect(plan.totalInterest).toBeLessThan(min.totalInterest);
    expect(plan.payoffMonth.get('Card')).toBeLessThan(plan.payoffMonth.get('Loan') as number);
  });

  it('reports never when payments do not cover interest', () => {
    expect(simulatePayoff([{ ...card, payment: 100 }], 0, 'avalanche').months).toBe(Infinity);
  });
});

describe('spending forecast', () => {
  const today = new Date(2026, 11, 15); // 15 Dec 2026
  const txns = [
    tx('2026-09-10', 3000), tx('2026-10-10', 3000), tx('2026-11-10', 3000),
    tx('2026-12-05', 2000), tx('2026-12-06', 500, 'Debt payment')
  ];

  it('totals the last months, oldest first', () => {
    expect(lastMonths(txns, today, 4).map((m) => m.total)).toEqual([3000, 3000, 3000, 2500]);
    expect(lastMonths(txns, today, 1, true)[0].total).toBe(2000);
  });

  it('forecasts from the usual spending pattern of the month', () => {
    const f = forecastThisMonth(txns, today, true);
    expect(f.spent).toBe(2000);
    expect(f.average3).toBe(3000);
    // in past months all spending was done by the 10th (share 1), so nothing more is expected
    expect(f.forecast).toBe(2000);
  });

  it('expects the usual rest of the month, scaled by how this month compares', () => {
    const hist: Txn[] = [];
    for (const m of ['09', '10', '11']) hist.push(tx(`2026-${m}-01`, 1000), tx(`2026-${m}-25`, 1000));
    // half of a usual month is spent by the 15th; this month is running 50% above usual
    expect(forecastThisMonth([...hist, tx('2026-12-02', 1500)], today).forecast).toBe(1500 + 1000 * (0.5 * 1.5 + 0.5));
    // no history: the daily pace
    expect(forecastThisMonth([tx('2026-12-02', 1500)], today).forecast).toBe(1500 / 15 * 31);
  });

  it('follows the trend for the next months', () => {
    const rising = [tx('2026-07-01', 1000), tx('2026-08-01', 2000), tx('2026-09-01', 3000), tx('2026-10-01', 4000), tx('2026-11-01', 5000)];
    const next = forecastNextMonths(rising, today, 2);
    expect(next.map((m) => m.key)).toEqual(['2027-01', '2027-02']);
    expect(next[0].total).toBeGreaterThan(5000);
  });

  it('compares categories with their average', () => {
    const rows = categoryBreakdown([...txns, tx('2026-12-07', 900, 'Shopping'), tx('2026-11-07', 300, 'Shopping')], today);
    const shop = rows.find((r) => r.category === 'Shopping');
    expect(shop?.thisMonth).toBe(900);
    expect(shop?.average3).toBe(100);
  });
});

describe('action plan', () => {
  const today = new Date(2026, 11, 15);
  it('puts urgent items first and names the focus debt', () => {
    const actions = buildActionPlan({
      txns: [tx('2026-12-01', 6000)],
      debts: [{ title: 'Card', lender: '', balance: 10000, apr: 36, payment: 200, dueDay: 16 }, { title: 'Loan', lender: '', balance: 5000, apr: 5, payment: 500, dueDay: 0 }],
      settings: { ...DEFAULT_SETTINGS, income: 8000, budget: 5000 },
      today, fmt
    });
    expect(actions[0].level).toBe('urgent');
    expect(actions.some((a) => a.title.startsWith("Card: the payment doesn't cover"))).toBe(true);
    expect(actions.some((a) => a.title === 'Focus debt: Card')).toBe(true);
    expect(actions.some((a) => a.title.startsWith('Card:') && a.title.includes('due in 1 day'))).toBe(true);
  });
});

describe('CSV import', () => {
  it('reads dates and amounts in common bank formats', () => {
    expect(parseDate('31/12/2026')).toBe('2026-12-31');
    expect(parseDate('2026-01-05')).toBe('2026-01-05');
    expect(parseDate('05 Jan 2026')).toBe('2026-01-05');
    expect(parseAmount('1,234.50')).toBe(1234.5);
    expect(parseAmount('-45.00')).toBe(-45);
    expect(parseAmount('(12.5)')).toBe(-12.5);
  });

  it('takes only debits from a debit/credit statement', () => {
    const csv = 'Transaction Date,Description,Debit,Credit,Balance\n01/12/2026,CARREFOUR DXB,250.00,,1000\n02/12/2026,SALARY,,9000.00,10000\n03/12/2026,"ADNOC, Al Barsha",120.5,,9879.5\n';
    const r = importBankCsv(csv);
    expect(r.txns.map((t) => [t.date, t.amount, t.category])).toEqual([
      ['2026-12-01', 250, 'Food & groceries'],
      ['2026-12-03', 120.5, 'Transport & fuel']
    ]);
    expect(r.skipped).toBe(1);
  });

  it('takes only negative amounts from a signed amount column', () => {
    const r = importBankCsv('Date;Details;Amount\n2026-12-01;DEWA bill;-300,00\n2026-12-02;Refund;50,00\n');
    expect(r.txns).toHaveLength(1);
    expect(r.txns[0]).toMatchObject({ amount: 300, category: 'Bills & utilities' });
  });
});
