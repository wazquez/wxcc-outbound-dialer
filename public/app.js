/**
 * WxCC Outbound - Standalone Web Page
 * OAuth 2.0 Authorization Code Flow
 */

// ─── OAuth Config ─────────────────────────────────────────────────────────────
// CLIENT_ID is not a secret (it's sent in the redirect URL), but keeping it here
// means it needs to match what's registered in the Webex app settings.

const CLIENT_ID    = 'C00ab95fbf61c642e098cfe2b5aaa520adf9c019b5c382ddc88b60c41b9c4d78e';
const REDIRECT_URI = 'https://activeo-awslab.cccare.fr/WebExOutboundDialer/auth/callback';
const SCOPES       = 'cjp:user';

// ─── UI Helpers ───────────────────────────────────────────────────────────────

function updateStatus(message, type = '') {
    const el = document.getElementById('agent-status');
    if (!el) return;
    el.textContent = message;
    el.className = type;
    console.log(`[CC] ${message}`);
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

// Redirects browser to Webex login page
function login() {
    const authUrl = 'https://webexapis.com/v1/authorize'
        + `?client_id=${encodeURIComponent(CLIENT_ID)}`
        + `&response_type=code`
        + `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`
        + `&scope=${encodeURIComponent(SCOPES)}`;

    window.location.href = authUrl;
}

// Checks with the backend if the session has a valid token and updates the UI
async function checkAuthStatus() {
    try {
        const response = await fetch('/api/auth/status');
        const data = await response.json();
        if (data.loggedIn) {
            updateStatus('Connected', 'ready');
        } else {
            updateStatus('Not connected');
        }
    } catch (error) {
        console.error('[CC] Auth status check failed:', error);
        updateStatus('Not connected');
    }
}

// ─── Dial ─────────────────────────────────────────────────────────────────────

// Sends phone number to backend — backend handles token and WxCC API call
async function dial(phoneNumber) {
    if (!phoneNumber) {
        alert('No phone number for this client');
        return;
    }

    console.log(`[CC] Dialing ${phoneNumber}...`);
    updateStatus(`Calling ${phoneNumber}...`);

    try {
        const response = await fetch('/api/dial', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ phoneNumber })
        });

        if (response.ok) {
            console.log('[CC] Outbound request sent successfully');
            updateStatus('Outbound request sent ✅', 'ready');
        } else if (response.status === 401) {
            updateStatus('Session expired — please login again', 'error');
        } else {
            const errorDetails = await response.json();
            console.error('[CC] Dial error:', errorDetails);
            updateStatus(`Failed ❌: ${response.status}`, 'error');
        }
    } catch (error) {
        console.error('[CC] Fetch error:', error.message);
        updateStatus(`Error: ${error.message}`, 'error');
    }
}

// ─── Expose to window ─────────────────────────────────────────────────────────

window.ccApp = { login, dial };

// ─── On load ──────────────────────────────────────────────────────────────────

// Check login status when page loads so the status badge reflects the session
checkAuthStatus();

console.log('[CC] app.js loaded.');