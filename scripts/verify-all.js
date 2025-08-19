// scripts/verify-all.js
require("dotenv").config();
const fs = require("fs");
const path = require("path");

async function verifyOne(hre, label, address, args = [], fullyQualified) {
  if (!address) {
    console.log(`[skip] ${label}: no address provided`);
    return;
  }
  try {
    const input = {
      address,
      constructorArguments: args || [],
    };
    if (fullyQualified) input.contract = fullyQualified;

    console.log(`[verify] ${label} @ ${address}`, args?.length ? `(args: ${JSON.stringify(args)})` : "");
    await hre.run("verify:verify", input);
    console.log(`[ok] ${label}`);
  } catch (e) {
    const msg = (e && (e.message || e.reason)) || String(e);
    if (msg.includes("Already Verified")) {
      console.log(`[ok] ${label} already verified`);
    } else {
      console.error(`[err] ${label}:`, msg);
    }
  }
}

// Try to auto-load constructor args from deployments if you have them
function loadArgsIfAny(network, contractName) {
  // If you’re using hardhat-deploy, these JSONs often exist:
  const p = path.join(process.cwd(), "deployments", network, `${contractName}.json`);
  if (fs.existsSync(p)) {
    try {
      const json = JSON.parse(fs.readFileSync(p, "utf8"));
      // hardhat-deploy usually stores args as "args"
      if (Array.isArray(json.args)) return json.args;
      // sometimes stored as "constructorArguments"
      if (Array.isArray(json.constructorArguments)) return json.constructorArguments;
    } catch (_) {}
  }
  return []; // fallback: no args
}

async function main() {
  const hre = require("hardhat");
  const network = hre.network.name; // "celo", "alfajores", etc.

  // 1) Pull ADDRESSES from your exported file
  const { contractAddresses } = require("../contracts-abis-exports/contract-addresses.js");
  const addrs = (contractAddresses && contractAddresses[network]) || {};
  if (!Object.keys(addrs).length) {
    console.log(`[warn] No addresses found for network "${network}".`);
  }

  // 2) If your constructors have args, add them here or let loadArgsIfAny() find them
  const ARGS = {
    CoreProtocol:     loadArgsIfAny(network, "CoreProtocol"),     // or: ["arg1", "arg2", ...]
    PolicyManager:    loadArgsIfAny(network, "PolicyManager"),
    ClaimManager:     loadArgsIfAny(network, "ClaimManager"),
    RiskPoolTreasury: loadArgsIfAny(network, "RiskPoolTreasury"),
  };

  // 3) Fully qualified names (adjust paths if your filenames differ)
  const FQN = {
    CoreProtocol:     "contracts/CoreProtocol.sol:CoreProtocol",
    PolicyManager:    "contracts/PolicyManager.sol:PolicyManager",
    ClaimManager:     "contracts/ClaimManager.sol:ClaimManager",
    RiskPoolTreasury: "contracts/RiskPoolTreasury.sol:RiskPoolTreasury",
  };

  await verifyOne(hre, "CoreProtocol",     addrs.CoreProtocol,     ARGS.CoreProtocol,     FQN.CoreProtocol);
  await verifyOne(hre, "PolicyManager",    addrs.PolicyManager,    ARGS.PolicyManager,    FQN.PolicyManager);
  await verifyOne(hre, "ClaimManager",     addrs.ClaimManager,     ARGS.ClaimManager,     FQN.ClaimManager);
  await verifyOne(hre, "RiskPoolTreasury", addrs.RiskPoolTreasury, ARGS.RiskPoolTreasury, FQN.RiskPoolTreasury);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
