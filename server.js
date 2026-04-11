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
