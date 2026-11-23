/* The certificate is both the form and the preview. */
window.Certificate = (() => {
  const C = window.APP_CONFIG;
  let logoDataUrl = null, logoAspect = 1; // set if assets/kfupm-logo.png exists

  // Try the official logo; fall back to the drawn emblem.
  const logoReady = new Promise(res => {
    const img = new Image();
    img.onload = () => {
      try {
        logoAspect = img.naturalWidth / img.naturalHeight;
        const cv = document.createElement("canvas");
        cv.width = img.naturalWidth; cv.height = img.naturalHeight;
        cv.getContext("2d").drawImage(img, 0, 0);
        logoDataUrl = cv.toDataURL("image/png");
      } catch {}
      document.querySelectorAll("[data-logo]").forEach(el => { el.innerHTML = `<img src="assets/kfupm-logo.png" alt="KFUPM">`; });
      res(true);
    };
    img.onerror = () => {
      document.querySelectorAll("[data-logo]").forEach(el => { el.innerHTML = `<svg viewBox="0 0 64 64" aria-label="KFUPM"><use href="#i-emblem"/></svg>`; });
      res(false);
    };
    img.src = "assets/kfupm-logo.png";
  });

  function rosettePath(cx, cy, rOuter, rInner, points) {
    let d = "";
    for (let i = 0; i <= points * 2; i++) {
      const a = (Math.PI * i) / points - Math.PI / 2;
      const r = i % 2 ? rInner : rOuter;
      d += (i ? "L" : "M") + (cx + r * Math.cos(a)).toFixed(2) + " " + (cy + r * Math.sin(a)).toFixed(2);
    }
    return d + "Z";
  }

  const SEAL = `
    <svg viewBox="0 0 120 120" class="seal-svg" aria-hidden="true">
      <path class="seal-edge" d="${rosettePath(60, 60, 56, 50, 36)}"/>
      <circle class="seal-face" cx="60" cy="60" r="44"/>
      <circle class="seal-ring" cx="60" cy="60" r="38"/>
      <path id="sealArc" d="M60 60 m-31 0 a31 31 0 1 1 62 0 a31 31 0 1 1 -62 0" fill="none"/>
      <text class="seal-text"><textPath href="#sealArc" startOffset="0">· OFFICE OF THE REGISTRAR · SEALED ON CHAIN </textPath></text>
      <use href="#i-emblem" x="42" y="42" width="36" height="36" class="seal-emblem"/>
    </svg>`;

  function create(mode) {
    const el = document.createElement("article");
    el.className = `cert cert--${mode}`;
    const programs = C.DEGREE_PROGRAMS.map(p => `<option value="${p}">`).join("");
    const listId = "progs-" + mode;
    el.innerHTML = `
      <div class="cert-border">
        <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
        <header class="cert-head">
          <span class="cert-logo" data-logo></span>
          <div class="cert-inst" data-inst>${window.Chain?.meta?.name || "KFUPM"}</div>
          <div class="cert-uni">King Fahd University of Petroleum &amp; Minerals</div>
        </header>
        <h2 class="cert-title">Certificate of Graduation</h2>
        <p class="cert-line">This is to certify that</p>
        <input class="f f-name" name="name" placeholder="Full name of the graduate" autocomplete="off" spellcheck="false">
        <p class="cert-line">has fulfilled all requirements for the degree in</p>
        <input class="f f-program" name="program" list="${listId}" placeholder="Degree program" autocomplete="off">
        <datalist id="${listId}">${programs}</datalist>
        <p class="cert-line">
          conferred on <input class="f f-date" name="gradDate" type="date">
          with a cumulative GPA of <input class="f f-gpa" name="gpa" inputmode="decimal" placeholder="0.00" maxlength="4" autocomplete="off">
          <span class="outof">/ 4.00</span>
        </p>
        <footer class="cert-foot">
          <div class="holder">
            <svg class="student"><use href="#i-student"/></svg>
            <div class="holder-text">
              <span class="cap">Held by</span>
              ${mode === "issue"
                ? `<input class="f f-holder" name="holder" placeholder="0x… student wallet" spellcheck="false" autocomplete="off">`
                : `<span class="mono holder-addr" data-holder>—</span>`}
            </div>
          </div>
          <div class="seal" data-seal="pending">${SEAL}<span class="seal-hint">seal</span></div>
          <div class="cred">
            <div class="qr" data-qr></div>
            <div class="cred-text">
              <span class="cap">Credential ID</span>
              <span class="mono cred-id" data-credid>issued on sealing</span>
            </div>
          </div>
        </footer>
        <div class="stamp" data-stamp hidden></div>
      </div>`;

    const q = s => el.querySelector(s);
    const fields = {
      name: q(".f-name"), program: q(".f-program"), gradDate: q(".f-date"),
      gpa: q(".f-gpa"), holder: q(".f-holder")
    };
    fields.gradDate.max = new Date().toISOString().slice(0, 10);

    // GPA: keep it to digits + one dot, pad to 2 decimals on blur
    fields.gpa.addEventListener("input", () => {
      let v = fields.gpa.value.replace(/[^0-9.]/g, "");
      const i = v.indexOf(".");
      if (i >= 0) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, "").slice(0, 2);
      fields.gpa.value = v;
    });
    fields.gpa.addEventListener("blur", () => {
      const n = parseFloat(fields.gpa.value);
      if (!isNaN(n)) fields.gpa.value = Math.min(4, Math.max(0, n)).toFixed(2);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // auto-size name/program inputs so the underline hugs the text
    [fields.name, fields.program].forEach(f => f.addEventListener("input", () => fitWidth(f)));

    const api = {
      el,
      fields,
      values() {
        return {
          name: fields.name.value.trim(),
          program: fields.program.value.trim(),
          gradDate: fields.gradDate.value,
          gpa: normGpa(fields.gpa.value),
          holder: fields.holder ? fields.holder.value.trim() : null
        };
      },
      problems() {
        const v = api.values(), p = [];
        if (v.name.length < 3) p.push(["name", "the graduate's full name"]);
        if (!v.program) p.push(["program", "a degree program"]);
        if (!v.gradDate) p.push(["gradDate", "the graduation date"]);
        else if (v.gradDate > new Date().toISOString().slice(0, 10)) p.push(["gradDate", "an actual (past) graduation date"]);
        if (!/^\d\.\d\d$/.test(v.gpa) || parseFloat(v.gpa) > 4) p.push(["gpa", "a GPA between 0.00 and 4.00"]);
        if (fields.holder && !window.Chain.isAddress(v.holder)) p.push(["holder", "the holder's wallet address"]);
        return p;
      },
      flag(names) {
        Object.entries(fields).forEach(([k, f]) => f && f.classList.toggle("bad", names.includes(k)));
      },
      lock(on) { Object.values(fields).forEach(f => f && (f.readOnly = on, f.tabIndex = on ? -1 : 0)); el.classList.toggle("locked", on); },
      disable(on) { Object.values(fields).forEach(f => f && (f.disabled = on)); el.classList.toggle("disabled", on); },
      setInst(name) { el.querySelector("[data-inst]").textContent = name; },
      setHolder(addr) { const h = el.querySelector("[data-holder]"); if (h) { h.textContent = addr ? short(addr, 8) : "—"; h.title = addr || ""; } },
      seal(state) { el.querySelector("[data-seal]").dataset.seal = state; },
      setCredential(id) {
        el.querySelector("[data-credid]").textContent = id || "issued on sealing";
        el.querySelector("[data-credid]").title = id || "";
        el.querySelector("[data-qr]").innerHTML = id ? window.QR.svg(id) : "";
        el.classList.toggle("has-id", !!id);
      },
      stamp(kind, text) {
        const s = el.querySelector("[data-stamp]");
        if (!kind) { s.hidden = true; return; }
        s.className = "stamp stamp--" + kind;
        s.textContent = text;
        s.hidden = false;
        s.style.animation = "none"; s.offsetWidth; s.style.animation = "";
      },
      fill(v) {
        Object.entries(v).forEach(([k, val]) => { if (fields[k]) { fields[k].value = val ?? ""; } });
        [fields.name, fields.program].forEach(fitWidth);
      },
      reset() {
        Object.values(fields).forEach(f => f && (f.value = "", f.classList.remove("bad")));
        [fields.name, fields.program].forEach(fitWidth);
        api.lock(false); api.seal("pending"); api.setCredential(null); api.stamp(null); api.setHolder(null);
      }
    };
    requestAnimationFrame(() => [fields.name, fields.program].forEach(fitWidth));
    return api;
  }

  function fitWidth(f) {
    const probe = fitWidth.probe || (fitWidth.probe = Object.assign(document.createElement("span"), { className: "fit-probe" }));
    if (!probe.isConnected) document.body.appendChild(probe);
    const cs = getComputedStyle(f);
    probe.style.font = cs.font;
    probe.style.letterSpacing = cs.letterSpacing;
    probe.textContent = f.value || f.placeholder;
    f.style.width = Math.max(probe.offsetWidth + 40, 120) + "px";
  }

  function normGpa(v) {
    const n = parseFloat(v);
    return isNaN(n) ? "" : n.toFixed(2);
  }

  function short(s, n = 6) { return s && s.length > 2 * n + 2 ? `${s.slice(0, n + 2)}…${s.slice(-n)}` : s; }

  /* ---------------- PDF (off-chain copy) ---------------- */
  async function pdf({ name, program, gradDate, gpa, holder, id, hash, txHash, institutionName, issuedAt }) {
    await logoReady;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const W = 297, H = 210;
    const ink = [13, 20, 17], gold = [201, 162, 74], paper = [236, 230, 214], dim = [150, 146, 132], green = [24, 74, 56];

    doc.setFillColor(...ink); doc.rect(0, 0, W, H, "F");
    // double frame
    doc.setDrawColor(...gold); doc.setLineWidth(0.8); doc.rect(8, 8, W - 16, H - 16);
    doc.setLineWidth(0.25); doc.rect(11.5, 11.5, W - 23, H - 23);
    // corner ornaments
    [[11.5, 11.5, 1, 1], [W - 11.5, 11.5, -1, 1], [11.5, H - 11.5, 1, -1], [W - 11.5, H - 11.5, -1, -1]].forEach(([x, y, sx, sy]) => {
      doc.setLineWidth(0.5);
      doc.line(x, y + sy * 14, x + sx * 6, y + sy * 6); doc.line(x + sx * 6, y + sy * 6, x + sx * 14, y);
      doc.circle(x + sx * 6, y + sy * 6, 1.2, "S");
    });

    // logo / emblem
    const cx = W / 2;
    if (logoDataUrl) {
      const lh = Math.min(22, 56 / logoAspect), lw = lh * logoAspect;
      doc.addImage(logoDataUrl, "PNG", cx - lw / 2, 28 - lh / 2, lw, lh);
    } else {
      doc.setLineWidth(0.4); doc.circle(cx, 28, 10, "S"); doc.circle(cx, 28, 8.3, "S");
      doc.line(cx - 1, 33, cx - 1, 25.5); doc.line(cx + 1, 33, cx + 1, 25.5); doc.line(cx - 1, 25.5, cx, 22.5); doc.line(cx + 1, 25.5, cx, 22.5);
      doc.line(cx - 2.5, 33, cx + 2.5, 33);
    }

    doc.setTextColor(...gold); doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    doc.text(spaced(institutionName.toUpperCase()), cx, 46, { align: "center" });
    doc.setTextColor(...dim); doc.setFontSize(8.5);
    doc.text("King Fahd University of Petroleum & Minerals", cx, 51.5, { align: "center" });

    doc.setTextColor(...paper); doc.setFont("times", "italic"); doc.setFontSize(32);
    doc.text("Certificate of Graduation", cx, 68, { align: "center" });

    doc.setFont("times", "normal"); doc.setFontSize(12); doc.setTextColor(...dim);
    doc.text("This is to certify that", cx, 82, { align: "center" });
    doc.setFont("times", "bold"); doc.setFontSize(26); doc.setTextColor(...paper);
    doc.text(name, cx, 96, { align: "center" });
    doc.setDrawColor(...gold); doc.setLineWidth(0.3); doc.line(cx - 70, 99.5, cx + 70, 99.5);

    doc.setFont("times", "normal"); doc.setFontSize(12); doc.setTextColor(...dim);
    doc.text("has fulfilled all requirements for the degree in", cx, 110, { align: "center" });
    doc.setFont("times", "italic"); doc.setFontSize(19); doc.setTextColor(...paper);
    doc.text(program, cx, 121, { align: "center" });

    doc.setFont("times", "normal"); doc.setFontSize(12); doc.setTextColor(...dim);
    const line = `conferred on ${longDate(gradDate)}  with a cumulative GPA of ${gpa} / 4.00`;
    doc.text(line, cx, 133, { align: "center" });

    // seal
    const sy = 166;
    doc.setFillColor(...green); doc.setDrawColor(...gold); doc.setLineWidth(0.5);
    const pts = []; for (let i = 0; i < 72; i++) { const a = Math.PI * i / 36; const r = i % 2 ? 15.5 : 17.5; pts.push([cx + r * Math.cos(a), sy + r * Math.sin(a)]); }
    doc.lines(pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]), pts[0][0], pts[0][1], [1, 1], "FD", true);
    doc.circle(cx, sy, 12, "S");
    doc.setTextColor(...gold); doc.setFont("helvetica", "bold"); doc.setFontSize(6);
    doc.text("SEALED", cx, sy - 1, { align: "center" }); doc.text("ON CHAIN", cx, sy + 3, { align: "center" });

    // holder (left)
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(...dim);
    doc.text("HELD BY", 30, 160);
    doc.setFont("courier", "normal"); doc.setFontSize(8); doc.setTextColor(...paper);
    doc.text(holder, 30, 165);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(...dim);
    doc.text(`ISSUED ${issuedAt ? new Date(issuedAt * 1000).toISOString().slice(0, 10) : ""}`, 30, 172);

    // QR + id (right) — QR holds only the credential ID
    const qx = W - 30 - 30, qy = 146, qs = 30;
    doc.setFillColor(...paper); doc.rect(qx - 2, qy - 2, qs + 4, qs + 4, "F");
    const m = window.QR.matrix(id), cell = qs / m.size;
    doc.setFillColor(...ink);
    for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.dark(r, c)) doc.rect(qx + c * cell, qy + r * cell, cell + 0.02, cell + 0.02, "F");
    doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(...dim);
    doc.text("CREDENTIAL ID", qx + qs + 2, qy + qs + 7, { align: "right" });
    doc.setFont("courier", "normal"); doc.setFontSize(6.2); doc.setTextColor(...paper);
    doc.setFontSize(8);
    doc.text(id, qx + qs + 2, qy + qs + 11, { align: "right" });

    // footer: what this paper is
    doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(...dim);
    doc.text(`Off-chain copy. Verify by scanning the QR or entering the credential ID. On-chain fingerprint ${hash.slice(0, 18)}…${hash.slice(-8)}`, cx, H - 15, { align: "center" });

    doc.save(`credential-${id}.pdf`);
  }

  function spaced(s) { return s.split("").join(" "); }
  function longDate(iso) {
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  }

  return { create, pdf, short, logoReady };
})();
