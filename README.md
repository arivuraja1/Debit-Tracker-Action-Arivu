# Debit Tracker: SharePoint web part (version 1.0)

Monitor your spending and debts, forecast the month and your debt-free date, and follow a monthly action plan. It runs **inside SharePoint**, the same way as the JIZOKU ERP. You don't need a server, Azure or a separate database:

| Part | Where it runs |
|---|---|
| Screens and calculations | the web part, in the browser (`src/webparts/debitTracker/app`) |
| Database | three SharePoint lists on your site: `Debit Transactions`, `Debit Debts`, `Debit Settings` |
| Sign-in | your Microsoft 365 / SharePoint sign-in |
| Who can see it | site owners only, if you tick "Make the lists private" at setup (recommended) |

## What it does

- **Monitor:** spent this month, the forecast for month end against your budget, the 3-month average, total debt, interest per month and your debt-free month. It also shows a chart of the last 6 months plus a 3-month forecast, and this month's spending by category against the usual level.
- **Action plan:** a list of actions for the month, generated from your data and ordered by urgency:
  - debts whose payment doesn't cover the interest;
  - spending more than you earn;
  - over budget, with a daily limit for the rest of the month;
  - categories running above usual;
  - how much extra to put towards debts and what it saves;
  - debt payments above 36% of income;
  - the focus debt;
  - payments due in the next 7 days.

  It also shows a full payoff plan (avalanche or snowball) and compares it with paying minimums only.
- **Transactions:** add, edit and delete debits, or import a CSV export from your bank. Only money going out is imported, categories are guessed from the description, and rows you already have are skipped.
- **Debts:** balance, interest rate, monthly payment and due day. For each debt it shows the interest per month and how long it takes to clear on its own payment.
- **Settings:** currency (AED by default), monthly income, budget, the extra amount you pay towards debts each month, and the payoff strategy.

### How the forecasts work

- **This month:** from your last 3 complete months, the tracker works out what share of a normal month's spending is usually done by today's date (rent and bills come early). The expected rest of the month is the usual remainder, scaled by how this month compares with usual so far. With no history yet, it uses the daily pace.
- **Next 3 months:** a trend line through the last 6 complete months, never below zero.
- **Debts:** a month-by-month simulation. Interest is added, every debt gets its payment, and the extra plus the payments of debts already cleared go to the focus debt: the highest interest rate first (avalanche) or the smallest balance first (snowball).

Debt payments (category *Debt payment*) are left out of spending, because the Debts tab already counts them.

## 1. Build the package

You need Node.js 22.

```bash
npm ci
```

```bash
npm run build
```

This runs the tests and creates `sharepoint/solution/debit-tracker-sharepoint.sppkg`.

## 2. Install it (SharePoint administrator)

1. In the **SharePoint admin center**, go to **More features → Apps → Open → Upload** and choose `debit-tracker-sharepoint.sppkg`.
2. Tick **"Enable this app and add it to all sites"**, then click **Enable app**.

To update later, upload the new file with **the same file name** and choose **Replace**.

## 3. Put it on a page

1. On your site (a private site of your own is best for personal finances), choose **+ New → Page**.
2. Set the section to **Full-width**: section ✎ → Layout options → Full-width.
3. Click **+**, search for **Debit Tracker**, add it, then **Publish** the page and add it to the site navigation.

Web part settings (✎): title, **Fill the screen height**, or a fixed **Height**.

## 4. First run: create the lists (site owner, once)

Open the page as a site owner. The tracker shows **"Set up the Debit Tracker on this site"**. Keep **Make the lists private** ticked and click **Set up lists**. Setup is safe to run again, and existing data is kept.

Then go to **Settings** and enter your income and budget, add your debts on the **Debts** tab, and import or add your transactions.

## Develop

- `src/webparts/debitTracker/app/calc.ts`: forecasts, the payoff simulation, the action plan and the CSV import (pure functions, tested in `calc.test.ts`)
- `src/webparts/debitTracker/app/store.ts`: SharePoint lists (setup, read, write)
- `src/webparts/debitTracker/app/App.ts` and `styles.ts`: the screens
- `src/webparts/debitTracker/DebitTrackerWebPart.ts`: the SharePoint web part

`npm start` runs it in the SharePoint workbench (`https://<tenant>.sharepoint.com/_layouts/workbench.aspx`).
