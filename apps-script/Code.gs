// Hosting Costs: tiny storage API over this Google Sheet (v3).
// Paste this whole file into Extensions > Apps Script (Code.gs), save, run `setup` once,
// then Deploy > Manage deployments > Edit > New version (Execute as: Me, Who has access: Anyone).

const VERSION = 3;

const TABS = {
  apps: ['project_id', 'name', 'client_name', 'billable_envs', 'hidden', 'created_at', 'updated_at'],
  periods: [
    'period_start', 'period_end', 'project_id', 'app_name', 'cost', 'client_share',
    'adjustment', 'paid', 'paid_at', 'status', 'breakdown', 'note', 'updated_at',
  ],
  invoices: ['period_start', 'period_end', 'invoice_total', 'apps_total', 'gap', 'status', 'note', 'updated_at'],
  _auth: ['credential_id', 'public_key', 'counter', 'transports', 'device', 'created_at', 'last_used_at'],
  // The last numbers read from Railway (one JSON cell), so pages never wait on Railway.
  _live: ['key', 'data', 'fetched_at', 'blocked_until', 'lease_until', 'updated_at'],
};

const HIDDEN_TABS = ['_auth', '_live'];

// Run once from the editor: creates or updates the tabs and prints the secret.
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open this script from inside the Google Sheet: Extensions > Apps Script');
  for (const [name, headers] of Object.entries(TABS)) {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange('A:Z').setNumberFormat('@');
    const lastCol = sh.getLastColumn();
    const existing = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String).filter(String) : [];
    if (sh.getLastRow() > 1) {
      // The tab already has data: never move columns, only append the missing ones.
      const missing = headers.filter(h => existing.indexOf(h) === -1);
      if (missing.length) sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
    } else {
      if (lastCol) sh.getRange(1, 1, 1, lastCol).clearContent();
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  for (const sh of ss.getSheets()) {
    if (!Object.prototype.hasOwnProperty.call(TABS, sh.getName()) && sh.getLastRow() === 0) ss.deleteSheet(sh);
  }
  for (const name of HIDDEN_TABS) ss.getSheetByName(name).hideSheet();
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('SECRET');
  if (!secret) {
    secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('SECRET', secret);
  }
  Logger.log('SHEETS_SECRET=' + secret);
}

function doGet() {
  return json({ ok: true, service: 'hosting-costs', version: VERSION });
}

// Body: { secret, action: 'list' | 'upsert' | 'delete' | 'lease', tab, ... }
//   or: { secret, action: 'batch', ops: [{ action, tab, ... }, ...] }
function doPost(e) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const req = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || req.secret !== secret) return json({ ok: false, error: 'unauthorized' });
    const ops = req.action === 'batch' ? req.ops : [req];
    if (!Array.isArray(ops)) throw new Error('batch needs ops');
    if (ops.some(op => op.action !== 'list')) {
      lock.waitLock(15000);
      locked = true;
    }
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const results = ops.map(op => runOp(ss, op));
    return json(req.action === 'batch' ? { ok: true, version: VERSION, results } : results[0]);
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    if (locked) lock.releaseLock();
  }
}

function runOp(ss, op) {
  if (!Object.prototype.hasOwnProperty.call(TABS, op.tab)) return { ok: false, error: 'unknown tab: ' + op.tab };
  const sh = ss.getSheetByName(op.tab);
  if (!sh) return { ok: false, error: 'missing tab ' + op.tab + ', run setup' };
  if (op.action === 'list') return { ok: true, ...readRows(sh) };
  if (op.action === 'upsert') return { ok: true, ...upsertRows(sh, op.keys, op.rows) };
  if (op.action === 'delete') return { ok: true, deleted: deleteRows(sh, op.match) };
  if (op.action === 'lease') return { ok: true, ...takeLease(sh, op.key, op.ms) };
  return { ok: false, error: 'unknown action: ' + op.action };
}

// "Only one Railway refresh at a time". Atomic because doPost holds the script lock for writes.
// Returns the row without its (large) data cell.
function takeLease(sh, key, ms) {
  if (!key || !(ms > 0)) throw new Error('lease needs key and ms');
  const data = sh.getDataRange().getValues();
  const head = data[0].map(String);
  const idx = data.findIndex((r, i) => i > 0 && String(r[head.indexOf('key')]) === String(key));
  let row = null;
  if (idx > 0) {
    row = Object.fromEntries(head.map((h, j) => [h, data[idx][j] instanceof Date ? data[idx][j].toISOString() : data[idx][j]]));
    delete row.data;
  }
  const now = Date.now();
  if (row && row.lease_until && new Date(row.lease_until).getTime() > now) return { acquired: false, row };
  upsertRows(sh, ['key'], [{ key: key, lease_until: new Date(now + Math.min(ms, 600000)).toISOString() }]);
  return { acquired: true, row };
}

function readRows(sh) {
  const [head, ...rows] = sh.getDataRange().getValues();
  const headers = (head || []).map(String);
  return {
    headers,
    rows: rows
      .filter(r => r.some(c => c !== ''))
      .map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] instanceof Date ? r[i].toISOString() : r[i]]))),
  };
}

function upsertRows(sh, keys, rows) {
  if (!keys || !keys.length || !Array.isArray(rows)) throw new Error('upsert needs keys and rows');
  const data = sh.getDataRange().getValues();
  const head = data[0].map(String);
  let updated = 0, inserted = 0;
  for (const row of rows) {
    const idx = data.findIndex((r, i) => i > 0 && keys.every(k => String(r[head.indexOf(k)]) === String(row[k])));
    if (idx > 0) {
      const merged = head.map((h, j) => (h in row ? row[h] : data[idx][j]));
      sh.getRange(idx + 1, 1, 1, head.length).setValues([merged]);
      data[idx] = merged;
      updated++;
    } else {
      const arr = head.map(h => (h in row ? row[h] : ''));
      sh.appendRow(arr);
      data.push(arr);
      inserted++;
    }
  }
  return { updated, inserted };
}

function deleteRows(sh, match) {
  if (!match || !Object.keys(match).length) throw new Error('delete needs a match');
  const data = sh.getDataRange().getValues();
  const head = data[0].map(String);
  let deleted = 0;
  for (let i = data.length - 1; i > 0; i--) {
    if (Object.keys(match).every(k => String(data[i][head.indexOf(k)]) === String(match[k]))) {
      sh.deleteRow(i + 1);
      deleted++;
    }
  }
  return deleted;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
