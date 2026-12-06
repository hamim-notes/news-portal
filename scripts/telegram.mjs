import fs from 'node:fs';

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

const { text = '', text_bn = '' } = JSON.parse(fs.readFileSync(filePath, 'utf8'));

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatForTelegram(md) {
  return escapeHtml(md)
    .replace(/^---$/gm, '')
    .replace(/^##\s+(.+)$/gm, '\n<b>$1</b>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function chunkText(str, maxLen = 3800) {
  const chunks = [];
  let current = '';
  for (const line of str.split('\n')) {
    if (current.length + line.length + 1 > maxLen) {
      if (current.trim()) chunks.push(current.trim());
      current = line;
    } else {
      current += (current ? '\n' : '') + line;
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

const title = kind === 'morning' ? '🌅 Morning Brief' : '🌙 Night Brief';

for (const [label, content] of [
  [`${title} (English)`, text],
  [`${title} (বাংলা)`, text_bn],
]) {
  if (!content.trim()) continue;
  const formatted = `<b>${label}</b>\n\n${formatForTelegram(content)}`;
  for (const chunk of chunkText(formatted)) {
    await sendChunk(chunk);
  }
}

console.log('Telegram brief sent:', kind);
