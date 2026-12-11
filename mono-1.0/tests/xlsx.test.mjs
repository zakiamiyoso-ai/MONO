import test from 'node:test'; import assert from 'node:assert/strict'; import zlib from 'node:zlib';
import { buildXlsx, crc32 } from '../src/view/xlsx.js';
test('xlsx: valid store-only zip with correct CRCs, required parts, escaped text and numeric cells', () => {
  const b = buildXlsx([{ name: 'Transactions', rows: [['Date', 'Notes', 'Amount'], ['2026-12-01', 'A & B <c> "q"', 12345], ['2026-12-02', '', 0]] }, { name: 'Bad/Name?*', rows: [['x']] }]);
  assert.deepEqual([...b.slice(0, 4)], [0x50, 0x4b, 3, 4]); const dv = new DataView(b.buffer, b.byteOffset); const eocd = b.length - 22; assert.equal(dv.getUint32(eocd, true), 0x06054b50);
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const names = []; const dec = new TextDecoder();
  for (let i = 0; i < n; i++) { const crc = dv.getUint32(p + 16, true), size = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true), lo = dv.getUint32(p + 42, true); names.push(dec.decode(b.slice(p + 46, p + 46 + nl)));
    const lnl = dv.getUint16(lo + 26, true); const data = b.slice(lo + 30 + lnl, lo + 30 + lnl + size); assert.equal(crc32(data), crc, names.at(-1)); assert.equal(zlib.crc32 ? zlib.crc32(data) : crc, crc); p += 46 + nl; }
  for (const need of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/styles.xml']) assert.ok(names.includes(need), need);
  const all = dec.decode(b); assert.ok(all.includes('A &amp; B &lt;c&gt; &quot;q&quot;')); assert.ok(all.includes('<v>12345</v>')); assert.ok(all.includes('name="Bad Name  "'));
});
