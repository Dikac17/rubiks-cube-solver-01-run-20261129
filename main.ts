// Rubik's Cube solver — my own two-phase (Kociemba) implementation, written from
// scratch in this session. Node 22, stdlib only, no network, no installs.
// Deterministic: every search budget is a NODE count, never wall-clock time.
// The program reads /input/<id>/cube.txt (or MAKEFUN_INPUT_DIR) and writes
// /output/<id>/solution.txt (or MAKEFUN_OUTPUT_DIR), one run for the whole set.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Cube definition (the format spec: faces U,R,F,D,L,B; 18 half-turn-metric moves)
// Corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR.
// A basic move is a clockwise quarter turn of one face, as seen looking at it.
// ---------------------------------------------------------------------------
const FACES = 'URFDLB';
const BASIC_CP = [
  [3, 0, 1, 2, 4, 5, 6, 7],
  [4, 1, 2, 0, 7, 5, 6, 3],
  [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4],
  [0, 2, 6, 3, 4, 1, 5, 7],
  [0, 1, 3, 7, 4, 5, 2, 6],
];
const BASIC_CO = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASIC_EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const BASIC_EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];
// Facelet indices (Kociemba order U,R,F,D,L,B, 9 facelets each, row by row).
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

const ID_CP = [0, 1, 2, 3, 4, 5, 6, 7];
const ID_EP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const ZERO_CO = [0, 0, 0, 0, 0, 0, 0, 0];
const ZERO_EO = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

// A cubie cube: cp/co (8 corners), ep/eo (12 edges).
function solvedCube() {
  return { cp: ID_CP.slice(), co: ZERO_CO.slice(), ep: ID_EP.slice(), eo: ZERO_EO.slice() };
}
// this * one clockwise quarter turn of `face` (same convention as the kit's cube.mjs).
function applyBasic(c, face) {
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  const bcp = BASIC_CP[face];
  const bco = BASIC_CO[face];
  const bep = BASIC_EP[face];
  const beo = BASIC_EO[face];
  for (let to = 0; to < 8; to++) {
    const from = bcp[to];
    cp[to] = c.cp[from];
    co[to] = (c.co[from] + bco[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = bep[to];
    ep[to] = c.ep[from];
    eo[to] = (c.eo[from] + beo[to]) % 2;
  }
  return { cp, co, ep, eo };
}
// Move number m = face * 3 + power (0 quarter, 1 half, 2 counter-quarter).
function applyMove(c, m) {
  const face = (m / 3) | 0;
  const times = (m % 3) + 1;
  let out = c;
  for (let k = 0; k < times; k++) out = applyBasic(out, face);
  return out;
}
function applyMoves(c, moves) {
  let out = c;
  for (const m of moves) out = applyMove(out, m);
  return out;
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// The cube a facelet string names, or null when it names no cube.
function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex(
      (cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2,
    );
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

// ---------------------------------------------------------------------------
// Coordinates
//   twist  0..2186  corner orientation (base 3, first 7 corners)
//   flip   0..2047  edge orientation (base 2, first 11 edges)
//   slice  0..494   positions of the 4 UD-slice edges among the 12 edge slots
//   cp     0..40319 corner permutation (factorial number system)
//   ep8    0..40319 permutation of the 8 U/D edges among the 8 U/D slots
//   sp     0..23    permutation of the 4 slice edges among the 4 slice slots
// ---------------------------------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function binom(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
function twistOf(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}
function flipOf(eo) {
  let f = 0;
  for (let i = 0; i < 11; i++) f = f * 2 + eo[i];
  return f;
}
function sliceOf(ep) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  // Rank with reversed positions, so the solved cube (slice edges in the
  // last four slots) is 0: q_i = 11 - pos[3-i].
  return binom(11 - pos[3], 1) + binom(11 - pos[2], 2) + binom(11 - pos[1], 3) + binom(11 - pos[0], 4);
}
function permIndex(p) {
  const n = p.length;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[n - 1 - i];
  }
  return idx;
}
function cpOf(cp) { return permIndex(cp); }
function ep8Of(ep) { return permIndex(ep.slice(0, 8)); }
function spOf(ep) { return permIndex(ep.slice(8).map((v) => v - 8)); }

function twistToCo(tw) {
  const co = new Array(8).fill(0);
  let s = 0;
  for (let i = 6; i >= 0; i--) {
    co[i] = tw % 3;
    s += co[i];
    tw = (tw / 3) | 0;
  }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
function flipToEo(fl) {
  const eo = new Array(12).fill(0);
  let s = 0;
  for (let i = 10; i >= 0; i--) {
    eo[i] = fl % 2;
    s += eo[i];
    fl = (fl / 2) | 0;
  }
  eo[11] = s % 2;
  return eo;
}
function sliceToEp(sl) {
  // Unrank the reversed positions q (see sliceOf), then map back: pos[i] = 11 - q[3-i].
  const q = new Array(4);
  let rem = sl;
  let prev = 12;
  for (let j = 3; j >= 0; j--) {
    let p = j;
    while (p + 1 < prev && binom(p + 1, j + 1) <= rem) p++;
    q[j] = p;
    rem -= binom(p, j + 1);
    prev = p;
  }
  const pos = [11 - q[3], 11 - q[2], 11 - q[1], 11 - q[0]];
  const ep = new Array(12);
  let sliceEdge = 8;
  let other = 0;
  const isSlice = new Set(pos);
  for (let i = 0; i < 12; i++) {
    if (isSlice.has(i)) ep[i] = sliceEdge++;
    else ep[i] = other++;
  }
  return ep;
}
function unrankPerm(idx, n) {
  const pool = [];
  for (let i = 0; i < n; i++) pool.push(i);
  const p = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const d = (idx / f) | 0;
    idx -= d * f;
    p[i] = pool.splice(d, 1)[0];
  }
  return p;
}

// ---------------------------------------------------------------------------
// Move tables + pruning tables, generated once at startup (deterministic).
// Phase 1 (all 18 moves): twist/flip/slice. Phase 2 (10 moves U,D quarter/half
// and R2,L2,F2,B2): corner perm, U/D edge perm, slice perm.
// ---------------------------------------------------------------------------
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2
let twistMove, flipMove, sliceMove, cpMove, epMove, spMove;
let twistPrun, flipPrun, slicePrun, cpPrun, epPrun, spPrun;
let cpSpPrun, epSpPrun; // combined phase-2 pruning: (corner perm, slice perm), (edge perm, slice perm)
let flipSlicePrun, twistSlicePrun; // combined phase-1 pruning: (flip, slice), (twist, slice)

function buildMoveTables() {
  twistMove = new Uint16Array(2187 * 18);
  for (let tw = 0; tw < 2187; tw++) {
    const base = { cp: ID_CP.slice(), co: twistToCo(tw), ep: ID_EP.slice(), eo: ZERO_EO.slice() };
    for (let face = 0; face < 6; face++) {
      let c = base;
      for (let p = 0; p < 3; p++) {
        c = applyBasic(c, face);
        twistMove[tw * 18 + face * 3 + p] = twistOf(c.co);
      }
    }
  }
  flipMove = new Uint16Array(2048 * 18);
  for (let fl = 0; fl < 2048; fl++) {
    const base = { cp: ID_CP.slice(), co: ZERO_CO.slice(), ep: ID_EP.slice(), eo: flipToEo(fl) };
    for (let face = 0; face < 6; face++) {
      let c = base;
      for (let p = 0; p < 3; p++) {
        c = applyBasic(c, face);
        flipMove[fl * 18 + face * 3 + p] = flipOf(c.eo);
      }
    }
  }
  sliceMove = new Uint16Array(495 * 18);
  for (let sl = 0; sl < 495; sl++) {
    const base = { cp: ID_CP.slice(), co: ZERO_CO.slice(), ep: sliceToEp(sl), eo: ZERO_EO.slice() };
    for (let face = 0; face < 6; face++) {
      let c = base;
      for (let p = 0; p < 3; p++) {
        c = applyBasic(c, face);
        sliceMove[sl * 18 + face * 3 + p] = sliceOf(c.ep);
      }
    }
  }
  cpMove = new Uint16Array(40320 * 10);
  for (let v = 0; v < 40320; v++) {
    const base = { cp: unrankPerm(v, 8), co: ZERO_CO.slice(), ep: ID_EP.slice(), eo: ZERO_EO.slice() };
    for (let k = 0; k < 10; k++) {
      cpMove[v * 10 + k] = cpOf(applyMove(base, P2_MOVES[k]).cp);
    }
  }
  epMove = new Uint16Array(40320 * 10);
  for (let v = 0; v < 40320; v++) {
    const ep8 = unrankPerm(v, 8);
    const ep = ep8.concat([8, 9, 10, 11]);
    const base = { cp: ID_CP.slice(), co: ZERO_CO.slice(), ep, eo: ZERO_EO.slice() };
    for (let k = 0; k < 10; k++) {
      epMove[v * 10 + k] = ep8Of(applyMove(base, P2_MOVES[k]).ep);
    }
  }
  spMove = new Uint8Array(24 * 10);
  for (let v = 0; v < 24; v++) {
    const sp = unrankPerm(v, 4).map((x) => x + 8);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7].concat(sp);
    const base = { cp: ID_CP.slice(), co: ZERO_CO.slice(), ep, eo: ZERO_EO.slice() };
    for (let k = 0; k < 10; k++) {
      spMove[v * 10 + k] = spOf(applyMove(base, P2_MOVES[k]).ep);
    }
  }
}

function bfsPrune(moveTable, nMoves, size) {
  const prun = new Int8Array(size).fill(-1);
  prun[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = queue[head++];
      const base = s * nMoves;
      for (let m = 0; m < nMoves; m++) {
        const ns = moveTable[base + m];
        if (prun[ns] < 0) {
          prun[ns] = depth;
          queue[tail++] = ns;
        }
      }
    }
  }
  return prun;
}

function initTables() {
  buildMoveTables();
  twistPrun = bfsPrune(twistMove, 18, 2187);
  flipPrun = bfsPrune(flipMove, 18, 2048);
  slicePrun = bfsPrune(sliceMove, 18, 495);
  cpPrun = bfsPrune(cpMove, 10, 40320);
  epPrun = bfsPrune(epMove, 10, 40320);
  spPrun = bfsPrune(spMove, 10, 24);
  // Combined phase-2 pruning tables: exact distance in the (corner perm,
  // slice perm) and (edge perm, slice perm) projections. Far stronger than
  // the max of the separate tables (about 9x fewer phase-2 nodes).
  cpSpPrun = buildCombinedPrune(cpMove, spMove, 40320, 24, 10);
  epSpPrun = buildCombinedPrune(epMove, spMove, 40320, 24, 10);
  // Combined phase-1 pruning tables: exact distance in the (flip, slice)
  // and (twist, slice) projections. About 38x fewer phase-1 nodes on hard
  // cubes (a cube whose phase-1 distance is 10 drops from ~10M nodes to
  // ~260k to enumerate its depth-10 phase-1 solutions).
  flipSlicePrun = buildCombinedPrune(flipMove, sliceMove, 2048, 495, 18);
  twistSlicePrun = buildCombinedPrune(twistMove, sliceMove, 2187, 495, 18);
}

// BFS distances over pairs (a, b) with `nMoves` moves; index a * sizeB + b.
function buildCombinedPrune(moveA, moveB, sizeA, sizeB, nMoves) {
  const prun = new Int8Array(sizeA * sizeB).fill(-1);
  prun[0] = 0;
  const queue = new Int32Array(sizeA * sizeB);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  let depth = 0;
  while (head < tail) {
    const levelEnd = tail;
    depth++;
    while (head < levelEnd) {
      const s = queue[head++];
      const a = (s / sizeB) | 0;
      const b = s % sizeB;
      for (let k = 0; k < nMoves; k++) {
        const ns = moveA[a * nMoves + k] * sizeB + moveB[b * nMoves + k];
        if (prun[ns] < 0) {
          prun[ns] = depth;
          queue[tail++] = ns;
        }
      }
    }
  }
  return prun;
}

// ---------------------------------------------------------------------------
// Search. All budgets are node counts (deterministic). Faces: 0 U, 1 R, 2 F,
// 3 D, 4 L, 5 B. Opposite pairs: (0,3), (1,4), (2,5). Two moves on the same
// face in a row, or an opposite-face pair in reverse order, are never tried:
// commuting moves reach the same cube, so one order is enough.
// ---------------------------------------------------------------------------
const OPPOSITE = [3, 4, 5, 0, 1, 2];
// Tuning knobs (measured on the practice set; see README). A 10x bigger
// search (COLLECT 2000, depth 13) only gains ~17k over the small one, so
// this is the knee of the curve: bigger budgets buy little, and the 60 s
// grader wall is a hard cliff, so the node cap stays a safety valve.
let NODE_LIMIT = 20000000; // per cube, shared by every search below
const P2_ATTEMPT_LIMIT = 300000; // nodes spent on one phase-2 attempt at most:
// a phase-2 cube that needs more is abandoned, the next phase-1 solution tried
const TARGET_LEN = 16; // stop improving once a solution this short is found
const MAX_P1_DEPTH = 13;
const SECURE_TOTAL = 24; // before any solution exists, accept one up to this length
const COLLECT = 1500; // phase-1 solutions tried per depth

let nodes = 0; // nodes spent on the current cube
let stopFlag = false;
let p2Abort = false; // this phase-2 attempt exceeded its node cap
let p2Start = 0;

function faceOf(m) { return (m / 3) | 0; }

// Phase-2 heuristic: exact distance in the (corner, slice) and (edge, slice)
// projections, the stronger of the two.
function p2Heuristic(cp, ep, sp) {
  const a = cpSpPrun[cp * 24 + sp];
  const b = epSpPrun[ep * 24 + sp];
  return a > b ? a : b;
}

// Phase-2 IDA*: optimal solution for a phase-2 cube, up to `limit` moves.
// Returns the move list, or null (including when the attempt is abandoned
// for exceeding P2_ATTEMPT_LIMIT nodes).
function solvePhase2(cp, ep, sp, limit) {
  const lb = p2Heuristic(cp, ep, sp);
  const path = [];
  p2Start = nodes;
  p2Abort = false;
  for (let d = lb; d <= limit; d++) {
    if (dfs2(d, cp, ep, sp, -1, path)) return path.slice();
    if (stopFlag || p2Abort) return null;
  }
  return null;
}
function dfs2(depth, cp, ep, sp, prevFace, path) {
  if (depth === 0) return cp === 0 && ep === 0 && sp === 0;
  if (p2Heuristic(cp, ep, sp) > depth) return false;
  for (let k = 0; k < 10; k++) {
    const m = P2_MOVES[k];
    const face = faceOf(m);
    if (face === prevFace) continue;
    if (prevFace >= 0 && OPPOSITE[face] === prevFace && face < prevFace) continue;
    nodes++;
    if (nodes >= NODE_LIMIT) { stopFlag = true; return false; }
    if (nodes - p2Start >= P2_ATTEMPT_LIMIT) { p2Abort = true; return false; }
    path.push(m);
    if (dfs2(depth - 1, cpMove[cp * 10 + k], epMove[ep * 10 + k], spMove[sp * 10 + k], face, path)) return true;
    path.pop();
    if (stopFlag || p2Abort) return false;
  }
  return false;
}

// Phase-1 heuristic: exact distance in the (twist), (flip), (slice),
// (flip, slice) and (twist, slice) projections, the strongest of the five.
function p1Heuristic(t, f, s) {
  let h = twistPrun[t];
  const hf = flipPrun[f];
  if (hf > h) h = hf;
  const hs = slicePrun[s];
  if (hs > h) h = hs;
  const hfs = flipSlicePrun[f * 495 + s];
  if (hfs > h) h = hfs;
  const hts = twistSlicePrun[t * 495 + s];
  if (hts > h) h = hts;
  return h;
}

// Enumerate phase-1 solutions of exactly `d1` moves for the scrambled cube
// (coordinates tw/fl/sl), calling `onFound(path)` for each, up to `collect`.
function enumPhase1(d1, tw, fl, sl, collect, onFound) {
  const path = [];
  let found = 0;
  const dfs1 = (depth, t, f, s, prevFace) => {
    if (stopFlag || found >= collect) return;
    if (depth === 0) {
      if (t === 0 && f === 0 && s === 0) {
        found++;
        onFound(path.slice());
      }
      return;
    }
    if (p1Heuristic(t, f, s) > depth) return;
    for (let m = 0; m < 18; m++) {
      const face = faceOf(m);
      if (face === prevFace) continue;
      if (prevFace >= 0 && OPPOSITE[face] === prevFace && face < prevFace) continue;
      nodes++;
      if (nodes >= NODE_LIMIT) { stopFlag = true; return; }
      path.push(m);
      dfs1(depth - 1, twistMove[t * 18 + m], flipMove[f * 18 + m], sliceMove[s * 18 + m], face);
      path.pop();
      if (stopFlag || found >= collect) return;
    }
  };
  dfs1(d1, tw, fl, sl, -1);
  return found;
}

// Solve one cube. Returns a verified move list.
// One pass over phase-1 depths: at each depth, enumerate phase-1 solutions,
// try them in ascending order of their phase-2 lower bound (the cheapest
// phase-2 cubes first), and solve each phase-2 cube optimally within the
// remaining budget under the best total so far. The first depth processed
// secures a valid solution (limit SECURE_TOTAL); later depths only improve.
function solveCube(cube) {
  nodes = 0;
  stopFlag = false;
  const tw0 = twistOf(cube.co);
  const fl0 = flipOf(cube.eo);
  const sl0 = sliceOf(cube.ep);
  const lb1 = p1Heuristic(tw0, fl0, sl0);
  let best = null;
  let bestLen = 99;

  const tryPhase1 = (p1, limit2) => {
    const after = applyMoves(cube, p1);
    const p2 = solvePhase2(cpOf(after.cp), ep8Of(after.ep), spOf(after.ep), limit2);
    if (p2 !== null && p1.length + p2.length < bestLen) {
      best = p1.concat(p2);
      bestLen = best.length;
    }
  };

  for (let d1 = lb1; d1 <= MAX_P1_DEPTH && bestLen > TARGET_LEN && !stopFlag; d1++) {
    const sols = [];
    enumPhase1(d1, tw0, fl0, sl0, COLLECT, (p1) => sols.push(p1));
    // Cheapest phase-2 cubes first: sort by phase-2 lower bound, then by the
    // move sequence itself so the order is fully deterministic.
    const scored = sols.map((p1) => {
      const after = applyMoves(cube, p1);
      return { p1, lb2: p2Heuristic(cpOf(after.cp), ep8Of(after.ep), spOf(after.ep)) };
    });
    scored.sort((a, b) => {
      if (a.lb2 !== b.lb2) return a.lb2 - b.lb2;
      for (let i = 0; i < a.p1.length; i++) if (a.p1[i] !== b.p1[i]) return a.p1[i] - b.p1[i];
      return 0;
    });
    for (const { p1, lb2 } of scored) {
      if (stopFlag || bestLen <= TARGET_LEN) break;
      const limit2 = best === null ? SECURE_TOTAL - d1 : bestLen - 1 - d1;
      if (lb2 > limit2) continue;
      tryPhase1(p1, limit2);
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Main: solve every instance in the input directory, verify each solution by
// simulating it on the scrambled cube, then write solution.txt.
// ---------------------------------------------------------------------------
function main() {
  initTables();
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  for (const id of readdirSync(I).sort()) {
    const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    const cube = fromFacelets(facelets);
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    const moves = solveCube(cube);
    if (moves === null) throw new Error(`${id}: no solution found`);
    if (!isSolved(applyMoves(cube, moves))) throw new Error(`${id}: solution does not solve the cube`);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
}
main();
