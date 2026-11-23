(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const short = Certificate.short;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------------- toast ---------------- */
  let toastT;
  function toast(text) {
    const t = $("#toast"); t.textContent = text; t.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2600);
  }

  /* ---------------- tabs ---------------- */
  function showTab(name) {
    $$("[role=tab]").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === name));
    $$("[data-pane]").forEach(p => p.hidden = p.dataset.pane !== name);
    moveInk();
    if (name === "revoke") { loadRecent(); refreshBalance(); }
  }
  function moveInk() {
    const b = $("[role=tab][aria-selected=true]"), ink = $(".tab-ink");
    if (!b) return;
    ink.style.width = b.offsetWidth + "px";
    ink.style.transform = `translateX(${b.offsetLeft}px)`;
  }
  $$("[role=tab]").forEach(b => b.addEventListener("click", () => { showTab(b.dataset.tab); history.replaceState(null, "", "#" + b.dataset.tab); }));
  addEventListener("resize", moveInk);

  /* ---------------- wallet ---------------- */
  $("#walletBtn").addEventListener("click", async () => {
    if (Chain.account) { navigator.clipboard?.writeText(Chain.account); toast("Wallet address copied"); return; }
    try { await Chain.connect(); } catch (e) { toast(Chain.friendly(e)); }
  });

  Chain.onChange(({ account, isRegistrar, meta }) => {
    const btn = $("#walletBtn");
    btn.classList.toggle("registrar", isRegistrar);
    btn.classList.toggle("visitor", !!account && !isRegistrar);
    $("#walletText").innerHTML = !account
      ? "Connect MetaMask"
      : `<span class="role">${isRegistrar ? "Registrar" : "Visitor"}</span><span class="mono">${short(account, 4)}</span>`;
    gate();
  });

  function gate() {
    const reg = Chain.isRegistrar, acc = Chain.account, inst = Chain.meta.institution;
    const text = !acc
      ? `Connect the registrar's MetaMask wallet to continue. Only <span class="mono">${short(inst || "", 4)}</span> can sign for ${Chain.meta.name || "the institution"}.`
      : `This wallet (<span class="mono">${short(acc, 4)}</span>) isn't the registrar. A student can't issue their own credential; only <span class="mono">${short(inst || "", 4)}</span> can.`;
    ["#issueGate", "#revokeGate"].forEach(s => { $(s).hidden = reg; $(s).innerHTML = text; });
    if (!issueDone) issueCert.disable(!reg);
    refreshIssueBtn();
    $("#holdBtn").disabled = !reg;
    $("#feeAdmin").hidden = !reg;
  }

  /* ---------------- ISSUE ---------------- */
  const issueCert = Certificate.create("issue");
  $("#issueCertSlot").appendChild(issueCert.el);
  let issueDone = null, lastHash = "";

  function renderHash(el, hash, prev) {
    el.innerHTML = [...hash].map((ch, i) => `<span${prev && prev[i] !== ch && i > 1 ? ' class="flip"' : ""}>${ch}</span>`).join("");
  }

  function updateFingerprint() {
    const v = issueCert.values();
    const blank = !v.name && !v.program && !v.gradDate && !v.gpa;
    const { canon, hash } = Chain.meta.instCode ? Chain.hashDetails(v) : { canon: "—", hash: "0x" };
    $("#issueCanon").textContent = blank ? "start writing on the certificate…" : canon;
    renderHash($("#issueHash"), blank ? "0x" + "·".repeat(64) : hash, lastHash);
    lastHash = blank ? "" : hash;
    if (!issueDone) setStep("#issueSteps", blank ? null : "hash", blank ? [] : []);
    refreshIssueBtn();
  }

  function refreshIssueBtn() {
    const probs = issueCert.problems();
    $("#issueBtn").disabled = !!issueDone || !Chain.isRegistrar || probs.length > 0;
    if (!issueDone && Chain.isRegistrar) {
      const touched = Object.values(issueCert.values()).some(Boolean);
      $("#issueMsg").textContent = touched && probs.length ? "Still needed: " + probs.map(p => p[1]).join(", ") + "." : "";
      $("#issueMsg").className = "msg";
    }
  }

  issueCert.el.addEventListener("input", () => { issueCert.flag([]); updateFingerprint(); });
  issueCert.el.addEventListener("change", updateFingerprint);

  // steps: done[] marked ✓, current marked active
  function setStep(listSel, current, done = [], failed = null) {
    $$(listSel + " li").forEach(li => {
      const s = li.dataset.step;
      li.className = done.includes(s) ? "done" : s === failed ? "failed" : s === current ? "active" : "";
    });
  }

  $("#issueBtn").addEventListener("click", async () => {
    const probs = issueCert.problems();
    if (probs.length) { issueCert.flag(probs.map(p => p[0])); return; }
    const v = issueCert.values();
    const { hash } = Chain.hashDetails(v);
    const id = Chain.newCredentialId(v);
    const btn = $("#issueBtn"), msg = $("#issueMsg");
    btn.disabled = true; btn.classList.add("busy");
    issueCert.lock(true);
    msg.className = "msg"; msg.textContent = "Check MetaMask to sign the fingerprint…";
    const done = ["hash"];
    setStep("#issueSteps", "sign", done);
    let step = "sign";
    try {
      const res = await Chain.issue({ id, hash, holder: v.holder }, (s, tx) => {
        if (s === "send") { done.push("sign"); step = "send"; setStep("#issueSteps", "send", done); msg.textContent = "Confirm the transaction in MetaMask…"; }
        if (s === "mine") { done.push("send"); step = "mine"; setStep("#issueSteps", "mine", done); msg.innerHTML = `Waiting for a block… <a class="mono" target="_blank" rel="noopener" href="${Chain.explorerTx(tx)}">${short(tx, 4)}</a>`; }
      });
      done.push("mine"); setStep("#issueSteps", null, done);
      issueDone = { ...v, id, hash, ...res, institutionName: Chain.meta.name, issuedAt: Math.floor(Date.now() / 1000) };
      issueCert.seal("stamping");
      await wait(650);
      issueCert.seal("sealed");
      issueCert.setCredential(id);
      msg.className = "msg ok"; msg.textContent = `Issued in block ${res.block}.`;
      $("#txLink").href = Chain.explorerTx(res.txHash);
      $("#issueAfter").hidden = false;
      btn.hidden = true;
      recentStale = true;
    } catch (e) {
      setStep("#issueSteps", null, done, step);
      issueCert.lock(false);
      msg.className = "msg err"; msg.textContent = Chain.friendly(e);
      btn.disabled = false;
    } finally { btn.classList.remove("busy"); }
  });

  $("#pdfBtn").addEventListener("click", () => issueDone && Certificate.pdf(issueDone).catch(e => toast("PDF failed: " + e.message)));
  $("#copyIdBtn").addEventListener("click", () => { navigator.clipboard?.writeText(issueDone.id); toast("Credential ID copied"); });
  $("#verifyThisBtn").addEventListener("click", () => { $("#verifyId").value = issueDone.id; showTab("verify"); lookup(); });
  $("#newIssueBtn").addEventListener("click", () => {
    issueDone = null; lastHash = "";
    issueCert.reset(); $("#issueAfter").hidden = true; $("#issueBtn").hidden = false;
    setStep("#issueSteps", null, []); $("#issueMsg").textContent = "";
    updateFingerprint(); gate();
  });

  /* ---------------- shared: on-chain record ---------------- */
  function fmtTime(sec) {
    return new Date(sec * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  function recordHTML(id, d) {
    const inst = Chain.meta.institution;
    const issuerOk = d.issuer.toLowerCase() === inst.toLowerCase();
    return `
      <div class="rec-status ${d.revoked ? "revoked" : "active"}"><span class="dot"></span>${d.revoked ? "Revoked" : "Active"}</div>
      <dl>
        <dt>Credential</dt><dd class="mono">${esc(id)}</dd>
        <dt>Issued</dt><dd>${fmtTime(d.issuedAt)}</dd>
        <dt>Issuer</dt><dd><span class="mini-logo" data-logo-mini></span><a class="mono" href="${Chain.explorerAddr(d.issuer)}" target="_blank" rel="noopener">${short(d.issuer, 4)}</a> <span class="fine">${issuerOk ? Chain.meta.name + " registrar" : "not the institution wallet"}</span></dd>
        <dt>Holder</dt><dd><svg class="mini-student"><use href="#i-student"/></svg><span class="mono" title="${d.holder}">${short(d.holder, 4)}</span></dd>
        <dt>Fingerprint</dt><dd class="mono" title="${d.hash}">${short(d.hash, 10)}</dd>
        <dt>Verifications</dt><dd data-reqcount>…</dd>
      </dl>`;
  }
  function paintMiniLogos(root) {
    root.querySelectorAll("[data-logo-mini]").forEach(el => {
      const img = document.querySelector(".emblem img");
      el.innerHTML = img ? `<img src="${img.src}" alt="">` : `<svg viewBox="0 0 64 64"><use href="#i-emblem"/></svg>`;
    });
  }

  async function readId(input) {
    const raw = input.value.trim();
    const id = raw;
    if (!Chain.isId(id)) { input.classList.add("bad"); throw new Error("That doesn't look like a credential ID (letters, digits and dashes)."); }
    input.classList.remove("bad");
    return id;
  }

  /* ---------------- VERIFY ---------------- */
  const verifyCert = Certificate.create("verify");
  $("#verifyCertSlot").appendChild(verifyCert.el);
  let verifyTarget = null;

  let nextFromQR = false;
  async function lookup() {
    const fromQR = nextFromQR; nextFromQR = false;
    const btn = $("#lookupBtn"), msg = $("#verifyMsg");
    btn.classList.add("busy");
    try {
      const id = await readId($("#verifyId"));
      const d = await Chain.details(id);
      $("#verifyBody").hidden = false;
      resetChecks();
      verifyCert.reset(); verifyCert.setInst(Chain.meta.name);
      if (!d) {
        verifyTarget = { id, d: null };
        $("#verifyRecord").innerHTML = `<div class="rec-status missing"><span class="dot"></span>No record with this ID on ${Chain.meta.name}</div>`;
        verifyCert.stamp("fail", "Not found");
        markCheck("exists", false);
        $("#timeline").innerHTML = "";
        $("#checkBtn").disabled = true;
        return;
      }
      verifyTarget = { id, d, paid: false, fromQR };
      refreshFee();
      $("#verifyRecord").innerHTML = recordHTML(id, d);
      paintMiniLogos($("#verifyRecord"));
      verifyCert.setHolder(d.holder);
      verifyCert.setCredential(id);
      if (d.revoked) verifyCert.stamp("revoked", "Revoked");
      msg.textContent = "";
      loadTimeline(id);
      verifyCert.fields.name.focus();
    } catch (e) {
      toast(Chain.friendly(e));
    } finally { btn.classList.remove("busy"); }
  }

  async function loadTimeline(id) {
    const tl = $("#timeline");
    tl.innerHTML = `<li class="fine">reading events…</li>`;
    try {
      const h = await Chain.history(id);
      tl.innerHTML = h.map(e => `
        <li class="${e.kind}">
          <span class="when">${fmtTime(e.time)}</span>
          <span class="what">${e.kind === "issued" ? "Issued by the registrar" : e.kind === "revoked" ? "Revoked by the registrar" : `Verification requested by <span class="mono">${short(e.by, 4)}</span>, paid ${Chain.formatEth(e.fee)} ETH`}</span>
          <a class="mono" href="${Chain.explorerTx(e.tx)}" target="_blank" rel="noopener">block ${e.block} · ${short(e.tx, 4)}</a>
        </li>`).join("") || `<li class="fine">No events found (check DEPLOY_BLOCK in config.js).</li>`;
    } catch (e) {
      tl.innerHTML = `<li class="fine">Couldn't read history: ${Chain.friendly(e)}</li>`;
    }
  }

  function resetChecks() {
    $$("#checks li").forEach(li => li.className = "");
    $("#compare").hidden = true;
    $("#verifyMsg").textContent = ""; $("#verifyMsg").className = "msg";
  }
  function markCheck(name, ok) { $(`#checks [data-check=${name}]`).className = ok ? "pass" : "fail"; }

  $("#lookupBtn").addEventListener("click", lookup);
  $("#verifyId").addEventListener("keydown", e => e.key === "Enter" && lookup());

  $("#checkBtn").addEventListener("click", async () => {
    if (!verifyTarget?.d) return;
    if (APP_CONFIG.REQUIRE_FEE && !verifyTarget.paid) { $("#verifyMsg").className = "msg"; $("#verifyMsg").textContent = "Pay the verification fee first."; $("#feeBox").classList.add("nudge"); setTimeout(() => $("#feeBox").classList.remove("nudge"), 600); return; }
    const probs = verifyCert.problems();
    if (probs.length) { verifyCert.flag(probs.map(p => p[0])); $("#verifyMsg").textContent = "Fill in " + probs.map(p => p[1]).join(", ") + "."; return; }
    verifyCert.flag([]);
    resetChecks(); verifyCert.stamp(null); verifyCert.seal("pending");
    const btn = $("#checkBtn"); btn.classList.add("busy");
    try {
      const { id, d } = verifyTarget;
      const { hash } = Chain.hashDetails(verifyCert.values());
      const r = await Chain.verify(id, hash, verifyTarget.fromQR);
      const signer = Chain.recoverSigner(d.hash, d.signature);
      // the contract checks the signature itself; the page re-checks it with ethers too
      const sigOk = r.signatureValid && !!signer && signer.toLowerCase() === Chain.meta.institution.toLowerCase();
      const results = [["exists", r.exists], ["active", r.active], ["hash", r.hashMatches], ["sig", sigOk]];
      for (const [k, ok] of results) { $(`#checks [data-check=${k}]`).className = "checking"; await wait(380); markCheck(k, ok); }
      $("#checks [data-check=sig]").title = signer ? "Recovered signer " + signer : "";
      $("#verifyVia").textContent = verifyTarget.fromQR ? "Checked with verifyByQRCode (ID from the scanned QR)" : "Checked with verifyCredential";

      $("#compare").hidden = false;
      $("#cmpStored").innerHTML = [...d.hash].map(c => `<span>${c}</span>`).join("");
      $("#cmpPresented").innerHTML = [...hash].map((c, i) => `<span class="${c === d.hash[i] ? "" : "diff"}">${c}</span>`).join("");

      const all = results.every(x => x[1]);
      const m = $("#verifyMsg");
      if (all) {
        verifyCert.seal("sealed"); verifyCert.stamp("ok", "Authentic");
        m.className = "msg ok"; m.textContent = `This credential was issued by ${Chain.meta.name} and the details are unaltered.`;
      } else if (!r.active) {
        verifyCert.stamp("revoked", "Revoked");
        m.className = "msg err"; m.textContent = "The institution has revoked this credential.";
      } else if (!r.hashMatches) {
        verifyCert.stamp("fail", "Altered");
        m.className = "msg err"; m.textContent = "The details don't match what was issued. Even one character (a name spelling, the GPA, the date) changes the fingerprint.";
      } else {
        verifyCert.stamp("fail", "Unsigned");
        m.className = "msg err"; m.textContent = "The stored signature doesn't belong to the institution's wallet.";
      }
    } catch (e) {
      toast(Chain.friendly(e));
    } finally { btn.classList.remove("busy"); }
  });

  /* ---------------- BONUS: verification fee ---------------- */
  let lastBal = null;
  async function refreshBalance() {
    try {
      const b = await Chain.institutionBalance();
      $("#instBal").textContent = Number(Chain.formatEth(b)).toFixed(5);
      if (lastBal !== null && b > lastBal) { $("#balDelta").textContent = `+${Chain.formatEth(b - lastBal)} from verification fees`; $("#instBal").classList.remove("bump"); void $("#instBal").offsetWidth; $("#instBal").classList.add("bump"); }
      lastBal = b;
    } catch {}
  }

  async function refreshFee() {
    refreshBalance();
    const t = verifyTarget;
    $("#feeBox").classList.toggle("paid", !!t?.paid);
    $("#checkBtn").disabled = !t?.d;
    $("#payBtn").hidden = !!t?.paid;
    try {
      $("#feeAmt").textContent = Chain.formatEth(await Chain.fee());
      if (t?.d) {
        const n = await Chain.requestCount(t.id);
        document.querySelectorAll("[data-reqcount]").forEach(el => el.textContent = `${n} paid request${n === 1 ? "" : "s"}`);
      }
    } catch (e) { $("#feeAmt").textContent = "?"; }
  }

  $("#payBtn").addEventListener("click", async () => {
    const t = verifyTarget; if (!t?.d) return;
    const btn = $("#payBtn"), st = $("#feeStatus");
    btn.classList.add("busy"); btn.textContent = "Confirm in MetaMask…"; st.textContent = "";
    try {
      const r = await Chain.payFee(t.id, (_, tx) => { btn.textContent = "Waiting for a block…"; });
      t.paid = true;
      st.innerHTML = `Paid. <a href="${Chain.explorerTx(r.txHash)}" target="_blank" rel="noopener">View transfer</a>`;
      $("#feeBox").classList.add("just-paid");
      await refreshFee();
      loadTimeline(t.id);
    } catch (e) {
      st.textContent = Chain.friendly(e);
    } finally { btn.classList.remove("busy"); btn.textContent = "Pay fee"; }
  });

  $("#setFeeBtn").addEventListener("click", async () => {
    const v = $("#feeInput").value.trim(), m = $("#feeAdminMsg");
    if (!/^\d*\.?\d+$/.test(v)) { m.className = "msg err"; m.textContent = "Enter an amount in ETH, like 0.0001."; return; }
    m.className = "msg"; m.textContent = "Confirm in MetaMask…";
    try { await Chain.setFee(v); m.className = "msg ok"; m.textContent = `Fee is now ${v} ETH.`; refreshFee(); }
    catch (e) { m.className = "msg err"; m.textContent = Chain.friendly(e); }
  });

  /* ---------------- REVOKE ---------------- */
  let revokeTarget = null;
  async function revokeLookup() {
    const btn = $("#revokeLookupBtn"); btn.classList.add("busy");
    try {
      const id = await readId($("#revokeId"));
      const d = await Chain.details(id);
      const rec = $("#revokeRecord"); rec.hidden = false;
      if (!d) {
        rec.innerHTML = `<div class="rec-status missing"><span class="dot"></span>No record with this ID</div>`;
        $("#revokeAct").hidden = true; revokeTarget = null; return;
      }
      revokeTarget = { id, d };
      rec.innerHTML = recordHTML(id, d) + (d.revoked ? `<div class="stamp stamp--revoked inline">Revoked</div>` : "");
      paintMiniLogos(rec);
      Chain.requestCount(id).then(n => rec.querySelectorAll("[data-reqcount]").forEach(el => el.textContent = `${n} paid request${n === 1 ? "" : "s"}`)).catch(() => {});
      $("#revokeAct").hidden = d.revoked;
      $("#revokeMsg").textContent = "";
    } catch (e) { toast(Chain.friendly(e)); }
    finally { btn.classList.remove("busy"); }
  }
  $("#revokeLookupBtn").addEventListener("click", revokeLookup);
  $("#revokeId").addEventListener("keydown", e => e.key === "Enter" && revokeLookup());

  // press-and-hold so a revoke is never a stray click
  (() => {
    const btn = $("#holdBtn"); let t0 = 0, raf = 0, firing = false;
    const HOLD = 1400;
    const reset = () => { cancelAnimationFrame(raf); if (!firing) btn.style.setProperty("--p", 0); btn.classList.remove("holding"); };
    const frame = () => {
      const p = Math.min(1, (performance.now() - t0) / HOLD);
      btn.style.setProperty("--p", p);
      if (p >= 1) { fire(); return; }
      raf = requestAnimationFrame(frame);
    };
    const start = e => {
      if (btn.disabled || firing || !revokeTarget) return;
      e.preventDefault(); t0 = performance.now(); btn.classList.add("holding"); raf = requestAnimationFrame(frame);
    };
    btn.addEventListener("pointerdown", start);
    btn.addEventListener("keydown", e => (e.key === " " || e.key === "Enter") && !e.repeat && start(e));
    ["pointerup", "pointerleave", "pointercancel", "keyup"].forEach(ev => btn.addEventListener(ev, reset));

    async function fire() {
      firing = true; btn.classList.remove("holding"); btn.classList.add("busy");
      btn.querySelector(".lbl").textContent = "Confirm in MetaMask…";
      const msg = $("#revokeMsg"); msg.className = "msg";
      try {
        const r = await Chain.revoke(revokeTarget.id, (s, tx) => { btn.querySelector(".lbl").textContent = "Waiting for a block…"; msg.innerHTML = `<a class="mono" target="_blank" rel="noopener" href="${Chain.explorerTx(tx)}">${short(tx, 4)}</a>`; });
        await revokeLookup();
        msg.className = "msg ok"; msg.innerHTML = `Revoked in block ${r.block}. <a target="_blank" rel="noopener" href="${Chain.explorerTx(r.txHash)}">View transaction</a>`;
        $("#revokeAct").hidden = false; btn.hidden = true;
        recentStale = true; loadRecent();
      } catch (e) {
        msg.className = "msg err"; msg.textContent = Chain.friendly(e);
      } finally {
        firing = false; btn.classList.remove("busy"); btn.style.setProperty("--p", 0);
        btn.querySelector(".lbl").textContent = "Hold to revoke";
      }
    }
    $("#revokeLookupBtn").addEventListener("click", () => { btn.hidden = false; });
  })();

  let recentStale = true;
  async function loadRecent() {
    if (!recentStale || !Chain.meta.name) return;
    recentStale = false;
    const ol = $("#recentList");
    try {
      const list = await Chain.recent(15);
      ol.innerHTML = list.length ? list.map(c => `
        <li data-id="${esc(c.id)}" class="${c.revoked ? "revoked" : ""}" tabindex="0">
          <svg class="mini-student"><use href="#i-student"/></svg>
          <span class="mono">${short(c.holder, 4)}</span>
          <span class="mono dim">${esc(c.id)}</span>
          <span class="when">${new Date(c.time * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
          <span class="tag">${c.revoked ? "revoked" : "active"}</span>
        </li>`).join("") : `<li class="fine">Nothing issued yet.</li>`;
    } catch (e) {
      ol.innerHTML = `<li class="fine">Couldn't read events: ${Chain.friendly(e)}</li>`;
      recentStale = true;
    }
  }
  $("#recentList").addEventListener("click", e => {
    const li = e.target.closest("li[data-id]"); if (!li) return;
    $("#revokeId").value = li.dataset.id; $("#holdBtn").hidden = false; revokeLookup();
  });
  $("#recentList").addEventListener("keydown", e => e.key === "Enter" && e.target.click());

  /* ---------------- QR scanning ---------------- */
  const dlg = $("#scanner");
  $$("[data-scan]").forEach(b => b.addEventListener("click", async () => {
    const target = $("#" + b.dataset.scan);
    if (!navigator.mediaDevices?.getUserMedia) { toast("No camera available here. Use Image instead."); return; }
    dlg.showModal();
    try {
      await QR.scanCamera($("#scanVideo"), data => {
        dlg.close();
        const id = QR.extractId(data);
        if (!id) { toast("That QR doesn't hold a credential ID."); return; }
        target.value = id; toast("Scanned");
        if (target.id === "verifyId") { nextFromQR = true; lookup(); } else revokeLookup();
      });
    } catch (e) { dlg.close(); toast("Camera unavailable: " + (e.message || e.name)); }
  }));
  $("#scanClose").addEventListener("click", () => { QR.stop(); dlg.close(); });
  dlg.addEventListener("close", () => QR.stop());

  $$("[data-qrfile]").forEach(inp => inp.addEventListener("change", async () => {
    const f = inp.files[0]; inp.value = ""; if (!f) return;
    const target = $("#" + inp.dataset.qrfile);
    const data = await QR.fromFile(f).catch(() => null);
    const id = QR.extractId(data);
    if (!id) { toast("No credential QR found in that image."); return; }
    target.value = id; toast("QR read from image");
    if (target.id === "verifyId") { nextFromQR = true; lookup(); } else revokeLookup();
  }));

  /* ---------------- boot ---------------- */
  (async () => {
    const start = (location.hash.slice(1).split("=")[0]) || "issue";
    showTab(["issue", "verify", "revoke"].includes(start) ? start : "issue");
    const pre = location.hash.match(/=([A-Za-z0-9_-]{4,80})$/);
    updateFingerprint();
    try {
      const meta = await Chain.init();
      $("#instName").textContent = meta.name;
      document.title = meta.name + " · Credentials";
      issueCert.setInst(meta.name); verifyCert.setInst(meta.name);
      updateFingerprint(); gate();
      refreshFee();
      if (pre) { $("#verifyId").value = pre[1]; showTab("verify"); lookup(); }
      if (start === "revoke") loadRecent();
    } catch (e) {
      $("#instName").textContent = "contract not reachable";
      $("#instName").classList.add("err");
      toast("Can't read the contract. Check CONTRACT_ADDRESS and READ_RPC in js/config.js.");
      console.error(e);
    }
    requestAnimationFrame(moveInk);
  })();
})();
