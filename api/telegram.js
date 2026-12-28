// api/telegram.js
// Runs on the Vercel server — TELEGRAM_BOT_TOKEN never leaves the server.

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { message } = req.body || {};
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Missing message' });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId   = process.env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    return res.status(500).json({ error: 'Telegram not configured' });
  }

  try {
    const tgRes = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          // The message is already HTML; escape only dynamic values on the client side
          text: message,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        })
      }
    );

    const data = await tgRes.json();
    if (!data.ok) {
      return res.status(502).json({
        error: 'Telegram API error',
        details: data.description
      });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('Telegram proxy failed:', e);
    return res.status(500).json({ error: 'Request to Telegram failed' });
  }
}
