const express = require('express');
const cors = require('cors');

const app = express();
const PORT = 8080;

app.use(cors());
app.use(express.json());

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

app.get('/health', (req, res) => {
    res.json({ status: 'ok', message: 'Bridge server is running' });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bridge server listening on port ${PORT}`);
});
