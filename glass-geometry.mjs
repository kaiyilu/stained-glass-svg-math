#!/usr/bin/env node
/**
 * stained-glass-svg-math — Zero-dependency computational geometry for stained glass
 * pattern vectorization, Cricut/laser stencil kerf offsets, glass fracture physics,
 * 96-DPI tiled print registration, and suncatcher structural hanging-seam layout.
 *
 * MIT License • https://github.com/kaiyilu/stained-glass-svg-math
 */

export const SVG_CSS_DPI = 96;
export const MM_PER_INCH = 25.4;

/**
 * Standard physical blade/channel allowances used in stained glass pattern shears.
 * Total seam `kerfMm` is split equally across the two adjacent glass pieces
 * (`perPieceInsetMm = kerfMm / 2`) along shared interior solder/came joints.
 */
export const FOIL_ALLOWANCE_PRESETS = Object.freeze({
  "cartoon-centerline": {
    mode: "cartoon-centerline",
    label: "Cartoon Centerline (0.00 mm Uncut Layout)",
    kerfMm: 0.0,
    kerfInches: 0.0,
    perPieceInsetMm: 0.0,
    perPieceInsetInches: 0.0,
  },
  "copper-foil-standard": {
    mode: "copper-foil-standard",
    label: 'Copper Foil Pattern Shears (0.80 mm / 1/32")',
    kerfMm: 0.8,
    kerfInches: 0.0315,
    perPieceInsetMm: 0.4,
    perPieceInsetInches: 0.0157,
  },
  "copper-foil-heavy": {
    mode: "copper-foil-heavy",
    label: 'Heavy Foil / Ripple Glass (1.20 mm / 3/64")',
    kerfMm: 1.2,
    kerfInches: 0.0472,
    perPieceInsetMm: 0.6,
    perPieceInsetInches: 0.0236,
  },
  "lead-came-standard": {
    mode: "lead-came-standard",
    label: 'Standard Lead Came Heart (1.60 mm / 1/16")',
    kerfMm: 1.6,
    kerfInches: 0.063,
    perPieceInsetMm: 0.8,
    perPieceInsetInches: 0.0315,
  },
  "lead-came": {
    mode: "lead-came",
    label: 'Heavy Lead Came Heart (1.80 mm / 0.071")',
    kerfMm: 1.8,
    kerfInches: 0.0709,
    perPieceInsetMm: 0.9,
    perPieceInsetInches: 0.0354,
  },
  "mosaic-grout": {
    mode: "mosaic-grout",
    label: '3/32" Stained Glass Mosaic Grout',
    kerfMm: 2.4,
    kerfInches: 0.0945,
    perPieceInsetMm: 1.2,
    perPieceInsetInches: 0.0472,
  },
});

const PAPER_SIZES_IN = Object.freeze({
  letter: { widthIn: 8.5, heightIn: 11.0, label: 'US Letter (8.5" × 11")' },
  a4: { widthIn: 210 / MM_PER_INCH, heightIn: 297 / MM_PER_INCH, label: "ISO A4 (210 × 297 mm)" },
  tabloid: { widthIn: 11.0, heightIn: 17.0, label: 'Tabloid / Ledger (11" × 17")' },
});

function toPoint(pt) {
  if (Array.isArray(pt)) return { x: Number(pt[0]), y: Number(pt[1]) };
  return { x: Number(pt.x), y: Number(pt.y) };
}

function roundTo(val, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Resolves a named stained-glass kerf preset or custom millimeter seam width.
 */
export function foilAllowanceMm(presetOrMm = "copper-foil-standard") {
  if (typeof presetOrMm === "number" && Number.isFinite(presetOrMm) && presetOrMm >= 0) {
    const kerfMm = presetOrMm;
    return {
      mode: "custom",
      label: `Custom ${kerfMm} mm Seam Allowance`,
      kerfMm: roundTo(kerfMm, 4),
      kerfInches: roundTo(kerfMm / MM_PER_INCH, 4),
      perPieceInsetMm: roundTo(kerfMm / 2, 4),
      perPieceInsetInches: roundTo(kerfMm / (2 * MM_PER_INCH), 4),
    };
  }
  const preset = FOIL_ALLOWANCE_PRESETS[presetOrMm];
  if (!preset) {
    throw new RangeError(
      `Unknown kerf preset "${presetOrMm}". Expected one of: ${Object.keys(FOIL_ALLOWANCE_PRESETS).join(", ")}`
    );
  }
  return { ...preset };
}

/**
 * Estimates cumulative dimensional creep ("panel growth") when cutting a multi-piece
 * stained glass panel from zero-gap vector paths without foil/came kerf compensation.
 */
export function estimateUncompensatedPanelGrowth({
  pieceCountAcross,
  preset = "copper-foil-standard",
}) {
  const spec = foilAllowanceMm(preset);
  const interiorSeams = Math.max(0, Math.floor(pieceCountAcross) - 1);
  const growthMm = interiorSeams * spec.kerfMm;
  const growthInches = growthMm / MM_PER_INCH;
  return {
    interiorSeams,
    kerfMm: spec.kerfMm,
    growthMm: roundTo(growthMm, 2),
    growthInches: roundTo(growthInches, 3),
    exceedsQuarterInch: growthInches >= 0.25,
  };
}

/**
 * Signed shoelace area of a 2D polygon.
 * Positive for clockwise loops in SVG screen coordinates (+x right, +y down)
 * and counter-clockwise loops in Cartesian coordinates (+x right, +y up).
 */
export function signedPolygonArea(vertices) {
  const pts = vertices.map(toPoint);
  const n = pts.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function polygonArea(vertices) {
  return Math.abs(signedPolygonArea(vertices));
}

export function polygonPerimeter(vertices) {
  const pts = vertices.map(toPoint);
  const n = pts.length;
  if (n < 2) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    total += dist(pts[i], pts[(i + 1) % n]);
  }
  return total;
}

function stripCollinearOpenChain(points) {
  if (points.length <= 2) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    const next = points[i + 1];
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const cross = dx1 * dy2 - dy1 * dx2;
    const dot = dx1 * dx2 + dy1 * dy2;
    if (Math.abs(cross) > 1e-9 || dot <= 0) {
      out.push(curr);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function stripCollinearClosedRing(ring) {
  if (ring.length <= 3) return ring;
  let pts = ring.slice();
  const filtered = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const cross = dx1 * dy2 - dy1 * dx2;
    const dot = dx1 * dx2 + dy1 * dy2;
    if (Math.abs(cross) > 1e-9 || dot <= 0) {
      filtered.push(curr);
    }
  }
  return filtered;
}

function rdpSimplifyOpen(points, epsilon) {
  if (epsilon <= 0 || points.length <= 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  let maxDist = -1;
  let splitIdx = -1;
  const segLen = dist(first, last);

  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    let d;
    if (segLen < 1e-9) {
      d = dist(p, first);
    } else {
      d =
        Math.abs((last.x - first.x) * (first.y - p.y) - (first.x - p.x) * (last.y - first.y)) /
        segLen;
    }
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon && splitIdx !== -1) {
    const left = rdpSimplifyOpen(points.slice(0, splitIdx + 1), epsilon);
    const right = rdpSimplifyOpen(points.slice(splitIdx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function pointsToSvgPath(points, closed = false) {
  if (points.length === 0) return "";
  const head = `M ${roundTo(points[0].x, 3)} ${roundTo(points[0].y, 3)}`;
  const segs = [];
  const limit = closed ? points.length : points.length;
  for (let i = 1; i < limit; i++) {
    segs.push(`L ${roundTo(points[i].x, 3)} ${roundTo(points[i].y, 3)}`);
  }
  return closed ? `${head} ${segs.join(" ")} Z` : `${head} ${segs.join(" ")}`;
}

/**
 * 1. Shared Half-Edge Graph Extraction from a 2D Region Label Grid
 *
 * Deduplicates shared interior region boundaries so neighboring stained glass pieces
 * share a single topological cut path in Cricut / laser vinyl stencils, preventing
 * double-cut stencil tearing while preserving exact closed loops per glass region.
 */
export function extractSharedHalfEdgeGraph(
  grid,
  { cellSize = 1, simplifyEpsilon = 0 } = {}
) {
  if (!Array.isArray(grid) || grid.length === 0 || !Array.isArray(grid[0]) || grid[0].length === 0) {
    throw new TypeError("grid must be a non-empty 2D array of region labels.");
  }

  const rows = grid.length;
  const cols = grid[0].length;
  const regionSet = new Set();
  const regionDirectedEdges = new Map(); // regionId -> Array<{sx, sy, ex, ey}>
  const unitEdges = new Map(); // canonical key -> edge record
  let directedHalfEdgeCount = 0;

  const addBoundaryHalfEdge = (sx, sy, ex, ey, region, neighbor) => {
    directedHalfEdgeCount++;
    if (!regionDirectedEdges.has(region)) regionDirectedEdges.set(region, []);
    regionDirectedEdges.get(region).push({ sx, sy, ex, ey, used: false });

    const forward = sx < ex || (sx === ex && sy < ey);
    const ax = forward ? sx : ex;
    const ay = forward ? sy : ey;
    const bx = forward ? ex : sx;
    const by = forward ? ey : sy;
    const edgeKey = `${ax},${ay}|${bx},${by}`;

    let rec = unitEdges.get(edgeKey);
    if (!rec) {
      rec = {
        key: edgeKey,
        aKey: `${ax},${ay}`,
        bKey: `${bx},${by}`,
        ax,
        ay,
        bx,
        by,
        regions: neighbor === null ? [region] : [region, neighbor],
        isInteriorSeam: neighbor !== null,
        visited: false,
      };
      unitEdges.set(edgeKey, rec);
    }
  };

  for (let r = 0; r < rows; r++) {
    if (!Array.isArray(grid[r]) || grid[r].length !== cols) {
      throw new TypeError("Every row in grid must have identical column length.");
    }
    for (let c = 0; c < cols; c++) {
      const label = grid[r][c];
      regionSet.add(label);

      const top = r > 0 ? grid[r - 1][c] : null;
      if (top !== label) addBoundaryHalfEdge(c, r, c + 1, r, label, top);

      const right = c + 1 < cols ? grid[r][c + 1] : null;
      if (right !== label) addBoundaryHalfEdge(c + 1, r, c + 1, r + 1, label, right);

      const bottom = r + 1 < rows ? grid[r + 1][c] : null;
      if (bottom !== label) addBoundaryHalfEdge(c + 1, r + 1, c, r + 1, label, bottom);

      const left = c > 0 ? grid[r][c - 1] : null;
      if (left !== label) addBoundaryHalfEdge(c, r + 1, c, r, label, left);
    }
  }

  // Build vertex adjacency in the deduplicated undirected boundary graph
  const vertexAdj = new Map();
  const vertexCoords = new Map();
  const registerEndpoint = (vKey, x, y, edge) => {
    if (!vertexAdj.has(vKey)) {
      vertexAdj.set(vKey, []);
      vertexCoords.set(vKey, { x, y });
    }
    vertexAdj.get(vKey).push(edge);
  };

  for (const edge of unitEdges.values()) {
    registerEndpoint(edge.aKey, edge.ax, edge.ay, edge);
    registerEndpoint(edge.bKey, edge.bx, edge.by, edge);
  }

  const junctions = [];
  for (const [vKey, inc] of vertexAdj.entries()) {
    if (inc.length >= 3) {
      const pt = vertexCoords.get(vKey);
      junctions.push({
        x: roundTo(pt.x * cellSize, 4),
        y: roundTo(pt.y * cellSize, 4),
        degree: inc.length,
      });
    }
  }

  // Trace maximal single-stroke chains between junctions (locking junctions against drift)
  const chains = [];
  let chainSeq = 1;

  const finalizeChain = (rawGridPts, sampleEdge, isClosed) => {
    const scaled = rawGridPts.map((p) => ({
      x: roundTo(p.x * cellSize, 4),
      y: roundTo(p.y * cellSize, 4),
    }));

    let pts;
    if (isClosed) {
      const openRing = stripCollinearClosedRing(scaled.slice(0, -1));
      pts = openRing.concat([openRing[0]]);
    } else {
      const noCollinear = stripCollinearOpenChain(scaled);
      pts = simplifyEpsilon > 0 ? rdpSimplifyOpen(noCollinear, simplifyEpsilon) : noCollinear;
    }

    let length = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      length += dist(pts[i], pts[i + 1]);
    }

    const svgPoints = isClosed ? pts.slice(0, -1) : pts;
    chains.push({
      id: `seam-${chainSeq++}`,
      points: pts,
      regions: sampleEdge.regions.slice(),
      isInteriorSeam: sampleEdge.isInteriorSeam,
      isClosed,
      length: roundTo(length, 4),
      svgPath: pointsToSvgPath(svgPoints, isClosed),
    });
  };

  // Pass 1: Chains anchored at topological junctions (degree !== 2)
  for (const [startKey, inc] of vertexAdj.entries()) {
    if (inc.length === 2) continue;
    for (const firstEdge of inc) {
      if (firstEdge.visited) continue;
      firstEdge.visited = true;
      const pts = [vertexCoords.get(startKey)];
      let currKey = firstEdge.aKey === startKey ? firstEdge.bKey : firstEdge.aKey;
      pts.push(vertexCoords.get(currKey));

      while (vertexAdj.get(currKey).length === 2 && currKey !== startKey) {
        const nextCandidates = vertexAdj.get(currKey);
        const nextEdge = nextCandidates[0].visited ? nextCandidates[1] : nextCandidates[0];
        if (!nextEdge || nextEdge.visited) break;
        nextEdge.visited = true;
        currKey = nextEdge.aKey === currKey ? nextEdge.bKey : nextEdge.aKey;
        pts.push(vertexCoords.get(currKey));
      }
      finalizeChain(pts, firstEdge, currKey === startKey);
    }
  }

  // Pass 2: Isolated degree-2 closed boundary loops (e.g., single-piece frame or floating island)
  for (const seedEdge of unitEdges.values()) {
    if (seedEdge.visited) continue;
    seedEdge.visited = true;
    const startKey = seedEdge.aKey;
    const pts = [vertexCoords.get(startKey)];
    let currKey = seedEdge.bKey;
    pts.push(vertexCoords.get(currKey));

    while (currKey !== startKey) {
      const nextCandidates = vertexAdj.get(currKey);
      const nextEdge = nextCandidates.find((e) => !e.visited);
      if (!nextEdge) break;
      nextEdge.visited = true;
      currKey = nextEdge.aKey === currKey ? nextEdge.bKey : nextEdge.aKey;
      pts.push(vertexCoords.get(currKey));
    }
    finalizeChain(pts, seedEdge, true);
  }

  // Reconstruct closed clockwise polygons per region for kerf inset & fracture checks
  const regionLoops = [];
  for (const [regionId, dirEdges] of regionDirectedEdges.entries()) {
    const outgoingByStart = new Map();
    for (const e of dirEdges) {
      const k = `${e.sx},${e.sy}`;
      if (!outgoingByStart.has(k)) outgoingByStart.set(k, []);
      outgoingByStart.get(k).push(e);
    }

    for (const startEdge of dirEdges) {
      if (startEdge.used) continue;
      startEdge.used = true;
      const rawRing = [{ x: startEdge.sx, y: startEdge.sy }];
      let prevDx = startEdge.ex - startEdge.sx;
      let prevDy = startEdge.ey - startEdge.sy;
      let cx = startEdge.ex;
      let cy = startEdge.ey;

      while (cx !== startEdge.sx || cy !== startEdge.sy) {
        rawRing.push({ x: cx, y: cy });
        const candidates = (outgoingByStart.get(`${cx},${cy}`) || []).filter((e) => !e.used);
        if (candidates.length === 0) break;

        let chosen = candidates[0];
        if (candidates.length > 1) {
          // At diagonal checkerboard saddles, turn clockwise (-prevDy, prevDx) to keep simple loops
          const rightDx = -prevDy;
          const rightDy = prevDx;
          const rightMatch = candidates.find(
            (e) => e.ex - e.sx === rightDx && e.ey - e.sy === rightDy
          );
          if (rightMatch) chosen = rightMatch;
        }
        chosen.used = true;
        prevDx = chosen.ex - chosen.sx;
        prevDy = chosen.ey - chosen.sy;
        cx = chosen.ex;
        cy = chosen.ey;
      }

      const simplified = stripCollinearClosedRing(rawRing).map((p) => ({
        x: roundTo(p.x * cellSize, 4),
        y: roundTo(p.y * cellSize, 4),
      }));
      const area = roundTo(polygonArea(simplified), 4);
      const perimeter = roundTo(polygonPerimeter(simplified), 4);
      regionLoops.push({
        regionId,
        vertices: simplified,
        area,
        perimeter,
      });
    }
  }

  const uniqueUnitEdgeCount = unitEdges.size;
  const duplicateEdgesEliminated = directedHalfEdgeCount - uniqueUnitEdgeCount;
  const interiorSeamLength = roundTo(
    chains.filter((c) => c.isInteriorSeam).reduce((acc, c) => acc + c.length, 0),
    4
  );
  const outerPerimeterLength = roundTo(
    chains.filter((c) => !c.isInteriorSeam).reduce((acc, c) => acc + c.length, 0),
    4
  );

  return {
    rows,
    cols,
    regionCount: regionSet.size,
    directedHalfEdgeCount,
    uniqueUnitEdgeCount,
    duplicateEdgesEliminated,
    duplicateReductionPct:
      directedHalfEdgeCount > 0
        ? roundTo((duplicateEdgesEliminated / directedHalfEdgeCount) * 100, 2)
        : 0,
    junctionCount: junctions.length,
    junctions,
    interiorSeamLength,
    outerPerimeterLength,
    chains,
    regionLoops,
    combinedCutSvgPath: chains.map((c) => c.svgPath).join(" "),
  };
}

function pointToSegmentDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-18) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function analyzeNonAdjacentSegmentConflict(a1, a2, b1, b2, eps) {
  if (
    Math.max(a1.x, a2.x) + eps < Math.min(b1.x, b2.x) ||
    Math.max(b1.x, b2.x) + eps < Math.min(a1.x, a2.x) ||
    Math.max(a1.y, a2.y) + eps < Math.min(b1.y, b2.y) ||
    Math.max(b1.y, b2.y) + eps < Math.min(a1.y, a2.y)
  ) {
    return null;
  }

  const adx = a2.x - a1.x;
  const ady = a2.y - a1.y;
  const bdx = b2.x - b1.x;
  const bdy = b2.y - b1.y;
  const lenA = Math.hypot(adx, ady);
  const lenB = Math.hypot(bdx, bdy);

  if (lenA <= eps || lenB <= eps) {
    const close =
      pointToSegmentDist(a1, b1, b2) <= eps ||
      pointToSegmentDist(a2, b1, b2) <= eps ||
      pointToSegmentDist(b1, a1, a2) <= eps ||
      pointToSegmentDist(b2, a1, a2) <= eps;
    return close ? { type: "touch", overlapLength: 0 } : null;
  }

  // Signed perpendicular distances from endpoints to opposite segment supporting lines
  const dB1 = (adx * (b1.y - a1.y) - ady * (b1.x - a1.x)) / lenA;
  const dB2 = (adx * (b2.y - a1.y) - ady * (b2.x - a1.x)) / lenA;
  const dA1 = (bdx * (a1.y - b1.y) - bdy * (a1.x - b1.x)) / lenB;
  const dA2 = (bdx * (a2.y - b1.y) - bdy * (a2.x - b1.x)) / lenB;

  // Test collinearity relative to the longer segment to avoid short-edge angle amplification
  const aIsLonger = lenA >= lenB;
  const collinear = aIsLonger
    ? Math.abs(dB1) <= eps && Math.abs(dB2) <= eps
    : Math.abs(dA1) <= eps && Math.abs(dA2) <= eps;

  if (collinear) {
    const ox = aIsLonger ? a1.x : b1.x;
    const oy = aIsLonger ? a1.y : b1.y;
    const ux = aIsLonger ? adx / lenA : bdx / lenB;
    const uy = aIsLonger ? ady / lenA : bdy / lenB;
    const longLen = aIsLonger ? lenA : lenB;
    const s1 = aIsLonger
      ? (b1.x - ox) * ux + (b1.y - oy) * uy
      : (a1.x - ox) * ux + (a1.y - oy) * uy;
    const s2 = aIsLonger
      ? (b2.x - ox) * ux + (b2.y - oy) * uy
      : (a2.x - ox) * ux + (a2.y - oy) * uy;
    const lo = Math.max(0, Math.min(s1, s2));
    const hi = Math.min(longLen, Math.max(s1, s2));
    if (hi - lo > eps) {
      return { type: "collinear-overlap", overlapLength: hi - lo };
    }
    if (hi >= lo - eps) {
      return { type: "touch", overlapLength: 0 };
    }
    return null;
  }

  // Strict proper interior crossing
  if (dB1 * dB2 < 0 && dA1 * dA2 < 0) {
    return { type: "crossing", overlapLength: 0 };
  }

  // Endpoint-on-segment contact or coincident non-adjacent vertices
  if (
    pointToSegmentDist(b1, a1, a2) <= eps ||
    pointToSegmentDist(b2, a1, a2) <= eps ||
    pointToSegmentDist(a1, b1, b2) <= eps ||
    pointToSegmentDist(a2, b1, b2) <= eps
  ) {
    return { type: "touch", overlapLength: 0 };
  }

  return null;
}

function inspectPolygonSelfIntersections(pts, eps) {
  const n = pts.length;
  let collinearOverlapCount = 0;
  let crossingCount = 0;
  let touchCount = 0;
  let adjacentFoldBackCount = 0;
  const conflicts = [];

  for (let i = 0; i < n; i++) {
    const a1 = pts[i];
    const a2 = pts[(i + 1) % n];

    // Check adjacent edge for 180-degree fold-back overlap
    const nextPt = pts[(i + 2) % n];
    const adx = a2.x - a1.x;
    const ady = a2.y - a1.y;
    const bdx = nextPt.x - a2.x;
    const bdy = nextPt.y - a2.y;
    const lenA = Math.hypot(adx, ady);
    const lenB = Math.hypot(bdx, bdy);
    if (lenA > eps && lenB > eps) {
      const dot = adx * bdx + ady * bdy;
      if (dot < 0) {
        const foldDist =
          lenA <= lenB
            ? pointToSegmentDist(a1, a2, nextPt)
            : pointToSegmentDist(nextPt, a1, a2);
        if (foldDist <= eps) {
          adjacentFoldBackCount++;
          conflicts.push({
            edgeA: i,
            edgeB: (i + 1) % n,
            type: "adjacent-fold-back",
            overlapLength: roundTo(Math.min(lenA, lenB), 4),
          });
        }
      }
    }

    // Check every non-adjacent edge pair (i < j)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = pts[j];
      const b2 = pts[(j + 1) % n];
      const hit = analyzeNonAdjacentSegmentConflict(a1, a2, b1, b2, eps);
      if (hit) {
        if (hit.type === "collinear-overlap") collinearOverlapCount++;
        else if (hit.type === "crossing") crossingCount++;
        else touchCount++;
        conflicts.push({
          edgeA: i,
          edgeB: j,
          type: hit.type,
          overlapLength: roundTo(hit.overlapLength, 4),
        });
      }
    }
  }

  return {
    selfIntersects: conflicts.length > 0,
    totalConflictCount: conflicts.length,
    collinearOverlapCount,
    crossingCount,
    touchCount,
    adjacentFoldBackCount,
    conflicts,
  };
}

function isPointInOrOnPolygon(p, poly, eps) {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    if (pointToSegmentDist(p, poly[i], poly[(i + 1) % n]) <= eps) {
      return true;
    }
  }
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersects =
      (yi > p.y) !== (yj > p.y) &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function segmentsStrictlyCross(a1, a2, b1, b2, eps) {
  if (
    Math.max(a1.x, a2.x) < Math.min(b1.x, b2.x) - eps ||
    Math.max(b1.x, b2.x) < Math.min(a1.x, a2.x) - eps ||
    Math.max(a1.y, a2.y) < Math.min(b1.y, b2.y) - eps ||
    Math.max(b1.y, b2.y) < Math.min(a1.y, a2.y) - eps
  ) {
    return false;
  }
  const adx = a2.x - a1.x;
  const ady = a2.y - a1.y;
  const bdx = b2.x - b1.x;
  const bdy = b2.y - b1.y;
  const lenA = Math.hypot(adx, ady);
  const lenB = Math.hypot(bdx, bdy);
  if (lenA <= eps || lenB <= eps) return false;

  const dB1 = (adx * (b1.y - a1.y) - ady * (b1.x - a1.x)) / lenA;
  const dB2 = (adx * (b2.y - a1.y) - ady * (b2.x - a1.x)) / lenA;
  const dA1 = (bdx * (a1.y - b1.y) - bdy * (a1.x - b1.x)) / lenB;
  const dA2 = (bdx * (a2.y - b1.y) - bdy * (a2.x - b1.x)) / lenB;
  return (
    Math.abs(dB1) > eps &&
    Math.abs(dB2) > eps &&
    Math.abs(dA1) > eps &&
    Math.abs(dA2) > eps &&
    dB1 * dB2 < 0 &&
    dA1 * dA2 < 0
  );
}

function insetEscapesOriginalPolygon(insetPts, origPts, eps) {
  const n = insetPts.length;
  const m = origPts.length;
  for (let i = 0; i < n; i++) {
    const a = insetPts[i];
    const b = insetPts[(i + 1) % n];
    if (!isPointInOrOnPolygon(a, origPts, eps)) return true;
    const mid = { x: 0.5 * (a.x + b.x), y: 0.5 * (a.y + b.y) };
    if (!isPointInOrOnPolygon(mid, origPts, eps)) return true;
    for (let j = 0; j < m; j++) {
      if (segmentsStrictlyCross(a, b, origPts[j], origPts[(j + 1) % m], eps)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * 2. Copper Foil & Lead Came Miter-Limited Vertex Bisector Polygon Inset
 *
 * Offsets each polygon edge inward along its true interior normal (automatically
 * normalized for CW or CCW winding via signed shoelace area). Supports uniform
 * kerf presets (`kerfMm / 2` per piece) or per-edge custom insets (e.g. `0` on
 * outer frame borders, `0.40 mm` on shared copper-foil interior seams).
 *
 * Detects full polygon collapse as well as narrow-neck pinch-offs, non-adjacent
 * edge overlaps, and self-intersections. When a single valid cut contour cannot
 * be produced, flags `collapsed: true` (and `requiresSplit: true` for pinch-off /
 * self-intersection cases) and clears single-path cut outputs (`vertices: []`,
 * `svgPolygonPoints: ""`, `svgPath: ""`).
 */
export function computeKerfInsetPolygon(
  vertices,
  {
    kerfMm = 0.8,
    insetDistance = null,
    unitsPerMm = 1,
    edgeInsets = null,
    miterLimit = 3.0,
  } = {}
) {
  const rawPts = vertices.map(toPoint);
  if (rawPts.length >= 2 && dist(rawPts[0], rawPts[rawPts.length - 1]) < 1e-9) {
    rawPts.pop();
  }
  const n = rawPts.length;
  if (n < 3) {
    throw new RangeError("computeKerfInsetPolygon requires at least 3 distinct vertices.");
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of rawPts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const geomScale = Math.max(1, Math.hypot(maxX - minX, maxY - minY));
  const eps = 1e-7 * geomScale;

  const signedAreaOrig = signedPolygonArea(rawPts);
  const orientation = signedAreaOrig >= 0 ? 1 : -1;
  const originalArea = Math.abs(signedAreaOrig);
  const defaultInset =
    insetDistance !== null ? Number(insetDistance) : (kerfMm * 0.5) * unitsPerMm;

  const edges = [];
  for (let i = 0; i < n; i++) {
    const a = rawPts[i];
    const b = rawPts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) {
      throw new RangeError(`Degenerate zero-length polygon edge at index ${i}.`);
    }
    const tx = dx / len;
    const ty = dy / len;
    // Winding-invariant inward unit normal: points strictly into the polygon interior
    const nx = orientation * -ty;
    const ny = orientation * tx;
    const d = Array.isArray(edgeInsets) ? Number(edgeInsets[i] ?? defaultInset) : defaultInset;
    edges.push({ tx, ty, nx, ny, d, len });
  }

  const rawInsetVertices = [];
  const insetVertices = [];
  let miterClampedCount = 0;

  for (let i = 0; i < n; i++) {
    const prev = edges[(i - 1 + n) % n];
    const curr = edges[i];
    const p = rawPts[i];

    const q0x = p.x + prev.d * prev.nx;
    const q0y = p.y + prev.d * prev.ny;
    const q1x = p.x + curr.d * curr.nx;
    const q1y = p.y + curr.d * curr.ny;

    const denom = prev.tx * curr.ty - prev.ty * curr.tx;
    let ix;
    let iy;

    if (Math.abs(denom) < 1e-8) {
      const avgD = 0.5 * (prev.d + curr.d);
      ix = p.x + avgD * curr.nx;
      iy = p.y + avgD * curr.ny;
    } else {
      const rx = q1x - q0x;
      const ry = q1y - q0y;
      const u = (rx * curr.ty - ry * curr.tx) / denom;
      ix = q0x + u * prev.tx;
      iy = q0y + u * prev.ty;
    }

    let shiftX = ix - p.x;
    let shiftY = iy - p.y;
    const shiftLen = Math.hypot(shiftX, shiftY);
    const maxShift = miterLimit * Math.max(prev.d, curr.d, 0);

    if (maxShift > 0 && shiftLen > maxShift + 1e-9) {
      const scale = maxShift / shiftLen;
      shiftX *= scale;
      shiftY *= scale;
      miterClampedCount++;
    }

    const rawX = p.x + shiftX;
    const rawY = p.y + shiftY;
    rawInsetVertices.push({ x: rawX, y: rawY });
    insetVertices.push({
      x: roundTo(rawX, 4),
      y: roundTo(rawY, 4),
    });
  }

  const signedAreaRaw = signedPolygonArea(rawInsetVertices);
  const signedAreaAfter = signedPolygonArea(insetVertices);
  let edgeInverted = false;
  for (let i = 0; i < n; i++) {
    const nextIdx = (i + 1) % n;
    const rawDx = rawInsetVertices[nextIdx].x - rawInsetVertices[i].x;
    const rawDy = rawInsetVertices[nextIdx].y - rawInsetVertices[i].y;
    const dx = insetVertices[nextIdx].x - insetVertices[i].x;
    const dy = insetVertices[nextIdx].y - insetVertices[i].y;
    if (
      rawDx * edges[i].tx + rawDy * edges[i].ty <= 1e-6 ||
      dx * edges[i].tx + dy * edges[i].ty <= 1e-6
    ) {
      edgeInverted = true;
      break;
    }
  }

  const serializedVertices = insetVertices.map((v) => ({
    x: roundTo(v.x, 3),
    y: roundTo(v.y, 3),
  }));
  const signedAreaSerialized = signedPolygonArea(serializedVertices);
  const serializedSelfCheck = inspectPolygonSelfIntersections(serializedVertices, eps);

  const areaCollapsed =
    Math.abs(signedAreaRaw) < 1e-6 ||
    Math.sign(signedAreaRaw) !== orientation ||
    Math.abs(signedAreaAfter) < 1e-6 ||
    Math.sign(signedAreaAfter) !== orientation ||
    Math.abs(signedAreaSerialized) < 1e-6 ||
    Math.sign(signedAreaSerialized) !== orientation;

  const rawSelfCheck = inspectPolygonSelfIntersections(rawInsetVertices, eps);
  const roundedSelfCheck = inspectPolygonSelfIntersections(insetVertices, eps);
  const selfCheck = rawSelfCheck.selfIntersects
    ? rawSelfCheck
    : roundedSelfCheck.selfIntersects
      ? roundedSelfCheck
      : serializedSelfCheck;

  const allNonNegativeInsets = edges.every((e) => e.d >= -1e-9);
  const escapedOriginal =
    allNonNegativeInsets && insetEscapesOriginalPolygon(rawInsetVertices, rawPts, eps);

  const requiresSplit =
    selfCheck.selfIntersects || (!edgeInverted && !areaCollapsed && escapedOriginal);
  const collapsed = edgeInverted || areaCollapsed || requiresSplit;
  const collapseReason = !collapsed
    ? null
    : requiresSplit
      ? "split-required-self-intersection"
      : "polygon-collapsed";

  const validVertices = collapsed ? [] : insetVertices;
  const insetArea = collapsed ? 0 : roundTo(Math.abs(signedAreaAfter), 4);

  return {
    insetDistanceUsed: roundTo(defaultInset, 4),
    vertices: validVertices,
    originalArea: roundTo(originalArea, 4),
    insetArea,
    areaRemoved: roundTo(Math.max(0, originalArea - insetArea), 4),
    miterClampedCount,
    collapsed,
    requiresSplit,
    selfIntersects: selfCheck.selfIntersects,
    nonAdjacentOverlapCount: selfCheck.collinearOverlapCount,
    selfIntersectionCount: selfCheck.totalConflictCount,
    collapseReason,
    svgPolygonPoints: collapsed ? "" : validVertices.map((v) => `${v.x},${v.y}`).join(" "),
    svgPath: collapsed ? "" : pointsToSvgPath(validVertices, true),
  };
}

function raySegmentHitDistance(origin, dirX, dirY, a, b) {
  // Solve origin + t * dir = a + u * (b - a), t > 1e-6, u in [0, 1]
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const denom = dirX * sy - dirY * sx;
  if (Math.abs(denom) < 1e-9) return Infinity;
  const qx = a.x - origin.x;
  const qy = a.y - origin.y;
  const t = (qx * sy - qy * sx) / denom;
  const u = (qx * dirY - qy * dirX) / denom;
  if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) {
    return t;
  }
  return Infinity;
}

/**
 * 3. Glass Score-and-Snap Concavity & Narrow-Waist Fracture Detector
 *
 * Flags polygon interior reflex angles (`> 195°` default) and narrow waist aspect
 * ratios where carbide hand scoring + running pliers propagate tension fractures
 * straight across the glass piece unless ground or cut with a diamond ring saw.
 */
export function detectConcaveAngles(
  vertices,
  {
    reflexThresholdDeg = 195,
    severeReflexDeg = 225,
    maxSafeAspectRatio = 6.0,
    maxReflexWaistRatio = 4.0,
  } = {}
) {
  const pts = vertices.map(toPoint);
  if (pts.length >= 2 && dist(pts[0], pts[pts.length - 1]) < 1e-9) {
    pts.pop();
  }
  const n = pts.length;
  if (n < 3) {
    throw new RangeError("detectConcaveAngles requires at least 3 distinct vertices.");
  }

  const signedArea = signedPolygonArea(pts);
  const orientation = signedArea >= 0 ? 1 : -1;

  // Compute maximum pairwise span & minimum caliper projection width across edge axes
  let maxSpan = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = dist(pts[i], pts[j]);
      if (d > maxSpan) maxSpan = d;
    }
  }

  let minCaliperWidth = Infinity;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const len = dist(a, b);
    if (len < 1e-9) continue;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    let minProj = Infinity;
    let maxProj = -Infinity;
    for (let k = 0; k < n; k++) {
      const proj = pts[k].x * nx + pts[k].y * ny;
      if (proj < minProj) minProj = proj;
      if (proj > maxProj) maxProj = proj;
    }
    const spanN = maxProj - minProj;
    if (spanN > 1e-6 && spanN < minCaliperWidth) {
      minCaliperWidth = spanN;
    }
  }
  if (!Number.isFinite(minCaliperWidth)) minCaliperWidth = maxSpan;

  const caliperAspectRatio = minCaliperWidth > 0 ? maxSpan / minCaliperWidth : 1;

  let maxInteriorAngleDeg = 0;
  let minReflexThroatWidth = Infinity;
  const vertexAngles = [];
  const reflexVertices = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    // Vectors from curr toward prev (a) and curr toward next (b)
    const ax = prev.x - curr.x;
    const ay = prev.y - curr.y;
    const bx = next.x - curr.x;
    const by = next.y - curr.y;

    const turn = orientation * (bx * ay - by * ax);
    const dot = ax * bx + ay * by;
    let rad = Math.atan2(turn, dot);
    if (rad <= 0) rad += 2 * Math.PI;
    const angleDeg = (rad * 180) / Math.PI;

    if (angleDeg > maxInteriorAngleDeg) maxInteriorAngleDeg = angleDeg;
    vertexAngles.push({ index: i, x: curr.x, y: curr.y, interiorAngleDeg: roundTo(angleDeg, 2) });

    if (angleDeg > reflexThresholdDeg) {
      // Measure true interior glass throat behind this concave notch via inward normal fan
      const lenPrev = Math.hypot(curr.x - prev.x, curr.y - prev.y) || 1;
      const lenNext = Math.hypot(next.x - curr.x, next.y - curr.y) || 1;
      const n0x = orientation * -((curr.y - prev.y) / lenPrev);
      const n0y = orientation * ((curr.x - prev.x) / lenPrev);
      const n1x = orientation * -((next.y - curr.y) / lenNext);
      const n1y = orientation * ((next.x - curr.x) / lenNext);
      const bxIn = n0x + n1x;
      const byIn = n0y + n1y;
      const bLen = Math.hypot(bxIn, byIn);
      const bisX = bLen > 1e-6 ? bxIn / bLen : n0x;
      const bisY = bLen > 1e-6 ? byIn / bLen : n0y;

      const probeDirs = [
        [n0x, n0y],
        [bisX, bisY],
        [n1x, n1y],
      ];

      let throat = Infinity;
      for (const [dx, dy] of probeDirs) {
        for (let j = 0; j < n; j++) {
          if (j === (i - 1 + n) % n || j === i) continue;
          const hit = raySegmentHitDistance(curr, dx, dy, pts[j], pts[(j + 1) % n]);
          if (hit < throat) throat = hit;
        }
      }
      if (!Number.isFinite(throat)) throat = minCaliperWidth;
      if (throat < minReflexThroatWidth) minReflexThroatWidth = throat;

      const waistRatio = throat > 0 ? maxSpan / throat : Infinity;
      const toolMethod =
        angleDeg > severeReflexDeg || waistRatio > maxReflexWaistRatio
          ? "ring-saw-or-split-seam"
          : "diamond-grinder-relief";

      reflexVertices.push({
        index: i,
        x: curr.x,
        y: curr.y,
        interiorAngleDeg: roundTo(angleDeg, 2),
        throatWidth: roundTo(throat, 3),
        waistSpanRatio: roundTo(waistRatio, 2),
        recommendedTool: toolMethod,
      });
    }
  }

  const effectiveMinWaist = Math.min(minCaliperWidth, minReflexThroatWidth);
  const spanToWaistRatio = effectiveMinWaist > 0 ? maxSpan / effectiveMinWaist : 1;
  const narrowWaistRisk =
    caliperAspectRatio > maxSafeAspectRatio ||
    reflexVertices.some((rv) => rv.waistSpanRatio > maxReflexWaistRatio);

  let recommendedAction = "standard-carbide-score-and-running-pliers";
  if (reflexVertices.some((rv) => rv.recommendedTool === "ring-saw-or-split-seam")) {
    recommendedAction = "split-seam-at-concave-vertex-or-cut-with-ring-saw";
  } else if (reflexVertices.length > 0) {
    recommendedAction = "score-progressive-relief-arcs-and-finish-on-diamond-grinder";
  } else if (narrowWaistRisk) {
    recommendedAction = "break-long-strip-with-two-pairs-of-grozing-pliers-or-widen-piece";
  }

  return {
    isSafeHandScore: reflexVertices.length === 0 && !narrowWaistRisk,
    maxInteriorAngleDeg: roundTo(maxInteriorAngleDeg, 2),
    reflexCount: reflexVertices.length,
    reflexVertices,
    maxSpan: roundTo(maxSpan, 3),
    minWaistWidth: roundTo(effectiveMinWaist, 3),
    spanToWaistRatio: roundTo(spanToWaistRatio, 2),
    caliperAspectRatio: roundTo(caliperAspectRatio, 2),
    narrowWaistRisk,
    recommendedAction,
    vertexAngles,
  };
}

/**
 * 4A. 96-DPI True-Scale SVG Physical Unit Conversions
 */
export function inchesToSvgUnits(inches, dpi = SVG_CSS_DPI) {
  return roundTo(Number(inches) * dpi, 4);
}

export function svgUnitsToInches(svgUnits, dpi = SVG_CSS_DPI) {
  return roundTo(Number(svgUnits) / dpi, 4);
}

export function mmToSvgUnits(mm, dpi = SVG_CSS_DPI) {
  return roundTo((Number(mm) / MM_PER_INCH) * dpi, 4);
}

export function buildTrueScaleSvgAttributes({ widthInches, heightInches, dpi = SVG_CSS_DPI }) {
  const vbWidth = inchesToSvgUnits(widthInches, dpi);
  const vbHeight = inchesToSvgUnits(heightInches, dpi);
  return {
    widthAttr: `${roundTo(widthInches, 4)}in`,
    heightAttr: `${roundTo(heightInches, 4)}in`,
    viewBox: `0 0 ${vbWidth} ${vbHeight}`,
    svgOpenTag: `<svg xmlns="http://www.w3.org/2000/svg" width="${roundTo(widthInches, 4)}in" height="${roundTo(heightInches, 4)}in" viewBox="0 0 ${vbWidth} ${vbHeight}">`,
  };
}

/**
 * 4B. Multi-Page Letter (8.5×11") & ISO A4 Tiled Print Registration Calculator
 *
 * Slices oversized stained glass window cartoons into exact 1:1 printable home-printer
 * tiles with configurable unprintable margin (`0.5"`) and registration glue overlap (`0.375"`).
 */
export function computeTiledPrintPages({
  patternWidthIn,
  patternHeightIn,
  paper = "letter",
  marginIn = 0.5,
  overlapIn = 0.375,
  landscape = false,
  dpi = SVG_CSS_DPI,
}) {
  const spec = PAPER_SIZES_IN[paper];
  if (!spec) {
    throw new RangeError(`Unsupported paper preset "${paper}". Expected letter, a4, or tabloid.`);
  }

  const sheetW = landscape ? spec.heightIn : spec.widthIn;
  const sheetH = landscape ? spec.widthIn : spec.heightIn;
  const printableW = sheetW - 2 * marginIn;
  const printableH = sheetH - 2 * marginIn;

  if (printableW <= overlapIn || printableH <= overlapIn) {
    throw new RangeError("Margins and registration overlap exceed printable sheet dimensions.");
  }

  const stepW = printableW - overlapIn;
  const stepH = printableH - overlapIn;

  const cols =
    patternWidthIn <= printableW
      ? 1
      : 1 + Math.ceil((patternWidthIn - printableW - 1e-9) / stepW);
  const rows =
    patternHeightIn <= printableH
      ? 1
      : 1 + Math.ceil((patternHeightIn - printableH - 1e-9) / stepH);

  const tiles = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const xIn = c * stepW;
      const yIn = r * stepH;
      const wIn = Math.min(printableW, patternWidthIn - xIn);
      const hIn = Math.min(printableH, patternHeightIn - yIn);
      tiles.push({
        row: r + 1,
        col: c + 1,
        tileId: `R${r + 1}C${c + 1}`,
        xIn: roundTo(xIn, 4),
        yIn: roundTo(yIn, 4),
        widthIn: roundTo(wIn, 4),
        heightIn: roundTo(hIn, 4),
        viewBox: `${inchesToSvgUnits(xIn, dpi)} ${inchesToSvgUnits(yIn, dpi)} ${inchesToSvgUnits(
          printableW,
          dpi
        )} ${inchesToSvgUnits(printableH, dpi)}`,
      });
    }
  }

  return {
    paper,
    paperLabel: spec.label,
    cols,
    rows,
    totalPages: cols * rows,
    printableWidthIn: roundTo(printableW, 3),
    printableHeightIn: roundTo(printableH, 3),
    stepWidthIn: roundTo(stepW, 3),
    stepHeightIn: roundTo(stepH, 3),
    overlapIn,
    tiles,
  };
}

/**
 * 4C. Suncatcher Structural Hanging-Ring Solder Seam Solver
 *
 * Jump rings soldered solely to outer perimeter copper foil peel under heat and gravity.
 * Scans deduplicated interior solder seams to locate upper-perimeter seam junctions that
 * anchor wire jump rings into structural multi-piece solder joints balanced around `x_cm`.
 */
export function findSuncatcherHangingSeams({
  chains,
  panelBounds,
  centerOfMass = null,
  perimeterTolerance = 1.5,
  maxTopCrownRatio = 0.4,
}) {
  const { minX, minY, maxX, maxY } = panelBounds;
  const width = maxX - minX;
  const height = maxY - minY;
  const cmX = centerOfMass?.x ?? minX + width * 0.5;
  const cmY = centerOfMass?.y ?? minY + height * 0.5;
  const maxAnchorY = minY + height * maxTopCrownRatio;

  const isOnOuterPerimeter = (pt) => {
    const nearBoxEdge =
      Math.abs(pt.x - minX) <= perimeterTolerance ||
      Math.abs(pt.x - maxX) <= perimeterTolerance ||
      Math.abs(pt.y - minY) <= perimeterTolerance ||
      Math.abs(pt.y - maxY) <= perimeterTolerance;
    if (nearBoxEdge) return true;

    // Also support circular/oval suncatchers by checking proximity to outer non-interior chains
    for (const c of chains) {
      if (c.isInteriorSeam) continue;
      for (const op of c.points) {
        if (dist(pt, op) <= perimeterTolerance) return true;
      }
    }
    return false;
  };

  const candidates = [];
  const seenKeys = new Set();

  for (const chain of chains) {
    if (!chain.isInteriorSeam || chain.points.length < 2) continue;
    const endpoints = [chain.points[0], chain.points[chain.points.length - 1]];
    for (const pt of endpoints) {
      if (pt.y <= maxAnchorY && pt.y < cmY && isOnOuterPerimeter(pt)) {
        const key = `${roundTo(pt.x, 2)},${roundTo(pt.y, 2)}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          candidates.push({
            x: roundTo(pt.x, 3),
            y: roundTo(pt.y, 3),
            seamId: chain.id,
            offsetFromCenterX: roundTo(pt.x - cmX, 3),
          });
        }
      }
    }
  }

  candidates.sort((a, b) => a.y - b.y || Math.abs(a.offsetFromCenterX) - Math.abs(b.offsetFromCenterX));

  // Best single top-center seam (within 6% of horizontal center of mass)
  const centerCandidate =
    candidates.find((c) => Math.abs(c.offsetFromCenterX) <= width * 0.06) || null;

  // Best symmetric left/right pair straddling centerOfMass.x
  const leftAnchors = candidates.filter((c) => c.offsetFromCenterX < -width * 0.04);
  const rightAnchors = candidates.filter((c) => c.offsetFromCenterX > width * 0.04);
  let bestSymmetricPair = null;
  let bestPairScore = Infinity;

  for (const left of leftAnchors) {
    for (const right of rightAnchors) {
      const leftSpan = Math.abs(left.offsetFromCenterX);
      const rightSpan = Math.abs(right.offsetFromCenterX);
      const horizAsymmetry = Math.abs(leftSpan - rightSpan);
      const verticalSkew = Math.abs(left.y - right.y);
      const crownDepth = ((left.y - minY) + (right.y - minY)) * 0.5;
      const score = horizAsymmetry * 2.0 + verticalSkew * 1.5 + crownDepth * 0.5;
      if (score < bestPairScore) {
        bestPairScore = score;
        bestSymmetricPair = {
          left,
          right,
          horizontalBalanceDelta: roundTo(horizAsymmetry, 3),
          spreadWidth: roundTo(right.x - left.x, 3),
        };
      }
    }
  }

  return {
    hasSafeSeamAnchors: candidates.length > 0,
    edgePeelHazardWarning: candidates.length === 0,
    centerOfMass: { x: roundTo(cmX, 3), y: roundTo(cmY, 3) },
    candidateAnchors: candidates,
    singleCenterSeamAnchor: centerCandidate,
    recommendedDualSeamPair: bestSymmetricPair,
    guidance:
      candidates.length === 0
        ? "No interior solder seam reaches the upper crown; wrap perimeter in 18 AWG tinned copper wire or split the top cap piece before hanging."
        : bestSymmetricPair
          ? "Embed two jump-ring wire tails directly into the symmetric left/right upper interior seams for level, peel-proof hanging."
          : "Anchor a twisted wire hanger deep into the upper interior solder seam rather than outer edge foil.",
  };
}

/**
 * 4D. Stained Glass Sheet, Copper Foil & 60/40 Solder Linear-Foot Material Estimator
 */
export function estimateStainedGlassMaterials({
  interiorSeamInches,
  outerPerimeterInches,
  panelAreaSqIn,
  pieceCount = 0,
  wasteFactor = 1.35,
  cameBorder = false,
  foilOverlapFactor = 1.08,
  glassPricePerSqFt = 18,
  foilRollFeet = 108,
  foilRollPrice = 14,
  solderPoundPrice = 26,
}) {
  // Each interior seam has TWO adjacent glass edges that both get wrapped in copper foil
  const rawFoilInches =
    2 * interiorSeamInches + (cameBorder ? 0 : outerPerimeterInches);
  const foilLinearFeet = (rawFoilInches * foilOverlapFactor) / 12;
  const foilRollsNeeded = Math.max(1, Math.ceil(foilLinearFeet / foilRollFeet));

  // Double-sided beaded 60/40 solder (~0.028 lb per linear foot of interior joint, half-bead on foiled border)
  const equivalentSolderFeet =
    (interiorSeamInches + (cameBorder ? 0.2 * outerPerimeterInches : 0.5 * outerPerimeterInches)) / 12;
  const solderPounds = equivalentSolderFeet * 0.028;
  const solderSpoolsOneLb = Math.max(1, Math.ceil(solderPounds));

  const netGlassSqFt = panelAreaSqIn / 144;
  const grossGlassSqFt = netGlassSqFt * wasteFactor;

  const estimatedMaterialCostUsd =
    grossGlassSqFt * glassPricePerSqFt +
    foilLinearFeet * (foilRollPrice / foilRollFeet) +
    solderPounds * solderPoundPrice +
    3.5; // flux, patina & polish consumables allowance

  return {
    pieceCount,
    netGlassSqFt: roundTo(netGlassSqFt, 2),
    grossGlassSqFt: roundTo(grossGlassSqFt, 2),
    foilLinearFeet: roundTo(foilLinearFeet, 1),
    foilRolls36Yd: foilRollsNeeded,
    solderLinearFeet: roundTo(equivalentSolderFeet, 1),
    solderPounds: roundTo(solderPounds, 2),
    solderOneLbSpools: solderSpoolsOneLb,
    cameBorderFeet: cameBorder ? roundTo((outerPerimeterInches * 1.08) / 12, 2) : 0,
    estimatedMaterialCostUsd: roundTo(estimatedMaterialCostUsd, 2),
  };
}

function runCliDemo() {
  console.log("=== 1. Topological Half-Edge Deduplication (3x3 Stained Glass Suncatcher Grid) ===");
  const sampleGrid = [
    [1, 1, 2],
    [1, 3, 2],
    [4, 4, 2],
  ];
  const graph = extractSharedHalfEdgeGraph(sampleGrid, { cellSize: 30 });
  console.log({
    regionCount: graph.regionCount,
    directedHalfEdgeCount: graph.directedHalfEdgeCount,
    uniqueUnitEdgeCount: graph.uniqueUnitEdgeCount,
    duplicateEdgesEliminated: graph.duplicateEdgesEliminated,
    duplicateReductionPct: `${graph.duplicateReductionPct}%`,
    junctionCount: graph.junctionCount,
    interiorSeamLength: graph.interiorSeamLength,
    outerPerimeterLength: graph.outerPerimeterLength,
  });

  console.log("\n=== 2. Copper Foil (0.80 mm) vs Lead Came (1.60 / 1.80 mm) Kerf Polygon Inset ===");
  const piece = [
    { x: 0, y: 0 },
    { x: 60, y: 0 },
    { x: 60, y: 40 },
    { x: 0, y: 40 },
  ];
  console.log("Standard 0.80 mm foil shear inset:", computeKerfInsetPolygon(piece, { kerfMm: 0.8 }));
  console.log("14-piece window growth without kerf:", estimateUncompensatedPanelGrowth({ pieceCountAcross: 14 }));

  console.log("\n=== 3. Concave L-Notch Fracture Detector (270° Reflex Corner) ===");
  const lPiece = [
    { x: 0, y: 0 },
    { x: 80, y: 0 },
    { x: 80, y: 22 },
    { x: 22, y: 22 },
    { x: 22, y: 80 },
    { x: 0, y: 80 },
  ];
  console.log(detectConcaveAngles(lPiece));

  console.log("\n=== 4. 96-DPI Tiled Print + Suncatcher Seam Anchor + Material Takeoff ===");
  console.log(computeTiledPrintPages({ patternWidthIn: 16, patternHeightIn: 20, paper: "letter" }));
  console.log(
    findSuncatcherHangingSeams({
      chains: graph.chains,
      panelBounds: { minX: 0, minY: 0, maxX: 90, maxY: 90 },
    })
  );
  console.log(
    estimateStainedGlassMaterials({
      interiorSeamInches: 142,
      outerPerimeterInches: 64,
      panelAreaSqIn: 240,
      pieceCount: 28,
    })
  );
}

if (typeof process !== "undefined" && process.versions?.node && process.argv?.[1]) {
  import("node:url").then(({ pathToFileURL }) => {
    if (import.meta.url === pathToFileURL(process.argv[1]).href) {
      runCliDemo();
    }
  });
}
