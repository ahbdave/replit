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
    <p><span class="label">Status:</span> <span style="color:#0f0">Running ✓</span></p>
    <p><span class="label">Messages received:</span> ${receivedCount}</p>
    <p><span class="label">Last received:</span> ${lastReceivedAt || 'Nothing yet'}</p>
    <p><span class="label">Your base URL:</span> <span class="url">${baseUrl}</span></p>
  </div>
  <div class="box">
    <p><b>Endpoints:</b></p>
    <p><a href="/ping">GET /ping</a> — Quick connectivity test</p>
    <p><a href="/health">GET /health</a> — Server health check</p>
    <p><a href="/data">GET /data</a> — View last data received from Tampermonkey</p>
    <p>POST /receive — Receive data from Tampermonkey script</p>
    <p>POST /forward — Forward data to a Cloudflare Worker</p>
  </div>
  <div class="box">
    <p><b>Tampermonkey script header (add @connect):</b></p>
    <pre>// @grant        GM_xmlhttpRequest
// @connect      ${host}</pre>
  </div>
  <div class="box">
    <p><b>Tampermonkey POST example (use this exact URL):</b></p>
    <pre>GM_xmlhttpRequest({
  method: "POST",
  url: "${baseUrl}/receive",
  headers: { "Content-Type": "application/json" },
  data: JSON.stringify({ timestamp: new Date().toISOString(), data: payload }),
  onload: (res) => console.log("Sent!", res.responseText),
  onerror: (err) => console.error("Failed", err)
});</pre>
  </div>
  <div class="box">
    <p><b>Quick browser console test (paste on NSE page):</b></p>
    <pre>fetch("${baseUrl}/receive", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ test: "hello", time: new Date().toISOString() })
}).then(r => r.json()).then(console.log);</pre>
  </div>
</body>
</html>
  `);
});

app.get('/script', (req, res) => {
    const script = `// ==UserScript==
// @name         NSE ATM Option Chain Scraper
// @namespace    http://tampermonkey.net/
// @version      2.0
// @description  Extracts ATM option chain data and sends to local bridge server
// @match        https://www.nseindia.com/option-chain*
// @grant        GM_xmlhttpRequest
// @connect      localhost
// ==/UserScript==

(function() {
    'use strict';

    // localhost works because this script runs inside the Replit Firefox
    const BRIDGE_URL = 'http://localhost:8080/receive';

    function findTable() {
        // Try multiple selectors NSE might use
        return document.querySelector('#octable') ||
               document.querySelector('table.oclist') ||
               document.querySelector('.oc-table-wrap table') ||
               document.querySelector('[class*="option-chain"] table') ||
               null;
    }

    function extractData() {
        const table = findTable();

        if (!table) {
            console.log('[NSE Scraper] Table not found yet. Selectors tried: #octable, table.oclist, .oc-table-wrap table');
            return [];
        }

        const rows = Array.from(table.querySelectorAll('tbody tr'));
        console.log('[NSE Scraper] Found table with', rows.length, 'rows');

        if (rows.length === 0) {
            console.log('[NSE Scraper] Table found but has no rows - market may be closed or data still loading');
            return [];
        }

        // Find ATM row - try multiple approaches
        let atmIndex = rows.findIndex(row =>
            row.querySelector('.bg-yellow') ||
            row.querySelector('[class*="atm"]') ||
            row.classList.contains('bg-yellow') ||
            row.classList.contains('atm-row') ||
            row.style.background === 'yellow' ||
            row.style.backgroundColor === 'yellow'
        );

        if (atmIndex === -1) {
            console.log('[NSE Scraper] No ATM highlight found, using middle row as fallback');
            atmIndex = Math.floor(rows.length / 2);
        } else {
            console.log('[NSE Scraper] ATM row found at index', atmIndex);
        }

        const start = Math.max(0, atmIndex - 5);
        const end   = Math.min(rows.length, atmIndex + 6);
        const targetRows = rows.slice(start, end);

        const extracted = targetRows.map(row => {
            const cols = Array.from(row.querySelectorAll('td')).map(td => td.innerText.trim().replace(/,/g, ''));
            if (cols.length < 21) return null;
            return {
                ce_oi: cols[1],       ce_chng_oi: cols[2],  ce_vol: cols[3],
                ce_iv: cols[4],       ce_ltp: cols[5],       ce_chng: cols[6],
                ce_bid_qty: cols[7],  ce_bid: cols[8],       ce_ask: cols[9],
                ce_ask_qty: cols[10], strike: cols[11],
                pe_bid_qty: cols[12], pe_bid: cols[13],      pe_ask: cols[14],
                pe_ask_qty: cols[15], pe_chng: cols[16],     pe_ltp: cols[17],
                pe_iv: cols[18],      pe_vol: cols[19],      pe_chng_oi: cols[20],
                pe_oi: cols[21]
            };
        }).filter(Boolean);

        console.log('[NSE Scraper] Extracted', extracted.length, 'rows around ATM');
        return extracted;
    }

    function sendData() {
        const payload = extractData();

        if (payload.length === 0) {
            console.log('[NSE Scraper] No data to send - skipping this cycle');
            return;
        }

        console.log('[NSE Scraper] Sending', payload.length, 'rows to bridge...');

        GM_xmlhttpRequest({
            method: 'POST',
            url: BRIDGE_URL,
            headers: { 'Content-Type': 'application/json' },
            data: JSON.stringify({
                timestamp: new Date().toISOString(),
                rowCount: payload.length,
                data: payload
            }),
            onload: (res) => console.log('[NSE Scraper] SUCCESS -', res.responseText),
            onerror: (err) => console.error('[NSE Scraper] FAILED to reach bridge:', err)
        });
    }

    console.log('[NSE Scraper] Loaded. First send in 8s, then every 30s.');
    setTimeout(sendData, 8000);
    setInterval(sendData, 30000);
})();`;

    res.setHeader('Content-Type', 'text/plain');
    res.send(script);
});

app.get('/ping', (req, res) => {
    res.json({ pong: true, time: new Date().toISOString() });
});

app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        message: 'Bridge server is running',
        receivedCount,
        lastReceivedAt,
    });
});

app.get('/data', (req, res) => {
    if (!lastReceivedData) {
        return res.json({ message: 'No data received yet. Send data from your Tampermonkey script to POST /receive.' });
    }
    res.json({ receivedAt: lastReceivedAt, count: receivedCount, data: lastReceivedData });
});

app.get('/receive', (req, res) => {
    res.send(`
<!DOCTYPE html><html><head><title>Receive Endpoint</title>
<style>body{font-family:monospace;background:#111;color:#0f0;padding:30px;}
button{background:#0f0;color:#000;border:none;padding:10px 20px;font-size:16px;cursor:pointer;border-radius:4px;margin:5px;}
pre{background:#222;padding:10px;border-radius:4px;color:#0ff;}
</style></head><body>
<h2>✓ Bridge server is reachable from Firefox!</h2>
<p>The <code>/receive</code> endpoint accepts POST requests only. Use the buttons below to test:</p>
<button onclick="sendTest()">Send Test POST Now</button>
<button onclick="location.href='/data'">View /data</button>
<pre id="result">Click the button to test...</pre>
<script>
function sendTest() {
    document.getElementById('result').textContent = 'Sending...';
    fetch('http://localhost:8080/receive', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({test: true, timestamp: new Date().toISOString(), data: [{strike: 'TEST', ce_ltp: '100', pe_ltp: '100'}]})
    }).then(r => r.json()).then(d => {
        document.getElementById('result').textContent = 'SUCCESS: ' + JSON.stringify(d);
    }).catch(e => {
        document.getElementById('result').textContent = 'ERROR: ' + e.message;
    });
}
</script>
</body></html>
  `);
});

app.post('/receive', (req, res) => {
    lastReceivedData = req.body;
    lastReceivedAt = new Date().toISOString();
    receivedCount++;
    console.log(`[${lastReceivedAt}] Data received (#${receivedCount})`);
    res.json({ success: true, receivedAt: lastReceivedAt });
});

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
        res.status(500).json({ error: 'Failed to forward to Cloudflare Worker', details: err.message });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bridge server listening on port ${PORT}`);
    console.log(`Open: http://0.0.0.0:${PORT}`);
});
