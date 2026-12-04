/* ------------------------------------------------------------------
 *  Everything that ties the interface to YOUR contract lives here.
 *  After deploying in Remix: paste the address, check the ABI lines
 *  match your function signatures, and reload the page.
 * ------------------------------------------------------------------ */
window.APP_CONFIG = {
  // Deployed contract address (Sepolia, or a local chain while testing)
  CONTRACT_ADDRESS: "0x6084db70d2d4d516A72b208C82C36A3d24f00f21",

  // Chain the contract lives on. Sepolia = 11155111 (0xaa36a7)
  CHAIN_ID: 11155111,
  CHAIN_NAME: "Sepolia",
  EXPLORER: "https://sepolia.etherscan.io",

  // Used for reading when the visitor has no MetaMask (verifiers).
  READ_RPC: "https://ethereum-sepolia-rpc.publicnode.com",

  // Block the contract was deployed in (from Etherscan). Event history is
  // read from here onward; leave 0 if unsure.
  DEPLOY_BLOCK: 12204450,

  // Endpoints used to read event history (tried in order). Many free RPCs cap
  // eth_getLogs ranges or drop old logs, so history is read in chunks.
  LOGS_RPCS: [
    "https://sepolia.gateway.tenderly.co",
    "https://rpc.sepolia.ethpandaops.io",
    "https://ethereum-sepolia-rpc.publicnode.com"
  ],
  LOGS_CHUNK: 20000,

  // Human-readable ABI (ethers v6 format). Only these calls are used.
  ABI: [
    "function issuer() view returns (address)",
    "function institutionName() view returns (string)",
    "function institutionCode() view returns (string)",
    "function issueCredential(string credentialID, bytes32 credentialHash, address holder, bytes signature)",
    "function revokeCredential(string credentialID)",
    "function verifyCredential(string credentialID, bytes32 presentedHash) view returns (bool exists, bool active, bool hashMatches, bool signatureValid)",
    "function getCredentialDetails(string credentialID) view returns (bytes32 credentialHash, address holder, uint256 issuedAt, address credentialIssuer, bool revoked, bytes issuerSignature)",
    "event CredentialIssued(string credentialID, address holder, bytes32 credentialHash)",
    "event CredentialRevoked(string credentialID)",
    // bonus: verification fee
    "function verifyByQRCode(string qrPayload, bytes32 presentedHash) view returns (bool exists, bool active, bool hashMatches, bool signatureValid)",
    "function verificationFee() view returns (uint256)",
    "function verificationRequests(string) view returns (uint256)",
    "function setVerificationFee(uint256 newFee)",
    "function requestVerification(string credentialID) payable",
    "event VerificationRequested(string credentialID, address verifier, uint256 feePaid)"
  ],

  // Bonus: verifiers pay the contract's verificationFee (sent to the
  // institution wallet) before the checks run. Set false to make it optional.
  REQUIRE_FEE: true,

  // Suggestions shown in the program field. Group 1's assigned program
  // (Appendix A, 1 mod 5 = 1 -> Information Systems) is first.
  DEGREE_PROGRAMS: [
    "Information Systems", // Group 1: assigned program (1 mod 5 = 1)
    "Computer Engineering",
    "Computer Science",
    "Software Engineering",
    "Cybersecurity"
  ],

  /* Credential IDs are short readable strings, e.g. "9b82c27e-2026-4K9QX2".
   * The QR code holds only this ID. */
  newCredentialId({ instCode, gradDate }) {
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", r = crypto.getRandomValues(new Uint8Array(6));
    return `${instCode}-${gradDate.slice(0, 4)}-${[...r].map(b => abc[b % abc.length]).join("")}`;
  },

  /* How the credential fingerprint is built. The salt (instCode) is read
   * from the contract's institutionCode().
   * If your Remix tests hashed differently, change only this function. */

  credentialFields({ instCode, name, program, gradDate, gpa }) {
    const trim = v => String(v ?? "").trim();

    return [
      trim(instCode),
      trim(name),
      trim(program),
      trim(gradDate),
      Number(trim(gpa)).toFixed(2)
    ];
  },

  canonicalString(details) {
    return this.credentialFields(details).join(" | ");
  }
};
