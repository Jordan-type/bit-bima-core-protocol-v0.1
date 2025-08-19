const ADDR_CM = "0x94C0267D9C6aE7539BC1590Ec4c2de68C0a548C4";
const ME      = "0xbabe714f243Bc1Ee1Cb17772800096750a1D0C2f";

async function main() {
  const cm = await ethers.getContractAt("ClaimManager", ADDR_CM);
  const owner = await cm.owner();
  console.log("Owner:", owner);
  console.log("Authorizing doctor:", ME);
  const tx = await cm.authorizeDoctor(ME, true);
  await tx.wait();
  console.log("✅ Authorized");
}

main().catch((e) => { console.error(e); process.exit(1); });
