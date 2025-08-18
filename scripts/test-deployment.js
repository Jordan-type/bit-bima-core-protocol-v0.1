import { ethers, network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  console.log(`🧪 Testing deployment on ${network.name}...`);

  const f = path.join(__dirname, '..', 'deployments', `${network.name}.json`);
  if (!fs.existsSync(f)) {
    console.log('❌ deployments file missing. Deploy first.');
    process.exit(1);
  }
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));

  const pm = await ethers.getContractAt('PolicyManager', d.contracts.PolicyManager);
  const cm = await ethers.getContractAt('ClaimManager', d.contracts.ClaimManager);
  const pool = await ethers.getContractAt('RiskPoolTreasury', d.contracts.RiskPoolTreasury);

  console.log('✅ Addresses:', d.contracts);

  // Check plans
  for (let i = 0; i < 3; i++) {
    const p = await pm.insurancePlans(i);
    console.log(
      `Plan ${i}: annual=${ethers.formatEther(p.oneTimePrice)} monthly=${ethers.formatEther(
        p.monthlyPrice
      )}`
    );
  }

  // Local test: buy a one-time policy with a whitelisted token (needs approval on token)
  if (network.name === 'localhost') {
    console.log('\n⛳ Local quick check: counter value');
    const total = await pm.getTotalPolicies();
    console.log('Total policies:', total.toString());
  }

  console.log('\n✨ All sanity checks passed.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
