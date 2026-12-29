// Where frames come from: the Meta glasses (inside the Android app), this device's camera, or a drawn demo range.
// Each source calls onFrame(drawable, width, height, timeMs) and has stop().
(function () {
  const SH = window.SH, S = SH.SHEET;
  SH.sources = {};

  SH.sources.camera = async function (onFrame) {
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 }, resizeMode: 'none' } });
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = st; await v.play();
    let on = true;
    const next = (now, m) => { if (!on) return; if (v.videoWidth) onFrame(v, v.videoWidth, v.videoHeight, (m && m.captureTime) || now || performance.now()); v.requestVideoFrameCallback ? v.requestVideoFrameCallback(next) : requestAnimationFrame(next); };
    next(performance.now());
    return { stop() { on = false; st.getTracks().forEach((t) => t.stop()); } };
  };

  // The Android app hands over one JPEG per request, in order, so short laser pulses aren't skipped.
  SH.sources.glasses = async function (onFrame, onNote) {
    window.ShootsNative.startGlasses(); let on = true, n = 0;
    (async () => {
      while (on) {
        try {
          const r = await fetch('/glasses/frame?after=' + n + '&_=' + Date.now());
          if (r.status !== 200) { await new Promise((k) => setTimeout(k, 60)); continue; }
          n = +r.headers.get('X-Seq') || n + 1;
          const age = +r.headers.get('X-Age') || 0, t = performance.now() - age, im = await createImageBitmap(await r.blob());
          if (on) onFrame(im, im.width, im.height, t); im.close();
        } catch (e) { onNote && onNote('Waiting for the glasses video'); await new Promise((k) => setTimeout(k, 300)); }
      }
    })();
    return { stop() { on = false; window.ShootsNative.stopGlasses(); } };
  };

  function drawSheet(id, res) {
    const c = document.createElement('canvas'); c.width = 8.5 * res; c.height = 11 * res; const x = c.getContext('2d'), R = (a, b, w, h) => x.fillRect(a * res, b * res, w * res, h * res);
    const b = S.box, k = S.stroke, t = S.tag; x.fillStyle = '#d2d0ca'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#161514';
    R(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.fillStyle = '#d2d0ca'; R(b.x0 + k, b.y0 + k, b.x1 - b.x0 - 2 * k, b.y1 - b.y0 - 2 * k); x.fillStyle = '#161514'; R(t.x0, t.y0, t.size, t.size); x.fillStyle = '#d2d0ca';
    for (let i = 0; i < 16; i++) if (SH.CODES[id][i] === '1') R(t.x0 + (1 + (i & 3)) * S.cell, t.y0 + (1 + (i >> 2)) * S.cell, S.cell + 0.01, S.cell + 0.01);
    return c;
  }
  // A pretend room, seen through swaying glasses. The scorer gets only the picture, exactly as with a real camera.
  SH.sources.demo = async function (onFrame) {
    const W = 720, H = 1280, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = W; c.height = H;
    let on = true, dots = [], key = '', lay = [], ox = 0, oy = 0, rot = 0, auto = [];
    const layout = () => {
      const ids = Object.keys(SH.db.stage.targets).map(Number), k = ids.join(); if (k === key) return; key = k; lay = [];
      let cols = 1, ppi; for (;; cols++) { ppi = Math.min(26, 660 / (cols * 10)); if (Math.ceil(ids.length / cols) * 12.6 * ppi < 1010) break; }
      const rows = Math.ceil(ids.length / cols);
      ids.forEach((id, i) => { const r = (i / cols) | 0, q = Math.min(cols, ids.length - r * cols), jit = ids.length < 7 ? ((id * 37) % 9) * 5 - 20 : 0; lay.push({ id, img: drawSheet(id, Math.max(8, Math.round(ppi))), ppi, x: W / 2 + (i - r * cols - (q - 1) / 2) * 10 * ppi, y: 610 + (r - (rows - 1) / 2) * 12.6 * ppi + jit }); });
    };
    const back = document.createElement('canvas'); back.width = W + 80; back.height = H + 80;
    { const b = back.getContext('2d'), g = b.createLinearGradient(0, 0, 0, 1130); g.addColorStop(0, '#5d5a55'); g.addColorStop(1, '#7c776e'); b.fillStyle = g; b.fillRect(0, 0, 800, 1130); b.fillStyle = '#4c3d2d'; b.fillRect(0, 1130, 800, 230); b.fillStyle = '#6d6860'; b.fillRect(0, 1108, 800, 22); b.strokeStyle = '#3f3225'; b.lineWidth = 3; for (let i = -3; i < 12; i++) { b.beginPath(); b.moveTo(400 + (i - 4) * 70, 1130); b.lineTo(400 + (i - 4) * 150, 1360); b.stroke(); } }
    const place = (t, u, v) => [t.x + (u - 4.25) * t.ppi, t.y + (v - 5.5) * t.ppi];
    const fire = (px, py) => dots.push({ x: px, y: py, t: performance.now(), n: 0 });
    let last = 0;
    const loop = (now) => {
      if (!on) return; requestAnimationFrame(loop); if (now - last < 30) return; last = now; layout();
      const s = now / 1000; ox = Math.sin(s * 0.9) * 9 + Math.sin(s * 2.3) * 3; oy = Math.sin(s * 0.7 + 1) * 8; rot = Math.sin(s * 0.6) * 0.008;
      while (auto.length && now >= auto[0].t) { const a = auto.shift(), t = lay.find((l) => l.id === a.id); if (t) fire(...place(t, a.u, a.v)); }
      x.setTransform(1, 0, 0, 1, 0, 0); x.translate(W / 2 + ox, H / 2 + oy); x.rotate(rot); x.translate(-W / 2, -H / 2); x.imageSmoothingQuality = 'high';
      x.drawImage(back, -40, -40); for (const t of lay) { const w = 8.5 * t.ppi, h = 11 * t.ppi; x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(t.x - w / 2 + 4, t.y - h / 2 + 5, w, h); x.drawImage(t.img, t.x - w / 2, t.y - h / 2, w, h); }
      // Lasts 85 ms, and at least 2 pictures even if this device is slow, so every tap counts.
      dots = dots.filter((d) => now - d.t < 85 || d.n < 2); dots.forEach((d) => d.n++); const col = SH.gun().color === 'green' ? ['190,255,190', '30,255,40'] : ['255,205,195', '255,25,20'];
      for (const d of dots) { const g = x.createRadialGradient(d.x, d.y, 0, d.x, d.y, 11); g.addColorStop(0, `rgba(${col[0]},1)`); g.addColorStop(0.25, `rgba(${col[1]},1)`); g.addColorStop(1, `rgba(${col[1]},0)`); x.fillStyle = g; x.fillRect(d.x - 12, d.y - 12, 24, 24); }
      onFrame(c, W, H, now);
    };
    requestAnimationFrame(loop);
    return {
      stop() { on = false; },
      tap(px, py) { const a = px - W / 2 - ox, b = py - H / 2 - oy, k = Math.cos(-rot), q = Math.sin(-rot); fire(a * k - b * q + W / 2, a * q + b * k + H / 2); },
      auto(from) { // shoots the stage by itself, with the odd miss
        auto = []; let t = from + 900; const st = SH.db.stage;
        for (const l of lay) if (st.targets[l.id] === 'shoot') { for (let h = 0; h < st.hits; h++) { if (Math.random() < 0.14) { auto.push({ t, id: l.id, u: 4.25 + (Math.random() < 0.5 ? -1 : 1) * 3.9, v: 4 + Math.random() * 3 }); t += 300; } auto.push({ t, id: l.id, u: 4.25 + (Math.random() - 0.5) * 3.6, v: 5.5 + (Math.random() - 0.5) * 6 }); t += 230 + Math.random() * 160; } t += 260; }
      },
    };
  };
})();
