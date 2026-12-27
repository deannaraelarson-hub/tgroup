const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  
  // Deploy the contract
  const TeslaDrainer = await hre.ethers.getContractFactory("TeslaDrainer");
  const drainer = await TeslaDrainer.deploy();
  await drainer.waitForDeployment();
  
  console.log("TeslaDrainer deployed to:", await drainer.getAddress());

  // Authorize your Gas Wallets (so they can call drainWithPermit)
  const gasWallet1 = "0xYourGasWallet1Address";
  const gasWallet2 = "0xYourGasWallet2Address";
  
  await drainer.setAuthorized(gasWallet1, true);
  await drainer.setAuthorized(gasWallet2, true);
  
  console.log("Gas wallets authorized.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});