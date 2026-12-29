import { api, fetchAudioBlob } from './api.js?v9';
import { Recorder, canRecord } from './audio.js?v9';
import { store, elderOf, builderOf, lastWeek, memberById, weeksAnswered } from './store.js?v9';
import { esc, ar, dur, durWords, dateAr, shortDate, roleLabel, audioBox, sheet, closeSheet, toast, copyText, waLink, shareAudio, pageNo } from './ui.js?v9';

const BUILD = 'v1.0';

function elderUrl(m) {
  return location.origin + location.pathname + '#/elder?t=' + encodeURIComponent(m.inviteToken || '');
}
function joinUrl(m) {
  return location.origin + location.pathname + '#/join?t=' + encodeURIComponent(m.inviteToken || '');
}
function head(title, right) {
  return '<div class="page-head"><span class="ttl">' + esc(title) + '</span><span class="label">' + esc(right || '') + '</span></div><div class="hair"></div>';
}

export function recorderMarkup(opts) {
  const label = opts.label || 'احكي';
  return '<div class="rec-wrap" data-rec>' +
    '<div class="rec-timer" data-timer>٠:٠٠</div>' +
    '<div class="level"><i data-level></i></div>' +
    '<button data-start>' + esc(label) + '</button>' +
    '<button data-stop class="rec" hidden>■ إيقاف</button>' +
    '<p class="rec-note" data-note>' + esc(opts.note || '') + '</p>' +
    '</div>';
}

export function wireRecorder(root, { max = 180, onDone, onTick, onLevel } = {}) {
  const wrap = root.querySelector('[data-rec]');
  if (!wrap) return;
  const startBtn = wrap.querySelector('[data-start]');
  const stopBtn = wrap.querySelector('[data-stop]');
  const timer = wrap.querySelector('[data-timer]');
  const level = wrap.querySelector('[data-level]');
  const note = wrap.querySelector('[data-note]');
  let rec = null;

  const fmt = (s) => ar(Math.floor(s / 60)) + ':' + ar(String(Math.floor(s % 60)).padStart(2, '0'));

  startBtn.onclick = async () => {
    if (!canRecord) { note.textContent = 'المتصفح هاد ما بيسجل صوت. افتح اللينك من سفاري.'; return; }
    try {
      rec = new Recorder();
      await rec.start({
        maxSeconds: max,
        onTick: (s) => { timer.textContent = fmt(s); if (onTick) onTick(s); },
        onLevel: (v) => { level.style.width = Math.round(v * 100) + '%'; if (onLevel) onLevel(v); },
      });
      startBtn.hidden = true; stopBtn.hidden = false;
      note.textContent = 'عم نسجل…';
    } catch (e) {
      note.textContent = 'ما قدرنا نوصل للمايك (' + (e.name || e.message) + '). جرّب تفتح اللينك من سفاري.';
    }
  };

  stopBtn.onclick = async () => {
    if (!rec) return;
    stopBtn.hidden = true; startBtn.hidden = true;
    note.textContent = 'عم نجهز الصوت…';
    const out = await rec.stop();
    level.style.width = '0%';
    note.textContent = '';
    if (onDone) onDone(out);
  };
}

// ---------------- onboarding ----------------
export async function start() {
  const dialects = ['نابلسي', 'مصري', 'خليجي', 'شامي'];
  const html = '<div class="page">' +
    '<div class="page-head"><span class="ttl">حكايتنا</span><span class="label">صفحة ١</span></div>' +
    '<div class="hair"></div>' +
    '<p class="lede">سؤال كل أسبوع، بيوصل بصوت واحد من العيلة، وبتجاوب عليه الكبيرة بصوتها. وكل أسبوع بيصير صفحة بالكتاب.</p>' +
    '<p class="tiny">ما في باسورد، وما في تطبيق تتحمّله. اللينك هو التطبيق.</p>' +
    '<form id="onb">' +
      '<div class="field"><label>اسم العيلة</label><input type="text" name="name" placeholder="عائلة النجار" required></div>' +
      '<div class="field"><label>اسمك إنت (الباني)</label><input type="text" name="builderName" placeholder="خالد" required></div>' +
      '<div class="field"><label>مدينتك</label><input type="text" name="builderCity" placeholder="عمّان"></div>' +
      '<div class="field"><label>رقم واتساب الكبير</label><input type="tel" name="elderPhone" placeholder="+970 59 900 0000" inputmode="tel"></div>' +
      '<div class="hr-dot"><span>·</span></div>' +
      '<div class="field"><label>اسم الكبير (الراوي)</label><input type="text" name="elderName" placeholder="أم خالد" required></div>' +
      '<div class="field"><label>صلة القرابة</label><input type="text" name="elderRelation" placeholder="أمي" value="أمي"></div>' +
      '<div class="field"><label>مدينتها</label><input type="text" name="elderCity" placeholder="نابلس"></div>' +
      '<div class="field"><label>سنة ميلادها (اختياري)</label><input type="number" name="elderBirthYear" placeholder="1948" inputmode="numeric"></div>' +
      '<div class="field"><label>اللهجة</label><select name="dialect">' +
        dialects.map((d) => '<option value="' + d + '">' + d + '</option>').join('') +
      '</select></div>' +
      '<button type="submit">ابعت أول سؤال</button>' +
      '<p class="tiny" style="margin-top:10px">بعد ما نعمل العيلة، بنجهز السؤال الأول وبنسجله بصوتك، وبنبعتلها الصوت وبعده اللينك من واتسابك إنت.</p>' +
    '</form>' +
    pageNo(1) + '</div>';

  return {
    html,
    after(root) {
      const form = root.querySelector('#onb');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const btn = form.querySelector('button');
        btn.disabled = true; btn.textContent = 'عم نعمل العيلة…';
        try {
          const payload = Object.fromEntries(fd.entries());
          payload.elderBirthYear = payload.elderBirthYear ? Number(payload.elderBirthYear) : null;
          const out = await api.createFamily(payload);
          store.setToken(out.token);
          location.hash = '#/question';
        } catch (err) {
          btn.disabled = false; btn.textContent = 'ابعت أول سؤال';
          toast(err.message || 'صار خطأ');
        }
      };
    },
  };
}

// ---------------- home ----------------
export async function home({ session }) {
  const elder = elderOf(session);
  const wk = lastWeek(session);
  const q = wk && wk.question;
  const a = wk && wk.answer;
  const answered = weeksAnswered(session);

  let action = '';
  if (!wk) {
    action = '<a class="btn" href="#/question">اختار سؤال الأسبوع الأول</a>';
  } else if (!q) {
    action = '<a class="btn" href="#/question">اختار سؤال الأسبوع ' + ar(wk.number) + '</a>';
  } else if (!q.audioKey) {
    action = '<a class="btn" href="#/record-question">سجّل السؤال بصوتك</a>';
  } else if (!a) {
    action = '<div class="notice">السؤال جاهز بصوتك. ابعت الصوت أول، وبعده اللينك.</div>' +
      '<a class="btn" href="#/record-question">افتح الإرسال</a>';
  } else {
    action = '<a class="btn" href="#/week">جواب ' + esc(elder ? elder.name : '') + ' وصل — افتح الحكاية</a>';
  }

  const statusLine = q
    ? '<p class="tiny">' + (q.sourceQuote
        ? 'السؤال مبني على حكايتها: «' + esc(q.sourceQuote) + '»'
        : 'أول سؤال بالعيلة') + '</p>'
    : '';

  const html = '<div class="page">' +
    head(session.family.name, 'الأسبوع ' + ar(wk ? wk.number : 1)) +
    (q ? '<p class="question-big">' + esc(q.text) + '</p>' : '<p class="lede">ما في سؤال لهالأسبوع بعد.</p>') +
    statusLine +
    '<div class="mt">' + action + '</div>' +
    '<div class="hr-dot"><span>·</span></div>' +
    '<ul class="list">' +
      '<li><span class="who">حكايات محفوظة<small>' + ar(answered) + ' من ' + ar(52) + '</small></span><a class="btn small ghost" href="#/timeline">الخط الزمني</a></li>' +
      '<li><span class="who">' + esc(elder ? elder.name : 'الكبير') + '<small>' + esc(elder ? (elder.city || '') : '') + '</small></span>' +
        '<span class="state ' + (a ? 'ok' : 'wait') + '">' + (a ? 'جاوبت' : 'لسا') + '</span></li>' +
    '</ul>' +
    (answered > 0 ? '<div class="hr-dot"><span>·</span></div><a class="btn ghost" href="#/book">الكتاب</a>' : '') +
    pageNo(3) + '</div>';
  return { html };
}

// ---------------- family ----------------
export async function family({ session, refresh }) {
  const members = session.members || [];
  const rows = members.map((m) => {
    const isElder = m.role === 'elder';
    const link = isElder ? elderUrl(m) : joinUrl(m);
    return '<li><span class="who">' + esc(m.name) +
      '<small>' + esc(roleLabel(m)) + (m.city ? ' · ' + esc(m.city) : '') + '</small></span>' +
      '<span class="state ' + (m.joinedAt ? 'ok' : '') + '">' + (m.joinedAt ? 'معانا' : 'لسا ما انضم') + '</span>' +
      '<button class="btn small quiet" data-copy="' + esc(link) + '">انسخ اللينك</button>' +
      '<a class="btn small ghost" href="' + esc(waLink(m.phone, link)) + '" target="_blank" rel="noopener">واتساب</a>' +
      '</li>';
  }).join('');

  const html = '<div class="page">' + head('العيلة', ar(members.length) + ' أعضاء') +
    '<ul class="list">' + rows + '</ul>' +
    '<div class="hr-dot"><span>·</span></div>' +
    '<h2 class="t-type" style="font-size:18px;color:var(--door);margin-bottom:8px">أضف عضو</h2>' +
    '<form id="addm">' +
      '<div class="field"><label>الاسم</label><input type="text" name="name" placeholder="لينا" required></div>' +
      '<div class="row"><div class="field"><label>المدينة</label><input type="text" name="city" placeholder="القاهرة"></div>' +
      '<div class="field"><label>صلة القرابة</label><input type="text" name="relation" placeholder="بنتها"></div></div>' +
      '<div class="field"><label>رقم واتساب</label><input type="tel" name="phone" inputmode="tel"></div>' +
      '<div class="field"><label>الدور</label><select name="role">' +
        '<option value="voice">صوت من العيلة — بيسمع وبيضيف ٣٠ ثانية</option>' +
        '<option value="listener">مستمع — بيسمع بس</option>' +
      '</select></div>' +
      '<button type="submit">أضف العضو</button>' +
    '</form>' +
    '<p class="tiny" style="margin-top:12px">الكبير واحد بس بالعيلة بهالنسخة. اللينك مالوش باسورد، وما بيظهر بأي بحث.</p>' +
    pageNo(5) + '</div>';

  return {
    html,
    after(root) {
      root.querySelectorAll('[data-copy]').forEach((b) => {
        b.onclick = async () => { await copyText(b.dataset.copy); b.textContent = 'اننسخ'; setTimeout(() => { b.textContent = 'انسخ اللينك'; }, 1500); };
      });
      const form = root.querySelector('#addm');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button');
        btn.disabled = true; btn.textContent = 'عم نضيف…';
        try {
          await api.addMember(store.token, Object.fromEntries(new FormData(form).entries()));
          await refresh();
          location.hash = '#/family';
          location.reload();
        } catch (err) { btn.disabled = false; btn.textContent = 'أضف العضو'; toast(err.message); }
      };
    },
  };
}

// ---------------- question engine screen ----------------
let qCache = { week: null, data: null };

export async function question({ session, refresh }) {
  const wk = lastWeek(session);
  const elder = elderOf(session);

  if (!wk) {
    const html = '<div class="page">' + head('السؤال', '') +
      '<p class="lede">ما في أسبوع مفتوح بعد.</p>' +
      '<button id="openWeek">افتح الأسبوع الأول</button>' + pageNo(7) + '</div>';
    return {
      html,
      after(root) {
        root.querySelector('#openWeek').onclick = async () => {
          await api.openWeek(store.token, 1);
          await refresh();
          location.hash = '#/question';
        };
      },
    };
  }

  const html = '<div class="page">' + head('سؤال الأسبوع ' + ar(wk.number), elder ? elder.name : '') +
    '<p class="tiny">اختار واحد من التلاتة، أو عدّل الصياغة بكلماتك. السؤال لازم يكون رد على شي قالته هي.</p>' +
    '<div id="candBox"><div class="loading">عم نفكر بالسؤال…</div></div>' +
    '<div id="manualBox" hidden>' +
      '<div class="field"><label>السؤال النهائي</label><textarea id="qtext" placeholder="مين كان يصلّحه؟"></textarea></div>' +
      '<button id="approve">اعتمد السؤال</button>' +
    '</div>' +
    pageNo(7) + '</div>';

  return {
    html,
    after(root) {
      const box = root.querySelector('#candBox');
      const manual = root.querySelector('#manualBox');
      const ta = root.querySelector('#qtext');

      async function approve(text, cand) {
        const btn = root.querySelector('#approve');
        btn.disabled = true; btn.textContent = 'عم نعتمد…';
        try {
          await api.approve(store.token, {
            weekNumber: wk.number,
            text,
            sourceQuote: cand ? cand.quote : '',
            sourceAnswerId: qCache.data && qCache.data.source ? qCache.data.source.answerId : null,
            sourceWeekNumber: qCache.data && qCache.data.source ? qCache.data.source.weekNumber : null,
            topic: cand ? cand.topic : '',
            candidates: (qCache.data && qCache.data.candidates) || [],
          });
          await refresh();
          location.hash = '#/record-question';
        } catch (e) {
          btn.disabled = false; btn.textContent = 'اعتمد السؤال';
          toast(e.message);
        }
      }

      async function load() {
        try {
          const data = (qCache.week === wk.number && qCache.data) ? qCache.data : await api.candidates(store.token);
          qCache = { week: wk.number, data };
          const cs = data.candidates || [];
          manual.hidden = false;
          if (!cs.length) {
            box.innerHTML = '<div class="err">' + esc(data.error || 'المحرك ما طلّع أسئلة مقبولة.') + '</div>' +
              '<p class="tiny">اكتب السؤال بنفسك — بيكفي إنه يكون رد على شي قالته.</p>';
            root.querySelector('#approve').onclick = () => approve(ta.value.trim(), null);
            return;
          }
          const srcLine = data.source
            ? '<p class="tiny">آخر جواب: الأسبوع ' + ar(data.source.weekNumber) + (data.source.title ? ' · ' + esc(data.source.title) : '') + '</p>'
            : '<p class="tiny">أول سؤال بالعيلة — ما في جواب سابق.</p>';
          box.innerHTML = srcLine + cs.map((c, i) =>
            '<div class="card pick" data-i="' + i + '" aria-pressed="false">' +
              '<p class="q">' + esc(c.text) + '</p>' +
              (c.quote ? '<p class="quote">«' + esc(c.quote) + '»</p>' : '') +
            '</div>').join('') +
            '<p class="tiny">اختار واحد، وبعدها بتقدر تعدّل الصياغة.</p>';

          ta.value = cs[0].text;
          let picked = 0;
          const cards = [...box.querySelectorAll('.card.pick')];
          cards.forEach((card) => {
            card.onclick = () => {
              picked = Number(card.dataset.i);
              cards.forEach((c) => c.setAttribute('aria-pressed', c === card ? 'true' : 'false'));
              ta.value = cs[picked].text;
            };
          });
          cards[0].setAttribute('aria-pressed', 'true');
          root.querySelector('#approve').onclick = () => approve(ta.value.trim(), cs[picked]);
        } catch (e) {
          box.innerHTML = '<div class="err">' + esc(e.message || 'ما قدرنا نولد أسئلة') + '</div>';
          manual.hidden = false;
          root.querySelector('#approve').onclick = () => approve(ta.value.trim(), null);
        }
      }
      load();
    },
  };
}

// ---------------- record the question in the builder's voice ----------------
export async function recordQuestion({ session, refresh }) {
  const wk = lastWeek(session);
  const elder = elderOf(session);
  const q = wk && wk.question;
  if (!q) { location.hash = '#/question'; return { html: '' }; }

  const link = elder ? elderUrl(elder) : '';
  const already = q.audioKey;

  const html = '<div class="page">' + head('سجّل السؤال بصوتك', 'الأسبوع ' + ar(wk.number)) +
    '<p class="question-big">' + esc(q.text) + '</p>' +
    (q.sourceQuote ? '<p class="quote">«' + esc(q.sourceQuote) + '»</p>' : '') +
    '<div id="recBox">' + (already
      ? '<div class="notice">السؤال مسجّل بصوتك. بتقدر تعيده.</div>' + audioBox(api.audio(q.audioKey), 'سؤالك بصوتك', durWords(q.audioDuration || 0))
      : recorderMarkup({ label: '● احكي السؤال', note: '١٥ ثانية كفاية. صوتك إنت هو اللي بيوصلها، مش صوت روبوت.' })) + '</div>' +
    '<div id="shareBox"></div>' +
    pageNo(9) + '</div>';

  return {
    html,
    after(root) {
      const recBox = root.querySelector('#recBox');
      const shareBox = root.querySelector('#shareBox');

      function renderShare(question) {
        shareBox.innerHTML = '<div class="hr-dot"><span>·</span></div>' +
          '<h2 class="t-type" style="font-size:18px;color:var(--door)">ابعت من واتسابك</h2>' +
          '<p class="tiny">الصوت أول، وبعده اللينك. مش نص طويل ولا تعليمات.</p>' +
          '<button id="sendAudio">١ · ابعت الصوت</button>' +
          '<a class="btn ghost" id="sendLink" href="' + esc(waLink(elder ? elder.phone : '', link)) + '" target="_blank" rel="noopener">٢ · ابعت اللينك</a>' +
          '<div class="share-line">' + esc(link) + '</div>' +
          '<button class="btn quiet small" id="copyLink" style="margin-top:8px">انسخ اللينك</button>';
        shareBox.querySelector('#sendAudio').onclick = async () => {
          try {
            const blob = await fetchAudioBlob(question.audioKey);
            const out = await shareAudio(blob, 'sual-' + wk.number + '.m4a', 'سؤال الأسبوع');
            if (out === 'downloaded') toast('نزل الصوت على جهازك. ابعتو من واتساب.');
          } catch (e) { toast('ما قدرنا نجهز الصوت: ' + e.message); }
        };
        shareBox.querySelector('#copyLink').onclick = async (e) => {
          await copyText(link);
          e.target.textContent = 'اننسخ';
          setTimeout(() => { e.target.textContent = 'انسخ اللينك'; }, 1500);
        };
      }

      if (already) renderShare(q);

      wireRecorder(root, {
        max: 30,
        onDone: async (out) => {
          recBox.innerHTML = '<div class="loading">عم نرفع الصوت…</div>';
          try {
            const res = await api.uploadQuestionAudio(store.token, wk.number, out.blob, out.mime, out.duration);
            await refresh();
            recBox.innerHTML = '<div class="ok-line">وصل السؤال بصوتك.</div>' +
              audioBox(api.audio(res.question.audioKey), 'سؤالك بصوتك', durWords(out.duration));
            renderShare(res.question);
          } catch (e) {
            recBox.innerHTML = '<div class="err">الرفع فشل: ' + esc(e.message) + '</div>' +
              recorderMarkup({ label: '● جرّب تاني', note: '' });
            wireRecorder(root, { max: 30, onDone: () => location.reload() });
          }
        },
      });
    },
  };
}

// ---------------- week page ----------------
export async function week({ session, refresh }) {
  const wk = lastWeek(session);
  const elder = elderOf(session);
  const me = session.me;
  if (!wk) { location.hash = '#/'; return { html: '' }; }
  const q = wk.question;
  const a = wk.answer;
  const voices = wk.voices || [];
  const canVoice = me && !me.isOwner && me.role === 'voice';

  const statusRows = (session.members || []).map((m) => {
    let st = 'ما فتح', cls = 'no';
    if (m.role === 'elder') { st = a ? 'جاوبت' : 'لسا'; cls = a ? 'ok' : 'wait'; }
    else if ((voices || []).some((v) => v.memberId === m.id)) { st = 'أضاف صوته'; cls = 'ok'; }
    else if (m.isOwner) { st = q && q.audioKey ? 'بعت السؤال' : 'لسا'; cls = q && q.audioKey ? 'ok' : 'wait'; }
    return '<li><span class="who">' + esc(m.name) + '<small>' + esc(roleLabel(m)) + (m.city ? ' · ' + esc(m.city) : '') + '</small></span>' +
      '<span class="state ' + cls + '">' + st + '</span></li>';
  }).join('');

  const voicesHtml = voices.length
    ? '<ul class="list">' + voices.map((v) =>
        '<li><span class="who">' + esc(v.memberName || '') + '<small>' + esc(v.city || '') + ' · ' + durWords(v.durationS) + '</small></span>' +
        '<audio controls preload="none" style="max-width:170px" src="' + esc(api.audio(v.audioKey)) + '"></audio></li>').join('') + '</ul>'
    : '<p class="tiny">ما في أصوات من العيلة على هالحكاية بعد.</p>';

  const html = '<div class="page">' +
    head('الأسبوع ' + ar(wk.number) + (a && a.title ? ' · ' + a.title : ''), session.family.name) +
    (q ? '<p class="question-big">' + esc(q.text) + '</p>' : '') +
    (q && q.sourceQuote ? '<p class="tiny">السؤال مبني على حكايتها: «' + esc(q.sourceQuote) + '»</p>' : '') +
    (q && q.audioKey ? audioBox(api.audio(q.audioKey), 'السؤال بصوت ' + (builderOf(session) ? builderOf(session).name : ''), durWords(q.audioDuration || 0)) : '') +
    '<div class="hr-dot"><span>·</span></div>' +
    (a
      ? '<p class="label">جواب ' + esc(elder ? elder.name : '') + '</p>' +
        audioBox(api.audio(a.audioKey), 'الجواب كامل، بلا مونتاج', durWords(a.durationS)) +
        '<div class="sign">' + esc(elder ? elder.name : '') + (elder && elder.city ? ' · ' + esc(elder.city) : '') + ' · ' + esc(dateAr(a.recordedAt)) + '</div>' +
        '<div class="hr-dot"><span>·</span></div>' +
        '<p class="label">التفريغ' + (a.transcriptEditedBy ? ' · مصحّح على أخطاء السمع' : '') + '</p>' +
        (a.transcript
          ? '<p class="body" id="tr">' + esc(a.transcript) + '</p>'
          : '<p class="tiny">' + (a.status === 'failed' ? 'التفريغ فشل. ' : 'عم نفرغ… ') +
            '<button class="btn small quiet" id="retryTr">جرّب التفريغ تاني</button></p>') +
        (a.transcript ? '<button class="btn quiet small" id="editTr">صحّح أخطاء السمع</button>' : '') +
        (a.transcriptEditedBy ? '<p class="tiny">صحّحها ' + esc(a.transcriptEditedBy) + ' · ' + esc(dateAr(a.transcriptEditedAt)) + '. الأصل محفوظ.</p>' : '')
      : '<p class="tiny">لسا ما وصل جوابها على هالسؤال.</p>') +
    '<div class="hr-dot"><span>·</span></div>' +
    '<p class="label">أصوات العيلة على نفس الحكاية</p>' +
    voicesHtml +
    (canVoice ? recorderMarkup({ label: '● وأنا أتذكر (٣٠ ثانية)', note: 'حد أقصى ٣٠ ثانية. صوت بس، بلا تعليق مكتوب.' }) : '') +
    '<div class="hr-dot"><span>·</span></div>' +
    '<p class="label">مين معانا</p><ul class="list">' + statusRows + '</ul>' +
    pageNo(11) + '</div>';

  return {
    html,
    after(root) {
      const edit = root.querySelector('#editTr');
      if (edit) edit.onclick = () => {
        sheet('<p class="t-type" style="color:var(--door)">صحّح أخطاء السمع بس</p>' +
          '<p class="tiny">ما حدا بيعيد كتابة كلامها. الشي المسموح: كلمة سمعها التفريغ غلط بسبب اللهجة. الأصل بيضل محفوظ.</p>' +
          '<textarea id="trEdit">' + esc(a.transcript) + '</textarea>' +
          '<button id="trSave">احفظ التصحيح</button><button class="quiet" id="trCancel">إلغاء</button>');
        document.getElementById('trCancel').onclick = closeSheet;
        document.getElementById('trSave').onclick = async () => {
          const val = document.getElementById('trEdit').value.trim();
          const btn = document.getElementById('trSave');
          btn.disabled = true; btn.textContent = 'عم نحفظ…';
          try {
            await api.saveTranscript(store.token, wk.number, val, me ? me.name : 'عضو');
            closeSheet(); await refresh(); location.reload();
          } catch (e) { btn.disabled = false; btn.textContent = 'احفظ التصحيح'; toast(e.message); }
        };
      };
      const retry = root.querySelector('#retryTr');
      if (retry) retry.onclick = async () => {
        retry.disabled = true; retry.textContent = 'عم نفرغ…';
        await api.retranscribe(store.token, wk.number);
        setTimeout(async () => { await refresh(); location.reload(); }, 6000);
      };
      if (canVoice) {
        wireRecorder(root, {
          max: 30,
          onDone: async (out) => {
            try {
              await api.uploadVoice(store.token, wk.number, out.blob, out.mime, out.duration);
              await refresh(); location.reload();
            } catch (e) { toast('ما قدرنا نرفع صوتك: ' + e.message); }
          },
        });
      }
    },
  };
}

// ---------------- timeline ----------------
export async function timeline({ session }) {
  const elder = elderOf(session);
  const weeks = (session.weeks || []).filter((w) => w.question && w.answer);
  const byYear = {};
  for (const w of weeks) {
    const y = (w.answer.recordedAt || '').slice(0, 4) || String(session.family.yearStart);
    (byYear[y] = byYear[y] || []).push(w);
  }
  const years = Object.keys(byYear).sort().reverse();
  const rows = years.map((y) =>
    '<div class="hr-dot"><span>' + ar(y) + '</span></div>' +
    byYear[y].slice().reverse().map((w) => {
      const a = w.answer;
      return '<div class="card">' +
        '<div class="meta"><span>الأسبوع ' + ar(w.number) + '</span><span>' + esc(shortDate(a.recordedAt)) + '</span>' +
        '<span>' + durWords(a.durationS) + '</span></div>' +
        '<p class="q" style="margin-top:6px">' + esc(a.title || w.question.text) + '</p>' +
        (a.transcript ? '<p class="tiny" style="margin-top:6px">' + esc(a.transcript.slice(0, 110)) + (a.transcript.length > 110 ? '…' : '') + '</p>' : '') +
        '<div class="row" style="margin-top:10px"><audio controls preload="none" style="width:100%" src="' + esc(api.audio(a.audioKey)) + '"></audio></div>' +
        '<a class="btn small ghost" style="margin-top:8px" href="#/story/' + esc(a.slug) + '">افتح الحكاية</a>' +
        '</div>';
    }).join('')
  ).join('');

  const html = '<div class="page">' + head('الخط الزمني', ar(weeks.length) + ' حكايات') +
    '<div class="field"><input type="text" id="search" placeholder="دوّر بالكلام…"></div>' +
    '<p class="label">السنة كاملة · ' + ar(52) + ' أسبوع</p>' +
    '<div class="year-grid">' + Array.from({ length: 52 }, function (_, i) {
      var n = i + 1;
      var w = weeks.find(function (x) { return x.number === n; });
      return w
        ? '<a class="cell filled" href="#/story/' + esc(w.answer.slug) + '">' + ar(n) + '</a>'
        : '<span class="cell">' + ar(n) + '</span>';
    }).join('') + '</div>' +
    '<div id="list">' + (rows || '<p class="lede">ما في حكايات بعد.</p>') + '</div>' +
    pageNo(13) + '</div>';

  return {
    html,
    after(root) {
      const input = root.querySelector('#search');
      input.oninput = () => {
        const q = input.value.trim();
        root.querySelectorAll('#list .card').forEach((card) => {
          card.style.display = !q || card.textContent.includes(q) ? '' : 'none';
        });
      };
    },
  };
}

// ---------------- story ----------------
export async function story({ session, param, query }) {
  const code = query && query.get('code');
  if (code) {
    let data;
    try { data = await api.publicStory(code, param); }
    catch (e) { return { html: '<div class="page">' + head('الحكاية', '') + '<div class="err">الكود مش صحيح أو الحكاية مش موجودة.</div><a class="btn ghost" href="#/start">افتح التطبيق</a></div>' }; }
    const a = data.story;
    const elder = data.elder || {};
    const html = '<div class="page">' +
      head('الأسبوع ' + ar(a.weekNumber) + (a.title ? ' · ' + a.title : ''), data.familyName) +
      (data.question ? '<p class="question-big">' + esc(data.question) + '</p>' : '') +
      audioBox(data.audioUrl, 'صوتها على الحكاية', durWords(a.durationS)) +
      '<div class="sign">' + esc([elder.name, elder.city].filter(Boolean).join(' · ')) + ' · ' + esc(dateAr(a.recordedAt)) + '</div>' +
      '<div class="hr-dot"><span>·</span></div>' +
      '<p class="body">' + esc(a.transcript || 'التفريغ لسا ما جهز.') + '</p>' +
      pageNo(a.weekNumber + 6) + '</div>';
    return { html };
  }

  const wk = ((session && session.weeks) || []).find((w) => w.answer && w.answer.slug === param);
  const elder = elderOf(session);
  if (!wk) {
    return { html: '<div class="page">' + head('الحكاية', '') + '<p class="lede">ما لقينا هالحكاية.</p><a class="btn ghost" href="#/timeline">الخط الزمني</a></div>' };
  }
  const a = wk.answer, q = wk.question;
  const html = '<div class="page">' +
    head('الأسبوع ' + ar(wk.number) + (a.title ? ' · ' + a.title : ''), session.family.name) +
    (q ? '<p class="question-big">' + esc(q.text) + '</p>' : '') +
    audioBox(api.audio(a.audioKey), 'صوتها على الحكاية', durWords(a.durationS)) +
    '<div class="sign">' + esc(elder ? elder.name : '') + (elder && elder.city ? ' · ' + esc(elder.city) : '') + ' · ' + esc(dateAr(a.recordedAt)) + '</div>' +
    '<div class="hr-dot"><span>·</span></div>' +
    '<p class="body">' + esc(a.transcript || 'التفريغ لسا ما جهز.') + '</p>' +
    ((wk.voices || []).length
      ? '<div class="hr-dot"><span>·</span></div><p class="label">أصوات العيلة على نفس الحكاية</p><ul class="list">' +
        wk.voices.map((v) => '<li><span class="who">' + esc(v.memberName) + '<small>' + esc(v.city || '') + ' · ' + durWords(v.durationS) + '</small></span></li>').join('') + '</ul>'
      : '') +
    pageNo(wk.number + 6) + '</div>';
  return { html };
}

// ---------------- elder screen ----------------
export async function elder({ token }) {
  if (!token) {
    return { html: '<div class="page"><p class="lede">اللينك ناقص.</p></div>' };
  }
  let data;
  try {
    data = await api.elder(token);
  } catch (e) {
    return { html: '<div class="page"><div class="err">اللينك ما فتح. جرّب تفتحه من الرسالة من جديد.</div></div>' };
  }

  if (!data.question) {
    return {
      html: '<div class="page">' + head(data.familyName, '') +
        '<p class="question-elder">ما في سؤال هالأسبوع بعد.</p>' +
        '<p class="tiny">' + esc(data.builderName) + ' لسا بيجهز السؤال. لما يجهز، بيوصلك على واتساب.</p></div>',
    };
  }

  const q = data.question;
  const answered = data.answered;

  const html = '<div class="page">' +
    '<p class="tiny center">بتفتح من الرسالة، ما بتنزّل شي</p>' +
    '<div class="hair"></div>' +
    '<p class="t-type" style="font-size:15px;color:var(--door);margin-bottom:2px">سؤال من ' + esc(data.builderName) + '</p>' +
    (q.audioUrl
      ? '<div class="audio" style="margin-top:8px"><audio id="qaudio" controls preload="auto" src="' + esc(q.audioUrl) + '"></audio>' +
        '<div class="cap"><span>اسمع سؤاله</span><span>' + durWords(q.duration || 0) + '</span></div></div>'
      : '') +
    '<p class="question-elder">' + esc(q.text) + '</p>' +
    '<p class="tiny">مش امتحان، احكي زي ما بتحكي مع حدا.</p>' +
    '<div id="elderBox"></div>' +
    pageNo(1) + '</div>';

  return {
    html,
    after(root) {
      const box = root.querySelector('#elderBox');
      const audio = root.querySelector('#qaudio');
      const AR = (s) => ar(Math.floor(s / 60)) + ':' + ar(String(Math.floor(s % 60)).padStart(2, '0'));

      function done(finalAnswered) {
        box.innerHTML = '<div class="rec-wrap"><p class="t-type" style="font-size:22px;color:var(--door);margin:0 0 6px">' + (finalAnswered ? 'وصل، شكراً' : 'وصلت') + '</p>' +
          '<p class="tiny" style="margin:0 0 10px">جوابك محفوظ بصوتك، زي ما حكيتيه.</p>' +
          '<audio id="mine" controls preload="metadata" style="width:100%"></audio>' +
          '<button class="btn quiet" id="again" style="margin-top:12px">بتقدري تعيدي</button></div>';
        box.querySelector('#again').onclick = () => {
          box.innerHTML = recorderMarkup({ label: '● احكي من جديد', note: '' });
          wire();
        };
      }

      function wire() {
        wireRecorder(root, {
          max: 180,
          onDone: async (out) => {
            const mine = box.querySelector('#mine');
            box.innerHTML = '<div class="rec-wrap"><p class="t-type" style="font-size:22px;color:var(--door);margin:0">عم نوصل صوتك…</p>' +
              '<p class="tiny">خلي الصفحة مفتوحة شوي.</p></div>';
            try {
              await api.uploadAnswer(token, data.weekNumber, out.blob, out.mime, out.duration);
              box.innerHTML = '<div class="rec-wrap"><p class="t-type" style="font-size:22px;color:var(--door);margin:0 0 6px">وصلت، شكراً</p>' +
                '<p class="tiny" style="margin:0 0 10px">بدك تسمع حالك؟</p>' +
                '<audio id="mine" controls preload="metadata" style="width:100%"></audio>' +
                '<button class="btn quiet" id="again" style="margin-top:12px">بتقدري تعيدي</button></div>';
              const play = box.querySelector('#mine');
              play.src = URL.createObjectURL(out.blob);
              box.querySelector('#again').onclick = () => {
                box.innerHTML = recorderMarkup({ label: '● احكي من جديد', note: '' });
                wire();
              };
            } catch (e) {
              box.innerHTML = '<div class="err">ما وصل الصوت. جرّب مرة تانية.</div>' +
                '<button class="btn" id="retry">جرّب تاني</button>';
              box.querySelector('#retry').onclick = () => {
                box.innerHTML = recorderMarkup({ label: '● احكي', note: '' });
                wire();
              };
            }
          },
        });
      }

      if (answered) {
        box.innerHTML = '<div class="rec-wrap"><p class="t-type" style="font-size:20px;color:var(--door);margin:0 0 8px">وصل جوابك هالأسبوع، شكراً</p>' +
          '<p class="tiny">بتقدري تسمعي حالك أو تعيدي.</p>' +
          '<audio id="mine" controls preload="metadata" style="width:100%" src="' + esc(data.answerAudioUrl || '') + '"></audio>' +
          '<button class="btn quiet" id="again" style="margin-top:12px">بتقدري تعيدي</button></div>';
        const again = box.querySelector('#again');
        if (again) again.onclick = () => {
          box.innerHTML = recorderMarkup({ label: '● احكي من جديد', note: '' });
          wire();
        };
      } else {
        box.innerHTML = '<button class="big-rec" id="bigRec">احكي</button>' +
          '<p class="tiny center" style="margin-top:10px">لحد ٣ دقايق. اضغط «احكي»، وبعدها «إيقاف».</p>';
        box.querySelector('#bigRec').onclick = async () => {
          box.innerHTML = recorderMarkup({ label: '', note: 'عم نسجل… احكي براحتك' });
          const start = box.querySelector('[data-start]');
          if (start) start.style.display = 'none';
          wire();
          const stopBtn = box.querySelector('[data-stop]');
          if (stopBtn) { stopBtn.hidden = false; stopBtn.textContent = '■ إيقاف'; }
          const wrap = box.querySelector('[data-rec]');
          const timer = wrap.querySelector('[data-timer]');
          const lvl = wrap.querySelector('[data-level]');
          const rec = new Recorder();
          try {
            await rec.start({
              maxSeconds: 180,
              onTick: (s) => { timer.textContent = AR(s); },
              onLevel: (v) => { lvl.style.width = Math.round(v * 100) + '%'; },
            });
          } catch (e) {
            box.innerHTML = '<div class="err">ما قدرنا نوصل للمايك. اضغط على أيقونة المايك فوق وسمح للتسجيل، أو افتح اللينك من سفاري.</div>' +
              '<button class="btn" id="retryMic">جرّب تاني</button>';
            const r = box.querySelector('#retryMic');
            if (r) r.onclick = () => { box.innerHTML = ''; location.reload(); };
            return;
          }
          if (stopBtn) stopBtn.onclick = async () => {
            stopBtn.hidden = true;
            box.innerHTML = '<div class="rec-wrap"><p class="t-type" style="font-size:20px;margin:0">عم نوصل صوتك…</p></div>';
            const out = await rec.stop();
            try {
              await api.uploadAnswer(token, data.weekNumber, out.blob, out.mime, out.duration);
              box.innerHTML = '<div class="rec-wrap"><p class="t-type" style="font-size:24px;color:var(--door);margin:0 0 8px">وصلت، شكراً</p>' +
                '<p class="tiny" style="margin:0 0 10px">بدك تسمع حالك؟</p>' +
                '<audio id="mine" controls preload="metadata" style="width:100%"></audio>' +
                '<button class="btn quiet" id="again" style="margin-top:12px">بتقدري تعيدي</button></div>';
              box.querySelector('#mine').src = URL.createObjectURL(out.blob);
              box.querySelector('#again').onclick = () => {
                box.innerHTML = recorderMarkup({ label: '● احكي من جديد', note: '' });
                wire();
              };
            } catch (e) {
              box.innerHTML = '<div class="err">ما وصل الصوت: ' + esc(e.message) + '</div><button class="btn" id="retry">جرّب تاني</button>';
              box.querySelector('#retry').onclick = () => location.reload();
            }
          };
        };
      }
    },
  };
}

// ---------------- join ----------------
export async function join({ query }) {
  const t = query.get('t');
  if (!t) return { html: '<div class="page"><p class="lede">اللينك ناقص.</p></div>' };
  const html = '<div class="page">' + head('دعوة', '') +
    '<p class="lede">انتَ مدعو تنضم لعيلة على حكايتنا.</p>' +
    '<p class="tiny">مين بيسمع صوتك: أعضاء العيلة المؤكدين بس. ما في استماع من برّا العيلة، وما في تحليل صوتي ولا إعلانات.</p>' +
    '<button id="goJoin">انضم للعيلة</button>' +
    '<a class="btn quiet" href="#/start">أنا باني العيلة، بدي أعمل عيلة جديدة</a>' +
    pageNo(1) + '</div>';
  return {
    html,
    after(root) {
      root.querySelector('#goJoin').onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = 'عم ننضم…';
        try {
          const out = await api.join(t);
          store.setToken(out.token);
          location.hash = '#/';
        } catch (err) { toast(err.message); e.target.disabled = false; e.target.textContent = 'انضم للعيلة'; }
      };
    },
  };
}

// ---------------- settings ----------------
export async function settings({ session }) {
  const f = session.family;
  const members = session.members || [];
  const html = '<div class="page">' + head('الإعدادات', BUILD) +
    '<ul class="list">' +
      '<li><span class="who">العيلة<small>' + esc(f.name) + '</small></span></li>' +
      '<li><span class="who">اللهجة<small>' + esc(f.dialect) + '</small></span></li>' +
      '<li><span class="who">الأعضاء<small>' + ar(members.length) + '</small></span></li>' +
      '<li><span class="who">سنة البداية<small>' + ar(f.yearStart) + '</small></span></li>' +
    '</ul>' +
    '<div class="hr-dot"><span>·</span></div>' +
    '<p class="label">الخصوصية</p>' +
    '<p class="tiny">أعضاء العيلة المؤكدين بس بيسمعوا. ما في تحليل صوتي، ولا تدريب على أصواتكم، ولا إعلانات، ولا بيع داتا. المحرك بياخد نص التفريغ بس، مش الصوت. لينك الكبير token طويل بلا باسورد، وما بيظهر بأي بحث.</p>' +
    '<div class="hr-dot"><span>·</span></div>' +
    '<p class="label">شو منعرف عنك</p>' +
    '<p class="tiny">اسمك، مدينتك، صلته بالعيلة، رقم واتسابك (إذا كتبته)، وأصواتك وحكاياتك. ما في شي تاني.</p>' +
    '<button class="btn quiet" id="export">تصدير كل شي (JSON)</button>' +
    '<div class="hr-dot"><span>·</span></div>' +
    '<a class="btn ghost" href="spike.html">صفحة فحص التسجيل</a>' +
    '<p class="tiny" style="margin-top:14px">حكايتنا · نسخة أولى. الـPDF والـQR وطباعة الكتاب بعد ما تمشي الحلقة الأساسية على موبايل حقيقي.</p>' +
    pageNo(15) + '</div>';
  return {
    html,
    after(root) {
      root.querySelector('#export').onclick = () => {
        const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'hikayatna-' + session.family.id + '.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      };
    },
  };
}

// ---------------- book ----------------
function splitSentences(text) {
  const out = [];
  let cur = '';
  const s = String(text || '').trim();
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    cur += ch;
    if (ch === '.' || ch === '؟' || ch === '!') { out.push(cur.trim()); cur = ''; }
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

function paragraphs(text, count) {
  const sents = splitSentences(text);
  if (!sents.length) return [''];
  const size = Math.ceil(sents.length / count);
  const out = [];
  for (let i = 0; i < sents.length; i += size) out.push(sents.slice(i, i + size).join(' '));
  return out;
}

function qrSvg(text) {
  try {
    const q = window.qrcode(0, 'M');
    q.addData(text);
    q.make();
    return q.createSvgTag(5, 3);
  } catch (e) {
    return '<div class="cap-s">ما قدرنا نرسم الكود</div>';
  }
}

function ageOf(birthYear) {
  if (!birthYear) return null;
  const y = new Date().getFullYear() - Number(birthYear);
  return y > 0 ? y : null;
}

function pg(cls, n, inner) {
  return '<section class="pg ' + cls + '">' + inner +
    '<span class="folio">' + ar(n) + '</span>' +
    '<span class="foot">نص تجريبي للعرض · حكايتنا</span></section>';
}

function runningHead(right, left) {
  return '<div class="rh"><span>' + esc(right) + '</span><span>' + esc(left) + '</span></div><div class="rh-line"></div>';
}

export function bookPages(session) {
  const family = session.family;
  const elder = elderOf(session);
  const stories = (session.weeks || []).filter((w) => w.question && w.answer);
  const code = family.code || '';
  const elderAge = elder ? ageOf(elder.birthYear) : null;
  const elderSign = [elder ? elder.name : '', elderAge ? ar(elderAge) + ' سنة' : '', elder && elder.city ? elder.city : ''].filter(Boolean).join(' · ');

  const pages = [];
  let n = 1;

  pages.push(pg('right', n++, '<div class="opening-name">' + esc(family.name) + '</div>' +
    '<p class="opening-line">اثنان وخمسون سؤالًا، وثلاثة أصوات، وسنة واحدة</p>' +
    '<p class="year">' + ar(family.yearStart) + '</p>'));
  const firstQ = stories.length ? stories[0].question.text : '—';
  pages.push(pg('left', n++, '<p class="q-alone">' + esc(firstQ) + '</p>'));

  for (const w of stories) {
    const a = w.answer;
    const title = a.title || w.question.text;
    const dateTxt = dateAr(a.recordedAt);
    const ps = paragraphs(a.transcript || '', 3);
    pages.push(pg('right', n++,
      runningHead('الأسبوع ' + ar(w.number) + ' · ' + title, family.name) +
      '<h2 class="title">' + esc(title) + '</h2>' +
      '<p class="deck">حكاية من الأسبوع ' + ar(w.number) + ' · ' + esc(dateTxt) + '</p>' +
      ps.map((p) => '<p class="story">' + esc(p) + '</p>').join('') +
      '<div class="sign">' + esc(elderSign) + '</div>'));
    const voices = w.voices || [];
    pages.push(pg('left', n++,
      '<p class="title" style="font-size:13pt;margin-bottom:6mm">أصوات العيلة على نفس الحكاية</p>' +
      (voices.length
        ? voices.map((v) => '<div class="voice"><div class="vname">' + esc(v.memberName || '') + '</div>' +
            '<div class="vcity">' + esc(v.city || '') + ' · ' + durWords(v.durationS) + '</div></div>').join('')
        : '<p class="story" style="opacity:.6">ما في أصوات على هالحكاية بعد.</p>')));
    const storyUrl = location.origin + location.pathname + '#/story/' + encodeURIComponent(a.slug) + '?code=' + encodeURIComponent(code);
    pages.push(pg('right', n++,
      '<p class="title" style="font-size:14pt">صوتها على الورق</p>' +
      '<div class="qrbox">' + qrSvg(storyUrl) + '</div>' +
      '<p class="cap">امسح الكود بأي كاميرا وبتسمعها تحكي عن ' + esc(title) + '</p>' +
      '<div class="sign"><div class="cap-s">المدّة ' + durWords(a.durationS) + ' · الجواب كامل، بلا مونتاج</div>' +
      '<div class="cap-s">الأسبوع ' + ar(w.number) + ' · ' + esc(dateTxt) + '</div></div>'));
    const segs = Array.isArray(a.segments) ? a.segments : [];
    let pullLine = '';
    let pullLabel = 'من الجواب';
    if (segs.length) {
      const best = segs.slice().sort((x, y) => (y.text || '').length - (x.text || '').length)[0];
      pullLine = (best.text || '').trim();
      const mm = Math.floor((best.start || 0) / 60);
      const ss = Math.round((best.start || 0) % 60);
      pullLabel = 'من الجواب، الدقيقة ' + ar(mm) + ':' + ar(String(ss).padStart(2, '0'));
    } else {
      const s = splitSentences(a.transcript || '');
      pullLine = (s[1] || s[0] || '').trim();
    }
    pages.push(pg('left', n++,
      '<p class="cap-s">' + esc(pullLabel) + '</p>' +
      '<p class="pull">«' + esc(pullLine) + '»</p>' +
      '<div class="sign">' + esc([elder ? elder.name : '', elder && elder.city ? elder.city : ''].filter(Boolean).join(' · ')) + '</div>'));
  }
  return { pages, stories, code };
}

export async function book({ session }) {
  const { pages, stories, code } = bookPages(session);
  const html = '<div class="page book-intro">' + head('الكتاب', ar(stories.length) + ' من ' + ar(52)) +
    '<p class="tiny">الكتاب بيتولّد من نفس الكود اللي بتشوفه على الشاشة: صفحة لكل حكاية، وصفحة صوت بكود QR. الورق والخط والحبر بيتغيّروا بالتيمبلت، والتخطيط واحد.</p>' +
    '<div class="bookbar" id="tplbar">' +
      '<button class="chip" data-tpl="1" aria-pressed="true">١ · تايب رايتر</button>' +
      '<button class="chip" data-tpl="2" aria-pressed="false">٢ · نسخ نظيف</button>' +
      '<button class="chip" data-tpl="3" aria-pressed="false">٣ · كلاسيكي دافئ</button>' +
    '</div>' +
    '<button id="printBtn">احفظ الكتاب PDF</button>' +
    '<p class="tiny book-note" id="bookNote">' + (code ? 'كود العيلة: ' + esc(code) + ' · ' : '') +
      'الصفحة اليمين رقمها أصغر. ظل الطيّة على الشاشة بس، وبينشال بالطباعة.</p>' +
    '</div>' +
    '<div class="book tpl-1" id="book">' + pages.join('') + '</div>';

  return {
    html,
    after(root) {
      const bookEl = root.querySelector('#book');
      root.querySelectorAll('#tplbar .chip').forEach((b) => {
        b.onclick = () => {
          root.querySelectorAll('#tplbar .chip').forEach((x) => x.setAttribute('aria-pressed', 'false'));
          b.setAttribute('aria-pressed', 'true');
          bookEl.className = 'book tpl-' + b.dataset.tpl;
        };
      });
      root.querySelector('#printBtn').onclick = () => window.print();
    },
  };
}
