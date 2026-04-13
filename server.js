const express = require('express');
const cors = require('cors');

const app = express();
const PORT = 8080;

let lastReceivedData = null;
let lastReceivedAt = null;
let receivedCount = 0;

app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const baseUrl = `${proto}://${host}`;
    res.send(`
<!DOCTYPE html>
<html>
<head>
  <title>NSE Bridge Server</title>
  <style>
    body { font-family: monospace; background: #111; color: #0f0; padding: 30px; }
    h1 { color: #0ff; }
    .box { background: #222; border: 1px solid #0f0; padding: 15px; margin: 10px 0; border-radius: 6px; }
    a { color: #0ff; }
    .label { color: #aaa; }
    pre { color: #0f0; white-space: pre-wrap; word-break: break-all; }
    .url { color: #ff0; font-weight: bold; }
  </style>
</head>
<body>
  <h1>NSE Bridge Server</h1>
  <div class="box">
    <p><span class="label">Status:</span> <span style="color:#0f0">Running</span></p>
    <p><span class="label">Messages received:</span> ${receivedCount}</p>
    <p><span class="label">Last received:</span> ${lastReceivedAt || 'Nothing yet'}</p>
    <p><span class="label">Your base URL:</span> <span class="url">${baseUrl}</span></p>
  </div>
  <div class="box">
    <p><b>Endpoints:</b></p>
    <p><a href="/ping">GET /ping</a> — Quick connectivity test</p>
    <p><a href="/health">GET /health</a> — Server health check</p>
    <p><a href="/data">GET /data</a> — View last received JSON data</p>
    <p><a href="/debug">GET /debug</a> — Color-coded table of column values</p>
    <p><a href="/script">GET /script</a> — Get the Tampermonkey script</p>
    <p>POST /receive — Receive data from Tampermonkey</p>
  </div>
  <div class="box">
    <p><b>Quick test (paste in browser console on NSE page):</b></p>
    <pre>fetch('/receive', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({test:true,data:[{strike:'TEST'}]})}).then(r=>r.json()).then(console.log)</pre>
  </div>
</body>
</html>
  `);
});

// ── Tampermonkey script served here ─────────────────────────────────────────
app.get('/script', (req, res) => {
    const EXTERNAL = '17e69e8c-8d95-4610-b28e-839686c285b9-00-zyyza9ssmdzo.pike.replit.dev';

    const lines = [
        '// ==UserScript==',
        '// @name         NSE ATM Option Chain Scraper',
        '// @namespace    http://tampermonkey.net/',
        '// @version      2.6',
        '// @description  Extracts ATM option chain data and sends to bridge server',
        '// @match        https://www.nseindia.com/option-chain*',
        '// @grant        GM_xmlhttpRequest',
        '// @connect      localhost',
        `// @connect      ${EXTERNAL}`,
        '// ==/UserScript==',
        '',
        '(function() {',
        "    'use strict';",
        '',
        '    // Try localhost first (Replit Firefox), then fall back to external URL',
        '    var URLS = [',
        "        'http://localhost:8080/receive',",
        `        'https://${EXTERNAL}:8080/receive'`,
        '    ];',
        '',
        '    function getCellText(td) {',
        '        var span = td.querySelector("span");',
        '        return (span ? span.innerText : td.innerText).trim().replace(/,/g, "");',
        '    }',
        '',
        '    function findTable() {',
        '        // Known working selector for NSE option chain (confirmed via log)',
        '        var t = document.querySelector("[class*=optionChain] table");',
        '        if (t && t.querySelectorAll("tbody tr").length > 5) return t;',
        '        // Backup selectors',
        '        var selectors = ["#octable","table.oclist",".oc-table-wrap table","[class*=option-chain] table","[id*=oc] table"];',
        '        for (var i = 0; i < selectors.length; i++) {',
        '            t = document.querySelector(selectors[i]);',
        '            if (t && t.querySelectorAll("tbody tr").length > 5) return t;',
        '        }',
        '        // Last resort: largest table on the page',
        '        var all = Array.from(document.querySelectorAll("table"));',
        '        if (!all.length) return null;',
        '        t = all.reduce(function(a,b){return b.querySelectorAll("tbody tr").length>a.querySelectorAll("tbody tr").length?b:a;});',
        '        return t.querySelectorAll("tbody tr").length > 5 ? t : null;',
        '    }',
        '',
        '    function getUnderlyingPrice() {',
        '        // Try specific NSE selectors first',
        '        var selectors = [',
        '            ".underlying-val", "#underlyingVal", "[class*=underlyingVal]",',
        '            "[class*=underlying-val]", ".oc-underlying .b-num",',
        '            ".oc-underlying [class*=num]", "[class*=underlying] [class*=val]",',
        '            ".oc-breadcrum [class*=val]", ".oc-price"',
        '        ];',
        '        for (var i = 0; i < selectors.length; i++) {',
        '            var el = document.querySelector(selectors[i]);',
        '            if (el) {',
        '                var p = parseFloat(el.innerText.replace(/,/g, ""));',
        '                if (!isNaN(p) && p > 5000 && p < 200000) {',
        '                    console.log("[NSE] Underlying from DOM selector:", selectors[i], "->", p);',
        '                    return p;',
        '                }',
        '            }',
        '        }',
        '        // Broad scan: find any visible element whose text looks like NIFTY price (15000-80000)',
        '        var all = document.querySelectorAll("span,div,b,strong,p");',
        '        for (var j = 0; j < all.length; j++) {',
        '            var txt = (all[j].innerText || "").trim().replace(/,/g, "");',
        '            if (txt.length > 3 && txt.length < 9) {',
        '                var num = parseFloat(txt);',
        '                if (!isNaN(num) && num >= 15000 && num <= 80000) {',
        '                    console.log("[NSE] Underlying via broad scan:", num, "class:", all[j].className.substring(0,40));',
        '                    return num;',
        '                }',
        '            }',
        '        }',
        '        console.log("[NSE] Could not detect underlying price");',
        '        return null;',
        '    }',
        '',
        '    function findAtmIndex(rows) {',
        '        // PRIMARY: find row whose strike is closest to current underlying price',
        '        var underlying = getUnderlyingPrice();',
        '        if (underlying) {',
        '            var best = -1, bestDiff = Infinity;',
        '            rows.forEach(function(r, i) {',
        '                var cells = r.querySelectorAll("td");',
        '                if (!cells[11]) return;',
        '                var strike = parseFloat(cells[11].innerText.replace(/,/g, ""));',
        '                if (isNaN(strike)) return;',
        '                var diff = Math.abs(strike - underlying);',
        '                if (diff < bestDiff) { bestDiff = diff; best = i; }',
        '            });',
        '            if (best !== -1) {',
        '                var atmStrike = rows[best].querySelectorAll("td")[11].innerText;',
        '                console.log("[NSE] ATM via underlying price", underlying, "-> row", best, "strike", atmStrike);',
        '                return best;',
        '            }',
        '        }',
        '        // FALLBACK 1: row with atm class',
        '        var idx = rows.findIndex(function(r) { return r.className && (/atm/i.test(r.className)); });',
        '        if (idx !== -1) { console.log("[NSE] ATM via row class at", idx); return idx; }',
        '        // FALLBACK 2: yellow strike cell',
        '        idx = rows.findIndex(function(r) {',
        '            var cells = r.querySelectorAll("td");',
        '            for (var c = 10; c <= 12; c++) {',
        '                if (!cells[c]) continue;',
        '                var bg = window.getComputedStyle(cells[c]).backgroundColor;',
        '                if (bg === "rgb(255, 255, 0)" || bg === "rgb(255, 255, 153)") return true;',
        '                if (cells[c].classList.contains("bg-yellow")) return true;',
        '            }',
        '            return false;',
        '        });',
        '        if (idx !== -1) { console.log("[NSE] ATM via yellow strike cell at", idx); return idx; }',
        '        // FALLBACK 3: middle row',
        '        console.log("[NSE] ATM fallback: middle row");',
        '        return Math.floor(rows.length / 2);',
        '    }',
        '',
        '    function extractData() {',
        '        var table = findTable();',
        '        if (!table) {',
        '            console.log("[NSE] No usable table found");',
        '            return null;',
        '        }',
        '',
        '        // Filter out non-data rows (must have 21+ cols)',
        '        var rows = Array.from(table.querySelectorAll("tbody tr")).filter(function(r) {',
        '            return r.querySelectorAll("td").length >= 21;',
        '        });',
        '        console.log("[NSE] Valid rows found:", rows.length);',
        '        if (rows.length === 0) return null;',
        '',
        '        var atmIndex = findAtmIndex(rows);',
        '        console.log("[NSE] ATM at row index", atmIndex, "strike =", rows[atmIndex].querySelectorAll("td")[11] ? rows[atmIndex].querySelectorAll("td")[11].innerText : "?");',
        '',
        '        var start = Math.max(0, atmIndex - 5);',
        '        var end   = Math.min(rows.length, atmIndex + 6);',
        '        var slice = rows.slice(start, end);',
        '',
        '        // Log the raw ATM row columns for debugging',
        '        var atmCols = Array.from(slice[Math.min(5, slice.length - 1)].querySelectorAll("td")).map(getCellText);',
        '        console.log("[NSE] ATM row raw cols (" + atmCols.length + "):", atmCols.join(" | "));',
        '',
        '        var extracted = slice.map(function(row, idx) {',
        '            var c = Array.from(row.querySelectorAll("td")).map(getCellText);',
        '            if (c.length < 21) {',
        '                console.log("[NSE] Row " + idx + " skipped, only " + c.length + " cols");',
        '                return null;',
        '            }',
        '            return {',
        '                ce_oi:      c[1],  ce_chng_oi: c[2],  ce_vol:     c[3],',
        '                ce_iv:      c[4],  ce_ltp:     c[5],  ce_chng:    c[6],',
        '                ce_bid_qty: c[7],  ce_bid:     c[8],  ce_ask:     c[9],',
        '                ce_ask_qty: c[10], strike:     c[11],',
        '                pe_bid_qty: c[12], pe_bid:     c[13], pe_ask:     c[14],',
        '                pe_ask_qty: c[15], pe_chng:    c[16], pe_ltp:     c[17],',
        '                pe_iv:      c[18], pe_vol:     c[19], pe_chng_oi: c[20],',
        '                pe_oi:      c[21]',
        '            };',
        '        }).filter(Boolean);',
        '',
        '        return {',
        '            timestamp:     new Date().toISOString(),',
        '            atm_index:     atmIndex,',
        '            total_rows:    rows.length,',
        '            raw_atm_cols:  atmCols,',
        '            data:          extracted',
        '        };',
        '    }',
        '',
        '    function postTo(urls, body, idx) {',
        '        idx = idx || 0;',
        '        if (idx >= urls.length) {',
        '            console.error("[NSE] All URLs failed. Body was:", body.substring(0, 100));',
        '            return;',
        '        }',
        '        GM_xmlhttpRequest({',
        '            method:  "POST",',
        '            url:     urls[idx],',
        '            headers: { "Content-Type": "application/json" },',
        '            data:    body,',
        '            onload:  function(res) { console.log("[NSE] Sent to", urls[idx], "->", res.responseText); },',
        '            onerror: function()    { console.warn("[NSE] Failed:", urls[idx], "- trying next"); postTo(urls, body, idx + 1); }',
        '        });',
        '    }',
        '',
        '    function sendData() {',
        '        var payload = extractData();',
        '        if (!payload || payload.data.length === 0) {',
        '            console.log("[NSE] Nothing to send this cycle");',
        '            return;',
        '        }',
        '        console.log("[NSE] Sending", payload.data.length, "rows...");',
        '        postTo(URLS, JSON.stringify(payload));',
        '    }',
        '',
        '    console.log("[NSE Scraper] v2.6 loaded. First run in 8s, then every 30s.");',
        '    setTimeout(sendData, 8000);',
        '    setInterval(sendData, 30000);',
        '})();'
    ];

    const scriptText = lines.join('\n');

    // If ?raw=1 just return the plain script text
    if (req.query.raw) {
        res.setHeader('Content-Type', 'text/plain');
        return res.send(scriptText);
    }

    // Otherwise show a nice page with copy button
    const escaped = scriptText.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    res.send(`<!DOCTYPE html><html><head><title>Tampermonkey Script v2.3</title>
<style>
body{font-family:monospace;background:#111;color:#0f0;padding:20px}
h2{color:#0ff}
button{background:#0f0;color:#000;border:none;padding:10px 24px;font-size:15px;cursor:pointer;border-radius:4px;margin:4px;font-weight:bold}
button:hover{background:#0ff}
pre{background:#1a1a1a;border:1px solid #333;padding:15px;color:#ccc;font-size:11px;overflow:auto;white-space:pre;max-height:60vh}
.steps{background:#222;border:1px solid #0f0;padding:15px;border-radius:6px;margin:10px 0}
.steps li{margin:6px 0;color:#0f0}
</style></head><body>
<h2>Tampermonkey Script v2.3</h2>
<div class="steps">
  <b style="color:#ff0">Steps to install:</b>
  <ol>
    <li>Click <b>Copy Script</b> below</li>
    <li>Open a new tab → go to <b>Tampermonkey icon → Dashboard</b></li>
    <li>Click your existing NSE script → select <b>all text → paste → Save</b> (Ctrl+S)</li>
    <li>Go to NSE option chain page — wait <b>8 seconds</b> — check F12 console for <code>[NSE]</code> logs</li>
  </ol>
</div>
<button onclick="copyScript()">Copy Script to Clipboard</button>
<button onclick="location.href='/debug'">View /debug</button>
<button onclick="location.href='/data'">View /data</button>
<span id="msg" style="color:#ff0;margin-left:10px"></span>
<pre id="code">${escaped}</pre>
<script>
function copyScript() {
  var text = document.getElementById('code').innerText;
  navigator.clipboard.writeText(text).then(function() {
    document.getElementById('msg').textContent = 'Copied! Now paste into Tampermonkey.';
  }).catch(function() {
    document.getElementById('code').select && document.getElementById('code').select();
    document.getElementById('msg').textContent = 'Select all in the box above and copy manually (Ctrl+A, Ctrl+C)';
  });
}
</script>
</body></html>`);
});

// ── Standard endpoints ───────────────────────────────────────────────────────
app.get('/ping', (req, res) => {
    res.json({ pong: true, time: new Date().toISOString() });
});

app.get('/health', (req, res) => {
    res.json({ status: 'ok', receivedCount, lastReceivedAt });
});

app.get('/data', (req, res) => {
    if (!lastReceivedData) {
        return res.json({ message: 'No data received yet.' });
    }
    res.json({ receivedAt: lastReceivedAt, count: receivedCount, data: lastReceivedData });
});

// ── Debug: color-coded table of all column values ───────────────────────────
app.get('/debug', (req, res) => {
    if (!lastReceivedData) {
        return res.send('<html><body style="background:#111;color:#0f0;font-family:monospace;padding:30px"><h2>No data received yet</h2><p><a href="/receive" style="color:#0ff">Go to /receive to test</a></p></body></html>');
    }

    const d = lastReceivedData;
    const rows = (d.data || []);
    const atm  = d.raw_atm_cols || [];

    const rowsHtml = rows.map((r, i) => `
        <tr>
            <td>${i}</td>
            <td>${r.ce_oi}</td><td>${r.ce_chng_oi}</td><td>${r.ce_vol}</td>
            <td>${r.ce_iv}</td><td>${r.ce_ltp}</td><td>${r.ce_chng}</td>
            <td>${r.ce_bid_qty}</td><td>${r.ce_bid}</td>
            <td>${r.ce_ask}</td><td>${r.ce_ask_qty}</td>
            <td class="strike">${r.strike}</td>
            <td>${r.pe_bid_qty}</td><td>${r.pe_bid}</td>
            <td>${r.pe_ask}</td><td>${r.pe_ask_qty}</td>
            <td>${r.pe_chng}</td><td>${r.pe_ltp}</td>
            <td>${r.pe_iv}</td><td>${r.pe_vol}</td>
            <td>${r.pe_chng_oi}</td><td>${r.pe_oi}</td>
        </tr>`).join('');

    const atmHtml = atm.length
        ? atm.map((v, i) => `<tr><td style="color:#888">${i}</td><td style="color:#ff0">${v}</td></tr>`).join('')
        : '<tr><td colspan="2">No raw_atm_cols in this payload (update script to v2.3)</td></tr>';

    res.send(`<!DOCTYPE html><html><head><title>NSE Debug</title>
<style>
  body{font-family:monospace;background:#111;color:#0f0;padding:20px}
  table{border-collapse:collapse;font-size:12px}
  th{background:#0a0;color:#000;padding:3px 6px}
  td{border:1px solid #333;padding:2px 5px;color:#0ff}
  .strike{background:#332200;color:#ff0;font-weight:bold}
  h2{color:#0ff}h3{color:#aaa}
</style></head><body>
<h2>Debug View — Msg #${receivedCount} at ${lastReceivedAt}</h2>
<p>ATM index: <b style="color:#ff0">${d.atm_index ?? 'n/a'}</b> &nbsp;|&nbsp;
   Total rows: <b>${d.total_rows ?? 'n/a'}</b> &nbsp;|&nbsp;
   Rows sent: <b>${rows.length}</b></p>

<h3>Mapped columns</h3>
<table>
  <tr>
    <th>#</th>
    <th>CE OI</th><th>CE chgOI</th><th>CE Vol</th>
    <th>CE IV</th><th>CE LTP</th><th>CE Chg</th>
    <th>CE BidQ</th><th>CE Bid</th><th>CE Ask</th><th>CE AskQ</th>
    <th class="strike">STRIKE</th>
    <th>PE BidQ</th><th>PE Bid</th><th>PE Ask</th><th>PE AskQ</th>
    <th>PE Chg</th><th>PE LTP</th><th>PE IV</th><th>PE Vol</th>
    <th>PE chgOI</th><th>PE OI</th>
  </tr>
  ${rowsHtml}
</table>

<h3>Raw ATM row columns (index → value)</h3>
<table><tr><th>Index</th><th>Raw value</th></tr>${atmHtml}</table>

</body></html>`);
});

// ── Receive endpoint ─────────────────────────────────────────────────────────
app.get('/receive', (req, res) => {
    res.send(`<!DOCTYPE html><html><head><title>Receive Endpoint</title>
<style>body{font-family:monospace;background:#111;color:#0f0;padding:30px}
button{background:#0f0;color:#000;border:none;padding:10px 20px;font-size:16px;cursor:pointer;border-radius:4px;margin:5px}
pre{background:#222;padding:10px;border-radius:4px;color:#0ff}</style></head><body>
<h2>Bridge server is reachable!</h2>
<button onclick="sendTest()">Send Test POST</button>
<button onclick="location.href='/data'">View /data</button>
<button onclick="location.href='/debug'">View /debug</button>
<pre id="r">Click button to test...</pre>
<script>
function sendTest() {
    document.getElementById('r').textContent = 'Sending...';
    fetch('/receive', {
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({test:true,timestamp:new Date().toISOString(),data:[{strike:'TEST',ce_ltp:'100',pe_ltp:'100'}]})
    }).then(r=>r.json()).then(d=>{
        document.getElementById('r').textContent='SUCCESS: '+JSON.stringify(d);
    }).catch(e=>{document.getElementById('r').textContent='ERROR: '+e.message;});
}
</script></body></html>`);
});

app.post('/receive', (req, res) => {
    lastReceivedData = req.body;
    lastReceivedAt = new Date().toISOString();
    receivedCount++;
    console.log(`[${lastReceivedAt}] Data received (#${receivedCount}) rows=${(req.body.data||[]).length}`);
    res.json({ success: true, receivedAt: lastReceivedAt, count: receivedCount });
});

// ── Forward to Cloudflare Worker ─────────────────────────────────────────────
app.post('/forward', async (req, res) => {
    const { cloudflareUrl, data } = req.body;
    if (!cloudflareUrl || !data) {
        return res.status(400).json({ error: 'cloudflareUrl and data are required' });
    }
    try {
        const response = await fetch(cloudflareUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        const result = await response.text();
        res.status(response.status).json({ success: true, response: result });
    } catch (err) {
        res.status(500).json({ error: 'Failed to forward', details: err.message });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bridge server listening on port ${PORT}`);
    console.log(`Open: http://0.0.0.0:${PORT}`);
});
