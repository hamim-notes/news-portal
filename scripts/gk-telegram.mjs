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
const picked = [...national, ...intl];

if (!picked.length) {
  console.log('No GK items available.');
  process.exit(0);
}

function esc(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Get 1-line short detail in JSON (safe, never breaks HTML)
let details = [];
try {
  const prompt = `For each GK Q&A below, write 1 very short sentence of exam context/detail (in English and Bangla combined, max 25 words total). Return ONLY a JSON array of strings in the exact same order.

${JSON.stringify(picked.map(c => ({ q: c.q, a: c.a, tag: c.tag })))}`;
  const raw = await ask(prompt, true);
  const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
  if (Array.isArray(parsed)) details = parsed;
} catch (e) {
  console.log('Detail generation skipped:', e.message);
}

function formatBlock(arr, startIdx) {
  return arr
    .map((c, i) => {
      const idx = startIdx + i;
      const d = details[idx - 1] || `Category: ${c.tag || 'GK'}`;
      const qBn = c.qBn ? `\n${esc(c.qBn)}` : '';
      const aBn = c.aBn ? ` (${esc(c.aBn)})` : '';
      return `${idx}. <b>${esc(c.q)}</b>${qBn}\n✅ <b>Ans:</b> ${esc(c.a)}${aBn}\n📌 <i>${esc(d)}</i>`;
    })
    .join('\n\n');
}

const timeStr = new Date().toLocaleTimeString('en-US', {
  timeZone: 'Asia/Dhaka',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const msg = [
  `<b>🧠 Hourly GK Update — ${esc(timeStr)}</b>`,
  national.length ? `<b>🇧🇩 National GK (বাংলাদেশ)</b>\n\n${formatBlock(national, 1)}` : '',
  intl.length ? `<b>🌍 International GK (আন্তর্জাতিক)</b>\n\n${formatBlock(intl, national.length + 1)}` : '',
]
  .filter(Boolean)
  .join('\n\n')
  .slice(0, 4000);

async function sendTelegram(text, html = true) {
  const payload = { chat_id: chatId, text, disable_web_page_preview: true };
  if (html) payload.parse_mode = 'HTML';
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

let res = await sendTelegram(msg, true);
if (!res.ok) {
  console.log('HTML send failed, retrying plain text:', JSON.stringify(res));
  res = await sendTelegram(msg.replace(/<[^>]+>/g, ''), false);
}
if (!res.ok) {
  throw new Error(`Telegram API error: ${JSON.stringify(res)}`);
}

const newlySent = picked.map(c => c.q.toLowerCase());
const updatedSent = [...new Set([...newlySent, ...sentList])].slice(0, 500);
fs.writeFileSync(sentPath, JSON.stringify(updatedSent));
console.log('Hourly GK sent to Telegram:', newlySent.length);
