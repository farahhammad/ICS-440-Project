/* QR: the code carries only the credential ID, never student details. */
window.QR = (() => {
  function matrix(text) {
    const q = window.qrcode(0, "M");
    q.addData(text); q.make();
    const size = q.getModuleCount();
    return { size, dark: (r, c) => q.isDark(r, c) };
  }

  function svg(text) {
    const m = matrix(text), pad = 2, n = m.size + pad * 2;
    let d = "";
    for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.dark(r, c)) d += `M${c + pad} ${r + pad}h1v1h-1z`;
    return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" class="qr-bg"/><path d="${d}" class="qr-fg"/></svg>`;
  }

  // the QR holds just the credential ID string
  function extractId(raw) {
    const v = String(raw || "").trim();
    return /^[A-Za-z0-9_-]{4,80}$/.test(v) ? v : null;
  }

  function decodeImageData(img) {
    const r = window.jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
    return r ? r.data : null;
  }

  async function fromFile(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      // try a couple of scales; large photos decode better downsized
      for (const max of [1200, 800, 2000]) {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        const data = decodeImageData(ctx.getImageData(0, 0, cv.width, cv.height));
        if (data) return data;
      }
      return null;
    } finally { URL.revokeObjectURL(url); }
  }

  let stream = null, raf = 0;
  async function scanCamera(video, onResult) {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = stream;
    await video.play();
    const cv = document.createElement("canvas"), ctx = cv.getContext("2d", { willReadFrequently: true });
    const tick = () => {
      if (!stream) return;
      if (video.readyState >= 2) {
        cv.width = video.videoWidth; cv.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const data = decodeImageData(ctx.getImageData(0, 0, cv.width, cv.height));
        if (data) { stop(); onResult(data); return; }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  }

  function stop() {
    cancelAnimationFrame(raf);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
  }

  return { matrix, svg, extractId, fromFile, scanCamera, stop };
})();
