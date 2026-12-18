# Stained Glass SVG Math: Half-Edge Seams, Copper Foil Kerf & Fracture Geometry

Zero-dependency JavaScript / Node.js computational geometry solvers for converting digital patterns and segmented photos into **cut-ready stained glass SVGs**, **single-stroke Cricut / laser vinyl stencils**, and **1:1 tiled print cartoons**.

- **GitHub Pages Field Guide & Live Verifier**: [https://kaiyilu.github.io/stained-glass-svg-math/](https://kaiyilu.github.io/stained-glass-svg-math/)
- **Run Unit Tests**: `node --test` (Node.js 18+, zero external packages)
- **Run CLI Demo**: `node glass-geometry.mjs`

---

## Why Generic SVG Tracers Fail at Physical Glass Fabrication

Standard raster-to-SVG tracers (`potrace`, `imagetracerjs`, Illustrator Image Trace) assume ink on screen rather than `3 mm` cathedral glass, copper foil tape, and carbide scoring wheels:

1. **Double-Cut Stencil Seams**: Tracing each color region independently emits two overlapping paths along every shared interior border. Vinyl plotters (Cricut Maker, Silhouette Cameo) and $\text{CO}_2$ lasers slice every `0.80 mm` stencil bridge twice, lifting and shredding adhesive vinyl.
2. **Cumulative Panel Creep ("Frame Overshoot")**: Wrapping glass edges in `7/32"` or `1/4"` copper foil plus capillary solder adds roughly `0.80 mm` (`1/32"` / `0.0315"`) per joint. Cutting 14 pieces across a window panel from zero-gap paths expands the soldered panel by $13 \times 0.80\text{ mm} = 10.4\text{ mm}$ (`0.409"`, over 3/8 inch) past its wood or zinc frame.
3. **Impossible Inside Concave Scores**: Hand-scored glass breaks along straight tension lines. Any polygon piece with an interior reflex angle $> 195^\circ$ (such as a deep `270°` L-notch) or a narrow waist throat will snap straight across the waist under running pliers unless relieved with a diamond grinder or ring saw.
4. **Arbitrary Pixel Scaling & Unsafe Hanging Rings**: Exporting `<svg width="800" height="1000">` without physical inch units causes Cricut Design Space and desktop printers to guess `72` vs `96 DPI`, while soldering suncatcher jump rings onto outer edge foil leads to adhesive peel failure.

---

## Core Mathematical Solvers (`glass-geometry.mjs`)

### 1. Topological Shared Half-Edge Graph (`extractSharedHalfEdgeGraph`)

Given an $R \times C$ integer region label grid, each pixel emits up to four directed boundary half-edges $(u \to v)$. Opposite interior half-edges $(u \to v)$ and $(v \to u)$ collapse onto a single canonical undirected key:

$$\text{key}(u, v) = \min(u, v) \;\|\; \max(u, v)$$

Vertices with undirected degree $\deg(v) \ge 3$ are locked as **topological solder junctions** before collinear / Ramer–Douglas–Peucker chain simplification, guaranteeing watertight 3-way and 4-way intersections with zero T-cracks.

### 2. Winding-Invariant Copper Foil & Lead Came Kerf Offset (`computeKerfInsetPolygon`)

To prevent CW vs. CCW coordinate inversions between Cartesian ($+y$ up) and SVG ($+y$ down) spaces, orientation is normalized from the signed shoelace area $A_s = \frac{1}{2}\sum (x_i y_{i+1} - x_{i+1} y_i)$ with $s = \operatorname{sign}(A_s)$. Each edge unit tangent $\hat{t}_i = (t_{ix}, t_{iy})$ has true inward normal:

$$\hat{n}_i = s \cdot (-t_{iy},\; t_{ix})$$

Adjacent edges offset by $d_i = \text{kerf} / 2$ intersect at $Q_{i-1} + u\,\hat{t}_{i-1} = Q_i + v\,\hat{t}_i$, clamped to a miter limit $\|\Delta P_i\| \le M \cdot d_i$ ($M = 3.0$) so acute glass tips never invert into spikes:

| Technique Preset | Total Seam Kerf | Per-Piece Inset ($d$) | Physical Shop Equivalent |
| :--- | :--- | :--- | :--- |
| `cartoon-centerline` | `0.00 mm` (`0.0000"`) | `0.00 mm` (`0.0000"`) | Uncut bench assembly cartoon layout |
| `copper-foil-standard` | `0.80 mm` (`0.0315"`) | `0.40 mm` (`0.0157"`) | `1/32"` 3-bladed copper foil pattern shears |
| `copper-foil-heavy` | `1.20 mm` (`0.0472"`) | `0.60 mm` (`0.0236"`) | `3/64"` heavy foil / ripple & textured glass |
| `lead-came-standard` | `1.60 mm` (`0.0630"`) | `0.80 mm` (`0.0315"`) | `1/16"` standard H-channel lead came heart |
| `lead-came` | `1.80 mm` (`0.0709"`) | `0.90 mm` (`0.0354"`) | `0.071"` heavy H-channel lead came heart |
| `mosaic-grout` | `2.40 mm` (`0.0945"`) | `1.20 mm` (`0.0472"`) | `3/32"` sanded mosaic grout joint |

### 3. Concave Reflex Angle & Waist Fracture Check (`detectConcaveAngles`)

At each vertex $P_i$ with neighbor vectors $\vec{a} = P_{i-1} - P_i$ and $\vec{b} = P_{i+1} - P_i$:

$$\theta_i = \operatorname{atan2}\!\big(s \cdot (b_x a_y - b_y a_x),\; \vec{a} \cdot \vec{b}\big) \pmod{2\pi}$$

When $\theta_i > 195^\circ$, an inward normal fan casts rays across the polygon interior to measure the exact **throat bridge width** $w_{\text{throat}}$ behind the concave pocket, classifying pieces into hand-score safe ($\le 195^\circ$), diamond-grinder relief ($195^\circ\text{–}225^\circ$), or ring-saw / split-seam required ($> 225^\circ$ or span-to-throat ratio $> 4.0$).

### 4. 96-DPI True-Scale Tiling, Suncatcher Hanging Seams & Material Takeoff

- **CSS/SVG 1:1 Scale**: `1in = 96 SVG user units` (`inchesToSvgUnits`, `buildTrueScaleSvgAttributes`).
- **Multi-Page Registration (`computeTiledPrintPages`)**: Tiles oversized panels onto US Letter (`8.5" × 11"`) or ISO A4 (`210 × 297 mm`) with `0.5"` unprintable border margins and `0.375"` (`3/8"`) overlap strips (`step = printable - overlap`).
- **Suncatcher Seam Solver (`findSuncatcherHangingSeams`)**: Identifies upper-crown interior solder seams straddling horizontal center of mass so hanging jump rings anchor into structural multi-piece joints rather than peeling outer edge foil.
- **Material Estimator (`estimateStainedGlassMaterials`)**: Computes double-sided interior seam copper foil footage ($2 L_{\text{interior}} + L_{\text{perimeter}}$), `60/40` solder weight, and sheet glass offcut waste (`1.35×`).

---

## Interactive Browser Implementations (Zero Login, 100% Client-Side)

- **[Stained Glass Pattern Generator](https://stainedglasspatterngenerator.com/)** — Interactive pattern studio with numbered pieces, copper foil / lead came kerf presets, and 1:1 tiled PDF/SVG sheets.
- **[Photo to Stained Glass Pattern Converter](https://stainedglasspatterngenerator.com/photo-to-stained-glass-pattern/)** — Edge-preserving photo region segmentation, tiny-sliver suppression, and concave cut-difficulty warnings.
- **[SVG Stained Glass Pattern & Cricut Stencil Generator](https://stainedglasspatterngenerator.com/svg-stained-glass-pattern-generator/)** — Topological half-edge deduplicated single-stroke SVGs and kerf-compensated vinyl stencils for Cricut, Silhouette, and laser cutters.
- **[Suncatcher Stained Glass Pattern Maker](https://stainedglasspatterngenerator.com/suncatcher-stained-glass-patterns/)** — Round, oval, diamond, and botanical suncatcher templates with top-seam jump-ring structural placement checks.
- **[Stained Glass Material & Pricing Calculator](https://stainedglasspatterngenerator.com/stained-glass-cost-calculator/)** — Sheet glass square footage with waste factor, copper foil rolls, 60/40 solder weight, and studio retail pricing formulas.

---

## Quick Usage & Verification

```bash
git clone https://github.com/kaiyilu/stained-glass-svg-math.git
cd stained-glass-svg-math
npm test
npm run demo
```

```js
import {
  extractSharedHalfEdgeGraph,
  computeKerfInsetPolygon,
  detectConcaveAngles,
  computeTiledPrintPages,
} from "./glass-geometry.mjs";

const graph = extractSharedHalfEdgeGraph(
  [
    [1, 1, 2],
    [1, 3, 2],
    [4, 4, 2],
  ],
  { cellSize: 30 }
);
// graph.duplicateEdgesEliminated => 7 double-cut interior segments removed

const inset = computeKerfInsetPolygon(graph.regionLoops[0].vertices, {
  kerfMm: 0.8, // 0.40 mm per-piece copper foil shear allowance
});

const fracture = detectConcaveAngles(graph.regionLoops[0].vertices);
const printPlan = computeTiledPrintPages({ patternWidthIn: 16, patternHeightIn: 20, paper: "letter" });
```

### Test Output (`node --test`)

```text
✔ extractSharedHalfEdgeGraph deduplicates shared interior seams across adjacent regions
✔ extractSharedHalfEdgeGraph handles 4-way X-junctions, floating islands, and checkerboard saddles
✔ foilAllowanceMm presets and uncompensated panel growth match stained-glass shop standards
✔ computeKerfInsetPolygon is winding-invariant, supports per-edge insets, clamps miters, and flags collapse
✔ detectConcaveAngles flags reflex interior corners (>195°) and narrow-waist snap hazards
✔ 96-DPI SVG scaling, multi-page Letter/A4 tiling, suncatcher hanging seams, and material takeoff
ℹ tests 6 | pass 6 | fail 0
```

## License

Released under the [MIT License](./LICENSE).
