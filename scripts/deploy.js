/* eslint-disable no-console */
const hre = require("hardhat");
const { ethers, network } = hre;
const fs = require("fs");
const path = require("path");

function parseTokensEnv() {
  const raw = process.env.TOKENS || "";
  return raw.split(",").map((p) => p.trim()).filter(Boolean).map((kv) => {
      const [symbol, addr] = kv.split(":");
      return { symbol: symbol?.trim(), address: (addr || "").trim() };
    })
    .filter((x) => x.symbol && ethers.isAddress(x.address));
}

async function verifyPlans(pm) {
  const names = ["BASIC", "PREMIUM", "PLATINUM"];
  for (let i = 0; i < 3; i++) {
    const p = await pm.insurancePlans(i);
    console.log(
      `${names[i]}: 
      annual=${ethers.formatEther(p.oneTimePrice)}, 
      monthly=${ethers.formatEther(p.monthlyPrice)}, 
      coverage=${ethers.formatEther(p.coverageAmount)}, deductible=${ethers.formatEther(p.deductible)}`
    );
  }
}

async function main() {
  console.log(`\n🚀 Deploying BitBima Core to **${network.name}**`);

  const [deployer] = await ethers.getSigners();
  const owner = process.env.OWNER && ethers.isAddress(process.env.OWNER)  ? process.env.OWNER  : deployer.address;

  console.log(`🧑‍🚀 Deployer: ${deployer.address}`);
  console.log(`👑   Owner   : ${owner}`);

  const bal = await deployer.provider.getBalance(deployer.address);
  console.log(`💰 Balance : ${ethers.formatEther(bal)} ETH\n`);

  console.log("⏳ Deploying RiskPoolTreasury...");
  const RiskPoolTreasury = await ethers.getContractFactory("RiskPoolTreasury");
  const pool = await RiskPoolTreasury.deploy(owner);
  await pool.waitForDeployment();
  console.log(`✅ RiskPoolTreasury: ${pool.target}`);

  console.log("⏳ Deploying PolicyManager...");
  const PolicyManager = await ethers.getContractFactory("PolicyManager");
  const pm = await PolicyManager.deploy(owner);
  await pm.waitForDeployment();
  console.log(`✅ PolicyManager:    ${pm.target}`);

  console.log("⏳ Deploying ClaimManager...");
  const ClaimManager = await ethers.getContractFactory("ClaimManager");
  const cm = await ClaimManager.deploy(owner);
  await cm.waitForDeployment();
  console.log(`✅ ClaimManager:     ${cm.target}`);

  console.log("⏳ Deploying CoreProtocol...");
  const CoreProtocol = await ethers.getContractFactory("CoreProtocol");
  const core = await CoreProtocol.deploy(owner);
  await core.waitForDeployment();
  console.log(`✅ CoreProtocol:     ${core.target}`);

  console.log("\n🔗 Wiring dependencies...");
  await (await pool.setManagers(pm.target, cm.target, ethers.ZeroAddress)).wait();
  await (await pm.setRiskPool(pool.target)).wait();
  await (await pm.setClaimManager(cm.target)).wait();
  await (await cm.setManagers(pm.target, pool.target)).wait();
  await (await core.setAddresses(pm.target, cm.target, pool.target)).wait();
  console.log("✅ Managers set.\n");

  const tokens = parseTokensEnv();
  if (tokens.length) {
    console.log("🧾 Whitelisting tokens:");
    for (const t of tokens) {
      console.log(`   - ${t.symbol}: ${t.address}`);
      await (await pool.setAcceptedToken(t.address, true)).wait();
      await (await pm.whitelistToken(t.address, true)).wait();
    }
    console.log("✅ Token whitelists updated.\n");
  } else {
    console.log("⚠️  No TOKENS env provided — you can whitelist later.\n");
  }

  const planCIDs = {
    0: process.env.PLAN_BASIC_CID,
    1: process.env.PLAN_PREMIUM_CID,
    2: process.env.PLAN_PLATINUM_CID,
  };
  for (const k of Object.keys(planCIDs)) {
    const cid = planCIDs[k];
    if (cid && cid.trim()) {
      await (await pm.updatePlanMetadata(Number(k), cid.trim())).wait();
      console.log(`🧩 Plan[${k}] metadata set: ${cid.trim()}`);
    }
  }
  console.log("");

  console.log("📋 Initial plans:");
  await verifyPlans(pm);

  const info = {
    network: network.name,
    deployer: deployer.address,
    owner,
    contracts: {
      RiskPoolTreasury: pool.target,
      PolicyManager: pm.target,
      ClaimManager: cm.target,
      CoreProtocol: core.target,
    },
    txs: {
      RiskPoolTreasury: pool.deploymentTransaction().hash,
      PolicyManager: pm.deploymentTransaction().hash,
      ClaimManager: cm.deploymentTransaction().hash,
      CoreProtocol: core.deploymentTransaction().hash,
    },
    tokens,
    timestamp: new Date().toISOString(),
  };

  const outDir = path.join(__dirname, "..", "deployments");
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);
  const f = path.join(outDir, `${network.name}.json`);
  fs.writeFileSync(f, JSON.stringify(info, null, 2));
  console.log(`\n🗂  Deployment info saved → ${f}`);

  const frontDir = path.join(__dirname, "..", "deployments.frontend");
  if (!fs.existsSync(frontDir)) fs.mkdirSync(frontDir);
  fs.writeFileSync(
    path.join(frontDir, "addresses.json"),
    JSON.stringify(info.contracts, null, 2)
  );
  console.log("🪪 addresses.json exported for frontend.\n");

  console.log("✨ Done!");
}

main().catch((err) => {
  console.error("❌ Deployment failed:", err);
  process.exit(1);
});
