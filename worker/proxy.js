// Cloudflare Worker – secure AI proxy for ArchFlow AI (the API key never reaches the browser or GitHub).
// Deploy:  npm i -g wrangler && wrangler deploy worker/proxy.js --name archflow-proxy --compatibility-date 2024-09-01
// Secrets: wrangler secret put AI_API_KEY ; wrangler secret put ACCESS_TOKEN (optional shared secret)
//          wrangler secret put ALLOWED_ORIGIN   (e.g. https://YOUR-USER.github.io)
// Vars:    PROVIDER = openai | anthropic | gemini ;  MODEL (optional default)
// In ArchFlow Settings: mode "Secure proxy", same provider format, endpoint = the worker URL, token = ACCESS_TOKEN.
const URLS = {
  openai: 'https://api.openai.com/v1/chat/completions',
  anthropic: 'https://api.anthropic.com/v1/messages',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
};
export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allow = env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN ? origin : (env.ALLOWED_ORIGIN ? 'null' : '*');
    const cors = { 'Access-Control-Allow-Origin': allow, 'Access-Control-Allow-Headers': 'Content-Type, x-archflow-token', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return new Response('POST only', { status: 405, headers: cors });
    if (env.ALLOWED_ORIGIN && origin !== env.ALLOWED_ORIGIN) return new Response('Origin not allowed', { status: 403, headers: cors });
    if (env.ACCESS_TOKEN && req.headers.get('x-archflow-token') !== env.ACCESS_TOKEN) return new Response('Unauthorized', { status: 401, headers: cors });
    const provider = env.PROVIDER || 'openai';
    const body = await req.text();
    if (body.length > 400000) return new Response('Payload too large', { status: 413, headers: cors });
    let model = env.MODEL || '';
    try { model = JSON.parse(body).model || model; } catch { /* ignore */ }
    const url = URLS[provider].replace('{model}', encodeURIComponent(model || 'gemini-2.5-flash'));
    const headers = { 'Content-Type': 'application/json' };
    if (provider === 'openai') headers.Authorization = 'Bearer ' + env.AI_API_KEY;
    else if (provider === 'anthropic') { headers['x-api-key'] = env.AI_API_KEY; headers['anthropic-version'] = '2023-06-01'; }
    else headers['x-goog-api-key'] = env.AI_API_KEY;
    const res = await fetch(url, { method: 'POST', headers, body });
    return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': res.headers.get('Content-Type') || 'application/json' } });
  }
};
