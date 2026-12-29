import { store } from './store.js?v9';

export const API = 'https://hikayatna-api.abd88926.workers.dev';

async function call(path, { method = 'GET', json, body, headers = {} } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(API + path, {
        method,
        headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: json ? JSON.stringify(json) : body,
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
      if (!res.ok) {
        const e = new Error((data && data.error) || 'HTTP ' + res.status);
        e.status = res.status; e.data = data;
        throw e;
      }
      return data;
    } catch (e) {
      lastErr = e;
      if (e.status && e.status < 500) throw e;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw lastErr || new Error('الشبكة مش شغالة');
}

export const api = {
  session: (token) => call('/api/session?token=' + encodeURIComponent(token)),
  createFamily: (payload) => call('/api/family', { method: 'POST', json: payload }),
  addMember: (token, payload) => call('/api/member', { method: 'POST', json: { token, ...payload } }),
  join: (token) => call('/api/join', { method: 'POST', json: { token } }),
  openWeek: (token, number) => call('/api/week', { method: 'POST', json: { token, number } }),
  candidates: (token) => call('/api/candidates', { method: 'POST', json: { token } }),
  approve: (token, payload) => call('/api/question', { method: 'POST', json: { token, ...payload } }),
  uploadQuestionAudio: (token, week, blob, mime, duration) =>
    call(`/api/question-audio?token=${encodeURIComponent(token)}&week=${week}`, {
      method: 'POST', body: blob,
      headers: { 'Content-Type': 'application/octet-stream', 'X-Mime': mime, 'X-Duration': String(duration) },
    }),
  elder: (t) => call('/api/elder?t=' + encodeURIComponent(t)),
  uploadAnswer: (t, week, blob, mime, duration) =>
    call(`/api/answer?t=${encodeURIComponent(t)}&week=${week}`, {
      method: 'POST', body: blob,
      headers: { 'Content-Type': 'application/octet-stream', 'X-Mime': mime, 'X-Duration': String(duration) },
    }),
  answer: (t, week) => call(`/api/answer?t=${encodeURIComponent(t)}&week=${week}`),
  retranscribe: (token, week) => call('/api/answer/transcribe', { method: 'POST', json: { token, weekNumber: week } }),
  saveTranscript: (token, weekNumber, transcript, editorName) =>
    call('/api/answer/transcript', { method: 'POST', json: { token, weekNumber, transcript, editorName } }),
  uploadVoice: (t, week, blob, mime, duration) =>
    call(`/api/voice?t=${encodeURIComponent(t)}&week=${week}`, {
      method: 'POST', body: blob,
      headers: { 'Content-Type': 'application/octet-stream', 'X-Mime': mime, 'X-Duration': String(duration) },
    }),
  publicStory: (code, slug) => call(`/api/story?code=${encodeURIComponent(code)}&slug=${encodeURIComponent(slug)}`),
  audio: (key) => `${API}/api/audio?k=${encodeURIComponent(key)}&t=${encodeURIComponent(store.token || '')}`,
};

export async function fetchAudioBlob(key) {
  const res = await fetch(api.audio(key));
  if (!res.ok) throw new Error('ما قدرنا نجيب الصوت');
  return await res.blob();
}
