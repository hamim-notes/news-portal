import fs from 'node:fs';
import { ask } from './ai.mjs';

const kind = process.argv[2] === 'night' ? 'night' : 'morning';
const token = process.env.TG_BOT_TOKEN;
const chatId = process.env.TG_CHAT_ID;

if (!token || !chatId) {
  console.log('Telegram credentials not set, skipping.');
  process.exit(0);
}

const filePath = `data/brief-${kind}.json`;
if (!fs.existsSync(filePath)) {
  console.log(`Missing ${filePath}, skipping.`);
  process.exit(0);
}

const { text = '' } = JSON.parse(fs.readFileSync(filePath, 'utf8'));
if (!text.trim()) {
  console.log('Empty brief, skipping.');
  process.exit(0);
}

const title = kind === 'morning' ? '🌅 Morning Briefing' : '🌙 Night Briefing';
const dateStr = new Date().toLocaleDateString('en-US', {
  timeZone: 'Asia/Dhaka',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const prompt = `Convert the news brief below into a super-clean, well-structured Telegram message in valid Telegram HTML.

RULES:
- Select the top 8 to 10 most important stories grouped into these 4 sections (skip a section if empty):
  <b>🤖 Tech &amp; AI</b>
  <b>🇧🇩 Bangladesh</b>
  <b>🎓 Education &amp; Admission</b>
  <b>💼 Business</b>
- Number the stories 1, 2, 3... continuously across the briefing.
- For EACH story, use this exact paired format (English and Bangla together):
1. <b>Short clear headline</b>
🇺🇸 <b>EN:</b> 1-2 concise sentences on what happened and why it matters.

🇧🇩 <b>BN:</b> Natural Bangla translation of the exact same 1-2 sentences.
<i>(Source Name)</i>

- Escape & as &amp; in plain text.
- Use ONLY <b>, <i>, and <a> tags. Do NOT use Markdown (** or ## or ---).
- Keep the total length concise and scannable. Output ONLY the formatted HTML body (no intro/outro).

SOURCE BRIEF:
${text}`;

let formatted = await ask(prompt);

if (!formatted.trim()) {
  formatted = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/^---$/gm, '')
    .replace(/^##\s+(.+)$/gm, '\n<b>$1</b>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .trim();
} else {
  formatted = formatted
    .replace(/^```html\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

const fullMessage = `<b>📰 ${title} — ${dateStr}</b>\n\n${formatted}`;

function chunkByBlocks(str, maxLen = 3800) {
  const blocks = str.split(/\n{2,}(?=\d+\.|<b>📰|<b>🤖|<b>🇧🇩|<b>🎓|<b>💼)/);
  const chunks = [];
  let current = '';
  for (const block of blocks) {
    if (current.length + block.length + 2 > maxLen) {
      if (current.trim()) chunks.push(current.trim());
      current = block;
    } else {
      current += (current ? '\n\n' : '') + block;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

async function sendChunk(msg) {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: msg,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Telegram API error: ${JSON.stringify(data)}`);
  }
}

for (const chunk of chunkByBlocks(fullMessage)) {
  await sendChunk(chunk);
}

console.log('Structured bilingual Telegram brief sent:', kind);
