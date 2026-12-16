// Styles for the Debit Tracker, scoped under .dtk so they don't touch the rest of the SharePoint page.
export const CSS = `
.dtk{--ink:#1f2328;--muted:#646b73;--line:#e3e6ea;--bg:#f5f6f8;--card:#fff;--accent:#0f6cbd;--accent-soft:#9cc3e8;
  --good:#107c41;--warn:#b35c00;--bad:#c4314b;--tip:#0f6cbd;
  font-family:'Segoe UI',system-ui,-apple-system,sans-serif;font-size:14px;color:var(--ink);background:var(--bg);
  display:flex;flex-direction:column;border-radius:6px;overflow:hidden;box-sizing:border-box}
.dtk *{box-sizing:border-box}
.dtk-fill{height:calc(100vh - 140px);min-height:600px}
.dtk-head{display:flex;align-items:center;gap:24px;padding:10px 20px;background:var(--card);border-bottom:1px solid var(--line);flex-wrap:wrap}
.dtk-brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:16px}
.dtk-logo{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:6px;background:var(--accent);color:#fff;font-size:12px;font-weight:700}
.dtk-tabs{display:flex;gap:4px;flex-wrap:wrap}
.dtk-tab{border:0;background:none;padding:8px 14px;border-radius:4px;font:inherit;color:var(--muted);cursor:pointer}
.dtk-tab:hover{background:var(--bg);color:var(--ink)}
.dtk-tab.on{color:var(--accent);font-weight:600;box-shadow:inset 0 -2px 0 var(--accent);border-radius:0}
.dtk-body{flex:1;overflow:auto;padding:16px 20px}
.dtk-toast,.dtk-busy{padding:8px 20px;background:#e8f1fb;border-bottom:1px solid var(--line)}
.dtk-busy{background:#fff4ce}
.dtk-card{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:16px;margin-bottom:16px}
.dtk-card h3{margin:0 0 12px;font-size:15px;font-weight:600}
.dtk-card h4{margin:16px 0 8px;font-size:13px;font-weight:600}
.dtk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:16px}
.dtk-grid>.dtk-card{margin-bottom:16px}
.dtk-center{display:grid;place-items:center;min-height:300px;padding:20px}
.dtk-setup{max-width:560px}.dtk-setup h2{margin-top:0}
.dtk-err{border-color:var(--bad);color:var(--bad)}
.dtk-muted{color:var(--muted)}.dtk-small{font-size:12px}
.dtk-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px}
.dtk-kpis-3{grid-template-columns:repeat(auto-fit,minmax(180px,1fr))}
.dtk-kpi{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--line);border-radius:6px;padding:12px}
.dtk-kpi.good{border-left-color:var(--good)}.dtk-kpi.warn{border-left-color:var(--warn)}.dtk-kpi.bad{border-left-color:var(--bad)}
.dtk-kpi-l{font-size:12px;color:var(--muted)}
.dtk-kpi-v{font-size:20px;font-weight:600;margin:4px 0;font-variant-numeric:tabular-nums}
.dtk-kpi-n{font-size:12px;color:var(--muted)}
.dtk-chart{position:relative;display:flex;align-items:stretch;gap:8px;height:200px;padding-top:8px;border-bottom:1px solid var(--line)}
.dtk-col{flex:1;display:flex;flex-direction:column;min-width:0}
.dtk-col-stack{flex:1;display:flex;flex-direction:column;justify-content:flex-end}
.dtk-col-stack>div{width:100%;max-width:48px;margin:0 auto}
.dtk-col-l{font-size:11px;color:var(--muted);text-align:center;padding-top:4px;position:relative;top:22px;margin-top:-18px}
.dtk-bar{background:var(--accent);border-radius:3px 3px 0 0}
.dtk-bar-fc{background:repeating-linear-gradient(135deg,var(--accent-soft) 0 5px,#d6e6f6 5px 10px);border-radius:3px 3px 0 0}
.dtk-col-stack .dtk-bar-fc+.dtk-bar{border-radius:0}
.dtk-budget{position:absolute;left:0;right:0;border-top:2px dashed var(--bad);pointer-events:none}
.dtk-budget span{position:absolute;right:0;top:-18px;font-size:11px;color:var(--bad);background:var(--card);padding:0 4px}
.dtk-legend{display:flex;gap:16px;margin-top:28px;font-size:12px;color:var(--muted)}
.dtk-legend i{display:inline-block;width:12px;height:12px;margin-right:6px;vertical-align:-2px;border-radius:2px}
.dtk-cat{display:grid;grid-template-columns:150px 1fr 110px;gap:10px;align-items:center;margin-bottom:8px}
.dtk-cat-l{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dtk-cat-track{position:relative;height:14px;background:var(--bg);border-radius:3px}
.dtk-cat-bar{height:100%;background:var(--accent);border-radius:3px}
.dtk-cat-bar.over{background:var(--warn)}
.dtk-cat-avg{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--ink)}
.dtk-cat-v{text-align:right;font-variant-numeric:tabular-nums}
.dtk-actions{list-style:none;margin:0 0 12px;padding:0}
.dtk-act{display:flex;gap:12px;padding:10px 12px;border-radius:6px;margin-bottom:8px;background:var(--bg);border-left:4px solid var(--tip)}
.dtk-act.urgent{border-left-color:var(--bad);background:#fdf3f4}
.dtk-act.warn{border-left-color:var(--warn);background:#fff8ef}
.dtk-act.good{border-left-color:var(--good);background:#f1f8f4}
.dtk-act-i{flex:none;display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--tip);color:#fff;font-size:12px;font-weight:700}
.dtk-act.urgent .dtk-act-i{background:var(--bad)}.dtk-act.warn .dtk-act-i{background:var(--warn)}.dtk-act.good .dtk-act-i{background:var(--good)}
.dtk-act b{display:block;margin-bottom:2px}
.dtk-table{width:100%;border-collapse:collapse}
.dtk-table th,.dtk-table td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top}
.dtk-table th{font-size:12px;color:var(--muted);font-weight:600}
.dtk-table .r{text-align:right;font-variant-numeric:tabular-nums}
.dtk-table .nowrap{white-space:nowrap}
.dtk-table td.bad{color:var(--bad);font-weight:600}
.dtk-done td{color:var(--muted);text-decoration:line-through}
.dtk-spark{display:flex;align-items:flex-end;gap:2px;height:90px;border-bottom:1px solid var(--line)}
.dtk-spark div{flex:1;background:var(--accent-soft);border-radius:2px 2px 0 0}
.dtk-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px;align-content:start}
.dtk-form h3{grid-column:1/-1;margin:0}
.dtk-form label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)}
.dtk-form .w2{grid-column:span 2}.dtk-form .w-all{grid-column:1/-1;margin:0}
.dtk-form input,.dtk-form select,.dtk-row select{font:inherit;color:var(--ink);padding:7px 8px;border:1px solid #c8ccd1;border-radius:4px;background:#fff}
.dtk-form-btns{grid-column:1/-1;display:flex;gap:8px}
.dtk-check{display:flex;gap:8px;align-items:flex-start;margin:12px 0}
.dtk-btn{font:inherit;padding:7px 16px;border:1px solid #c8ccd1;border-radius:4px;background:#fff;cursor:pointer;margin-right:8px}
.dtk-btn:hover{background:var(--bg)}
.dtk-primary{background:var(--accent);border-color:var(--accent);color:#fff}
.dtk-primary:hover{background:#115ea3}
.dtk-btn:disabled{opacity:.6;cursor:default}
.dtk-link{border:0;background:none;color:var(--accent);cursor:pointer;font:inherit;padding:0}
.dtk-link.danger{color:var(--bad)}
.dtk-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}.dtk-row h3{margin:0}
@media (max-width:640px){.dtk-form input,.dtk-form select,.dtk-row select{font-size:16px}.dtk-tab{padding:10px 12px}.dtk-grid{grid-template-columns:1fr}.dtk-cat{grid-template-columns:100px 1fr 90px}.dtk-form .w2{grid-column:1/-1}.dtk-table{font-size:12px}}
`;
