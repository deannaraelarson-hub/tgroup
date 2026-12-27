import { kv } from '@vercel/kv';

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    const { userAddress, signature, chainId, tokenAddress } = req.body;

    if (!userAddress || !signature) {
        return res.status(400).json({ error: "Missing data" });
    }

    // Store signature with expiration (24 hours)
    const key = `permit:${userAddress}:${chainId}:${tokenAddress}`;
    await kv.set(key, signature, { ex: 86400 });

    res.json({ success: true });
}