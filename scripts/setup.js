import { ethers, network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  console.log(`🛠️  Post-deploy setup on ${network.name}...`);

  const f = path.join(__dirname, '..', 'deployments', `${network.name}.json`);
  if (!fs.existsSync(f)) {
    console.log('❌ deployments file missing. Deploy first.');
    process.exit(1);
  }
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));

  const pm = await ethers.getContractAt('PolicyManager', d.contracts.PolicyManager);
  const cm = await ethers.getContractAt('ClaimManager', d.contracts.ClaimManager);
  const pool = await ethers.getContractAt('RiskPoolTreasury', d.contracts.RiskPoolTreasury);

  console.log('Contracts:\n', d.contracts);

  // Example: authorize doctor on ClaimManager
  const doctor = process.env.DOCTOR ?? ethers.ZeroAddress;
  if (doctor && doctor !== ethers.ZeroAddress) {
    console.log(`👨‍⚕️ Authorizing doctor ${doctor}...`);
    await (await cm.authorizeDoctor(doctor, true)).wait();
    console.log('✅ Doctor authorized.');
  }

  // Example: extra token whitelist (comma list ADDRESSes)
  const extra = (process.env.EXTRA_TOKENS ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x && ethers.isAddress(x));

  for (const addr of extra) {
    console.log(`🧾 Whitelisting token ${addr}...`);
    await (await pool.setAcceptedToken(addr, true)).wait();
    await (await pm.whitelistToken(addr, true)).wait();
  }

  console.log('✨ Setup complete.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
