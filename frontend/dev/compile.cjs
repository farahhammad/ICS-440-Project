// Compiles ../contracts/AcademicCredentialRegistry.sol -> dev/AcademicCredentialRegistry.json (abi + bytecode)
const solc = require('solc'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../contracts/AcademicCredentialRegistry.sol'), 'utf8');
const out = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity', sources: { 'C.sol': { content: src } },
  settings: { evmVersion: 'paris', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } }
})));
(out.errors || []).forEach(e => console.error(e.formattedMessage));
const c = out.contracts['C.sol'].AcademicCredentialRegistry;
fs.writeFileSync(path.join(__dirname, 'AcademicCredentialRegistry.json'), JSON.stringify({ abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }, null, 1));
console.log('compiled, abi entries:', c.abi.length);
