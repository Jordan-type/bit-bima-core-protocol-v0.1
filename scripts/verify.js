import { network, run } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function verify(addr, args = []) {
  try {
    await run('verify:verify', { address: addr, constructorArguments: args });
    console.log(`   ✅ Verified ${addr}`);
  } catch (e) {
    const m = `${e}`;
    if (m.includes('Already Verified')) console.log(`   ℹ️  Already verified ${addr}`);
    else throw e;
  }
}

async function main() {
  console.log(`🔍 Verifying on ${network.name}...`);
  const f = path.join(__dirname, '..', 'deployments', `${network.name}.json`);
  if (!fs.existsSync(f)) {
    console.log('❌ deployments file missing. Deploy first.');
    process.exit(1);
  }
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const { RiskPoolTreasury, PolicyManager, ClaimManager, CoreProtocol } = d.contracts;

  await verify(RiskPoolTreasury, [d.owner]);
  await verify(PolicyManager, [d.owner]);
  await verify(ClaimManager, [d.owner]);
  await verify(CoreProtocol, [d.owner]);

  console.log('✨ Verification done.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
