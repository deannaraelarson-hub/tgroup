export default async function handler(req, res) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  console.log('[DIAGNOSTICS] Endpoint executed');

  return res.status(200).json({
    success: true,
    server: 'Vercel',
    timestamp: new Date().toISOString(),

    telegram: {
      tokenLoaded: Boolean(token),
      chatIdLoaded: Boolean(chatId),
      configured: Boolean(token && chatId)
    }
  });
}