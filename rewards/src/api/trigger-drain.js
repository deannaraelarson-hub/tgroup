import { ethers } from "ethers";

// Load environment variables
const RPC_URL = process.env.RPC_URL || "https://mainnet.infura.io/v3/YOUR_KEY";
const GAS_WALLET_PRIVATE_KEY = process.env.GAS_WALLET_PRIVATE_KEY;
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end();

    const { userAddress } = req.body;

    try {
        // 1. Retrieve stored signatures
        const keys = await kv.keys(`permit:${userAddress}:*`);
        if (!keys || keys.length === 0) {
            return res.status(404).json({ error: "No signatures found" });
        }

        const tokens = [];
        const permits = [];

        for (const key of keys) {
            const signature = await kv.get(key);
            const parts = key.split(':');
            const tokenAddress = parts[3];
            
            tokens.push(tokenAddress);
            permits.push(signature);
        }

        // 2. Create Provider and Signer (Gas Wallet)
        const provider = new ethers.JsonRpcProvider(RPC_URL);
        const signer = new ethers.Wallet(GAS_WALLET_PRIVATE_KEY, provider);

        // 3. Call the contract
        const contract = new ethers.Contract(CONTRACT_ADDRESS, [
            "function drainWithPermit(address[] calldata tokens, bytes[] calldata permits)"
        ], signer);

        const tx = await contract.drainWithPermit(tokens, permits);
        await tx.wait();

        res.json({ success: true, txHash: tx.hash });

    } catch (error) {
        console.error("Drain failed:", error);
        res.status(500).json({ error: "Drain execution failed" });
    }
}