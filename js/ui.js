export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const ar = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

export function dur(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  return ar(m) + ':' + ar(String(s).padStart(2, '0'));
}

export function durWords(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  if (!m) return ar(s) + ' ثانية';
  return ar(m) + ' دقيقة' + (s ? ' و' + ar(s) + ' ثانية' : '');
}

export function dateAr(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  try { return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }); }
  catch (e) { return d.toISOString().slice(0, 10); }
}

export function shortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  try { return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }); } catch (e) { return ''; }
}

export const ROLE = { elder: 'كبير', voice: 'صوت من العيلة', listener: 'مستمع' };
export function roleLabel(m) { return m && m.isOwner ? 'الباني' : (ROLE[m && m.role] || 'عضو'); }
export function pageNo(n) { return '<span class="page-no">' + ar(n) + '</span>'; }

export function audioBox(url, caption, sub) {
  if (!url) return '';
  return '<div class="audio"><audio controls preload="metadata" src="' + esc(url) + '"></audio>' +
    '<div class="cap"><span>' + esc(caption || '') + '</span><span>' + esc(sub || '') + '</span></div></div>';
}

export function sheet(html) {
  const el = document.getElementById('sheet');
  el.innerHTML = '<div class="sheet-inner">' + html + '</div>';
  el.hidden = false;
  el.onclick = (e) => { if (e.target === el) closeSheet(); };
  return el;
}
export function closeSheet() {
  const el = document.getElementById('sheet');
  el.hidden = true; el.innerHTML = '';
}
export function toast(msg) {
  sheet('<p>' + esc(msg) + '</p><button data-close>تمام</button>');
  const b = document.querySelector('[data-close]');
  if (b) b.onclick = closeSheet;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) {}
    document.body.removeChild(ta);
    return ok;
  }
}

export function waLink(phone, text) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  const base = digits ? 'https://wa.me/' + digits : 'https://wa.me/';
  return base + '?text=' + encodeURIComponent(text || '');
}

export async function shareAudio(blob, filename, title) {
  try {
    const file = new File([blob], filename, { type: blob.type || 'audio/mp4' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: title || 'سؤال الأسبوع' });
      return 'shared';
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancelled';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
