/* eslint-disable no-console */
const hre = require("hardhat");
const { ethers, network } = hre;
const fs = require("fs");
const path = require("path");

async function main() {
  const f = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  const d = JSON.parse(fs.readFileSync(f, "utf8"));
  const pm = await ethers.getContractAt("PolicyManager", d.contracts.PolicyManager);
  const cm = await ethers.getContractAt("ClaimManager",  d.contracts.ClaimManager);
  const poolAddr = d.contracts.RiskPoolTreasury;
  const token    = d.tokens[0].address;

  const [owner, user] = await ethers.getSigners();

  // Use latest policy
  const policyId = await pm.getTotalPolicies();
  console.log("Using policyId:", policyId.toString());

  // Submit a claim for 100 tokens (BASIC has 50 deductible, so 50 payout)
  const amount = ethers.parseUnits("100", 18);
  console.log("Submitting claim for 100...");
  await (await cm.connect(user).submitClaim(
    policyId,
    amount,
    "ipfs://claim-demo-cid",
    "Test claim on localhost"
  )).wait();

  const claimId = await cm.getTotalClaims();
  console.log("claimId:", claimId.toString());

  // Approve & pay as the owner (or an authorized doctor)
  console.log("Approving & paying claim...");
  await (await cm.connect(owner).processClaim(
    claimId,
    1,       // ClaimStatus.APPROVED
    amount
  )).wait();
  console.log("✅ Claim processed & paid");

  // Check pool balance for curiosity
  const erc20 = await ethers.getContractAt("IERC20", token);
  const bal = await erc20.balanceOf(poolAddr);
  console.log("Pool balance:", ethers.formatUnits(bal, 18));
}

main().catch((e) => { console.error(e); process.exit(1); });
