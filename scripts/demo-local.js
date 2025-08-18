/* eslint-disable no-console */
const hre = require("hardhat");
const { ethers, network } = hre;
const fs = require("fs");
const path = require("path");

async function main() {
  console.log(`\n🧪 Demo on ${network.name}...`);

  const f = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  const d = JSON.parse(fs.readFileSync(f, "utf8"));

  const PM_ADDR   = d.contracts.PolicyManager;
  const CM_ADDR   = d.contracts.ClaimManager;
  const POOL_ADDR = d.contracts.RiskPoolTreasury;

  const pm   = await ethers.getContractAt("PolicyManager", PM_ADDR);
  const cm   = await ethers.getContractAt("ClaimManager", CM_ADDR);
  const pool = await ethers.getContractAt("RiskPoolTreasury", POOL_ADDR);

  // Use signer[1] as "user" who buys a policy & files a claim
  const [owner, user] = await ethers.getSigners();

  // Grab the token the fund script wrote (or fail loudly)
  if (!Array.isArray(d.tokens) || d.tokens.length === 0) {
    throw new Error("No token found in deployments JSON. Run fund-and-approve.js first.");
  }
  const tokenAddr = d.tokens[0].address;
  console.log(`🪙 Using token: ${tokenAddr}`);

  // Buy Basic plan (0) with one-time payment (0)
  console.log("🛍️  Purchasing Basic policy (one-time)...");
  const tx1 = await pm.connect(user).purchasePolicy(
    0,            // PlanType.BASIC
    0,            // PaymentType.ONE_TIME
    tokenAddr,    // ERC20
    "ipfs://policy-demo-cid" // policy metadata
  );
  const r1 = await tx1.wait();
  // Policy ID is just the running counter; read latest
  const total = await pm.getTotalPolicies();
  const policyId = total; // last one
  console.log(`   ✅ policyId=${policyId.toString()}`);

  // File a claim for 100 (will pay 50 after deductible = 50 on BASIC)
  const claimAmt = ethers.parseUnits("100", 18);
  console.log("📝 Submitting claim for 100...");
  const tx2 = await cm.connect(user).submitClaim(
    policyId,
    claimAmt,
    "ipfs://claim-demo-cid",
    "Test claim"
  );
  await tx2.wait();

  const claimTotal = await cm.getTotalClaims();
  const claimId = claimTotal; // last one
  console.log(`   ✅ claimId=${claimId.toString()}`);

  // Approve & pay claim as owner (or authorized doctor)
  console.log("🧾 Approving & paying claim...");
  const tx3 = await cm.connect(owner).processClaim(
    claimId,
    1, // ClaimStatus.APPROVED
    claimAmt
  );
  await tx3.wait();
  console.log("   ✅ Claim processed; payout executed from RiskPool.");

  // Display pool balance (should have premium - payout)
  const IERC20 = await ethers.getContractAt("IERC20", tokenAddr);
  const bal = await IERC20.balanceOf(POOL_ADDR);
  console.log(`🏦 Pool balance after flow: ${ethers.formatUnits(bal, 18)} tokens`);

  console.log("\n✨ Demo complete.");
}

main().catch((e) => {
  console.error("❌ Demo failed:", e);
  process.exit(1);
});
