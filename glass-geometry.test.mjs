import test from "node:test";
import assert from "node:assert/strict";
import {
  FOIL_ALLOWANCE_PRESETS,
  foilAllowanceMm,
  estimateUncompensatedPanelGrowth,
  signedPolygonArea,
  polygonArea,
  extractSharedHalfEdgeGraph,
  computeKerfInsetPolygon,
  detectConcaveAngles,
  inchesToSvgUnits,
  svgUnitsToInches,
  mmToSvgUnits,
  buildTrueScaleSvgAttributes,
  computeTiledPrintPages,
  findSuncatcherHangingSeams,
  estimateStainedGlassMaterials,
} from "./glass-geometry.mjs";

test("extractSharedHalfEdgeGraph deduplicates shared interior seams across adjacent regions", () => {
  // 2x2 grid split vertically into left piece (1) and right piece (2)
  const splitGrid = [
    [1, 2],
    [1, 2],
  ];
  const graph = extractSharedHalfEdgeGraph(splitGrid, { cellSize: 10 });

  assert.equal(graph.regionCount, 2);
  assert.equal(graph.directedHalfEdgeCount, 12); // 6 per 1x2 rectangle
  assert.equal(graph.uniqueUnitEdgeCount, 10); // 8 outer + 2 shared center
  assert.equal(graph.duplicateEdgesEliminated, 2);
  assert.equal(graph.junctionCount, 2); // top (10,0) and bottom (10,20) T-junctions
  assert.equal(graph.interiorSeamLength, 20);
  assert.equal(graph.outerPerimeterLength, 80);

  const interiorChains = graph.chains.filter((c) => c.isInteriorSeam);
  assert.equal(interiorChains.length, 1);
  assert.equal(interiorChains[0].length, 20);
});

test("extractSharedHalfEdgeGraph handles 4-way X-junctions, floating islands, and checkerboard saddles", () => {
  const quadGrid = [
    [1, 2],
    [3, 4],
  ];
  const quad = extractSharedHalfEdgeGraph(quadGrid, { cellSize: 1 });
  assert.equal(quad.directedHalfEdgeCount, 16);
  assert.equal(quad.uniqueUnitEdgeCount, 12);
  assert.equal(quad.duplicateEdgesEliminated, 4);
  assert.equal(quad.junctionCount, 5); // 4 frame T-junctions + 1 center degree-4 X-junction
  assert.ok(quad.junctions.some((j) => j.x === 1 && j.y === 1 && j.degree === 4));

  // Floating center island (degree-2 closed interior seam loop)
  const islandGrid = [
    [1, 1, 1],
    [1, 2, 1],
    [1, 1, 1],
  ];
  const island = extractSharedHalfEdgeGraph(islandGrid, { cellSize: 5 });
  assert.equal(island.junctionCount, 0);
  assert.equal(island.chains.length, 2); // 1 outer closed loop + 1 inner closed island seam
  const innerLoop = island.chains.find((c) => c.isInteriorSeam);
  assert.ok(innerLoop);
  assert.equal(innerLoop.isClosed, true);
  assert.equal(innerLoop.length, 20);

  // Diagonal checkerboard saddle separates into 4 simple unit squares
  const checker = extractSharedHalfEdgeGraph(
    [
      [1, 2],
      [2, 1],
    ],
    { cellSize: 1 }
  );
  assert.equal(checker.regionLoops.length, 4);
  for (const loop of checker.regionLoops) {
    assert.equal(loop.area, 1);
  }
});

test("foilAllowanceMm presets and uncompensated panel growth match stained-glass shop standards", () => {
  assert.equal(FOIL_ALLOWANCE_PRESETS["cartoon-centerline"].kerfMm, 0.0);
  assert.equal(FOIL_ALLOWANCE_PRESETS["copper-foil-standard"].kerfMm, 0.8);
  assert.equal(FOIL_ALLOWANCE_PRESETS["copper-foil-standard"].perPieceInsetMm, 0.4);

  const heavy = foilAllowanceMm("copper-foil-heavy");
  assert.equal(heavy.kerfMm, 1.2);
  assert.equal(heavy.perPieceInsetMm, 0.6);

  const leadStd = foilAllowanceMm("lead-came-standard");
  assert.equal(leadStd.kerfMm, 1.6);
  assert.equal(leadStd.perPieceInsetMm, 0.8);

  const lead = foilAllowanceMm("lead-came");
  assert.equal(lead.kerfMm, 1.8);
  assert.equal(lead.perPieceInsetMm, 0.9);

  const custom = foilAllowanceMm(1.5);
  assert.equal(custom.perPieceInsetMm, 0.75);

  const growth = estimateUncompensatedPanelGrowth({
    pieceCountAcross: 14,
    preset: "copper-foil-standard",
  });
  assert.equal(growth.interiorSeams, 13);
  assert.equal(growth.growthMm, 10.4);
  assert.equal(growth.exceedsQuarterInch, true);
});

test("computeKerfInsetPolygon is winding-invariant, supports per-edge insets, clamps miters, and flags collapse", () => {
  const rectCW = [
    { x: 0, y: 0 },
    { x: 60, y: 0 },
    { x: 60, y: 40 },
    { x: 0, y: 40 },
  ];
  const rectCCW = [...rectCW].reverse();

  const insetCW = computeKerfInsetPolygon(rectCW, { kerfMm: 0.8 });
  const insetCCW = computeKerfInsetPolygon(rectCCW, { kerfMm: 0.8 });

  assert.equal(insetCW.collapsed, false);
  assert.equal(insetCW.insetArea, 2320.64); // (60 - 0.8) * (40 - 0.8) = 59.2 * 39.2 = 2320.64
  assert.equal(insetCCW.insetArea, 2320.64);
  assert.ok(signedPolygonArea(rectCW) > 0);

  // Corner piece with 0 inset on top/left wood frame edges and 0.40 mm on right/bottom interior seams
  const borderPiece = computeKerfInsetPolygon(rectCW, {
    kerfMm: 0.8,
    edgeInsets: [0, 0.4, 0.4, 0],
  });
  assert.equal(borderPiece.insetArea, 2360.16);

  // Needle-acute triangle corner triggers miter limit clamping
  const needle = [
    { x: 0, y: 0 },
    { x: 100, y: 8 },
    { x: 0, y: 16 },
  ];
  const needleInset = computeKerfInsetPolygon(needle, {
    insetDistance: 1.0,
    miterLimit: 2.5,
  });
  assert.equal(needleInset.collapsed, false);
  assert.ok(needleInset.miterClampedCount >= 1);
  // Tip at (100, 8) shifts inward by at most miterLimit * 1.0 = 2.5 units
  const tipDist = Math.hypot(needleInset.vertices[1].x - 100, needleInset.vertices[1].y - 8);
  assert.ok(tipDist <= 2.5001);

  // Sliver thinner than 2 * inset collapses cleanly
  const sliver = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 0.6 },
    { x: 0, y: 0.6 },
  ];
  const collapsedSliver = computeKerfInsetPolygon(sliver, { kerfMm: 0.9 });
  assert.equal(collapsedSliver.collapsed, true);
  assert.equal(collapsedSliver.requiresSplit, false);
  assert.equal(collapsedSliver.insetArea, 0);
  assert.equal(collapsedSliver.vertices.length, 0);
  assert.equal(collapsedSliver.svgPath, "");
  assert.equal(collapsedSliver.svgPolygonPoints, "");

  // Sub-millimeter sliver whose 3-decimal serialized SVG rounds to zero enclosed area must also collapse
  const roundedZeroSliver = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 0.8004 },
    { x: 0, y: 0.8004 },
  ];
  const roundedZeroRes = computeKerfInsetPolygon(roundedZeroSliver, { kerfMm: 0.8 });
  assert.equal(roundedZeroRes.collapsed, true);
  assert.equal(roundedZeroRes.svgPath, "");
});

test("computeKerfInsetPolygon flags narrow-neck pinch-off and non-adjacent overlaps while preserving wide-neck connectivity (CW & CCW)", () => {
  const makeDumbbell = (neckWidth) => {
    const yTop = 2 - neckWidth / 2;
    const yBot = 2 + neckWidth / 2;
    return [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: yTop },
      { x: 8, y: yTop },
      { x: 8, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 4 },
      { x: 8, y: 4 },
      { x: 8, y: yBot },
      { x: 4, y: yBot },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
    ];
  };

  const rotatePoly = (pts, deg) => {
    const rad = (deg * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return pts.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
  };

  // Narrow 0.6 mm neck (< 0.9 mm total kerf) pinches off in both CW and CCW orientations
  for (const pts of [makeDumbbell(0.6), [...makeDumbbell(0.6)].reverse()]) {
    const res = computeKerfInsetPolygon(pts, { kerfMm: 0.9 });
    assert.equal(res.collapsed, true);
    assert.equal(res.requiresSplit, true);
    assert.equal(res.selfIntersects, true);
    assert.equal(res.nonAdjacentOverlapCount, 2);
    assert.equal(res.collapseReason, "split-required-self-intersection");
    assert.equal(res.insetArea, 0);
    assert.deepEqual(res.vertices, []);
    assert.equal(res.svgPolygonPoints, "");
    assert.equal(res.svgPath, "");
  }

  // Exact tangent pinch-off (0.9 mm neck === 0.9 mm total kerf) also requires splitting
  for (const pts of [makeDumbbell(0.9), [...makeDumbbell(0.9)].reverse()]) {
    const res = computeKerfInsetPolygon(pts, { kerfMm: 0.9 });
    assert.equal(res.collapsed, true);
    assert.equal(res.requiresSplit, true);
    assert.equal(res.selfIntersects, true);
    assert.equal(res.vertices.length, 0);
    assert.equal(res.svgPath, "");
  }

  // Wide 1.2 mm neck (> 0.9 mm total kerf) stays a single valid connected contour (CW & CCW)
  for (const pts of [makeDumbbell(1.2), [...makeDumbbell(1.2)].reverse()]) {
    const res = computeKerfInsetPolygon(pts, { kerfMm: 0.9 });
    assert.equal(res.collapsed, false);
    assert.equal(res.requiresSplit, false);
    assert.equal(res.selfIntersects, false);
    assert.equal(res.nonAdjacentOverlapCount, 0);
    assert.equal(res.selfIntersectionCount, 0);
    assert.equal(res.collapseReason, null);
    assert.equal(res.insetArea, 20.69);
    assert.equal(res.vertices.length, 12);
    assert.ok(res.svgPath.startsWith("M "));
    assert.ok(res.svgPolygonPoints.length > 0);
  }

  // Rotation-invariant narrow-neck detection (37 deg rotated dumbbell, CW & CCW)
  const rotNarrow = rotatePoly(makeDumbbell(0.6), 37);
  for (const pts of [rotNarrow, [...rotNarrow].reverse()]) {
    const res = computeKerfInsetPolygon(pts, { kerfMm: 0.9 });
    assert.equal(res.collapsed, true);
    assert.equal(res.requiresSplit, true);
    assert.equal(res.selfIntersects, true);
    assert.equal(res.vertices.length, 0);
    assert.equal(res.svgPath, "");
  }

  const rotWide = rotatePoly(makeDumbbell(1.2), 37);
  for (const pts of [rotWide, [...rotWide].reverse()]) {
    const res = computeKerfInsetPolygon(pts, { kerfMm: 0.9 });
    assert.equal(res.collapsed, false);
    assert.equal(res.requiresSplit, false);
    assert.equal(res.selfIntersects, false);
    assert.ok(Math.abs(res.insetArea - 20.69) < 0.01);
  }

  // Non-collinear transverse crossing pinch-off (V-notch hourglass, 0.6 mm waist, CW & CCW)
  const hourglass = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 6, y: 1.7 },
    { x: 8, y: 0 },
    { x: 12, y: 0 },
    { x: 12, y: 4 },
    { x: 8, y: 4 },
    { x: 6, y: 2.3 },
    { x: 4, y: 4 },
    { x: 0, y: 4 },
  ];
  for (const pts of [hourglass, [...hourglass].reverse()]) {
    const res = computeKerfInsetPolygon(pts, { kerfMm: 0.9 });
    assert.equal(res.collapsed, true);
    assert.equal(res.requiresSplit, true);
    assert.equal(res.selfIntersects, true);
    assert.equal(res.vertices.length, 0);
    assert.equal(res.svgPath, "");
  }
});

test("detectConcaveAngles flags reflex interior corners (>195°) and narrow-waist snap hazards", () => {
  const convexHex = [
    [20, 0],
    [60, 0],
    [80, 35],
    [60, 70],
    [20, 70],
    [0, 35],
  ];
  const safeCheck = detectConcaveAngles(convexHex);
  assert.equal(safeCheck.isSafeHandScore, true);
  assert.equal(safeCheck.reflexCount, 0);
  assert.ok(safeCheck.maxInteriorAngleDeg < 130);

  // Deep 270° inside L-notch in both winding orders
  const lPiece = [
    { x: 0, y: 0 },
    { x: 80, y: 0 },
    { x: 80, y: 20 },
    { x: 20, y: 20 },
    { x: 20, y: 80 },
    { x: 0, y: 80 },
  ];
  const lReport = detectConcaveAngles(lPiece);
  const lReversedReport = detectConcaveAngles([...lPiece].reverse());

  assert.equal(lReport.isSafeHandScore, false);
  assert.equal(lReport.maxInteriorAngleDeg, 270);
  assert.equal(lReversedReport.maxInteriorAngleDeg, 270);
  assert.equal(lReport.reflexVertices[0].throatWidth, 20);
  assert.equal(lReport.reflexVertices[0].recommendedTool, "ring-saw-or-split-seam");

  // Moderate ~210° crescent pocket (diamond grinder relief, wide waist)
  const crescent = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 60 },
    { x: 50, y: 45 }, // gentle reflex indentation along bottom edge
    { x: 0, y: 60 },
  ];
  const crescentReport = detectConcaveAngles(crescent);
  assert.equal(crescentReport.isSafeHandScore, false);
  assert.ok(crescentReport.maxInteriorAngleDeg > 195 && crescentReport.maxInteriorAngleDeg < 220);
  assert.equal(crescentReport.reflexVertices[0].recommendedTool, "diamond-grinder-relief");

  // Long skinny convex glass strip (120 x 12 -> aspect 10.06 > 6.0) flags narrow-waist snap risk
  const skinnyStrip = [
    { x: 0, y: 0 },
    { x: 120, y: 0 },
    { x: 120, y: 12 },
    { x: 0, y: 12 },
  ];
  const stripReport = detectConcaveAngles(skinnyStrip);
  assert.equal(stripReport.reflexCount, 0);
  assert.equal(stripReport.narrowWaistRisk, true);
  assert.equal(stripReport.isSafeHandScore, false);
});

test("96-DPI SVG scaling, multi-page Letter/A4 tiling, suncatcher hanging seams, and material takeoff", () => {
  assert.equal(inchesToSvgUnits(8.5), 816);
  assert.equal(svgUnitsToInches(960), 10);
  assert.equal(mmToSvgUnits(25.4), 96);
  assert.equal(polygonArea([[0, 0], [10, 0], [10, 10], [0, 10]]), 100);

  const svgHeader = buildTrueScaleSvgAttributes({ widthInches: 8, heightInches: 10 });
  assert.equal(svgHeader.widthAttr, "8in");
  assert.equal(svgHeader.heightAttr, "10in");
  assert.equal(svgHeader.viewBox, "0 0 768 960");

  // Single-page fit vs 16x20" tiled pagination on US Letter & ISO A4
  const onePage = computeTiledPrintPages({ patternWidthIn: 7.5, patternHeightIn: 10, paper: "letter" });
  assert.equal(onePage.totalPages, 1);

  const ninePage = computeTiledPrintPages({ patternWidthIn: 16, patternHeightIn: 20, paper: "letter" });
  assert.equal(ninePage.cols, 3);
  assert.equal(ninePage.rows, 3);
  assert.equal(ninePage.totalPages, 9);
  assert.equal(ninePage.tiles[1].xIn, 7.125); // 7.5" printable - 0.375" registration overlap

  const a4Tiled = computeTiledPrintPages({ patternWidthIn: 12, patternHeightIn: 12, paper: "a4" });
  assert.equal(a4Tiled.cols, 2);
  assert.equal(a4Tiled.rows, 2);

  // Symmetric suncatcher top hanging-ring seam detection
  const symmetricSuncatcher = extractSharedHalfEdgeGraph(
    [
      [1, 2, 3],
      [4, 4, 4],
    ],
    { cellSize: 30 }
  );
  const seamPlan = findSuncatcherHangingSeams({
    chains: symmetricSuncatcher.chains,
    panelBounds: { minX: 0, minY: 0, maxX: 90, maxY: 60 },
  });
  assert.equal(seamPlan.hasSafeSeamAnchors, true);
  assert.equal(seamPlan.edgePeelHazardWarning, false);
  assert.ok(seamPlan.recommendedDualSeamPair);
  assert.equal(seamPlan.recommendedDualSeamPair.left.x, 30);
  assert.equal(seamPlan.recommendedDualSeamPair.right.x, 60);
  assert.equal(seamPlan.recommendedDualSeamPair.horizontalBalanceDelta, 0);

  // Unbroken top glass cap triggers peel warning
  const unbrokenCap = extractSharedHalfEdgeGraph(
    [
      [1, 1, 1],
      [2, 3, 4],
    ],
    { cellSize: 30 }
  );
  const unsafePlan = findSuncatcherHangingSeams({
    chains: unbrokenCap.chains,
    panelBounds: { minX: 0, minY: 0, maxX: 90, maxY: 60 },
    maxTopCrownRatio: 0.35,
  });
  assert.equal(unsafePlan.edgePeelHazardWarning, true);

  // Material estimator verifies 2x foil on interior seams vs came border
  const foilBorderMat = estimateStainedGlassMaterials({
    interiorSeamInches: 120,
    outerPerimeterInches: 48,
    panelAreaSqIn: 144,
    pieceCount: 22,
    cameBorder: false,
  });
  const cameBorderMat = estimateStainedGlassMaterials({
    interiorSeamInches: 120,
    outerPerimeterInches: 48,
    panelAreaSqIn: 144,
    pieceCount: 22,
    cameBorder: true,
  });
  assert.equal(foilBorderMat.netGlassSqFt, 1);
  assert.equal(foilBorderMat.grossGlassSqFt, 1.35);
  assert.ok(foilBorderMat.foilLinearFeet > cameBorderMat.foilLinearFeet);
  assert.ok(cameBorderMat.cameBorderFeet > 4.0);
});
