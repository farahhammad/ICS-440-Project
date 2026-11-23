// Local test chain: starts Ganache on :8545, deploys AcademicCredentialRegistry,
// and prints the address to paste into js/config.js (CHAIN_ID 1337).
// Usage: npm i ganache solc ethers@6 && node dev/compile.cjs && node dev/local-chain.cjs
const ganache = require('ganache'), { ethers } = require('ethers'), fs = require('fs'), path = require('path');
const INST_CODE = process.env.INST_CODE || '7fa21c9e';
const INST_NAME = process.env.INST_NAME || 'KFUPM-' + INST_CODE;
(async () => {
  const server = ganache.server({ chain: { chainId: 1337 }, wallet: { deterministic: true }, logging: { quiet: true } });
  await new Promise(r => server.listen(8545, r));
  const provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545');
  const registrar = await provider.getSigner(0);
  const { abi, bytecode } = JSON.parse(fs.readFileSync(path.join(__dirname, 'AcademicCredentialRegistry.json')));
  const c = await new ethers.ContractFactory(abi, bytecode, registrar).deploy(INST_NAME, INST_CODE);
  await c.waitForDeployment();
  const accts = await provider.send('eth_accounts', []);
  console.log('Contract  :', await c.getAddress());
  console.log('Registrar :', accts[0]);
  console.log('Student   :', accts[1]);
  console.log('Ganache running on http://127.0.0.1:8545 (Ctrl+C to stop)');
})();
