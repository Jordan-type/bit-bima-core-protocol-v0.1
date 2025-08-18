/* eslint-disable no-console */
const hre = require("hardhat");
const { ethers, network } = hre;
const fs = require("fs");
const path = require("path");

async function main() {
  const f = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  const d = JSON.parse(fs.readFileSync(f, "utf8"));

  const pmAddr = d.contracts.PolicyManager;
  const token  = d.tokens[0].address; // from fund-and-approve.js
  const pm = await ethers.getContractAt("PolicyManager", pmAddr);

  const [owner, user] = await ethers.getSigners();

  console.log("Buying BASIC (ONE_TIME) with", token, "as", user.address);
  const tx = await pm.connect(user).purchasePolicy(
    0,                // PlanType.BASIC
    0,                // PaymentType.ONE_TIME
    token,
    "ipfs://policy-demo-cid"
  );
  await tx.wait();

  const total = await pm.getTotalPolicies();
  console.log("✅ policyId =", total.toString());
}

main().catch((e) => { console.error(e); process.exit(1); });
