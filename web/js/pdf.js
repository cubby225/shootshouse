// Writes the target sheets as a small vector PDF, one Letter page per target.
(function (g) {
  const SH = (g.SH = g.SH || {}), S = SH.SHEET;
  const n = (v) => (Math.round(v * 100) / 100).toString();
  const esc = (s) => String(s).replace(/[^\x20-\x7e]/g, '').replace(/([\\()])/g, '\\$1');
  // sheets: [{id (0-49), title, order}]
  SH.makePdf = function (sheets) {
    const pt = 72, H = 11 * pt, objs = [];
    const R = (x0, y0, x1, y1) => `${n(x0 * pt)} ${n(H - y1 * pt)} ${n((x1 - x0) * pt)} ${n((y1 - y0) * pt)} re f\n`;
    const T = (x, y, size, s) => `BT /F1 ${size} Tf ${n(x * pt)} ${n(H - y * pt)} Td (${esc(s)}) Tj ET\n`;
    const kids = [];
    objs[1] = '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    for (const s of sheets) {
      const b = S.box, k = S.stroke, t = S.tag, c = S.cell; let d = '0 g\n';
      d += R(b.x0, b.y0, b.x1, b.y0 + k) + R(b.x0, b.y1 - k, b.x1, b.y1) + R(b.x0, b.y0, b.x0 + k, b.y1) + R(b.x1 - k, b.y0, b.x1, b.y1);
      d += R(t.x0, t.y0, t.x0 + t.size, t.y0 + t.size) + '1 g\n';
      // White cells, joined along rows so no hairlines show between them.
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (SH.CODES[s.id][y * 4 + x] === '1') {
        let e = x; while (e < 3 && SH.CODES[s.id][y * 4 + e + 1] === '1') e++;
        const below = y < 3 ? 0.004 : 0;
        d += R(t.x0 + (x + 1) * c, t.y0 + (y + 1) * c, t.x0 + (e + 2) * c, t.y0 + (y + 2) * c + (SH.CODES[s.id].slice((y + 1) * 4 + x, (y + 1) * 4 + e + 1).includes('0') ? 0 : below));
        x = e;
      }
      d += '0 g\n' + T(1.75, 1.2, 15, 'Title') + R(2.35, 1.23, 6.75, 1.25) + T(1.75, 10.1, 15, 'Order no.') + R(2.85, 10.13, 4.6, 10.15);
      if (s.title) d += T(2.45, 1.16, 15, String(s.title).slice(0, 34));
      if (s.order) d += T(2.95, 10.06, 15, String(s.order).slice(0, 12));
      d += '0.45 g\n' + T(5.75, 10.1, 10, 'Target ' + (s.id + 1));
      const p = objs.length; kids.push(`${p} 0 R`);
      objs[p] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${p + 1} 0 R >>`;
      objs[p + 1] = `<< /Length ${d.length} >>\nstream\n${d}endstream`;
    }
    objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n'; const off = [];
    for (let i = 1; i < objs.length; i++) { off[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
    const x = out.length;
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + off.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
    const u = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) u[i] = out.charCodeAt(i);
    return u;
  };
})(typeof window !== 'undefined' ? window : globalThis);
