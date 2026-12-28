export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'POST required'
    });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return res.status(500).json({
      success: false,
      error: 'Telegram configuration missing'
    });
  }

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chat_id: chatId,
          text: 'Telegram integration connectivity test successful.'
        })
      }
    );

    const result = await response.json();

    console.log('[Telegram test]', {
      httpStatus: response.status,
      telegramAccepted: result.ok
    });

    return res.status(result.ok ? 200 : 502).json({
      success: result.ok,
      description: result.description || 'Message request completed'
    });

  } catch (error) {
    console.error('[Telegram test] Request failed:', error.message);

    return res.status(500).json({
      success: false,
      error: 'Telegram request failed'
    });
  }
}
