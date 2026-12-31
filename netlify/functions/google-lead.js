// Google text leads: finds the cell number a customer typed and moves the chat to it.
//
// Google hides a lead's real number behind one that takes no photos and goes dead after
// about a month. GoHighLevel's "Google Text" automations post a contact here:
//   check   reads the chat. One sure number: marks the contact "Moving to ...", and the
//           automation takes it from there. Not sure: marks it "Check: ..." for the team.
//           Already moved: notes that our texts get there, or puts Google back if they can't.
//   switch  makes that number the main phone and KEEPS the Google one as the second, so a
//           later Google text still lands on the same contact.
//   look    says what "check" would read, and changes nothing. For testing.
//
// The post only says which contact to look at. The number comes from the customer's own
// texts, read here from GoHighLevel, never from the post and never from the AI alone.

const GHL = 'https://services.leadconnectorhq.com';
const LOCATION = '4oujU1ql0szJ60pb1xzk';
const OUR_LINE = '8166087944';
const FIELD = { cell: 'trNAXST5pjNbQy4CmH5m', google: 'IvXkdTnD9k5halrFnd4N', status: 'WIBkVD9n98huugAuVmap', step: 'fP7M96jBCRLTJOSlupQZ' };
// The status says what's going on, for people. GoHighLevel's automations can only start on a
// field changing to one exact word, so each status sets a step word for them too.
const STEPS = { Moving: 'Move', Texting: 'Say hi', Check: 'Tell the team', Back: 'Ask again', On: 'Done', Moved: 'Done' };
const stepFor = (status) => STEPS[(/^\w+/.exec(status) || [''])[0]] || '';
const OPEN = /^(?:Moving|Texting) /; // a move that isn't settled yet; the double check repeats while it is

// ---- Reading the chat. No network in this part: same texts in, same answer out. ----

// A US number the way people type it: 8165550123, 816-555-0123, (816) 555-0123, 816. 5550123.
// Each group of digits has to be unbroken, so a zip, a street number or a price beside it
// can never be pulled in.
const SEP = '[ ./_\\u00b7\\u2022-]{0,3}';
const PHONE = new RegExp('(^|[^\\d$])(?:\\+?1' + SEP + ')?\\(?\\s?([2-9]\\d\\d)\\s?\\)?' + SEP + '([2-9]\\d\\d)' + SEP + '(\\d{4})(?!\\d)', 'g');

// Whose number is it? "before" is the words leading up to it, "after" the words behind it.
const FAMILY = "(?:husband|hubby|wife|spouse|fianc[eé]e?|boyfriend|girlfriend|partner|son|daughter|kid|mom|mother|momma|dad|father|brother|sister|uncle|aunt|cousin|nephew|niece|grand(?:ma|pa|mother|father|son|daughter|parents?)|parents?|in-?laws?|friend|buddy|roommate|recipient|espos[oa]|marido|mam[aá]|pap[aá]|hij[oa]|herman[oa]|amig[oa]|novi[oa])(?:['\\u2019]?s)?(?![a-zá])";
const FAMILY_BEFORE = new RegExp('\\b' + FAMILY + '([^.!?\\n]{0,30})$', 'i');
const NOT_ABOUT_THE_PHONE = /\b(?:car|truck|suv|van|vehicle|jeep|ride|house|place|address|birthday|anniversary|christmas|and|but|my|mine|me|i|you|said|says|told|referred|recommended)\b/i;
const THEIRS_BEFORE = [
  /\b(?:my|our|the)\s+(?:boss|manager|assistant|driver|co-?worker|employee|neighbor|secretary|receptionist)\b[^.!?\n]{0,30}$/i,
  /\b(?:his|hers?|theirs?)\s+(?:[a-z-]+\s+)?(?:cell|phone|number|mobile|#|contact|line)\b[^.!?\n]{0,12}$/i,
  /\b(?:call|text|contact|reach|message|notify)\s+(?:him|her|them)\b[^.!?\n]{0,15}$/i,
  /\b(?:contact person|point of contact|poc|ask for)\b[^.!?\n]{0,40}$/i,
  /\b(?:[Cc]all|[Tt]ext|[Cc]ontact|[Rr]each|[Mm]essage)\s+(?!(?:Me|Us|My|Mine|Or|And|At|On|Back|Any|Anytime|This|The|It|I|Cell|Phone|Number|To|For|If|When)\b)[A-Z][a-z]+(?:\s[A-Z][a-z]+)?\s*(?:at|on|@|:|-|,)?\s*$/,
];
const THEIRS_AFTER = [
  new RegExp("^[\\s,;:()-]{0,4}(?:is |that['\\u2019]?s |it['\\u2019]?s |this is )?(?:my |the |his |her )?" + FAMILY, 'i'),
  /^[^\n]{0,60}\b(?:(?:his|her|their)\s+(?:name|number|cell|phone)\b|ask for\b)/i,
];
const MINE_BEFORE = /\b(?:my|mine|me|i['\u2019]?m|i am|us|mi)\b[^.!?\n]{0,30}$/i;
const CELL_BEFORE = /(?:^|[\s|,(])(?:c|m|cell|cel|mobile|celular)\)?\s*(?:phone|number|#|no\.?)?\s*[:.#-]?\s*(?:is\s*)?$/i;
const MINE_AFTER = /^[\s,;:.()-]{0,4}(?:is (?:my|mine)|(?:my )?(?:cell|mobile)\b|that['\u2019]?s (?:my|mine)|this is my)/i;
const LINE_BEFORE = [
  /\b(?:office|work|land ?line|home|house|business|store|shop|desk|fax|reception|oficina|trabajo)\s*(?:phone|number|line|#)\s*(?:is|at|:|-)?\s*$/i,
  /\b(?:office|work|land ?line|home|business|fax|oficina|trabajo)\s*(?:is|:|-)\s*$/i,
  /(?<!\b(?:at|to|from|my|the|a|off|of|your)\s)\b(?:office|work|land ?line|home|business|fax|oficina|trabajo)\s*$/i,
  /(?:^|[\s|(])[owhf]\s*[).:]\s*$/i,
];
const LINE_AFTER = /^\s*(?:,?\s*(?:ext\.?|extension|x)\s*\d|[(,-]?\s*(?:is (?:my |the |an? )?)?(?:office|work|land ?line|home|fax|desk|business)\s*(?:phone|number|line)?\s*(?:[),.\n]|$))/i;
const TOLL_FREE = /^8(?:00|22|33|44|55|66|77|88)/;
// "...the day of the appointment", "...when the job is done": who to call then, not who is texting.
const LATER = /^[\s,.;:)-]{0,4}(?:(?:on )?the day of|if needed|for pick ?up|when (?:done|finished|ready|complete)|(?:when|once|after|before)\s[^.!?\n]{0,40}\b(?:done|completed?|finished|ready|arriv\w+|get (?:here|there|close)|(?:is|are|you[' ]?re) (?:here|there|close|outside)|on (?:your|the) way)\b)/i;

const GIFT = /\b(?:gift|present|surprise|surprising|regalo|sorpresa)\b(?!\s*(?:card|cert))/i;
const ASKED_YOURS = /\byour\s+(?:(?:own|real|best|good|personal|direct|mobile|cell|10-digit|full|phone|contact)\s+){0,3}(?:cell|mobile|phone|number)\b|\b(?:reach|text|contact|call) you\b/i;
const ASKED_NUMBER = /\b(?:cell|mobile|phone|number|digits?)\b[^.!?]{0,90}\?|\b(?:check|send|share|type|need|get)\b[^.!?]{0,40}\b(?:cell|mobile|phone|number)\b/i;
const ASKED_HERS = /\b(?:his|her|their)\s+(?:[\w-]+\s+){0,2}(?:number|cell|phone|mobile)\b/i;
const ASKED_NAME = /\b(?:[Nn]umber|[Cc]ell|[Pp]hone|[Mm]obile)\s+for\s+(?!(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b|(?:Matrix|Google|You|Your|The|This|Our|Us|A|An)\b)[A-Z][a-z]+/;
const FIX = /\b(?:sorry|typo|oops|whoops|my bad|meant|should|correction|wrong|mistyped|messed up|instead|actually|not|better|best|new|use|rather|prefer)\b|\*/i;
const TAKES_BACK = /\b(?:sorry|typo|oops|whoops|my bad|meant|mistyped|messed up|wrong (?:number|digit|one)|correction|instead)\b/i;
const PART_FIX = /\b(?:typo|oops|whoops|meant|mistyped|wrong (?:number|digit|one)|last (?:four|4|two|2|digits?)|should (?:be|end)|ends? (?:in|with)|(?:not|isn['\u2019]?t) my number|correction)\b|\*\s?\d|\d\s?\*/i;
const PHONE_ISH = /\b(?:number|cell|phone|digits?)\b|(?:^|[^\d$:.])(?!(?:19|20)\d\d(?!\d))(?:\d{3}[ .-]?)?\d{4}(?![\d:])/i;

const WRONG = /\bwrong (?:number|person|#)|\b(?:don['\u2019]?t|do not) know (?:who (?:this|you)|what this|you\b|this (?:number|person))|\b(?:never|did ?n['\u2019]?t|did not) (?:contact|ask|request|reach|message|sign|text|inquir)|\bn[uú]mero equivocado/i;
const STOP = /^\s*(?:stop|stopall|unsubscribe)[\s.!]*$/i;
const GOT_IT = /^(?:delivered|read|opened|clicked)$/;
// A failed text that is about our account or the carrier, not about their number.
const OUR_FAULT = /limit|not allowed|balance|campaign|brand|a2p|regist|suspend|paus|try again|spam|filter|violation|opt(?:ed)?[- ]?out|dnd|disturb/i;

const tenDigits = (n) => {
  const d = String(n || '').replace(/\D/g, '');
  return d.length === 11 && d[0] === '1' ? d.slice(1) : d;
};
const callable = (d) => /^[2-9]\d\d[2-9]\d{6}$/.test(d) && !/^\d11|^\d{3}\d11|^(\d)\1{9}$|^(?:555|37|96)/.test(d);

// What the customer typed, without Google's wrapper. null = this text didn't come from Google.
function googleText(body) {
  const s = String(body || ''), i = s.indexOf('Message:');
  return /via Google Local Services Ads/i.test(s) && i >= 0 ? s.slice(i + 8) : null;
}

function plain(s) {
  return String(s || '').normalize('NFKC')
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufe0f\u20e3]/g, '') // invisible marks that ride along when a number is pasted
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' | ')
    .replace(/\S+@\S+\.\S+/g, ' | ')
    .replace(/[^\S\n]+/g, ' ');
}

// Every phone number in one text, with what the words around it say about whose it is.
function numbersIn(text) {
  const s = plain(text), found = [];
  let m, from = 0;
  PHONE.lastIndex = 0;
  while ((m = PHONE.exec(s))) {
    const n = m[2] + m[3] + m[4], start = m.index + m[1].length, end = m.index + m[0].length;
    if (callable(n)) { found.push({ n, start, end, lead: s.slice(from, start) }); from = end; }
  }
  return found.map((x, i) => {
    const before = x.lead.split(/[.!?]\s|\n/).pop();
    let after = s.slice(x.end, i + 1 < found.length ? found[i + 1].start : undefined);
    // "816... or my husband's 913...": words between two numbers belong to the second one,
    // unless something splits them ("816... cell, 913... work", "816... (wife) 913...").
    if (i + 1 < found.length) after = (after.match(/^(\s*\([^)]*\)|[^,;\n|]*?(?=[,;\n|]|\b(?:or|and|y|o)\b))/i) || [''])[0];
    const family = before.match(FAMILY_BEFORE);
    const theirs = Boolean(family && !NOT_ABOUT_THE_PHONE.test(family[1])) || THEIRS_BEFORE.some((r) => r.test(before)) || THEIRS_AFTER.some((r) => r.test(after));
    const cell = CELL_BEFORE.test(before);
    return {
      n: x.n,
      theirs,
      line: TOLL_FREE.test(x.n) || LINE_AFTER.test(after) || (!cell && LINE_BEFORE.some((r) => r.test(before))),
      mine: !theirs && (cell || MINE_BEFORE.test(before) || MINE_AFTER.test(after)),
      later: LATER.test(after),
    };
  });
}

// GoHighLevel names a text's type and puts the two numbers on it. The way it stores them, and
// every text from before December 2026, has only a type number, with the numbers under "meta".
const isText = (m) => (m.messageType ? /SMS/.test(m.messageType) : m.type === 2);
const numberOn = (m, side) => tenDigits(m[side] || (m.meta || {})[side]);

// GoHighLevel's messages, in any order -> the facts the rules need, oldest first.
function readChat(messages) {
  const texts = messages
    .filter((m) => isText(m) && (m.direction === 'inbound' || m.direction === 'outbound'))
    .map((m) => {
      const typed = m.direction === 'inbound' ? googleText(m.body) : null;
      return {
        who: m.direction === 'outbound' ? 'us' : typed == null ? 'cell' : 'google',
        num: numberOn(m, m.direction === 'outbound' ? 'to' : 'from'),
        body: typed == null ? String(m.body || '') : typed,
        at: +new Date(m.dateAdded),
        got: GOT_IT.test(m.status || ''),
        failed: /^(?:failed|undelivered)$/.test(m.status || ''),
        error: typeof m.error === 'string' ? m.error : JSON.stringify(m.error || ''),
      };
    })
    .sort((a, b) => a.at - b.at);
  const google = [...new Set(texts.filter((t) => t.who === 'google' && t.num).map((t) => t.num).reverse())]; // newest first
  const heard = new Set(), bad = new Map(), sent = {};
  texts.forEach((t) => {
    if (t.who === 'cell' && t.num !== OUR_LINE && !google.includes(t.num)) {
      if (!heard.has(t.num) && WRONG.test(t.body)) bad.set(t.num, { why: 'says wrong number', at: t.at });
      else if (!bad.has(t.num)) heard.add(t.num);
    }
    if (t.who === 'us' && t.num) (sent[t.num] = sent[t.num] || []).push(t);
  });
  Object.entries(sent).forEach(([n, all]) => {
    const last = all[all.length - 1];
    if (last.failed && !OUR_FAULT.test(last.error) && !heard.has(n) && !bad.has(n) && !all.some((t) => t.got)) bad.set(n, { why: "can't get texts", at: last.at });
  });
  return { texts, google, heard, bad, sent, stopped: texts.some((t) => t.who !== 'us' && STOP.test(t.body)) };
}

// { number } when there is exactly one number it can be, otherwise { why, maybe }.
// `typed` is every number they wrote on Google, in the order they wrote them.
function readCell(chat) {
  const ours = new Set([OUR_LINE, ...chat.google]), typed = [], doubted = new Map();
  let pick = null, doubt = null, gift = false, asked = '';
  chat.texts.forEach((t) => {
    if (t.who === 'us') {
      // A number we said first is ours or a guess, not something they gave us.
      numbersIn(t.body).forEach((x) => { if (!typed.includes(x.n)) ours.add(x.n); });
      if (t.body.trim()) asked = t.body;
      return;
    }
    if (t.who !== 'google') return;
    if (GIFT.test(t.body)) gift = true;
    const all = numbersIn(t.body).filter((x) => !ours.has(x.n));
    all.forEach((x) => { if (!typed.includes(x.n)) typed.push(x.n); });
    const askedYours = ASKED_YOURS.test(asked), askedAgain = ASKED_NUMBER.test(asked);
    const askedOther = !askedYours && (ASKED_HERS.test(asked) || ASKED_NAME.test(asked));
    // A later number only takes over when they're fixing the first one, we asked again, or they call it theirs.
    const takesOver = (x) => x.n !== pick.n && (FIX.test(t.body) || askedAgain || (x.mine && !pick.mine));
    const ok = all.filter((x) => {
      const bad = chat.bad.get(x.n);
      const why = bad ? bad.why
        : x.theirs || (!x.mine && (askedOther || (x.later && !askedAgain))) ? "may be someone else's"
          : x.line ? 'looks like an office or home line'
            : x.mine || askedYours ? ''
              : gift ? 'may be for a gift, so it might not be theirs' : doubted.get(x.n) || '';
      if (!why) return true;
      if (!bad) doubted.set(x.n, why);
      // They swapped the first number for one we can't use: don't fall back to the first.
      if (pick && x.n !== pick.n && (bad ? takesOver(x) : TAKES_BACK.test(t.body))) pick = null;
      if (!pick) doubt = { why, maybe: x.n, bad: Boolean(bad), again: Boolean(bad && t.at > bad.at) };
      return false;
    });
    const mine = ok.filter((x) => x.mine), sure = [...new Map((mine.length ? mine : ok).map((x) => [x.n, x])).values()];
    if (sure.length > 1) {
      if (!pick) doubt = { why: 'is one of two numbers they gave', maybe: sure[0].n };
    } else if (sure.length === 1) {
      const x = sure[0];
      if (!pick || takesOver(x)) { pick = x; doubt = null; }
    } else if (pick && !all.length && PART_FIX.test(t.body) && PHONE_ISH.test(plain(t.body))) {
      doubt = { why: 'may have a typo, they wrote back about it', maybe: pick.n };
      pick = null;
    }
  });
  // They already texted us from it: nothing beats that.
  const proven = chat.texts.filter((t) => t.who === 'cell' && chat.heard.has(t.num) && callable(t.num)).pop();
  if (proven) return { number: proven.num, typed };
  return pick ? { number: pick.n, typed } : { ...doubt, typed };
}

// ---- Acting on it ----

const nice = (n) => '(' + n.slice(0, 3) + ') ' + n.slice(3, 6) + '-' + n.slice(6);
const clock = (ms) => new Date(ms).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' ');
const within = (minutes, status) => Array.from({ length: minutes + 1 }, (_, k) => clock(Date.now() - k * 60000)).some((c) => status.endsWith(c));
const pause = (ms) => new Promise((go) => setTimeout(go, ms));
const field = (contact, key) => String(((contact.customFields || []).find((f) => f.id === FIELD[key]) || {}).value || '');
const seconds = (contact, ...drop) => (contact.additionalPhones || []).filter((p) => p && p.phone && !drop.includes(tenDigits(p.phone)));
const numbers = (contact) => [tenDigits(contact.phone), ...seconds(contact).map((p) => tenDigits(p.phone)).sort()].join();

function caller(token) {
  return async (method, path, data) => {
    const url = new URL(GHL + path);
    if (method === 'GET') Object.entries(data || {}).forEach(([k, v]) => url.searchParams.set(k, v));
    const ask = {
      method,
      headers: { Authorization: 'Bearer ' + token, Version: '2021-07-28', 'Content-Type': 'application/json' },
      ...(method === 'GET' ? {} : { body: JSON.stringify(data) }),
    };
    // A hiccup on their side gets two more tries. Safe for saves too: they set exact values.
    for (let tries = 1; ; tries++) {
      const r = await fetch(url, ask);
      if (r.ok) return r.json();
      if (tries === 3 || (r.status !== 429 && r.status < 500)) throw Object.assign(new Error('GoHighLevel said ' + r.status), { status: r.status });
      await pause(tries * 500);
    }
  };
}

async function load(api, id) {
  const [{ contact }, found] = await Promise.all([
    api('GET', '/contacts/' + id),
    api('GET', '/conversations/search', { locationId: LOCATION, contactId: id, limit: 5 }),
  ]);
  if (!contact || contact.locationId !== LOCATION) return null;
  const messages = [];
  for (const c of (found.conversations || []).filter((x) => x.contactId === id)) {
    let before = '';
    for (let page = 0; page < 5; page++) {
      const { messages: r } = await api('GET', '/conversations/' + c.id + '/messages', { limit: 100, ...(before && { lastMessageId: before }) });
      messages.push(...(r.messages || []));
      if (!r.nextPage) break;
      before = r.lastMessageId;
    }
  }
  const chat = readChat(messages), main = tenDigits(contact.phone), sms = (contact.dndSettings || {}).SMS || {};
  const onGoogle = !main || chat.google.includes(main), last = (chat.sent[main] || []).slice(-1)[0];
  return {
    contact, chat, main, onGoogle, numbers: numbers(contact), status: field(contact, 'status'), step: field(contact, 'step'),
    // One text that can't be delivered makes GoHighLevel block ALL texts to the contact, the
    // Google ones too. We undo only that, never a customer's own STOP.
    blocked: sms.status === 'active' && /TWILIO_ERROR/i.test(sms.message || ''),
    mainWorks: onGoogle || !(last && last.failed),
  };
}

// Saves our fields and, when `phones` is given, the whole phone list: the first is the main
// one. GoHighLevel replaces the list, so every number that should stay has to be in it.
async function save(api, lead, fields, phones) {
  const path = '/contacts/' + lead.contact.id, change = {};
  // Two checks can land in the same second, and people edit contacts too. If anything we decided
  // on has changed since we read it, start over (see the handler) instead of saving on top of it.
  const { contact: now } = await api('GET', path);
  if (numbers(now) !== lead.numbers || field(now, 'status') !== lead.status || field(now, 'step') !== lead.step) {
    throw Object.assign(new Error('changed while we were reading'), { startOver: true });
  }
  const word = fields.status && fields.status !== lead.status ? stepFor(fields.status) : fields.step;
  // The same word twice isn't a change and would start nothing, so blank it here and set it right after.
  const twice = Boolean(word) && word === lead.step;
  if (word !== undefined) fields = { ...fields, step: twice ? '' : word };
  if (Object.keys(fields).length) change.customFields = Object.entries(fields).map(([k, v]) => ({ id: FIELD[k], fieldValue: v }));
  if (phones) {
    const list = phones.map((p) => (typeof p === 'string' ? { phone: p[0] === '+' ? p : '+1' + p } : p));
    change.phone = list[0].phone;
    change.additionalPhones = list.slice(1, 11).map(({ phone, phoneLabel }) => (phoneLabel ? { phone, phoneLabel } : { phone }));
  }
  if (lead.blocked && (phones || lead.mainWorks)) change.dndSettings = { SMS: { status: 'inactive', message: '', code: '' } };
  await api('PUT', path, change);
  if (twice) await api('PUT', path, { customFields: [{ id: FIELD.step, fieldValue: word }] });
  Object.assign(lead, fields.status && { status: fields.status }, word !== undefined && { step: word }, phones && { main: tenDigits(change.phone), numbers: numbers(change) }, change.dndSettings && { blocked: false });
}

// False when GoHighLevel won't take a number: another contact has it, or it isn't a real one.
async function trySave(api, lead, fields, phones) {
  try { await save(api, lead, fields, phones); return true; } catch (e) {
    if (e.status === 400 || e.status === 422) return false;
    throw e;
  }
}

async function tellTeam(api, lead, why) {
  if (lead.status !== 'Check: ' + why) await save(api, lead, { status: 'Check: ' + why });
  return 'told the team';
}

// Google's number is the main one again (or still). The list is written even when it looks right
// already: another check may have moved it in the same second.
async function backToGoogle(api, lead, why) {
  const { contact, chat, main, onGoogle } = lead, g = chat.google[0], bad = onGoogle ? null : chat.bad.get(main);
  const rest = seconds(contact, g, main);
  // An older Google number stays on the contact. So does one that can't get texts: it may still ring. A stranger's doesn't.
  if (main && main !== g && (onGoogle || (bad && bad.why !== 'says wrong number'))) rest.push(main);
  const fields = bad ? { cell: '', status: 'Back to Google: ' + nice(main) + ' ' + bad.why } : { status: 'Check: ' + why };
  if (!(await trySave(api, lead, fields, [g, ...rest]))) return tellTeam(api, lead, bad ? nice(main) + ' ' + bad.why : why);
  return onGoogle ? 'told the team' : 'back to Google';
}

// The main phone is already a real number: we moved it, or someone on the team did.
async function settle(api, lead) {
  const { contact, chat, main, status } = lead, sent = chat.sent[main] || [];
  if (chat.bad.has(main)) return backToGoogle(api, lead);
  const got = chat.heard.has(main) || sent.some((t) => t.got), waiting = status.startsWith('Texting ');
  const ours = /^(?:Texting|On their cell)/.test(status) && status.includes(nice(main));
  if (!got && waiting && !within(4, status)) {
    const last = sent[sent.length - 1];
    if (last && last.failed) return tellTeam(api, lead, 'our text to ' + nice(main) + ' was blocked');
    if (!last && status.startsWith('Texting again')) return tellTeam(api, lead, 'our text to ' + nice(main) + ' never went out');
    if (!last) { // a dead number they gave first can block the hello to this one, so send it once more
      await save(api, lead, { status: 'Texting again ' + nice(main) + ', ' + clock(Date.now()) });
      return 'texting again';
    }
  }
  const missing = !seconds(contact).some((p) => tenDigits(p.phone) === chat.google[0]);
  // Moved by a person: say so, and never undo it.
  const next = !ours ? 'Moved by hand to ' + nice(main) : got ? 'On their cell: ' + nice(main) : status;
  const did = !ours ? 'moved by hand' : got ? 'on their cell' : 'waiting to hear';
  // The Google number belongs on this contact too. If another contact has it, leave it there.
  if (missing && (await trySave(api, lead, { google: nice(chat.google[0]), status: next }, [contact.phone, chat.google[0], ...seconds(contact, main)]))) return did;
  if (next !== status) await save(api, lead, { status: next });
  return did;
}

async function run(api, lead, step) {
  if (!lead.chat.google.length) {
    if (lead.step) await save(api, lead, { step: '' }); // somebody set it by hand; nothing to do here
    return 'not a Google text lead';
  }
  const did = await decide(api, lead, step);
  // A status without its step word: an earlier save was cut off halfway, so nothing has started yet.
  if (!lead.step && stepFor(lead.status)) await save(api, lead, { step: stepFor(lead.status) });
  // An open move has to end, or the double check would never stop. After 15 quiet minutes it's
  // either fine without a receipt, or a person should look.
  if (!OPEN.test(lead.status) || within(15, lead.status)) return did;
  if (lead.onGoogle) return tellTeam(api, lead, 'the move to their cell never finished');
  await save(api, lead, { status: 'On their cell: ' + nice(lead.main) + ', no receipt yet' });
  return 'on their cell, no receipt';
}

async function decide(api, lead, step) {
  const { contact, chat, main, status, onGoogle } = lead, g = chat.google[0];
  if (chat.stopped) return /^(?:Moving|Texting|On their cell)/.test(status) ? tellTeam(api, lead, "they texted STOP, so don't text them") : 'they said stop';

  if (lead.blocked && lead.mainWorks) await save(api, lead, {}); // an older number caused the block
  const r = readCell(chat);
  // Only move a contact off Google's number, or off a number WE moved it to that never
  // answered. Any other main phone was somebody's choice.
  const canUndo = !onGoogle && /^(?:Texting|On their cell)/.test(status) && status.includes(nice(main)) && r.typed.includes(main) && !chat.heard.has(main);
  if (!onGoogle && (main === r.number || !canUndo)) return settle(api, lead);
  // Not sure: a person decides, with the chat on Google.
  const ask = (why) => (onGoogle && status === 'Check: ' + why ? 'told the team' : backToGoogle(api, lead, why));

  if (!r.number) {
    if (!onGoogle) return ask(nice(main) + ' ' + (r.why || 'may not be theirs'));
    if (r.bad && !r.again) return 'waiting for a new number';
    if (r.why) return ask(nice(r.maybe) + ' ' + r.why);
    const saved = tenDigits(field(contact, 'cell'));
    if (saved.length === 10 && !chat.google.includes(saved)) return ask('the AI saved ' + nice(saved) + ', but they never typed it out');
    return 'no number yet';
  }

  // The AI saved a number they typed after ours: two opinions, so a person decides.
  const saved = tenDigits(field(contact, 'cell'));
  if (r.typed.indexOf(saved) > r.typed.indexOf(r.number) && !chat.bad.has(saved) && !chat.heard.has(r.number)) {
    return ask('they gave ' + nice(r.number) + ' and ' + nice(saved));
  }
  const taken = (await api('GET', '/contacts/search/duplicate', { locationId: LOCATION, number: '+1' + r.number })).contact;
  if (taken && taken.id !== contact.id) {
    const who = [taken.firstName, taken.lastName].filter(Boolean).join(' ');
    return ask(nice(r.number) + ' is already on another contact' + (who ? ' (' + who + ')' : '') + ', so text them there');
  }

  const rest = seconds(contact, r.number, g, ...(onGoogle ? [] : [main]));
  if (onGoogle && main && main !== g) rest.push(main); // an older Google number
  const fields = { cell: nice(r.number), google: nice(g) }, told = status.startsWith('Moving to ' + nice(r.number));
  // Told them on Google minutes ago and it still hasn't moved: finish it, don't tell them twice.
  const go = step === 'switch' ? status.startsWith('Moving to ') : told && !within(4, status);
  if (!go) {
    if (onGoogle && told) return 'already moving';
    // It already failed once and the team knows. Trying again would only text the customer again.
    if (/^Check: (?:GoHighLevel would not take|the move to) /.test(status) && status.includes(nice(r.number))) return 'told the team';
    // The automation tells them on Google first, so Google has to be the main phone until then.
    if (await trySave(api, lead, { ...fields, status: 'Moving to ' + nice(r.number) + ', ' + clock(Date.now()) }, [g, ...rest])) return 'moving';
    return tellTeam(api, lead, 'could not put ' + nice(g) + ' back as the main number');
  }
  if (!(await trySave(api, lead, { ...fields, status: 'Texting ' + nice(r.number) + ', ' + clock(Date.now()) }, [r.number, g, ...rest]))) {
    return tellTeam(api, lead, 'GoHighLevel would not take ' + nice(r.number) + ' as their number');
  }
  let now;
  for (let look = 1; look <= 3; look++) {
    now = (await api('GET', '/contacts/' + contact.id)).contact;
    if (tenDigits(now.phone) === r.number && seconds(now).some((p) => tenDigits(p.phone) === g)) return 'switched';
    await pause(look * 500);
  }
  if (field(now, 'status') !== lead.status) return 'somebody else changed it';
  Object.assign(lead, { main: tenDigits(now.phone), numbers: numbers(now) });
  return tellTeam(api, lead, 'the move to ' + nice(r.number) + " didn't stick");
}

// What the rules make of a chat, with nothing saved and nothing sent. `mark` is a remainder:
// enough to check it against a number we already have, useless for finding one out.
function look({ chat, onGoogle }) {
  const r = readCell(chat);
  return { did: 'only looked', texts: chat.texts.length, google: chat.google.length, typed: r.typed.length, onGoogle, stopped: chat.stopped, why: r.why || '', mark: r.number ? Number(r.number) % 997 : -1 };
}

const reply = (statusCode, obj) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { ok: false, error: 'POST only' });
  let body;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body;
    body = JSON.parse(raw || '{}') || {};
  } catch (e) { return reply(400, { ok: false, error: 'not JSON' }); }
  const id = String(body.contact_id || ''), step = String((body.customData || {}).step || 'check');
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return reply(400, { ok: false, error: 'no contact' });
  if (!['check', 'switch', 'look'].includes(step)) return reply(400, { ok: false, error: 'unknown step' });
  const token = process.env.GHL_TOKEN;
  if (!token) return reply(500, { ok: false, error: 'GHL_TOKEN not configured' });
  try {
    const api = caller(token);
    for (let go = 1; ; go++) {
      const lead = await load(api, id);
      if (!lead) return reply(403, { ok: false, error: 'contact not found' });
      if (step === 'look') return reply(200, { ok: true, ...look(lead) });
      try {
        return reply(200, { ok: true, did: await run(api, lead, step) }); // no names or numbers: this address is public
      } catch (e) { if (!e.startOver || go === 4) throw e; }
      await pause(go * 300);
    }
  } catch (e) {
    return reply(502, { ok: false, error: e.status ? e.message : 'could not finish' });
  }
};
