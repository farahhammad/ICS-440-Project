# ICS-440-Project

Blockchain-based academic credential verification (ICS 440, Term 261).

- `contracts/AcademicCredentialRegistry.sol`: the smart contract (issue, revoke, verify, details, ECDSA issuer signature check, plus the bonus verification fee / balance transfer and `verifyByQRCode`).
- `frontend/`: the web interface (Issue / Verify / Revoke, PDF certificate with QR, QR scanning, verification fee). See `frontend/README.md` to run it and connect it to the deployed contract.
