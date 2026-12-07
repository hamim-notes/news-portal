import fs from 'node:fs';
import { ask } from './ai.mjs';

const token = process.env.TG_BOT_TOKEN;
const chatId = process.env.TG_CHAT_ID;

if (!token || !chatId) {
  console.log('Telegram credentials not set, skipping.');
  process.exit(0);
}

if (!fs.existsSync('data/gk.json')) {
  console.log('Missing data/gk.json, skipping.');
  process.exit(0);
}

const db = JSON.parse(fs.readFileSync('data/gk.json', 'utf8'));
const sentPath = 'data/gk-sent.json';
const sentList = fs.existsSync(sentPath)
  ? JSON.parse(fs.readFileSync(sentPath, 'utf8'))
  : [];
const sentSet = new Set(sentList);

function pickItems(key, count = 2) {
  const all = (db.days || []).flatMap(d => d[key] || []);
  const fresh = all.filter(c => c.q && !sentSet.has(c.q.toLowerCase()));
  const pool = fresh.length >= count ? fresh : all;
  return pool.slice(0, count);
}

const national = pickItems('national', 2);
const intl = pickItems('intl', 2);

if (!national.length && !intl.length) {
  console.log('No GK items available.');
  process.exit(0);
}

const timeStr = new Date().toLocaleTimeString('en-US', {
  timeZone: 'Asia/Dhaka',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const payload = { national, intl };
const prompt = `Format these Bangladesh National and International GK items into a crisp, exam-focused Telegram message in valid Telegram HTML.

RULES:
- Use two sections:
  <b>🇧🇩 National GK (বাংলাদেশ)</b>
  <b>🌍 International GK (আন্তর্জাতিক)</b>
- For EACH item, output ONLY:
  1. <b>[Main line / Question in English]</b> ([Bangla question])
  ✅ <b>Ans:</b> [Short exact answer in English] ([Bangla answer])
  📌 <i>[1 concise sentence of short context/detail in English & Bangla.]</i>

- Add a blank line between items.
- Escape & as &amp; in plain text.
- Use ONLY <b> and <i> tags. No Markdown (** or ## or ---).
- Output ONLY the formatted HTML body.

DATA:
${JSON.stringify(payload)}`;

let body = await ask(prompt);

function esc(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

if (!body.trim()) {
  const fmtList = (arr, start) =>
    arr
      .map(
        (c, i) =>
          `${start + i}. <b>${esc(c.q)}</b>\n${esc(c.qBn || '')}\n✅ <b>Ans:</b> ${esc(c.a)}${c.aBn ? ` (${esc(c.aBn)})` : ''}\n📌 <i>Category: ${esc(c.tag || 'GK')}</i>`
      )
      .join('\n\n');
  body = `<b>🇧🇩 National GK (বাংলাদেশ)</b>\n\n${fmtList(national, 1)}\n\n<b>🌍 International GK (আন্তর্জাতিক)</b>\n\n${fmtList(intl, national.length + 1)}`;
} else {
  body = body.replace(/^```html\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
}

const msg = `<b>🧠 Hourly GK Update — ${timeStr}</b>\n\n${body}`;

const res = await fetch(`[https://api.telegram.org/bot$](https://api.telegram.org/bot$){token}/sendMessage`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    chat_id: chatId,
    text: msg.slice(0, 4000),
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  }),
});
const data = await res.json();
if (!data.ok) {
  throw new Error(`Telegram API error: ${JSON.stringify(data)}`);
}

const newlySent = [...national, ...intl].map(c => c.q.toLowerCase());
const updatedSent = [...new Set([...newlySent, ...sentList])].slice(0, 500);
fs.writeFileSync(sentPath, JSON.stringify(updatedSent));
console.log('Hourly GK sent to Telegram:', newlySent.length);
