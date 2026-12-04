/* Thin layer between the page and the contract. If your contract's
 * function names or argument order differ, adjust them here and in
 * config.js; the rest of the page only calls Chain.* */
window.Chain = (() => {
  const C = window.APP_CONFIG;
  const { ethers } = window;

  let readProvider, readContract, signer = null, account = null;
  const meta = { name: null, instCode: null, institution: null };
  const listeners = new Set();

  const hasWallet = () => typeof window.ethereum !== "undefined";
  const isRegistrar = () => !!account && !!meta.institution && account.toLowerCase() === meta.institution.toLowerCase();

  function emit() { listeners.forEach(fn => fn({ account, isRegistrar: isRegistrar(), meta })); }

  async function init() {
    readProvider = new ethers.JsonRpcProvider(C.READ_RPC, C.CHAIN_ID, { staticNetwork: true });
    readContract = new ethers.Contract(C.CONTRACT_ADDRESS, C.ABI, readProvider);
    const [name, code, inst] = await Promise.all([readContract.institutionName(), readContract.institutionCode(), readContract.issuer()]);
    meta.name = name;
    meta.instCode = code;
    meta.institution = ethers.getAddress(inst);

    if (hasWallet()) {
      window.ethereum.on?.("accountsChanged", accs => { account = accs[0] ? ethers.getAddress(accs[0]) : null; signer = null; emit(); });
      window.ethereum.on?.("chainChanged", () => { signer = null; emit(); });
      try {
        const accs = await window.ethereum.request({ method: "eth_accounts" });
        if (accs[0]) account = ethers.getAddress(accs[0]);
      } catch {}
    }
    emit();
    return meta;
  }

  async function ensureChain() {
    const hex = "0x" + C.CHAIN_ID.toString(16);
    const current = await window.ethereum.request({ method: "eth_chainId" });
    if (parseInt(current, 16) === C.CHAIN_ID) return;
    try {
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (e) {
      throw new Error(`Switch MetaMask to ${C.CHAIN_NAME} and try again.`);
    }
  }

  async function connect() {
    if (!hasWallet()) throw new Error("MetaMask isn't installed in this browser.");
    const accs = await window.ethereum.request({ method: "eth_requestAccounts" });
    account = ethers.getAddress(accs[0]);
    await ensureChain();
    signer = null;
    emit();
    return account;
  }

  async function getSigner() {
    if (!account) await connect();
    await ensureChain();
    if (!signer) signer = await new ethers.BrowserProvider(window.ethereum).getSigner(account);
    return signer;
  }

  function hashDetails(d) {
    const values = C.credentialFields({
      ...d,
      instCode: meta.instCode
    });

    const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
      ["string", "string", "string", "string", "string"],
      values
    );

    return {
      canon: values.join(" | "),
      hash: ethers.keccak256(encoded)
    };
  }

  function newCredentialId(details) {
    return C.newCredentialId({ instCode: meta.instCode, ...details });
  }

  async function issue({ id, hash, holder }, onStep = () => {}) {
    const s = await getSigner();
    if (!isRegistrar()) throw new Error("This wallet is not the institution's registrar wallet.");
    onStep("sign");
    const signature = await s.signMessage(ethers.getBytes(hash));
    onStep("send");
    const c = new ethers.Contract(C.CONTRACT_ADDRESS, C.ABI, s);
    const tx = await c.issueCredential(id, hash, holder, signature);
    onStep("mine", tx.hash);
    const rcpt = await tx.wait(); logCache = null;
    return { signature, txHash: tx.hash, block: rcpt.blockNumber };
  }

  async function revoke(id, onStep = () => {}) {
    const s = await getSigner();
    if (!isRegistrar()) throw new Error("This wallet is not the institution's registrar wallet.");
    const c = new ethers.Contract(C.CONTRACT_ADDRESS, C.ABI, s);
    const tx = await c.revokeCredential(id);
    onStep("sent", tx.hash);
    const rcpt = await tx.wait(); logCache = null;
    return { txHash: tx.hash, block: rcpt.blockNumber };
  }

  async function details(id) {
    try {
      const r = await readContract.getCredentialDetails(id);
      return {
        hash: r.credentialHash, holder: r.holder, issuer: r.credentialIssuer,
        issuedAt: Number(r.issuedAt), revoked: r.revoked, signature: r.issuerSignature
      };
    } catch (e) {
      if (isMissing(e)) return null;
      throw e;
    }
  }

  async function verify(id, presentedHash, fromQR = false) {
    const r = fromQR
      ? await readContract.verifyByQRCode(id, presentedHash)
      : await readContract.verifyCredential(id, presentedHash);
    return { exists: r.exists, active: r.active, hashMatches: r.hashMatches, signatureValid: r.signatureValid };
  }

  function recoverSigner(hash, signature) {
    try { return ethers.verifyMessage(ethers.getBytes(hash), signature); } catch { return null; }
  }

  const tsCache = new Map();
  async function blockTime(n) {
    if (!tsCache.has(n)) tsCache.set(n, readProvider.getBlock(n).then(b => b.timestamp));
    return tsCache.get(n);
  }

  // Events carry no indexed fields, so read them all and match by ID.
  // Public RPCs limit eth_getLogs (block range caps, pruned old logs), so try
  // each LOGS_RPCS endpoint in turn and read in chunks of LOGS_CHUNK blocks.
  let logCache = null;
  async function logsFrom(url) {
    const p = new ethers.JsonRpcProvider(url, C.CHAIN_ID, { staticNetwork: true });
    const latest = await p.getBlockNumber();
    const step = C.LOGS_CHUNK || 20000, logs = [];
    for (let from = C.DEPLOY_BLOCK; from <= latest; from += step) {
      const to = Math.min(from + step - 1, latest);
      logs.push(...await p.getLogs({ address: C.CONTRACT_ADDRESS, fromBlock: from, toBlock: to }));
    }
    return logs;
  }
  async function allEvents() {
    if (logCache && Date.now() - logCache.at < 15000) return logCache.ev;
    let logs, lastErr;
    for (const url of (C.LOGS_RPCS || [C.READ_RPC])) {
      try { logs = await logsFrom(url); break; } catch (e) { lastErr = e; console.warn("getLogs failed on", url, e); }
    }
    if (!logs) throw lastErr;
    const ev = { iss: [], rev: [], req: [] };
    for (const l of logs) {
      let parsed; try { parsed = readContract.interface.parseLog(l); } catch { continue; }
      if (!parsed) continue;
      const e = { args: parsed.args, transactionHash: l.transactionHash, blockNumber: l.blockNumber };
      if (parsed.name === "CredentialIssued") ev.iss.push(e);
      else if (parsed.name === "CredentialRevoked") ev.rev.push(e);
      else if (parsed.name === "VerificationRequested") ev.req.push(e);
    }
    logCache = { at: Date.now(), ev };
    return ev;
  }

  async function history(id) {
    const out0 = [];
    const { iss, rev, req } = await allEvents();
    for (const e of req) if (e.args.credentialID === id) out0.push({ kind: "request", tx: e.transactionHash, block: e.blockNumber, by: e.args.verifier, fee: e.args.feePaid, time: await blockTime(e.blockNumber) });
    const out = out0;
    for (const e of iss) if (e.args.credentialID === id) out.push({ kind: "issued", tx: e.transactionHash, block: e.blockNumber, holder: e.args.holder, time: await blockTime(e.blockNumber) });
    for (const e of rev) if (e.args.credentialID === id) out.push({ kind: "revoked", tx: e.transactionHash, block: e.blockNumber, time: await blockTime(e.blockNumber) });
    return out.sort((a, b) => a.block - b.block);
  }

  async function recent(limit = 12) {
    const { iss, rev } = await allEvents();
    const revoked = new Set(rev.map(e => e.args.credentialID));
    const list = iss.slice(-limit).reverse();
    return Promise.all(list.map(async e => ({
      id: e.args.credentialID, holder: e.args.holder,
      time: await blockTime(e.blockNumber), revoked: revoked.has(e.args.credentialID)
    })));
  }

  /* ---- bonus: verification fee ---- */
  async function fee() { return readContract.verificationFee(); }
  async function requestCount(id) { return Number(await readContract.verificationRequests(id)); }
  async function payFee(id, onStep = () => {}) {
    const s = await getSigner();
    const c = new ethers.Contract(C.CONTRACT_ADDRESS, C.ABI, s);
    const tx = await c.requestVerification(id, { value: await fee() });
    onStep("sent", tx.hash);
    const rcpt = await tx.wait(); logCache = null;
    return { txHash: tx.hash, block: rcpt.blockNumber };
  }
  async function setFee(eth) {
    const s = await getSigner();
    if (!isRegistrar()) throw new Error("Only the registrar wallet can change the fee.");
    const c = new ethers.Contract(C.CONTRACT_ADDRESS, C.ABI, s);
    const tx = await c.setVerificationFee(ethers.parseEther(String(eth)));
    await tx.wait();
  }
  const formatEth = wei => ethers.formatEther(wei);
  async function institutionBalance() { return readProvider.getBalance(meta.institution); }

  function isMissing(e) {
    const m = (e?.reason || e?.shortMessage || e?.message || "").toLowerCase();
    return m.includes("does not exist") || e?.code === "CALL_EXCEPTION";
  }

  function friendly(e) {
    if (e?.code === "ACTION_REJECTED" || e?.code === 4001 || e?.info?.error?.code === 4001) return "You cancelled it in MetaMask.";
    return e?.reason || e?.revert?.args?.[0] || e?.shortMessage || e?.message || String(e);
  }

  return {
    init, connect, issue, revoke, details, verify, history, recent,
    fee, requestCount, payFee, setFee, formatEth, institutionBalance,
    hashDetails, newCredentialId, recoverSigner, friendly,
    onChange: fn => listeners.add(fn),
    get account() { return account; },
    get isRegistrar() { return isRegistrar(); },
    get meta() { return meta; },
    hasWallet,
    isId: v => /^[A-Za-z0-9_-]{4,80}$/.test(v),
    isAddress: v => ethers.isAddress(v),
    explorerTx: h => `${C.EXPLORER}/tx/${h}`,
    explorerAddr: a => `${C.EXPLORER}/address/${a}`
  };
})();
