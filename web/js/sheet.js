// Geometry of the printed sheet, in inches, origin at the top-left of a Letter page.
// The scorer, the PDF maker and the demo range all read these numbers, so they can't drift apart.
(function (g) {
  const SH = (g.SH = g.SH || {});
  const S = (SH.SHEET = {
    page: { w: 8.5, h: 11 },
    box: { x0: 1.3, y0: 0.25, x1: 7.2, y1: 10.75 }, // outer edge of the black A-zone line
    stroke: 0.17,
    tag: { x0: 1.75, y0: 3.0, size: 5.0 }, // square mark, 6x6 cells including its black border
  });
  S.cell = S.tag.size / 6;

  // Ink at a point: 0 black, 1 white.
  SH.sheetInk = function (id, x, y) {
    const t = S.tag, b = S.box;
    const cx = Math.floor((x - t.x0) / S.cell), cy = Math.floor((y - t.y0) / S.cell);
    if (cx >= 0 && cy >= 0 && cx < 6 && cy < 6) {
      if (cx === 0 || cy === 0 || cx === 5 || cy === 5) return 0;
      return SH.CODES[id][(cy - 1) * 4 + cx - 1] === '1' ? 1 : 0;
    }
    if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) {
      const s = S.stroke;
      if (x < b.x0 + s || x > b.x1 - s || y < b.y0 + s || y > b.y1 - s) return 0;
    }
    return 1;
  };

  // Only the A-zone counts: distance in inches outside the box, 0 when the dot is on or inside the line.
  SH.outsideBox = function (x, y) {
    const b = S.box;
    return Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
  };
})(typeof window !== 'undefined' ? window : globalThis);
