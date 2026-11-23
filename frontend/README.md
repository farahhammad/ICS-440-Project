# Frontend: KFUPM academic credential registry

One page, three tabs: **Issue** (registrar), **Verify** (anyone), **Revoke** (registrar).
Plain HTML/CSS/JS, no build step. All libraries are in `vendor/`, so it also works offline
(only the Google fonts need internet; it falls back to system serif fonts otherwise).

## Run it

MetaMask doesn't inject into `file://` pages, so serve the folder:

```
cd frontend
python -m http.server 8080        # or: npx serve .
```

Open http://localhost:8080.

## Connect your contract (the only file you edit: `js/config.js`)

1. Deploy `../contracts/AcademicCredentialRegistry.sol` in Remix on Sepolia with the constructor
   arguments `_institutionName = "KFUPM-<instCode>"` and `_institutionCode = "<instCode>"`.
2. Paste the address into `CONTRACT_ADDRESS`, and the deployment block (from Etherscan) into `DEPLOY_BLOCK`.
3. The `ABI` in `config.js` already matches `AcademicCredentialRegistry.sol`. If you change a
   function signature in the contract, update the matching line there (and the call in `js/chain.js`).
4. Group 1's assigned program (Appendix A, 1 mod 5 = 1) is Information Systems, already first in `DEGREE_PROGRAMS`.
The KFUPM logo is in `assets/kfupm-logo.png` (recoloured to cream on a transparent background for the
dark theme). It shows in the header, on the certificate and in the PDF.

## How it works

- **Fingerprint**: `keccak256(abi.encode(instCode, name, program, gradDate, gpa))`, with all five
  fields ABI-encoded as `string`s, e.g. `("9b82c27e", "Farah Hammad", "Information Systems", "2026-06-15", "3.80")`.
  The salt (instCode) comes first and is read from the contract's `institutionCode()`. Each field is
  trimmed (inner spaces are kept as typed, so the verifier must type the name exactly as issued); GPA
  always has 2 decimals; the date is `YYYY-MM-DD`. Because `abi.encode` length-prefixes each string,
  no two different field combinations can produce the same encoding (unlike plain concatenation).
  The same value can be reproduced in Solidity/Remix with
  `keccak256(abi.encode(instCode, name, program, gradDate, gpa))`. The page shows the fields joined
  with ` | ` only for display. To change the format, edit `credentialFields` in `config.js` and
  `hashDetails` in `js/chain.js`.
- **Issue**: the registrar wallet signs the hash in MetaMask (`personal_sign`), then sends
  `issueCredential` with a readable credential ID like `7fa21c9e-2026-4K9QX2` (instCode, graduation
  year, 6 random characters; change `newCredentialId` in `config.js` if you want another format). Any other wallet sees the form locked with
  "only the registrar can issue".
- **Verify**: no wallet needed (reads through `READ_RPC`). Lookup by ID, QR camera scan or QR image.
  The verifier re-types the details from the document; the page recomputes the hash and shows:
  record exists, active, hash matches, and the issuer signature is valid (the contract's own
  `signatureValid`, double-checked in the browser by recovering the signer with ethers). A wrong
  character is highlighted in the hash comparison. History comes from the contract events.
- **Revoke**: lookup by ID (or click a row in "Issued from this contract"), then press and hold.
- **PDF**: after issuing, "Download PDF certificate" makes an off-chain copy with the credential
  ID and a QR code. The QR holds only the credential ID, no student details.

## Testing locally without Sepolia (optional)

```
npm i ganache solc ethers@6
node dev/compile.cjs              # compiles ../contracts/AcademicCredentialRegistry.sol
node dev/local-chain.cjs          # deploys it; prints contract address + registrar/student accounts
```

Then in `config.js` set `CHAIN_ID: 1337`, `READ_RPC: "http://127.0.0.1:8545"`, the printed address,
and add the local network + the Ganache accounts to MetaMask (Ganache's deterministic keys).

## Bonus features (and where to find them)

| Bonus (spec section 7/8) | Contract | Interface |
|---|---|---|
| QR code generator | (ID only, no student data) | Issue tab: QR printed on the sealed certificate and on the downloaded PDF |
| QR code scanner / `verifyByQRCode` | `verifyByQRCode(qrPayload, presentedHash)` | Verify and Revoke tabs: "Scan" (camera) or "Image" (upload). A QR-scanned verification calls `verifyByQRCode`; the checks panel says which function ran |
| Verification fee / balance transfer | `verificationFee`, `requestVerification(id)` (payable, transfers the fee to the institution wallet), `setVerificationFee(wei)`, `verificationRequests(id)`, event `VerificationRequested` | Verify tab: "Pay fee" coin before "Run the checks"; paid requests appear in History and the record's "Verifications" count. Revoke tab (registrar only): set the fee and watch the institution wallet balance grow |
| Role-based access control | `onlyIssuer` on issue, revoke and setVerificationFee | Any wallet other than the registrar sees Issue/Revoke locked; the header shows "Registrar" or "Visitor" |

Set `REQUIRE_FEE: false` in `config.js` if you want the checks to run without paying (lookup is always free).
