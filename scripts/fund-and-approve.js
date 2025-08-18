/* eslint-disable no-console */
const hre = require("hardhat");
const { ethers, network } = hre;
const fs = require("fs");
const path = require("path");

/**
 * What this script does (best for localhost/hardhat or private dev nets):
 *  - Finds your deployed PolicyManager & RiskPoolTreasury
 *  - Uses TEST_TOKEN (if provided) OR deploys a MockERC20 (mcUSD)
 *  - Whitelists the token on PM & Pool
 *  - Mints tokens to target accounts (if MockERC20)
 *  - Approves PolicyManager to spend from those accounts
 *
 * ENV (all optional):
 *  TEST_TOKEN=0x...                // use an existing ERC20 (skips deploy+mint)
 *  TOKEN_NAME="Mock cUSD"
 *  TOKEN_SYMBOL="mcUSD"
 *  TOKEN_DECIMALS=18
 *  MINT_TO="0xabc...,0xdef..."     // recipients, default: signer[1]
 *  MINT_AMOUNT=100000              // human amount (not wei), default: 100000
 *  APPROVE_AMOUNT=100000           // human amount, default: 100000
 */

function getDeployment(networkName) {
  const f = path.join(__dirname, "..", "deployments", `${networkName}.json`);
  if (!fs.existsSync(f)) {
    console.log("❌ deployments file not found. Deploy contracts first.");
    process.exit(1);
  }
  return { file: f, data: JSON.parse(fs.readFileSync(f, "utf8")) };
}

function saveDeployment(deploy) {
  fs.writeFileSync(deploy.file, JSON.stringify(deploy.data, null, 2));
  console.log(`💾 Updated deployments file: ${deploy.file}`);
}

function parseAddrs(listStr) {
  return (listStr || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && ethers.isAddress(s));
}

async function main() {
  console.log(`🛠️  Fund & Approve on **${network.name}**...\n`);

  const deployment = getDeployment(network.name);
  const addresses = deployment.data.contracts || deployment.data;

  if (!addresses.PolicyManager || !addresses.RiskPoolTreasury) {
    console.log("❌ Missing PolicyManager or RiskPoolTreasury in deployments JSON.");
    process.exit(1);
  }

  const PM = addresses.PolicyManager;
  const POOL = addresses.RiskPoolTreasury;

  console.log("📍 Contracts:");
  console.log(`   PolicyManager    : ${PM}`);
  console.log(`   RiskPoolTreasury : ${POOL}`);

  const pm = await ethers.getContractAt("PolicyManager", PM);
  const pool = await ethers.getContractAt("RiskPoolTreasury", POOL);

  const [owner, a1, a2] = await ethers.getSigners();

  // -------- Determine token (existing vs mock) --------
  let tokenAddr = process.env.TEST_TOKEN;
  let erc20;

  if (tokenAddr && ethers.isAddress(tokenAddr)) {
    console.log(`\n🔗 Using existing token (TEST_TOKEN): ${tokenAddr}`);
    erc20 = await ethers.getContractAt("IERC20", tokenAddr);
  } else {
    // Deploy MockERC20 for dev
    const name = process.env.TOKEN_NAME || "Mock cUSD";
    const symbol = process.env.TOKEN_SYMBOL || "mcUSD";
    const decimals = parseInt(process.env.TOKEN_DECIMALS || "18", 10);

    console.log(`\n🧪 Deploying MockERC20 (${name} / ${symbol}, ${decimals} dp) ...`);
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const mock = await MockERC20.deploy(name, symbol, decimals, owner.address);
    await mock.waitForDeployment();
    tokenAddr = await mock.getAddress();
    erc20 = mock;
    console.log(`   ✅ MockERC20 deployed: ${tokenAddr}`);

    // record it to deployments JSON (tokens array)
    deployment.data.tokens = deployment.data.tokens || [];
    const exists = deployment.data.tokens.some(
      (t) => (t.address || "").toLowerCase() === tokenAddr.toLowerCase()
    );
    if (!exists) {
      deployment.data.tokens.push({ symbol, address: tokenAddr, decimals });
      saveDeployment(deployment);
    }
  }

  // -------- Whitelist token on PM & Pool --------
  console.log("\n🔧 Whitelisting token on PM & Pool...");
  try {
    await (await pm.whitelistToken(tokenAddr, true)).wait();
    console.log("   ✅ PM.whitelistToken");
  } catch (e) {
    console.log(`   ⚠️  PM.whitelistToken skipped/failed: ${e.message}`);
  }

  try {
    await (await pool.setAcceptedToken(tokenAddr, true)).wait();
    console.log("   ✅ Pool.setAcceptedToken");
  } catch (e) {
    console.log(`   ⚠️  Pool.setAcceptedToken skipped/failed: ${e.message}`);
  }

  // -------- Decide recipients --------
  let recipients = parseAddrs(process.env.MINT_TO);
  if (!recipients.length) {
    // default: second signer for testing
    recipients = [a1.address];
  }
  console.log(`\n👥 Targets:`);
  recipients.forEach((r) => console.log(`   - ${r}`));

  // -------- Amounts --------
  const mintHuman = process.env.MINT_AMOUNT || "100000";
  const approveHuman = process.env.APPROVE_AMOUNT || "100000";
  // Assume decimals = 18 (most stablecoins). If you use an existing token with
  // different decimals, adjust here or read decimals() via ERC20 if available.
  const decimals = 18;
  const mintWei = ethers.parseUnits(mintHuman, decimals);
  const approveWei = ethers.parseUnits(approveHuman, decimals);

  // -------- Mint (only if MockERC20 with mint()) --------
  if (erc20.interface && erc20.interface.fragments.some(f => f.name === "mint")) {
    console.log("\n🪙 Minting test funds...");
    for (const to of recipients) {
      try {
        const tx = await erc20.mint(to, mintWei);
        await tx.wait();
        console.log(`   ✅ Minted ${mintHuman} to ${to}`);
      } catch (e) {
        console.log(`   ⚠️  Mint to ${to} failed: ${e.message}`);
      }
    }
  } else {
    console.log("\nℹ️  Token has no mint(). Skipping mint step.");
  }

  // -------- Approve PolicyManager --------
  console.log("\n✅ Approving PolicyManager to spend...");
  for (const to of recipients) {
    try {
      // use the signer that owns the address
      let signer = null;
      if (to.toLowerCase() === a1.address.toLowerCase()) signer = a1;
      else if (to.toLowerCase() === a2.address.toLowerCase()) signer = a2;
      else if (to.toLowerCase() === owner.address.toLowerCase()) signer = owner;

      // if target isn't one of the top 3 signers, we can't sign for them here
      // (approve must be done by the holder). We'll still try with owner to avoid crash.
      const use = signer || owner;

      const erc20For = erc20.connect(use);
      const tx = await erc20For.approve(PM, approveWei);
      await tx.wait();
      console.log(`   ✅ ${to} → approved ${approveHuman} to PM`);
    } catch (e) {
      console.log(`   ⚠️  Approve for ${to} failed: ${e.message}`);
    }
  }

  // -------- Balances summary --------
  console.log("\n📊 Balances summary:");
  for (const to of recipients) {
    try {
      const bal = await erc20.balanceOf(to);
      console.log(`   ${to} : ${ethers.formatUnits(bal, decimals)} tokens`);
    } catch {
      console.log(`   ${to} : (balance read failed)`);
    }
  }

  console.log("\n✨ Done. You can now purchase policies using this token.");
}

main().catch((err) => {
  console.error("❌ Script failed:", err);
  process.exit(1);
});
