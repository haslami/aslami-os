// Server-side proxy for GoHighLevel. Keeps the API token out of the browser.
// The token lives in the GHL_TOKEN environment variable (set in Netlify site settings).
const GHL_BASE = 'https://services.leadconnectorhq.com';

// Only these read-only endpoints may be proxied — prevents use as an open proxy. google-lead.js
// needs a key that can read customers' texts, so nothing else may get through here.
const ALLOWED = [
  '/calendars/events',
  '/calendars/',
  '/opportunities/search',
  '/opportunities/pipelines',
  '/contacts/',
  '/users/',            // needed to pull appointments for every tech, not just one
];

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS, body: '' };
  }
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers: CORS, body: 'Method not allowed' };
  }

  const params = event.queryStringParameters || {};
  const ghlpath = params.ghlpath || '';

  // Check the address the way it will really be requested: '/contacts/../conversations/' is
  // a conversations address, not a contacts one. No honest path has an encoded slash.
  let url;
  try { url = new URL(GHL_BASE + ghlpath); } catch (e) { url = null; }
  if (!url || url.origin !== GHL_BASE || /%2f|%5c|%25/i.test(url.pathname) || !ALLOWED.some((p) => url.pathname.startsWith(p))) {
    return { statusCode: 400, headers: CORS, body: 'Path not allowed' };
  }

  const token = process.env.GHL_TOKEN;
  if (!token) {
    return { statusCode: 500, headers: CORS, body: 'GHL_TOKEN not configured' };
  }

  Object.entries(params).forEach(([k, v]) => {
    if (k !== 'ghlpath' && v != null) url.searchParams.set(k, String(v));
  });

  try {
    const r = await fetch(url, {
      headers: { Authorization: 'Bearer ' + token, Version: '2021-07-28' },
    });
    const text = await r.text();
    return {
      statusCode: r.status,
      headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: text,
    };
  } catch (e) {
    return { statusCode: 502, headers: CORS, body: 'Upstream error' };
  }
};
