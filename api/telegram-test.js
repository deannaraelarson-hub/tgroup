
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({
      success: false,
      error: 'GET required'
    });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return res.status(500).json({
      success: false,
      error: 'Telegram credentials missing'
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
          text: 'SUCCESS! Your Telegram bot is receiving messages from your Vercel application.'
        })
      }
    );

    const result = await response.json();

    console.log('[TELEGRAM TEST]', {
      httpStatus: response.status,
      success: result.ok
    });

    return res.status(result.ok ? 200 : 502).json({
      success: result.ok,
      message: result.ok
        ? 'Telegram message successfully delivered.'
        : 'Telegram rejected the message.',
      description: result.description || null
    });

  } catch (error) {
    console.error('[TELEGRAM TEST ERROR]', error.message);

    return res.status(500).json({
      success: false,
      error: 'Telegram request failed'
    });
  }
}
