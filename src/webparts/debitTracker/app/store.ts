// SharePoint lists used as the Debit Tracker's database, read and written
// with SPFx's SPHttpClient (the person's own SharePoint sign-in).
//
//   Debit Transactions  Title, TxnDate (YYYY-MM-DD text), Amount, Category, Method
//   Debit Debts         Title, Lender, Balance, APR, MonthlyPayment, DueDay
//   Debit Settings      Title (setting name), SettingValue
import { SPHttpClient, type SPHttpClientResponse } from '@microsoft/sp-http';
import { type Txn, type Debt, type Settings, DEFAULT_SETTINGS, type Strategy } from './calc';

export const LISTS = {
  txns: 'Debit Transactions',
  debts: 'Debit Debts',
  settings: 'Debit Settings'
};

type FieldType = 'Text' | 'Number';
const FIELDS: Record<string, [string, FieldType][]> = {
  [LISTS.txns]: [['TxnDate', 'Text'], ['Amount', 'Number'], ['Category', 'Text'], ['Method', 'Text']],
  [LISTS.debts]: [['Lender', 'Text'], ['Balance', 'Number'], ['APR', 'Number'], ['MonthlyPayment', 'Number'], ['DueDay', 'Number']],
  [LISTS.settings]: [['SettingValue', 'Text']]
};

interface Row { [k: string]: unknown }
interface ListResponse { value: Row[]; 'odata.nextLink'?: string }

const JSON_HEADERS = { Accept: 'application/json;odata=nometadata', 'Content-Type': 'application/json;odata=nometadata', 'odata-version': '' };

const enc = (title: string): string => encodeURIComponent(title.replace(/'/g, "''"));
const num = (v: unknown): number => (typeof v === 'number' ? v : parseFloat(String(v ?? '')) || 0);
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

export class Store {
  private readonly base: string;
  public constructor(private readonly http: SPHttpClient, siteUrl: string) {
    this.base = siteUrl.replace(/\/$/, '');
  }

  private async call(path: string, method: 'GET' | 'POST' | 'MERGE' | 'DELETE', body?: unknown): Promise<SPHttpClientResponse> {
    const url = /^https?:/i.test(path) ? path : `${this.base}${path}`;
    const headers: Record<string, string> = { ...JSON_HEADERS };
    if (method === 'MERGE' || method === 'DELETE') { headers['X-HTTP-Method'] = method; headers['IF-MATCH'] = '*'; }
    const opts = { headers, body: body === undefined ? undefined : JSON.stringify(body) };
    const r = method === 'GET'
      ? await this.http.get(url, SPHttpClient.configurations.v1, { headers })
      : await this.http.post(url, SPHttpClient.configurations.v1, opts);
    if (!r.ok) {
      let msg = `SharePoint request failed (${r.status})`;
      try {
        const j = await r.json() as { 'odata.error'?: { message?: { value?: string } }; error?: { message?: string | { value?: string } } };
        const m = j['odata.error']?.message?.value || (typeof j.error?.message === 'string' ? j.error.message : j.error?.message?.value);
        if (m) msg = m;
      } catch { /* not JSON */ }
      const e = new Error(r.status === 401 || r.status === 403 ? `Access denied by SharePoint. ${msg}` : msg) as Error & { status: number };
      e.status = r.status;
      throw e;
    }
    return r;
  }

  private async json<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<T> {
    const r = await this.call(path, method, body);
    const t = await r.text();
    return (t ? JSON.parse(t) : null) as T;
  }

  private async getAll(path: string): Promise<Row[]> {
    const out: Row[] = [];
    let next: string | undefined = path;
    while (next) {
      const j: ListResponse = await this.json<ListResponse>(next);
      out.push(...j.value);
      next = j['odata.nextLink'];
    }
    return out;
  }

  private items(list: string): string { return `/_api/web/lists/getbytitle('${enc(list)}')/items`; }

  // ---------- setup ----------

  /** Names of the Debit lists that don't exist yet on the site. */
  public async missingLists(): Promise<string[]> {
    const j = await this.json<ListResponse>(`/_api/web/lists?$select=Title&$filter=${encodeURIComponent("startswith(Title,'Debit ')")}`);
    const have = new Set(j.value.map((l) => str(l.Title)));
    return Object.values(LISTS).filter((t: string) => !have.has(t));
  }

  /** Is the signed-in person allowed to create lists here (site owner)? */
  public async canManageLists(): Promise<boolean> {
    try {
      const j = await this.json<{ High: string; Low: string }>('/_api/web/effectiveBasePermissions');
      // ManageLists = bit 12 (value 0x800) of the low word
      return (Number(j.Low) & 0x800) !== 0;
    } catch { return false; }
  }

  /** Creates the lists and their columns (safe to run again) and, if asked, makes them private to site owners. */
  public async setup(makePrivate: boolean, progress: (msg: string) => void): Promise<void> {
    for (const [title, fields] of Object.entries(FIELDS)) {
      progress(`Creating ${title}…`);
      try {
        await this.json(`/_api/web/lists/getbytitle('${enc(title)}')?$select=Id`);
      } catch (e) {
        if ((e as { status?: number }).status !== 404) throw e;
        await this.json('/_api/web/lists', 'POST', { Title: title, BaseTemplate: 100, Description: 'Debit Tracker data. Use the Debit Tracker page to change it.', ContentTypesEnabled: false });
      }
      const fpath = `/_api/web/lists/getbytitle('${enc(title)}')/fields`;
      const have = new Set((await this.json<ListResponse>(`${fpath}?$select=InternalName&$top=500`)).value.map((f) => str(f.InternalName)));
      for (const [name, type] of fields) {
        if (have.has(name)) continue;
        // Options 8 = use our internal name, 16 = add the column to the default view
        const xml = type === 'Number'
          ? `<Field Type="Number" DisplayName="${name}" Name="${name}" StaticName="${name}" Decimals="2" />`
          : `<Field Type="Text" DisplayName="${name}" Name="${name}" StaticName="${name}" MaxLength="255" />`;
        await this.json(`${fpath}/CreateFieldAsXml`, 'POST', { parameters: { SchemaXml: xml, Options: 8 | 16 } });
      }
      if (makePrivate) {
        progress(`Making ${title} private…`);
        await this.makePrivate(`/_api/web/lists/getbytitle('${enc(title)}')`);
      }
    }
    progress('Done');
  }

  /** Removes the site's Members and Visitors groups from the list: only site owners (and you) can open it. */
  private async makePrivate(path: string): Promise<void> {
    const info = await this.json<{ HasUniqueRoleAssignments: boolean }>(`${path}?$select=HasUniqueRoleAssignments`);
    if (!info.HasUniqueRoleAssignments) await this.call(`${path}/breakroleinheritance(copyRoleAssignments=true,clearSubscopes=true)`, 'POST');
    const current = new Set((await this.json<ListResponse>(`${path}/roleassignments?$select=PrincipalId`)).value.map((r) => num(r.PrincipalId)));
    for (const g of ['AssociatedMemberGroup', 'AssociatedVisitorGroup']) {
      try {
        const id = (await this.json<{ Id: number }>(`/_api/web/${g}?$select=Id`)).Id;
        if (current.has(id)) await this.call(`${path}/roleassignments/getbyprincipalid(${id})`, 'DELETE');
      } catch { /* the site has no such group */ }
    }
  }

  // ---------- data ----------

  public async loadTxns(): Promise<Txn[]> {
    const rows = await this.getAll(`${this.items(LISTS.txns)}?$select=Id,Title,TxnDate,Amount,Category,Method&$top=2000`);
    return rows.map((r) => ({
      id: num(r.Id), title: str(r.Title), date: str(r.TxnDate), amount: num(r.Amount),
      category: str(r.Category) || 'Other', method: str(r.Method)
    })).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.id || 0) - (a.id || 0));
  }

  public async loadDebts(): Promise<Debt[]> {
    const rows = await this.getAll(`${this.items(LISTS.debts)}?$select=Id,Title,Lender,Balance,APR,MonthlyPayment,DueDay&$top=500`);
    return rows.map((r) => ({
      id: num(r.Id), title: str(r.Title), lender: str(r.Lender), balance: num(r.Balance), apr: num(r.APR),
      payment: num(r.MonthlyPayment), dueDay: num(r.DueDay)
    }));
  }

  private settingIds = new Map<string, number>();

  public async loadSettings(): Promise<Settings> {
    const rows = await this.getAll(`${this.items(LISTS.settings)}?$select=Id,Title,SettingValue&$top=100`);
    const s: Settings = { ...DEFAULT_SETTINGS };
    this.settingIds.clear();
    for (const r of rows) {
      const k = str(r.Title);
      const v = str(r.SettingValue);
      this.settingIds.set(k, num(r.Id));
      if (k === 'Currency' && v) s.currency = v;
      if (k === 'MonthlyIncome') s.income = num(v);
      if (k === 'MonthlyBudget') s.budget = num(v);
      if (k === 'ExtraPayment') s.extra = num(v);
      if (k === 'Strategy' && (v === 'avalanche' || v === 'snowball')) s.strategy = v as Strategy;
    }
    return s;
  }

  public async saveSettings(s: Settings): Promise<void> {
    const pairs: [string, string][] = [
      ['Currency', s.currency], ['MonthlyIncome', String(s.income)], ['MonthlyBudget', String(s.budget)],
      ['ExtraPayment', String(s.extra)], ['Strategy', s.strategy]
    ];
    for (const [k, v] of pairs) {
      const id = this.settingIds.get(k);
      if (id) await this.call(`${this.items(LISTS.settings)}(${id})`, 'MERGE', { SettingValue: v });
      else {
        const j = await this.json<Row>(this.items(LISTS.settings), 'POST', { Title: k, SettingValue: v });
        this.settingIds.set(k, num(j.Id));
      }
    }
  }

  private txnBody(t: Txn): Row {
    return { Title: t.title, TxnDate: t.date, Amount: t.amount, Category: t.category, Method: t.method };
  }

  public async saveTxn(t: Txn): Promise<void> {
    if (t.id) await this.call(`${this.items(LISTS.txns)}(${t.id})`, 'MERGE', this.txnBody(t));
    else await this.json(this.items(LISTS.txns), 'POST', this.txnBody(t));
  }

  /** Adds many transactions, 4 at a time. */
  public async addTxns(txns: Txn[], progress: (done: number) => void): Promise<void> {
    let next = 0;
    let done = 0;
    const worker = async (): Promise<void> => {
      while (next < txns.length) {
        const t = txns[next++];
        await this.json(this.items(LISTS.txns), 'POST', this.txnBody(t));
        progress(++done);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  public async deleteTxn(id: number): Promise<void> { await this.call(`${this.items(LISTS.txns)}(${id})`, 'DELETE'); }

  public async saveDebt(d: Debt): Promise<void> {
    const body = { Title: d.title, Lender: d.lender, Balance: d.balance, APR: d.apr, MonthlyPayment: d.payment, DueDay: d.dueDay };
    if (d.id) await this.call(`${this.items(LISTS.debts)}(${d.id})`, 'MERGE', body);
    else await this.json(this.items(LISTS.debts), 'POST', body);
  }

  public async deleteDebt(id: number): Promise<void> { await this.call(`${this.items(LISTS.debts)}(${id})`, 'DELETE'); }
}
