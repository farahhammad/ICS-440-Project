// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract AcademicCredentialRegistry {
    // Wallet that deploys the contract and represents the institution.
    address public immutable issuer;

    // Institution details shown on the blockchain.
    string public institutionName;
    string public institutionCode;

    // Information stored for each credential.
    struct Credential {
        bytes32 credentialHash;
        address holder;
        uint256 issuedAt;
        bool revoked;
        bytes issuerSignature;
    }

    // Bonus: fee a verifier pays the institution to request a verification.
    uint256 public verificationFee = 0.0001 ether;
    mapping(string => uint256) public verificationRequests;

    // Stores credentials by ID and tracks whether each ID exists.
    mapping(string => Credential) private credentials;
    mapping(string => bool) private credentialExists;

    // Logs when a credential is issued or revoked.
    event CredentialIssued(
        string credentialID,
        address holder,
        bytes32 credentialHash
    );
    event CredentialRevoked(string credentialID);
    event VerificationRequested(
        string credentialID,
        address verifier,
        uint256 feePaid
    );
    event VerificationFeeChanged(uint256 newFee);

    // Sets the institution details and deploying wallet as the issuer.
    constructor(
        string memory _institutionName,
        string memory _institutionCode
    ) {
        issuer = msg.sender;
        institutionName = _institutionName;
        institutionCode = _institutionCode;
    }

    // Restricts a function to the institution's wallet.
    modifier onlyIssuer() {
        require(msg.sender == issuer, "Only the institution can do this");
        _;
    }

    // Issues a credential after checking the issuer's signature.
    function issueCredential(
        string calldata credentialID,
        bytes32 credentialHash,
        address holder,
        bytes calldata signature
    ) external onlyIssuer {
        require(bytes(credentialID).length > 0, "Credential ID is required");
        require(credentialHash != bytes32(0), "Hash is required");
        require(holder != address(0), "Holder address is required");
        require(!credentialExists[credentialID], "ID already exists");
        require(
            recoverSigner(credentialHash, signature) == issuer,
            "Invalid issuer signature"
        );

        Credential storage credential = credentials[credentialID];
        credential.credentialHash = credentialHash;
        credential.holder = holder;
        credential.issuedAt = block.timestamp;
        credential.revoked = false;
        credential.issuerSignature = signature;

        credentialExists[credentialID] = true;

        emit CredentialIssued(credentialID, holder, credentialHash);
    }

    // Revokes a credential while keeping its record on the blockchain.
    function revokeCredential(
        string calldata credentialID
    ) external onlyIssuer {
        require(credentialExists[credentialID], "Credential does not exist");
        require(!credentials[credentialID].revoked, "Already revoked");

        credentials[credentialID].revoked = true;

        emit CredentialRevoked(credentialID);
    }

    // Bonus: the institution sets the verification fee (in wei).
    function setVerificationFee(uint256 newFee) external onlyIssuer {
        verificationFee = newFee;
        emit VerificationFeeChanged(newFee);
    }

    // Bonus: a verifier pays the fee, which is transferred to the institution's wallet.
    function requestVerification(
        string calldata credentialID
    ) external payable {
        require(credentialExists[credentialID], "Credential does not exist");
        require(msg.value >= verificationFee, "Verification fee is too low");

        verificationRequests[credentialID] += 1;

        (bool sent, ) = payable(issuer).call{value: msg.value}("");
        require(sent, "Fee transfer failed");

        emit VerificationRequested(credentialID, msg.sender, msg.value);
    }

    // Checks whether the credential exists, is active, and matches the hash.
    function verifyCredential(
        string calldata credentialID,
        bytes32 presentedHash
    )
        external
        view
        returns (
            bool exists,
            bool active,
            bool hashMatches,
            bool signatureValid
        )
    {
        exists = credentialExists[credentialID];

        if (!exists) {
            return (false, false, false, false);
        }

        Credential storage credential = credentials[credentialID];

        active = !credential.revoked;
        hashMatches = credential.credentialHash == presentedHash;
        signatureValid =
            recoverSigner(
                credential.credentialHash,
                credential.issuerSignature
            ) == issuer;
    }

    // Bonus: the QR code holds only the credential ID, so a scanned payload
    // resolves directly to an ID and is verified the same way.
    function verifyByQRCode(
        string calldata qrPayload,
        bytes32 presentedHash
    )
        external
        view
        returns (
            bool exists,
            bool active,
            bool hashMatches,
            bool signatureValid
        )
    {
        return this.verifyCredential(qrPayload, presentedHash);
    }

    // Returns the saved credential details and issuer signature.
    function getCredentialDetails(
        string calldata credentialID
    )
        external
        view
        returns (
            bytes32 credentialHash,
            address holder,
            uint256 issuedAt,
            address credentialIssuer,
            bool revoked,
            bytes memory issuerSignature
        )
    {
        require(credentialExists[credentialID], "Credential does not exist");

        Credential storage credential = credentials[credentialID];

        return (
            credential.credentialHash,
            credential.holder,
            credential.issuedAt,
            issuer,
            credential.revoked,
            credential.issuerSignature
        );
    }

    // Recovers the wallet that signed the credential hash.
    function recoverSigner(
        bytes32 credentialHash,
        bytes memory signature
    ) internal pure returns (address) {
        require(signature.length == 65, "Invalid signature length");

        bytes32 r;
        bytes32 s;
        uint8 v;

        assembly {
            r := mload(add(signature, 32))
            s := mload(add(signature, 64))
            v := byte(0, mload(add(signature, 96)))
        }

        if (v < 27) {
            v += 27;
        }

        require(v == 27 || v == 28, "Invalid signature");

        // Rejects non-canonical signatures.
require(
    uint256(s) <=
        0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0,
    "Invalid signature s"
);

        bytes32 signedMessageHash = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", credentialHash)
        );

        return ecrecover(signedMessageHash, v, r, s);
    }
}