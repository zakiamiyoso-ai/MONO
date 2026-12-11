// Development-only JSON-lines bridge. All Sheets and properties are in memory.
const { randomUUID, createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { performance } = require('node:perf_hooks');
const vm = require('node:vm');

const root = join(__dirname, '..');
const clock = '2026-12-05T04:00:00Z';
class AuditDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [clock]));
  }

  static now() {
    return Date.parse(clock);
  }
}

let profile = null;
let failNextFlush = false;

class Sheet {
  constructor(header) {
    this.rows = [header.split(' ')];
  }

  getLastRow() {
    return this.rows.length;
  }

  getLastColumn() {
    return this.rows[0].length;
  }

  getMaxRows() {
    return 10000;
  }

  getRange(row, column, height = 1, width = 1) {
    return {
      getValues: () => {
        if (profile) {
          profile.rangeReads++;
          profile.cellsRead += height * width;
        }
        return Array.from({ length: height }, (_, i) =>
          Array.from({ length: width }, (_, j) => this.rows[row - 1 + i]?.[column - 1 + j] ?? ''));
      },
      setValues: values => {
        if (profile) {
          profile.rangeWrites++;
          profile.cellsWritten += values.reduce((sum, cells) => sum + cells.length, 0);
        }
        values.forEach((cells, i) => {
          const target = this.rows[row - 1 + i] ??= [];
          cells.forEach((value, j) => { target[column - 1 + j] = value; });
        });
      },
      setValue: value => this.getRange(row, column).setValues([[value]]),
    };
  }

  appendRow(row) {
    this.rows.push([...row]);
  }
}

function mockLock() {
  let held = false;
  function tryLock() {
    if (held) return false;
    held = true;
    return true;
  }
  return {
    tryLock,
    waitLock() {
      if (!tryLock()) throw new Error('Synthetic lock already held');
    },
    releaseLock() { held = false; },
  };
}

function formatDate(date, timeZone, pattern) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return p.year + '-' + p.month + '-' + p.day +
    (pattern.includes('HH') ? 'T' + p.hour + ':' + p.minute + ':' + p.second : '');
}

const sheets = {};
const ss = { getSheetByName: name => sheets[name], getSpreadsheetTimeZone: () => 'Asia/Jakarta' };
const scriptLock = mockLock();
const userLock = mockLock();
const properties = { MONO_DATABASE_ID: 'audit-mock', MONO_INITIALIZED_VERSION: '1.0.0' };
const context = vm.createContext({
  Date: AuditDate,
  LockService: { getScriptLock: () => scriptLock, getUserLock: () => userLock },
  SpreadsheetApp: {
    openById(id) {
      if (id !== properties.MONO_DATABASE_ID) throw new Error('Unexpected synthetic database ID');
      return ss;
    },
    flush() {
      if (failNextFlush) {
        failNextFlush = false;
        throw new Error('Synthetic flush response failure');
      }
      if (profile) profile.flushes++;
    },
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: key => properties[key] }) },
  Utilities: { formatDate, getUuid: randomUUID, DigestAlgorithm:{SHA_256:'sha256'}, Charset:{UTF_8:'utf8'}, computeDigest:(algorithm,value)=>[...createHash(algorithm).update(value,'utf8').digest()] },
});
for (const file of ['Code.gs.reference.txt', 'WebApp.gs.txt']) {
  const source = file === 'WebApp.gs.txt' && process.argv[2] ? process.argv[2] : join(root, file);
  vm.runInContext(readFileSync(source, 'utf8'), context, { filename: file });
}
const run = code => vm.runInContext(code, context);
for (const [name, header] of Object.entries(run('MONO_SCHEMA'))) {
  sheets[name] = new Sheet(header);
}
const seed = (table, ...rows) => rows.forEach(row => sheets[table].appendRow(row));
const open = '2020-01-01';
seed('Settings', ['opening_date', open, 'synthetic']);
function account(id, name, type, opening, date = open) {
  return [id, name, type, 'IDR', opening, date, true, 'Brand: Mandiri', date, date];
}
seed('Accounts',
  account('wallet', 'Test wallet', 'BANK', 1000000),
  account('cash', 'Test cash', 'CASH', 200000),
  account('card_acct', 'Mandiri credit card', 'CREDIT_CARD', 0, '2026-11-01'),
  account('asset', 'Test asset', 'INVESTMENT', 0));
seed('Credit_Cards', ['card', 'card_acct', 10, 20, 24, true, '']);
seed('Categories',
  ['food', 'PERSONAL', '', '', 'Food', 'EXPENSE', 'LIFESTYLE', true, 1],
  ['salary', 'PERSONAL', '', '', 'Salary', 'INCOME', 'INCOME', true, 2],
  ['travel-food', 'PROJECT', 'trip', '', 'Travel food', 'EXPENSE', 'PROJECT', true, 1]);
seed('Recurring_Bills', ['internet', 'Internet', 'food', 'wallet', 40000, 5, true, open, '', '']);
seed('Pockets', ['reserve', 'Reserve', 'SINKING', 'wallet', 1, false, true, '']);
seed('Pocket_Cycles', ['cycle', 'reserve', open, '2027-01-01', 200000, 10000, 'ACTIVE']);
seed('Investment_Goals', ['goal', 'Asset', 'asset', '', '', true, '']);
seed('Projects', ['trip', 'Synthetic trip', 'TRAVEL', '2026-11-25', '2026-12-10', 'IDR', 'JPY', '', 'ACTIVE', '']);
seed('Project_Budgets', ['budget', 'trip', 'travel-food', 200000, true]);

function profileSync({ history, batchSize, smart=false }) {
  if (!Number.isInteger(history) || history < 0 || history > 5000 || ![1, 6].includes(batchSize)) {
    throw new Error('Unsupported profile dimensions');
  }
  const table = sheets.Transactions;
  const savedRows = table.rows;
  const tx = n => ({
    id: 'm_' + n.toString(16).padStart(32, '0'), date: '2026-12-05',
    type: 'EXPENSE', account: 'wallet', category: 'food', name: 'Synthetic profile expense',
    amount: 1, currency: 'IDR',
  });
  table.rows = savedRows.slice(0, 1);
  const original = context.monoLiveCalcCore082_;
  try {
    context.payload = tx(0);
    run('monoSaveLive(payload)');
    const sample = table.rows.pop();
    for (let i = 1; i <= history; i++) {
      const historical = [...sample];
      historical[0] = historical[12] = tx(i).id;
      table.appendRow(historical);
    }
    context.payload = {
      items: Array.from({ length: batchSize }, (_, i) => {
        const p = tx(history + i + 1);
        return { qid: p.id, method: 'monoSaveLive', p };
      }),
    };
    if(smart){
      const rows=run('monoBoot083()').live.transactions;
      context.payload.prefix={length:rows.length,hash:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};
    }
    profile = { rangeReads: 0, cellsRead: 0, rangeWrites: 0, cellsWritten: 0, flushes: 0, recalcs: 0 };
    context.monoLiveCalcCore082_ = (...args) => {
      profile.recalcs++;
      return original(...args);
    };
    const start = performance.now();
    const result = run(smart?'monoSyncSmart090(payload)':'monoSync082(payload)');
    const elapsed = performance.now() - start;
    if (result.failed || result.acked.length !== batchSize ||
        result.live.transactions.length + (result.prefix?.length||0) !== history + batchSize) {
      throw new Error('Profile batch did not fully commit');
    }
    return { ...profile, elapsedMs: elapsed, responseBytes: Buffer.byteLength(JSON.stringify(result)) };
  } finally {
    profile = null;
    context.monoLiveCalcCore082_ = original;
    table.rows = savedRows;
  }
}

const allowed = new Set(['monoBoot083', 'monoSaveLive', 'monoSync082', 'monoValuationLive', 'monoSaveValuation100', 'monoCheckValuation100', 'monoPeriodTests_', 'monoCheckTxRecovery085', 'monoRecoveryCapabilities086', 'monoSaveRecovery086', 'monoCheckQueueRecovery086', 'monoSyncRecovery086', 'monoSyncSmart090']);
const readable = new Set(['Transactions', 'Ledger_Postings', 'Audit_Log', 'CC_Settlements', 'Asset_Valuations']);
const pipe = createInterface({ input: process.stdin, crlfDelay: Infinity });
pipe.on('line', line => {
  let response;
  try {
    const { method, payload } = JSON.parse(line);
    context.payload = payload;
    if (allowed.has(method)) {
      response = run(method + '(payload)');
    } else if (method === 'profileSync') {
      response = profileSync(payload);
    } else if (method === 'rows' && readable.has(payload)) {
      response = sheets[payload].rows.slice(1);
    } else if (method === 'stripTxRequest') {
      for (const row of sheets.Transactions.rows.slice(1)) {
        const notes = JSON.parse(row[16]);
        delete notes.txRequest085;
        row[16] = JSON.stringify(notes);
      }
      response = true;
    } else if (method === 'closePeriod') {
      seed('Financial_Periods', [payload, '', '', 'CLOSED', '', '']);
      response = true;
    } else if (method === 'failNextFlush') {
      failNextFlush = true;
      response = true;
    } else if (method === 'failNextJournal') {
      const sheet = sheets.Audit_Log;
      const original = sheet.getRange;
      sheet.getRange = function (r, c, h, w) {
        const range = original.call(this, r, c, h, w);
        const originalSet = range.setValues;
        range.setValues = values => {
          if (payload === 'ACK' && values[0][4] !== 'ACK') return originalSet(values);
          this.getRange = original;
          throw new Error('Synthetic journal write failure');
        };
        return range;
      };
      response = true;
    } else {
      throw new Error('Unsupported synthetic RPC');
    }
    console.log(JSON.stringify({ value: response }));
  } catch (error) {
    console.log(JSON.stringify({ error: error.message }));
  }
});
