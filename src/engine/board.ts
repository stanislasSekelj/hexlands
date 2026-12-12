import type { RulesConfig } from './config';
import { shuffle } from './rng';
import type { Board, Edge, Harbor, HarborKind, Hex, Resource, Terrain, Vertex } from './types';

// Pointy-top axial hex geometry. All positions are in "unit" space (hex size = 1);
// the renderer scales them.
const SQRT3 = Math.sqrt(3);

export function axialToPixel(q: number, r: number): { x: number; y: number } {
  return { x: SQRT3 * (q + r / 2), y: 1.5 * r };
}

/** Corner i of a pointy-top hex, i = 0 is upper-right, going clockwise (y down). */
export function hexCorner(cx: number, cy: number, i: number): { x: number; y: number } {
  const angle = (Math.PI / 180) * (60 * i - 30);
  return { x: cx + Math.cos(angle), y: cy + Math.sin(angle) };
}

export function axialDistance(a: { q: number; r: number }, b: { q: number; r: number }): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export const TERRAIN_RESOURCE: Record<Terrain, Resource | null> = {
  woods: 'wandwood',
  quarry: 'runestone',
  meadows: 'feathers',
  gardens: 'herbs',
  caverns: 'crystals',
  mire: null,
};

/** Axial coords of a hexagonal board of the given radius, in reading order. */
export function hexagonCoords(radius: number): { q: number; r: number }[] {
  const out: { q: number; r: number }[] = [];
  for (let r = -radius; r <= radius; r++) {
    for (let q = -radius; q <= radius; q++) {
      if (Math.abs(q + r) <= radius) out.push({ q, r });
    }
  }
  return out;
}

/**
 * Builds the shared vertex/edge graph for a set of hex coordinates.
 * Terrain and numbers are filled in later by generateBoard.
 */
export function buildTopology(coords: { q: number; r: number }[]): Board {
  const hexes: Hex[] = [];
  const vertices: Vertex[] = [];
  const edges: Edge[] = [];
  const vertexByKey = new Map<string, number>();
  const edgeByKey = new Map<string, number>();

  const vertexAt = (x: number, y: number): number => {
    const key = `${Math.round(x * 1000)}:${Math.round(y * 1000)}`;
    let id = vertexByKey.get(key);
    if (id === undefined) {
      id = vertices.length;
      vertexByKey.set(key, id);
      vertices.push({ id, x, y, hexes: [], edges: [], neighbors: [], harbor: null });
    }
    return id;
  };

  coords.forEach(({ q, r }, hexId) => {
    const c = axialToPixel(q, r);
    const corners: number[] = [];
    for (let i = 0; i < 6; i++) {
      const p = hexCorner(c.x, c.y, i);
      const v = vertexAt(p.x, p.y);
      corners.push(v);
      vertices[v].hexes.push(hexId);
    }
    const sides: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 6];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      let id = edgeByKey.get(key);
      if (id === undefined) {
        id = edges.length;
        edgeByKey.set(key, id);
        edges.push({ id, vertices: [Math.min(a, b), Math.max(a, b)], hexes: [] });
        vertices[a].edges.push(id);
        vertices[b].edges.push(id);
        vertices[a].neighbors.push(b);
        vertices[b].neighbors.push(a);
      }
      edges[id].hexes.push(hexId);
      sides.push(id);
    }
    hexes.push({ id: hexId, q, r, terrain: 'mire', number: null, vertices: corners, edges: sides });
  });

  return { hexes, vertices, edges, harbors: [] };
}

/** Coastal edges (touching exactly one land hex), sorted clockwise around the center. */
export function coastalEdges(board: Board): number[] {
  const mid = (e: Edge) => {
    const [a, b] = e.vertices.map((v) => board.vertices[v]);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  return board.edges
    .filter((e) => e.hexes.length === 1)
    .sort((e1, e2) => {
      const m1 = mid(e1);
      const m2 = mid(e2);
      return Math.atan2(m1.y, m1.x) - Math.atan2(m2.y, m2.x);
    })
    .map((e) => e.id);
}

function isRed(n: number | null): boolean {
  return n === 6 || n === 8;
}

export function generateBoard(config: RulesConfig, rng: { rngState: number }): Board {
  const board = buildTopology(hexagonCoords(2));

  // Terrain
  const terrainList: Terrain[] = [];
  for (const [terrain, count] of Object.entries(config.terrainPool) as [Terrain, number][]) {
    for (let i = 0; i < count; i++) terrainList.push(terrain);
  }
  if (terrainList.length !== board.hexes.length) {
    throw new Error(`terrainPool has ${terrainList.length} tiles, board needs ${board.hexes.length}`);
  }
  const terrains = shuffle(rng, terrainList);
  board.hexes.forEach((h, i) => (h.terrain = terrains[i]));

  // Number tokens (retry until red numbers don't touch, if required)
  const producing = board.hexes.filter((h) => h.terrain !== 'mire');
  if (config.numberTokens.length !== producing.length) {
    throw new Error(`numberTokens has ${config.numberTokens.length} tokens, need ${producing.length}`);
  }
  for (let attempt = 0; attempt < 5000; attempt++) {
    const tokens = shuffle(rng, config.numberTokens);
    producing.forEach((h, i) => (h.number = tokens[i]));
    if (!config.separateRedNumbers || redNumbersSeparated(board)) break;
  }

  // Harbors: 9 around the coast, spaced 3-3-4 edges apart
  const coast = coastalEdges(board);
  const kinds: HarborKind[] = ['any', 'wandwood', 'any', 'runestone', 'feathers', 'any', 'herbs', 'crystals', 'any'];
  const harborKinds = config.shuffleHarbors ? shuffle(rng, kinds) : kinds;
  const gaps = [3, 3, 4, 3, 3, 4, 3, 3, 4];
  let pos = 1;
  harborKinds.forEach((kind, id) => {
    const edge = board.edges[coast[pos % coast.length]];
    const harbor: Harbor = {
      id,
      kind,
      ratio: kind === 'any' ? 3 : 2,
      edge: edge.id,
      vertices: edge.vertices,
    };
    board.harbors.push(harbor);
    for (const v of edge.vertices) board.vertices[v].harbor = id;
    pos += gaps[id];
  });

  return board;
}

export function redNumbersSeparated(board: Board): boolean {
  const reds = board.hexes.filter((h) => isRed(h.number));
  for (let i = 0; i < reds.length; i++) {
    for (let j = i + 1; j < reds.length; j++) {
      if (axialDistance(reds[i], reds[j]) === 1) return false;
    }
  }
  return true;
}
