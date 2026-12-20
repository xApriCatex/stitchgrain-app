// Writes src/lib/sample.ts: the welcome page's cat (scikit-image's CC0 photo), charted by the app's own engine.
// Run from stitchgrain/: node tools/sample.cjs
const ts = require('typescript'), fs = require('fs'), path = require('path'), os = require('os');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sample-'));
for (const f of ['chart', 'dmc']) fs.writeFileSync(path.join(out, `${f}.js`), ts.transpileModule(fs.readFileSync(`src/lib/${f}.ts`, 'utf8'), { compilerOptions: { module: 'CommonJS', target: 'ES2020' } }).outputText);
const { makeChart } = require(path.join(out, 'chart.js')), { DMC } = require(path.join(out, 'dmc.js'));
const W = 140, H = 93, X = 14, S = 93, all = fs.readFileSync('src/lib/__tests__/fixtures/chelsea.bin'), rgb = new Uint8Array(S * S * 3);
for (let y = 0; y < S; y++) for (let x = 0; x < S * 3; x++) rgb[y * S * 3 + x] = all[y * W * 3 + X * 3 + x];
const c = makeChart({ w: S, h: S, rgb }, DMC, { wide: S, most: 24 });
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
let cells = '', done = '';
for (const n of c.cells) cells += A[n];
// Stitched up to an uneven edge, as real work is.
const on = (i) => { const x = i % S, y = (i - x) / S; return x < 46 + Math.round(9 * Math.sin(y / 7) + 5 * Math.sin(y / 2.3)); };
for (let i = 0; i < cells.length; i += 4) { let v = 0; for (let j = 0; j < 4; j++) if (i + j < cells.length && on(i + j)) v |= 1 << j; done += v.toString(16); }
fs.writeFileSync('src/lib/sample.ts', `// Written by tools/sample.cjs.\nimport type { Pattern } from './model';\n\nexport const SAMPLE: Pattern = { id: 'sample', name: 'Cat', made: '2026-12-20', w: ${S}, h: ${S}, count: 14,\n  threads: ${JSON.stringify(c.threads.map((i) => DMC[i].code)).replaceAll('"', "'").replaceAll(',', ', ')},\n  cells: '${cells}' };\nexport const SAMPLE_DONE = '${done}';\n`);
console.log(c.threads.length, 'threads');
