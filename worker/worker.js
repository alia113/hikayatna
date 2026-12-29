// حكايتنا · Worker API
// KV layout:
//   f/<fid>              family
//   m/<fid>/<mid>        member
//   w/<fid>/<nnn>        week
//   q/<fid>/<nnn>        question for that week
//   a/<fid>/<nnn>        elder answer for that week
//   v/<fid>/<nnn>/<vid>  family voice ("وأنا أتذكر")
//   t/<token>            {fid, mid, kind}
//   au/<key>             audio bytes

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,X-Duration,X-Mime',
  'Access-Control-Max-Age': '86400',
};

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS, ...extra },
  });
}
const bad = (msg, status = 400) => json({ error: msg }, status);

function rnd(n = 16) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const pad = (n) => String(n).padStart(3, '0');

async function getJSON(env, key) {
  const v = await env.KV.get(key, 'json');
  return v || null;
}
async function putJSON(env, key, val) {
  await env.KV.put(key, JSON.stringify(val));
}
async function listKeys(env, prefix) {
  const out = [];
  let cursor;
  do {
    const r = await env.KV.list({ prefix, cursor });
    out.push(...r.keys.map((k) => k.name));
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return out.sort();
}

// ---------- Arabic helpers ----------
const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
function normAr(s) {
  return String(s || '')
    .replace(DIACRITICS, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const STOP = new Set(['كان','كانت','كانو','في','على','عن','من','انا','هو','هي','هذا','هاد','هاي','مرة','يوم','لما','لان','بس','كل','شي','شو','واحد','واحدة','كتير','منيح','هيك','هناك','هون','ولا','ما','لا','ثم','بعد','قبل','عند','عندنا','عندها']);
function topicOf(quote) {
  const words = normAr(quote).split(' ').filter(Boolean);
  const kept = [];
  for (const w of words) {
    if (kept.length === 0 && STOP.has(w)) continue;
    kept.push(w);
    if (kept.length === 2) break;
  }
  return (kept.length ? kept : words.slice(0, 2)).join(' ') || 'حكايتها';
}
const BANNED = /موت|مات|ميت|جناز|قبر|مرض|مريض|دوا|عملي[ةه]|سياس|انتخاب|حكوم|فلوس|مصاري|قروش|دين|خلاف|خناق|مشكل|حرب|طلاق/;

function checkCandidate(text, quote, transcriptNorm) {
  const t = String(text || '').trim().replace(/^["«»\s]+|["«»\s]+$/g, '').replace(/\?/g, '؟');
  if (!t) return { ok: false, why: 'فاضي' };
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length >= 12) return { ok: false, why: 'طويل' };
  if (/^هل\b/.test(t)) return { ok: false, why: 'يبدأ بـ«هل»' };
  if (MSA.test(t)) return { ok: false, why: 'فصحى مش لهجة' };
  if (BANNED.test(t)) return { ok: false, why: 'موضوع ممنوع' };
  const q = String(quote || '').trim();
  if (transcriptNorm) {
    if (!q || normAr(q).length < 6) return { ok: false, why: 'بلا مقتطف' };
    if (!transcriptNorm.includes(normAr(q))) return { ok: false, why: 'المقتطف مش موجود حرفياً' };
  }
  return { ok: true, text: t, quote: q };
}

function parseJSONArray(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = s.indexOf('[');
  const end = s.lastIndexOf(']');
  if (start === -1 || end === -1) return null;
  try {
    const arr = JSON.parse(s.slice(start, end + 1));
    return Array.isArray(arr) ? arr : null;
  } catch {
    return null;
  }
}

// ---------- auth ----------
async function resolveToken(env, token) {
  if (!token) return null;
  return await getJSON(env, 't/' + token);
}

// ---------- question engine ----------
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/qwen/qwen2.5-72b-instruct', '@cf/meta/llama-3.1-8b-instruct'];

const DIALECT_HINT = {
  'نابلسي': '«مين كان يصلّحه؟» · «وين كانوا يقعدوا؟» · «شو كان بصير بالليل؟»',
  'مصري': '«مين كان بيصلّحه؟» · «فين كانوا يقعدوا؟» · «إيه اللي كان بيحصل بالليل؟»',
  'خليجي': '«منو كان يصلحه؟» · «وين كانوا يقعدون؟» · «شصار بالليل؟»',
  'شامي': '«مين كان يصلّحو؟» · «وين كانوا يقعدوا؟» · «شو صار بالليل؟»',
};
const MSA = /\b(ما هي|ما هو|ماذا|لماذا|أين|متى|الذي|التي|هل)\b/;

function buildPrompt({ name, age, city, dialect, transcript }) {
  return `إنت كاتب أسئلة لعيلة عربية. عندك جواب واحد من ${name}، ${age} سنة، من ${city}، بلهجة ${dialect}.

الجواب:
"""
${transcript}
"""

المطلوب: ٣ أسئلة مختلفة، كل واحد بيسأل عن تفصيل واحد مذكور حرفياً بالجواب.

الشروط:
- اللهجة ${dialect}، مش فصحى.
- أقل من ١٢ كلمة.
- سؤال مفتوح، ما بيبدأش بـ«هل».
- ممنوع: الموت، المرض، السياسة، الفلوس، الخلافات.
- ممنوع سؤال عام («حدثنا عن طفولتك»).
- كل سؤال معاه المقتطف الحرفي اللي اتبنى عليه.
- كلمات ${dialect} نفسها، مش فصحى. أمثلة على لهجة ${dialect}: ${(DIALECT_HINT[dialect] || '')}

رجّع JSON بس:
[{"text": "...", "quote": "..."}]`;
}

function buildStarterPrompt({ name, age, city, dialect }) {
  return `إنت كاتب أسئلة لعيلة عربية. هاد أول سؤال لـ${name}، ${age} سنة، من ${city}، بلهجة ${dialect}. ما في جواب سابق، فالسؤال بيسأل عن شي ملموس من البيت أو الغرفة أو الزقاق أو صوت من المطبخ.

المطلوب: ٣ أسئلة بداية مختلفة، كل واحد بيسأل عن شي ملموس واحد.

الشروط:
- اللهجة ${dialect}، مش فصحى.
- أقل من ١٢ كلمة.
- سؤال مفتوح، ما بيبدأش بـ«هل».
- ممنوع: الموت، المرض، السياسة، الفلوس، الخلافات.
- ممنوع سؤال عام («حدثنا عن طفولتك»).
- كلمات ${dialect} نفسها، مش فصحى. أمثلة على لهجة ${dialect}: ${(DIALECT_HINT[dialect] || '')}

رجّع JSON بس:
[{"text": "...", "quote": ""}]`;
}

async function askModel(env, prompt) {
  let lastErr = null;
  for (const model of MODELS) {
    try {
      const res = await env.AI.run(model, {
        messages: [
          { role: 'system', content: 'إنت بترجع JSON بس، بلا أي كلام تاني.' },
          { role: 'user', content: prompt },
        ],
        max_tokens: 900,
        temperature: 0.7,
      });
      let raw =
        (res && (res.response ||
          (res.choices && res.choices[0] && res.choices[0].message && res.choices[0].message.content) ||
          (res.result && res.result.response))) ||
        (typeof res === 'string' ? res : '');
      if (raw && typeof raw === 'object') return { model, text: JSON.stringify(raw), parsed: raw };
      if (raw && String(raw).trim()) return { model, text: String(raw), parsed: null };
      lastErr = 'رد فاضي من ' + model;
    } catch (e) {
      lastErr = model + ': ' + (e && e.message ? e.message : String(e));
    }
  }
  throw new Error('تعذّر توليد الأسئلة: ' + lastErr);
}

async function generateCandidates(env, family, elder, transcript) {
  const starter = !transcript || normAr(transcript).length < 12;
  const ctx = {
    name: elder.name,
    age: elder.birthYear ? String(new Date().getFullYear() - Number(elder.birthYear)) : '٧٨',
    city: elder.city || 'نابلس',
    dialect: family.dialect || 'نابلسي',
    transcript,
  };
  const prompt = starter ? buildStarterPrompt(ctx) : buildPrompt(ctx);
  const tnorm = starter ? '' : normAr(transcript);
  let lastWhy = [];
  const raws = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const { model, text, parsed } = await askModel(env, prompt);
    raws.push({ model, text: String(text).slice(0, 1200) });
    let arr = null;
    if (Array.isArray(parsed)) arr = parsed;
    else if (parsed && Array.isArray(parsed.candidates)) arr = parsed.candidates;
    else if (parsed && Array.isArray(parsed.questions)) arr = parsed.questions;
    else arr = parseJSONArray(text);
    if (!arr) { lastWhy.push('رد مش JSON'); continue; }
    const ok = [];
    const seen = new Set();
    for (const c of arr) {
      const r = checkCandidate(c.text, c.quote, tnorm);
      if (!r.ok) { lastWhy.push(r.why); continue; }
      const key = normAr(r.text);
      if (seen.has(key)) continue;
      seen.add(key);
      ok.push({ text: r.text, quote: r.quote, topic: starter ? '' : topicOf(r.quote) });
      if (ok.length === 3) break;
    }
    if (ok.length === 3) return { candidates: ok, starter, model };
    lastWhy.push('طلع ' + ok.length + ' سؤال مقبول من ٣');
  }
  return { candidates: [], starter, raws, error: 'الفحص الآلي رفض الأسئلة: ' + [...new Set(lastWhy)].join(' · ') };
}

// ---------- transcription ----------
function b64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

async function transcribe(env, fid, weekNumber) {
  const akey = `a/${fid}/${pad(weekNumber)}`;
  const ans = await getJSON(env, akey);
  if (!ans) return;
  try {
    const buf = await env.KV.get(ans.audioKey, 'arrayBuffer');
    if (!buf) throw new Error('الصوت مش موجود بالتخزين');
    const payload = b64(buf);
    let out = null, used = null, err = null;
    for (const model of ['@cf/openai/whisper-large-v3-turbo', '@cf/openai/whisper']) {
      try {
        out = await env.AI.run(model, { audio: payload });
        used = model;
        break;
      } catch (e) {
        err = model + ': ' + (e && e.message ? e.message : String(e));
      }
    }
    if (!out) throw new Error(err || 'فشل التفريغ');
    const text = (out.text || '').trim();
    const live = (await getJSON(env, akey)) || ans;
    if (live.transcriptEditedBy) {
      ans.transcript = live.transcript;
      ans.transcriptEditedBy = live.transcriptEditedBy;
      ans.transcriptEditedAt = live.transcriptEditedAt;
      if (!ans.transcriptOriginal) ans.transcriptOriginal = live.transcriptOriginal || text;
    }
    const alreadyEdited = !!(live.transcriptEditedBy || ans.transcriptEditedBy);
    const segments = Array.isArray(out.segments)
      ? out.segments.map((s) => ({ start: s.start, end: s.end, text: (s.text || '').trim() }))
      : [];
    if (!alreadyEdited) {
      ans.transcript = text;
      ans.transcriptOriginal = text;
    } else if (!ans.transcriptOriginal) {
      ans.transcriptOriginal = text;
    }
    ans.segments = segments;
    ans.status = (ans.transcript || text) ? 'transcribed' : 'empty';
    ans.transcribedAt = new Date().toISOString();
    ans.sttModel = used;
    if (!ans.title) ans.title = topicOf(text) || 'حكاية الأسبوع';
    await putJSON(env, akey, ans);
  } catch (e) {
    ans.status = 'failed';
    ans.sttError = String((e && e.message) || e);
    await putJSON(env, akey, ans);
  }
}

// ---------- session payload ----------
async function familyPayload(env, fid) {
  const family = await getJSON(env, 'f/' + fid);
  if (!family) return null;
  let memberIds = family.members;
  if (!Array.isArray(memberIds)) {
    memberIds = (await listKeys(env, `m/${fid}/`)).map((k) => k.split('/').pop());
  }
  const members = (await Promise.all(memberIds.map((mid) => getJSON(env, `m/${fid}/${mid}`)))).filter(Boolean);
  let weekNums = family.weeks;
  if (!Array.isArray(weekNums)) {
    weekNums = (await listKeys(env, `w/${fid}/`)).map((k) => Number(k.split('/').pop()));
  }
  const weeks = [];
  for (const num of weekNums.slice().sort((a, b) => a - b)) {
    const week = await getJSON(env, `w/${fid}/${pad(num)}`);
    if (!week) continue;
    const question = await getJSON(env, `q/${fid}/${pad(num)}`);
    const answer = await getJSON(env, `a/${fid}/${pad(num)}`);
    let voices = Array.isArray(week.voices) ? week.voices : null;
    if (!voices) {
      const voiceKeys = await listKeys(env, `v/${fid}/${pad(num)}/`);
      voices = (await Promise.all(voiceKeys.map((k) => getJSON(env, k)))).filter(Boolean);
    }
    weeks.push({ ...week, question, answer, voices });
  }
  weeks.sort((a, b) => a.number - b.number);
  return { family, members, weeks };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (path === '/api/health') return json({ ok: true, service: 'hikayatna', v: '4', at: new Date().toISOString() });

      // ---- spike 0: throwaway recording test ----
      if (path === '/api/spike/upload' && req.method === 'POST') {
        const mime = req.headers.get('x-mime') || 'audio/mp4';
        const buf = await req.arrayBuffer();
        if (!buf.byteLength) return bad('ما وصل صوت');
        if (buf.byteLength > 12 * 1024 * 1024) return bad('الملف أكبر من ١٢ ميغا', 413);
        const id = rnd(10);
        const ext = mime.includes('webm') ? 'webm' : mime.includes('ogg') ? 'ogg' : mime.includes('mpeg') ? 'mp3' : 'm4a';
        const key = `au/spike/${id}.${ext}`;
        await env.KV.put(key, buf, { metadata: { mime, at: Date.now() } });
        return json({ id, url: `${url.origin}/api/spike/${id}.${ext}`, bytes: buf.byteLength, mime });
      }
      if (path.startsWith('/api/spike/') && req.method === 'GET') {
        const key = 'au/spike/' + path.split('/').pop();
        const { value, metadata } = await env.KV.getWithMetadata(key, 'arrayBuffer');
        if (!value) return bad('مش موجود', 404);
        return new Response(value, {
          headers: { 'Content-Type': (metadata && metadata.mime) || 'audio/mp4', 'Cache-Control': 'public, max-age=3600', ...CORS },
        });
      }

      // ---- create family ----
      if (path === '/api/family' && req.method === 'POST') {
        const b = await req.json();
        const name = String(b.name || '').trim();
        const builderName = String(b.builderName || '').trim();
        const elderName = String(b.elderName || '').trim();
        if (!name || !builderName || !elderName) return bad('ناقص اسم العيلة أو اسمك أو اسم الكبير');
        const fid = rnd(6);
        const year = new Date().getFullYear();
        const family = {
          id: fid,
          name,
          dialect: String(b.dialect || 'نابلسي').trim(),
          yearStart: year,
          createdAt: new Date().toISOString(),
          plan: 'v1',
          code: rnd(3).toUpperCase(),
          templateChoice: null,
          builderId: null,
          elderId: null,
        };
        const mk = async (data) => {
          const mid = rnd(6);
          const member = { id: mid, familyId: fid, createdAt: new Date().toISOString(), joinedAt: null, ...data };
          await putJSON(env, `m/${fid}/${mid}`, member);
          return member;
        };
        const builder = await mk({
          name: builderName,
          relation: String(b.relation || 'ابن').trim(),
          city: String(b.builderCity || '').trim(),
          phone: String(b.builderPhone || '').trim(),
          role: 'voice',
          isOwner: true,
          birthYear: null,
        });
        const elder = await mk({
          name: elderName,
          relation: String(b.elderRelation || 'أمي').trim(),
          city: String(b.elderCity || '').trim(),
          phone: String(b.elderPhone || '').trim(),
          role: 'elder',
          isOwner: false,
          birthYear: b.elderBirthYear ? Number(b.elderBirthYear) : null,
          joinedAt: new Date().toISOString(),
        });
        const elderToken = rnd(16);
        elder.inviteToken = elderToken;
        await putJSON(env, `m/${fid}/${elder.id}`, elder);
        await putJSON(env, 't/' + elderToken, { fid, mid: elder.id, kind: 'elder' });
        family.builderId = builder.id;
        family.elderId = elder.id;
        family.members = [builder.id, elder.id];
        family.weeks = [];
        await putJSON(env, 'f/' + fid, family);
        const builderToken = rnd(20);
        await putJSON(env, 't/' + builderToken, { fid, mid: builder.id, kind: 'member' });
        return json({ family, member: builder, elder, token: builderToken });
      }

      // ---- session ----
      if (path === '/api/session' && req.method === 'GET') {
        const tok = await resolveToken(env, url.searchParams.get('token'));
        if (!tok) return bad('الرابط مش صحيح', 401);
        const data = await familyPayload(env, tok.fid);
        if (!data) return bad('العيلة مش موجودة', 404);
        const me = data.members.find((m) => m.id === tok.mid) || null;
        return json({ ...data, me });
      }

      // ---- add member ----
      if (path === '/api/member' && req.method === 'POST') {
        const b = await req.json();
        const tok = await resolveToken(env, b.token);
        if (!tok) return bad('الرابط مش صحيح', 401);
        const family = await getJSON(env, 'f/' + tok.fid);
        if (!family || family.builderId !== tok.mid) return bad('هاد مش حساب الباني', 403);
        const name = String(b.name || '').trim();
        if (!name) return bad('ناقص الاسم');
        const mid = rnd(6);
        const inviteToken = rnd(16);
        const member = {
          id: mid,
          familyId: tok.fid,
          name,
          relation: String(b.relation || '').trim(),
          city: String(b.city || '').trim(),
          phone: String(b.phone || '').trim(),
          role: ['elder', 'voice', 'listener'].includes(b.role) ? b.role : 'voice',
          isOwner: false,
          birthYear: b.birthYear ? Number(b.birthYear) : null,
          inviteToken,
          joinedAt: null,
          createdAt: new Date().toISOString(),
        };
        await putJSON(env, `m/${tok.fid}/${mid}`, member);
        family.members = Array.isArray(family.members) ? family.members : [];
        family.members.push(mid);
        await putJSON(env, 'f/' + tok.fid, family);
        await putJSON(env, 't/' + inviteToken, { fid: tok.fid, mid, kind: 'invite' });
        return json({ member });
      }

      // ---- join by invite ----
      if (path === '/api/join' && req.method === 'POST') {
        const b = await req.json();
        const tok = await resolveToken(env, b.token);
        if (!tok) return bad('الرابط مش صحيح', 401);
        const member = await getJSON(env, `m/${tok.fid}/${tok.mid}`);
        if (!member) return bad('العضو مش موجود', 404);
        member.joinedAt = member.joinedAt || new Date().toISOString();
        await putJSON(env, `m/${tok.fid}/${tok.mid}`, member);
        const memberToken = rnd(20);
        await putJSON(env, 't/' + memberToken, { fid: tok.fid, mid: member.id, kind: 'member' });
        return json({ member, token: memberToken });
      }

      // ---- weeks ----
      if (path === '/api/week' && req.method === 'POST') {
        const b = await req.json();
        const tok = await resolveToken(env, b.token);
        if (!tok) return bad('الرابط مش صحيح', 401);
        const family = await getJSON(env, 'f/' + tok.fid);
        if (!family || family.builderId !== tok.mid) return bad('هاد مش حساب الباني', 403);
        const weeks = await listKeys(env, `w/${tok.fid}/`);
        const number = Number(b.number) || weeks.length + 1;
        const key = `w/${tok.fid}/${pad(number)}`;
        let week = await getJSON(env, key);
        if (!week) {
          week = {
            id: rnd(6),
            familyId: tok.fid,
            number,
            year: family.yearStart,
            opensAt: new Date().toISOString(),
            closesAt: new Date(Date.now() + 7 * 864e5).toISOString(),
          };
          await putJSON(env, key, week);
          family.weeks = Array.isArray(family.weeks) ? family.weeks : [];
          if (!family.weeks.includes(number)) family.weeks.push(number);
          await putJSON(env, 'f/' + tok.fid, family);
        }
        return json({ week });
      }

      // ---- candidates ----
      if (path === '/api/candidates' && req.method === 'POST') {
        const b = await req.json();
        const tok = await resolveToken(env, b.token);
        if (!tok) return bad('الرابط مش صحيح', 401);
        const family = await getJSON(env, 'f/' + tok.fid);
        if (!family) return bad('العيلة مش موجودة', 404);
        const memberKeys = await listKeys(env, `m/${tok.fid}/`);
        const members = (await Promise.all(memberKeys.map((k) => getJSON(env, k)))).filter(Boolean);
        const elder = members.find((m) => m.role === 'elder');
        if (!elder) return bad('ما في كبير بالعيلة');
        // last existing answer, not necessarily the previous week
        const answerKeys = await listKeys(env, `a/${tok.fid}/`);
        let source = null;
        for (const k of answerKeys.slice().reverse()) {
          const a = await getJSON(env, k);
          if (a && a.memberId === elder.id && (a.transcript || a.transcriptOriginal)) { source = a; break; }
        }
        const transcript = source ? source.transcript || source.transcriptOriginal : '';
        const result = await generateCandidates(env, family, elder, transcript);
        return json({
          ...result,
          source: source ? { weekNumber: source.weekNumber, title: source.title, slug: source.slug, answerId: source.id } : null,
          elder: { name: elder.name, city: elder.city, birthYear: elder.birthYear },
        });
      }

      // ---- approve question ----
      if (path === '/api/question' && req.method === 'POST') {
        const b = await req.json();
        const tok = await resolveToken(env, b.token);
        if (!tok) return bad('الرابط مش صحيح', 401);
        const family = await getJSON(env, 'f/' + tok.fid);
        if (!family || family.builderId !== tok.mid) return bad('هاد مش حساب الباني', 403);
        const number = Number(b.weekNumber);
        if (!number) return bad('رقم الأسبوع ناقص');
        const text = String(b.text || '').trim();
        if (!text) return bad('السؤال فاضي');
        const qkey = `q/${tok.fid}/${pad(number)}`;
        const prev = await getJSON(env, qkey);
        const question = {
          id: (prev && prev.id) || rnd(8),
          familyId: tok.fid,
          weekNumber: number,
          text,
          dialect: family.dialect,
          sourceAnswerId: b.sourceAnswerId || null,
          sourceQuote: String(b.sourceQuote || '').trim(),
          sourceWeekNumber: b.sourceWeekNumber || null,
          topic: b.topic || (b.sourceQuote ? topicOf(b.sourceQuote) : ''),
          candidates: Array.isArray(b.candidates) ? b.candidates : [],
          approvedBy: tok.mid,
          status: 'approved',
          approvedAt: new Date().toISOString(),
          audioKey: (prev && prev.audioKey) || null,
          audioDuration: (prev && prev.audioDuration) || null,
          sentAt: (prev && prev.sentAt) || null,
        };
        await putJSON(env, qkey, question);
        return json({ question });
      }

      // ---- question audio (builder's own voice) ----
      if (path === '/api/question-audio' && req.method === 'POST') {
        const tok = await resolveToken(env, url.searchParams.get('token'));
        if (!tok) return bad('الرابط مش صحيح', 401);
        const number = Number(url.searchParams.get('week'));
        const buf = await req.arrayBuffer();
        if (!buf.byteLength) return bad('ما وصل صوت');
        if (buf.byteLength > 8 * 1024 * 1024) return bad('الملف أكبر من ٨ ميغا', 413);
        const mime = req.headers.get('x-mime') || 'audio/mp4';
        const dur = Number(req.headers.get('x-duration') || 0);
        const ext = mime.includes('webm') ? 'webm' : mime.includes('ogg') ? 'ogg' : 'm4a';
        const key = `au/q/${tok.fid}/${pad(number)}-${rnd(4)}.${ext}`;
        await env.KV.put(key, buf, { metadata: { mime } });
        const qkey = `q/${tok.fid}/${pad(number)}`;
        const q = await getJSON(env, qkey);
        if (!q) return bad('ما في سؤال محفوظ لهالأسبوع', 404);
        q.audioKey = key;
        q.audioMime = mime;
        q.audioDuration = dur;
        q.audioUrl = `/api/audio?k=${encodeURIComponent(key)}`;
        await putJSON(env, qkey, q);
        return json({ question: q, audioUrl: `${url.origin}${q.audioUrl}` });
      }

      // ---- elder screen ----
      if (path === '/api/elder' && req.method === 'GET') {
        const tok = await resolveToken(env, url.searchParams.get('t'));
        if (!tok) return bad('الرابط مش صحيح', 401);
        const data = await familyPayload(env, tok.fid);
        if (!data) return bad('العيلة مش موجودة', 404);
        const me = data.members.find((m) => m.id === tok.mid);
        const builder = data.members.find((m) => m.isOwner);
        const weeksWithQ = data.weeks.filter((w) => w.question);
        const current = weeksWithQ[weeksWithQ.length - 1] || null;
        return json({
          familyName: data.family.name,
          builderName: builder ? builder.name : '',
          me: me ? { id: me.id, name: me.name, role: me.role } : null,
          weekNumber: current ? current.number : null,
          question: current
            ? {
                text: current.question.text,
                topic: current.question.topic || '',
                sourceWeekNumber: current.question.sourceWeekNumber || null,
                audioUrl: current.question.audioKey
                  ? `${url.origin}/api/audio?k=${encodeURIComponent(current.question.audioKey)}&t=${url.searchParams.get('t')}`
                  : null,
                duration: current.question.audioDuration || null,
              }
            : null,
          answered: !!(current && current.answer),
          answerId: current && current.answer ? current.answer.id : null,
          answerAudioUrl: current && current.answer
            ? `${url.origin}/api/audio?k=${encodeURIComponent(current.answer.audioKey)}&t=${url.searchParams.get('t')}`
            : null,
        });
      }

      // ---- upload answer ----
      if (path === '/api/answer' && req.method === 'POST') {
        const tok = await resolveToken(env, url.searchParams.get('t'));
        if (!tok) return bad('الرابط مش صحيح', 401);
        const weekNumber = Number(url.searchParams.get('week'));
        const buf = await req.arrayBuffer();
        if (!buf.byteLength) return bad('ما وصل صوت');
        if (buf.byteLength > 16 * 1024 * 1024) return bad('الملف أكبر من ١٦ ميغا', 413);
        const mime = req.headers.get('x-mime') || 'audio/mp4';
        const dur = Math.round(Number(req.headers.get('x-duration') || 0));
        const ext = mime.includes('webm') ? 'webm' : mime.includes('ogg') ? 'ogg' : 'm4a';
        const akey = `a/${tok.fid}/${pad(weekNumber)}`;
        const prev = await getJSON(env, akey);
        const question = await getJSON(env, `q/${tok.fid}/${pad(weekNumber)}`);
        const audioKey = `au/a/${tok.fid}/${pad(weekNumber)}-${rnd(4)}.${ext}`;
        await env.KV.put(audioKey, buf, { metadata: { mime } });
        const answer = {
          id: (prev && prev.id) || rnd(8),
          familyId: tok.fid,
          weekNumber,
          questionId: question ? question.id : null,
          memberId: tok.mid,
          audioKey,
          mime,
          durationS: dur,
          transcript: null,
          transcriptOriginal: null,
          transcriptEditedBy: null,
          transcriptEditedAt: null,
          segments: [],
          recordedAt: new Date().toISOString(),
          status: 'uploaded',
          slug: (prev && prev.slug) || `w${String(weekNumber).padStart(2, '0')}-${rnd(2)}`,
          title: (prev && prev.title) || (question && question.topic) || '',
          place: '',
        };
        await putJSON(env, akey, answer);
        ctx.waitUntil(transcribe(env, tok.fid, weekNumber));
        return json({ answer, audioUrl: `${url.origin}/api/audio?k=${encodeURIComponent(audioKey)}` });
      }

      // ---- read one answer ----
      if (path === '/api/answer' && req.method === 'GET') {
        const tok = await resolveToken(env, url.searchParams.get('t'));
        if (!tok) return bad('الرابط مش صحيح', 401);
        const akey = `a/${tok.fid}/${pad(Number(url.searchParams.get('week')))}`;
        const answer = await getJSON(env, akey);
        if (!answer) return bad('ما في جواب', 404);
        return json({
          answer,
          audioUrl: `${url.origin}/api/audio?k=${encodeURIComponent(answer.audioKey)}&t=${url.searchParams.get('t')}`,
        });
      }

      // ---- retry transcription ----
      if (path === '/api/answer/transcribe' && req.method === 'POST') {
        const b = await req.json();
        const tok = await resolveToken(env, b.token);
        if (!tok) return bad('الرابط مش صحيح', 401);
        const akey = `a/${tok.fid}/${pad(Number(b.weekNumber))}`;
        const answer = await getJSON(env, akey);
        if (!answer) return bad('ما في جواب', 404);
        ctx.waitUntil(transcribe(env, tok.fid, Number(b.weekNumber)));
        return json({ started: true });
      }

      // ---- correct the transcript (misheard words only) ----
      if (path === '/api/answer/transcript' && req.method === 'POST') {
        const b = await req.json();
        const tok = await resolveToken(env, b.token);
        if (!tok) return bad('الرابط مش صحيح', 401);
        const akey = `a/${tok.fid}/${pad(Number(b.weekNumber))}`;
        const answer = await getJSON(env, akey);
        if (!answer) return bad('ما في جواب', 404);
        const next = String(b.transcript || '').trim();
        if (!next) return bad('التفريغ فاضي');
        if (!answer.transcriptOriginal) answer.transcriptOriginal = answer.transcript || '';
        answer.transcript = next;
        answer.transcriptEditedBy = String(b.editorName || '').trim() || 'عضو';
        answer.transcriptEditedAt = new Date().toISOString();
        if (Array.isArray(b.segments)) answer.segments = b.segments;
        await putJSON(env, akey, answer);
        return json({ answer });
      }

      // ---- family voices ----
      if (path === '/api/voice' && req.method === 'POST') {
        const tok = await resolveToken(env, url.searchParams.get('t'));
        if (!tok) return bad('الرابط مش صحيح', 401);
        const weekNumber = Number(url.searchParams.get('week'));
        const buf = await req.arrayBuffer();
        if (!buf.byteLength) return bad('ما وصل صوت');
        if (buf.byteLength > 4 * 1024 * 1024) return bad('الملف أكبر من ٤ ميغا', 413);
        const mime = req.headers.get('x-mime') || 'audio/mp4';
        const dur = Math.round(Number(req.headers.get('x-duration') || 0));
        if (dur > 32) return bad('الحد ٣٠ ثانية');
        const ext = mime.includes('webm') ? 'webm' : mime.includes('ogg') ? 'ogg' : 'm4a';
        const vid = rnd(6);
        const key = `au/v/${tok.fid}/${pad(weekNumber)}-${vid}.${ext}`;
        await env.KV.put(key, buf, { metadata: { mime } });
        const member = await getJSON(env, `m/${tok.fid}/${tok.mid}`);
        const voice = {
          id: vid,
          familyId: tok.fid,
          weekNumber,
          memberId: tok.mid,
          memberName: member ? member.name : '',
          city: member ? member.city : '',
          audioKey: key,
          mime,
          durationS: dur,
          createdAt: new Date().toISOString(),
        };
        await putJSON(env, `v/${tok.fid}/${pad(weekNumber)}/${vid}`, voice);
        const wkRec = await getJSON(env, `w/${tok.fid}/${pad(weekNumber)}`);
        if (wkRec) {
          wkRec.voices = Array.isArray(wkRec.voices) ? wkRec.voices : [];
          wkRec.voices.push(voice);
          await putJSON(env, `w/${tok.fid}/${pad(weekNumber)}`, wkRec);
        }
        return json({ voice });
      }

      // ---- story by family code (what a printed QR points at) ----
      if (path === '/api/story' && req.method === 'GET') {
        const code = String(url.searchParams.get('code') || '').toUpperCase();
        const slug = String(url.searchParams.get('slug') || '');
        const fids = await listKeys(env, 'f/');
        let family = null;
        for (const k of fids) {
          const f = await getJSON(env, k);
          if (f && f.code && f.code.toUpperCase() === code) { family = f; break; }
        }
        if (!family) return bad('كود العيلة مش صحيح', 403);
        const weekNums = Array.isArray(family.weeks) ? family.weeks : [];
        let found = null;
        for (const n of weekNums) {
          const a = await getJSON(env, `a/${family.id}/${pad(n)}`);
          if (a && a.slug === slug) { found = { a, n }; break; }
        }
        if (!found) return bad('الحكاية مش موجودة', 404);
        const q = await getJSON(env, `q/${family.id}/${pad(found.n)}`);
        const elder = await getJSON(env, `m/${family.id}/${family.elderId}`);
        const voiceKeys = await listKeys(env, `v/${family.id}/${pad(found.n)}/`);
        const voices = (await Promise.all(voiceKeys.map((k) => getJSON(env, k)))).filter(Boolean);
        return json({
          familyName: family.name,
          year: family.yearStart,
          elder: elder ? { name: elder.name, city: elder.city, birthYear: elder.birthYear } : null,
          question: q ? q.text : '',
          story: found.a,
          voices,
          audioUrl: `${url.origin}/api/audio?k=${encodeURIComponent(found.a.audioKey)}&code=${code}`,
        });
      }

      // ---- audio ----
      if (path === '/api/audio' && req.method === 'GET') {
        const key = url.searchParams.get('k') || '';
        if (!key.startsWith('au/')) return bad('مفتاح غير مسموح', 400);
        const tok = await resolveToken(env, url.searchParams.get('t'));
        const code = String(url.searchParams.get('code') || '').toUpperCase();
        const parts = key.split('/');
        const fidFromKey = key.startsWith('au/q/') || key.startsWith('au/a/') || key.startsWith('au/v/') ? parts[2] : null;
        if (!tok) {
          if (!code || !fidFromKey) return bad('الرابط مش صحيح', 401);
          const fam = await getJSON(env, 'f/' + fidFromKey);
          if (!fam || !fam.code || fam.code.toUpperCase() !== code) return bad('كود العيلة مش صحيح', 403);
        } else if (fidFromKey && fidFromKey !== tok.fid) {
          return bad('الصوت مش من عيلتك', 403);
        }
        const { value, metadata } = await env.KV.getWithMetadata(key, 'arrayBuffer');
        if (!value) return bad('الصوت مش موجود', 404);
        return new Response(value, {
          headers: {
            'Content-Type': (metadata && metadata.mime) || 'audio/mp4',
            'Content-Length': String(value.byteLength),
            'Accept-Ranges': 'none',
            'Cache-Control': 'private, max-age=600',
            ...CORS,
          },
        });
      }

      return bad('مسار غير معروف: ' + path, 404);
    } catch (e) {
      return json({ error: String((e && e.message) || e) }, 500);
    }
  },
};
