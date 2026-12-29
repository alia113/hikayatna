export const store = {
  token: localStorage.getItem('hk_token') || '',
  elderToken: localStorage.getItem('hk_elder') || '',
  session: null,
  setToken(t) {
    this.token = t || '';
    if (t) localStorage.setItem('hk_token', t); else localStorage.removeItem('hk_token');
  },
  setElderToken(t) {
    this.elderToken = t || '';
    if (t) localStorage.setItem('hk_elder', t); else localStorage.removeItem('hk_elder');
  },
};
export function memberById(session, id) { return ((session && session.members) || []).find((m) => m.id === id) || null; }
export function elderOf(session) { return ((session && session.members) || []).find((m) => m.role === 'elder') || null; }
export function builderOf(session) { return ((session && session.members) || []).find((m) => m.isOwner) || null; }
export function lastWeek(session) { const w = (session && session.weeks) || []; return w.length ? w[w.length - 1] : null; }
export function weeksAnswered(session) { return ((session && session.weeks) || []).filter((w) => w.answer).length; }
