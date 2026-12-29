// Records a gift card sale for the Matrix Ledger.
//
// GoHighLevel's "Gift Card Sold - Add to Ledger" automation posts here on every
// gift card payment. This leaves ONE row per sale in the `matrix` table, id
// "gift:<transaction>", and the ledger adds any row it hasn't seen when it opens.
// It never touches the ledger's own row, so it can't overwrite anybody's work.
//
// The buyer is looked up in GoHighLevel rather than taken from the request, so a
// post that doesn't name a real contact at this business is refused. A repeated
// post for the same payment lands on the same id and is ignored.

const GHL_BASE = 'https://services.leadconnectorhq.com';
const LOCATION = '4oujU1ql0szJ60pb1xzk';
const SUPA_URL = 'https://llrmrekixkrtxuyqsbwb.supabase.co';
const SUPA_KEY = 'sb_publishable_jD7t0YZl64xkLAPYJOfOgQ_GBnROkJv'; // publishable key, same one the ledger page uses
const MAX = 2000; // the largest card on sale is $700

const reply = (statusCode, obj) => ({
  statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj),
});
const isoDay = (d) => d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); // YYYY-MM-DD
const tidy = (s) => {
  s = String(s || '').trim().replace(/\s+/g, ' ');
  return s && s === s.toLowerCase() ? s.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s;
};

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { ok: false, error: 'POST only' });

  let body;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body;
    body = JSON.parse(raw || '{}') || {};
  } catch (e) { return reply(400, { ok: false, error: 'not JSON' }); }

  const custom = body.customData || {};
  const contactId = String(body.contact_id || '');
  const amt = Math.round(Number(String(custom.gift_amount || '').replace(/[^0-9.]/g, '')) * 100) / 100;
  if (!/^[A-Za-z0-9]{10,40}$/.test(contactId)) return reply(400, { ok: false, error: 'no contact' });
  if (!(amt > 0 && amt <= MAX)) return reply(400, { ok: false, error: 'no amount' });

  const token = process.env.GHL_TOKEN;
  if (!token) return reply(500, { ok: false, error: 'GHL_TOKEN not configured' });

  try {
    const r = await fetch(GHL_BASE + '/contacts/' + contactId, {
      headers: { Authorization: 'Bearer ' + token, Version: '2021-07-28' },
    });
    const c = r.ok ? (await r.json()).contact : null;
    if (!c || c.locationId !== LOCATION) {
      return reply(r.ok || r.status < 500 ? 403 : 502, { ok: false, error: 'contact not found' });
    }

    const now = new Date();
    const date = isoDay(now);
    const txn = String(custom.transaction_id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
    const id = 'gift:' + (txn || [contactId, date, amt].join('-'));
    const row = {
      id, updated_at: now.toISOString(),
      data: { date, amt, buyer: tidy([c.firstName, c.lastName].filter(Boolean).join(' ')) || c.email || 'Unknown' },
    };
    const w = await fetch(SUPA_URL + '/rest/v1/matrix?on_conflict=id', {
      method: 'POST',
      headers: {
        apikey: SUPA_KEY, Authorization: 'Bearer ' + SUPA_KEY, 'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      },
      body: JSON.stringify(row),
    });
    if (!w.ok) return reply(502, { ok: false, error: 'could not save (' + w.status + ')' });
    return reply(200, { ok: true, id });
  } catch (e) {
    return reply(502, { ok: false, error: 'upstream error' });
  }
};
