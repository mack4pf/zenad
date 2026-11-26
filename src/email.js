// Transactional email through Resend (https://resend.com). Set RESEND_API_KEY in .env.
// From: support@zenadai.online (the domain must be verified in Resend).
// When no key is set, emails are skipped and logged, so nothing else breaks.
const FROM = () => process.env.EMAIL_FROM || 'Zenad AI <support@zenadai.online>';
const APP = () => (process.env.APP_URL || 'https://zenadai.online').replace(/\/$/, '');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout({ title, intro, rows = [], button, footnote }) {
  const table = rows.length ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:20px 0;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:9px 0;color:#6b7280;border-bottom:1px solid #eef0f3">${esc(k)}</td><td style="padding:9px 0;text-align:right;font-weight:600;color:#111827;border-bottom:1px solid #eef0f3">${esc(v)}</td></tr>`).join('')}</table>` : '';
  const btn = button ? `<p style="margin:26px 0"><a href="${esc(button.url)}" style="background:#111827;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;font-size:14px;display:inline-block">${esc(button.label)}</a></p>` : '';
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" style="width:100%;padding:32px 12px"><tr><td align="center">
<table role="presentation" style="width:100%;max-width:560px;background:#ffffff;border-radius:16px;padding:32px;border:1px solid #e5e7eb">
<tr><td>
<div style="display:flex;align-items:center;gap:10px;margin-bottom:24px"><span style="display:inline-block;width:32px;height:32px;line-height:32px;text-align:center;background:#111827;color:#fff;border-radius:8px;font-weight:800">Z</span> <b style="font-size:16px;color:#111827;margin-left:8px">zenad</b></div>
<h1 style="font-size:21px;line-height:1.35;color:#111827;margin:0 0 12px">${esc(title)}</h1>
<p style="font-size:15px;line-height:1.6;color:#374151;margin:0">${esc(intro)}</p>
${table}${btn}
${footnote ? `<p style="font-size:13px;line-height:1.6;color:#6b7280;margin:0">${esc(footnote)}</p>` : ''}
</td></tr></table>
<p style="font-size:12px;color:#9ca3af;margin:18px 0 0">Zenad AI · zenadai.online · Questions? Reply to this email or write to support@zenadai.online</p>
</td></tr></table></body></html>`;
}

async function send({ to, subject, ...content }) {
  const key = process.env.RESEND_API_KEY;
  const text = [content.title, '', content.intro, '', ...(content.rows || []).map(([k, v]) => `${k}: ${v}`), content.button ? `\n${content.button.label}: ${content.button.url}` : '', content.footnote ? `\n${content.footnote}` : ''].join('\n');
  if (!key) { console.log(`[email skipped: no RESEND_API_KEY] to=${to} subject="${subject}"`); return { skipped: true }; }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM(), to: [to], subject, html: layout(content), text, reply_to: 'support@zenadai.online' }),
    });
    if (!res.ok) { const why = (await res.text()).slice(0, 300); console.error('email failed:', res.status, why); return { ok: false, status: res.status, error: why }; }
    return { ok: true };
  } catch (e) {
    console.error('email error:', e.message);
    return { ok: false, error: e.message };
  }
}

module.exports = { send, layout, APP };
