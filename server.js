import express from 'express';
import session from 'express-session';
const app = express();

if (process.env.NODE_ENV !== 'production') {
    await import('dotenv/config');
}

// ─── Startup env check ───────────────────────────────────────────────────────
// Fail fast if required environment variables are missing
if (!process.env.API_KEY || !process.env.BASE_ID || !process.env.CLIENT_ID ||
    !process.env.CLIENT_SECRET || !process.env.REDIRECT_URI || !process.env.SESSION_SECRET) {
    console.error('Missing required environment variables');
    process.exit(1);
}

const port = process.env.PORT || 3000;

// ─── Middleware ───────────────────────────────────────────────────────────────

// Session must be registered before static files and other middleware
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }  // set to true in production with HTTPS
}));

// Serve static files from public directory
app.use(express.static('public'));

// Parse JSON bodies
app.use(express.json());

// ─── Routes ───────────────────────────────────────────────────────────────────

// Health check endpoint - used to verify the server is running
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK' });
});

// Get list of customers from Airtable
app.get('/api/get-clients', async (req, res) => {
    const apiKey = process.env.API_KEY;
    const baseId = process.env.BASE_ID;
    const url = `https://api.airtable.com/v0/${baseId}/clients`;

    try {
        const response = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
        if (!response.ok) {
            throw new Error(`Airtable error: ${response.status}`);
        }
        const data = await response.json();
        const records = data.records;
        res.status(200).json(records);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

// OAuth callback — Webex redirects here with ?code=XXXX after login
app.get('/auth/callback', async (req, res) => {
    const code = req.query.code;
    if (!code) return res.status(400).json({ error: 'No code received' });

    try {
        const response = await fetch('https://webexapis.com/v1/access_token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type:    'authorization_code',
                client_id:     process.env.CLIENT_ID,
                client_secret: process.env.CLIENT_SECRET,
                code:          code,
                redirect_uri:  process.env.REDIRECT_URI
            })
        });

        if (!response.ok) {
            throw new Error(`Token exchange failed: ${response.status}`);
        }

        const data = await response.json();

        // Store token server-side — browser never sees it
        req.session.accessToken = data.access_token;

        res.redirect('/clients.html');
    }
    catch (error) {
        console.error('[Auth] Callback error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Auth status — frontend calls this on load to check if user is logged in
app.get('/api/auth/status', (req, res) => {
    if (req.session.accessToken) {
        res.json({ loggedIn: true });
    } else {
        res.json({ loggedIn: false });
    }
});

// Dial endpoint — makes outbound call via WxCC API using session token
app.post('/api/dial', async (req, res) => {
    const token = req.session.accessToken;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });

    // Phone number must be provided by the frontend in the request body
    const { phoneNumber } = req.body;
    if (!phoneNumber) return res.status(400).json({ error: 'Missing phoneNumber' });

    const url = 'https://api.wxcc-eu2.cisco.com/v1/tasks';

    /* Config for CXO COE tenant — swap comments to switch tenants
    const dialConfig = {
        origin:       '+19082248047',
        entryPointId: '558adb1a-3287-420c-a1e0-b96030f964a8'
    };
    */

    // Config for CAA PoC tenant
    const dialConfig = {
        origin:       '+33189312317',
        entryPointId: '49a7dc32-b08d-4c73-a41f-c13204cf3de0'
    };

    const body = JSON.stringify({
        destination:  phoneNumber,
        origin:       dialConfig.origin,
        entryPointId: dialConfig.entryPointId,
        mediaType:    'telephony',
        outboundType: 'OUTDIAL',
        attributes:   { source: 'click to call bandeau' }
    });

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                accept:         'application/json',
                authorization:  `Bearer ${token}`
            },
            body
        });

        if (response.ok) {
            console.log(`[Dial] Success, status: ${response.status}`);
            res.status(200).json({ success: true });
        } else {
            const errorDetails = await response.json();
            console.error('[Dial] API error:', errorDetails);
            res.status(response.status).json({ error: errorDetails });
        }
    }
    catch (error) {
        console.error('[Dial] Fetch error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});