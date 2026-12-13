import { BOARD_HEIGHT, BOARD_WIDTH } from "../engine/board";
import { startChain, type ChainPhase, type ChainState } from "./play";
import { createChainMeta, upgradeNodes, type ChainMeta } from "./progress";
import { shapeUnlockOrder, startingShapeIds } from "./shapes";

export const chainStorageKey = "nametris.chain";

const chainPhases: readonly ChainPhase[] = [
  "play",
  "place",
  "between",
  "shop",
  "pause",
];

export function readChainRun(seed: number): ChainState {
  try {
    const raw = localStorage.getItem(chainStorageKey);
    if (raw === null) {
      return startChain(createChainMeta(), seed);
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return startChain(createChainMeta(), seed);
    }
    if (parsed.version === 2) {
      const meta = sanitizeChainMeta(parsed.meta);
      const run = reviveRun(parsed.run, meta);
      return run ?? startChain(meta, seed);
    }
    return startChain(sanitizeChainMeta(parsed), seed);
  } catch {
    return startChain(createChainMeta(), seed);
  }
}

export function writeChainRun(state: ChainState): void {
  try {
    localStorage.setItem(
      chainStorageKey,
      JSON.stringify({
        version: 2,
        meta: state.meta,
        run: encode(state),
      }),
    );
  } catch {
    // A blocked store still leaves the in-memory run playable.
  }
}

function reviveRun(value: unknown, meta: ChainMeta): ChainState | null {
  const decoded = decode(value);
  if (!isChainState(decoded)) {
    return null;
  }
  return { ...decoded, meta };
}

function isChainState(value: unknown): value is ChainState {
  if (!isRecord(value)) {
    return false;
  }
  const phase = value.phase;
  const board = value.board;
  const shape = value.shape;
  if (typeof phase !== "string" || !chainPhases.includes(phase as ChainPhase)) {
    return false;
  }
  if (!isRecord(shape) || !Array.isArray(shape.cells)) {
    return false;
  }
  if (!isRecord(board) || !isBoardGrid(board.board)) {
    return false;
  }
  if (!(board.distinctStencilPieceTypes instanceof Set)) {
    return false;
  }
  if (!isRecord(board.stencil)) {
    return false;
  }
  if (
    !(board.stencil.mask instanceof Set) ||
    !(board.stencil.filledCells instanceof Map)
  ) {
    return false;
  }
  if (!isRecord(board.activePiece) || typeof board.activePiece.type !== "string") {
    return false;
  }
  if (!Array.isArray(board.pieceQueue) || typeof board.level !== "number") {
    return false;
  }
  if (typeof value.depth !== "number" || typeof value.seed !== "number") {
    return false;
  }
  if (typeof value.lost !== "boolean" || typeof value.charges !== "number") {
    return false;
  }
  if (!Array.isArray(value.finished) || !Array.isArray(value.offers)) {
    return false;
  }
  if (!Array.isArray(value.powerOffers) || !Array.isArray(value.takenPower)) {
    return false;
  }
  return true;
}

function isBoardGrid(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length === BOARD_HEIGHT &&
    value.every((row) => Array.isArray(row) && row.length === BOARD_WIDTH)
  );
}

function sanitizeChainMeta(value: unknown): ChainMeta {
  if (!isRecord(value)) {
    return createChainMeta();
  }
  const knownShapes = new Set<string>(shapeUnlockOrder);
  const knownNodes = new Set(upgradeNodes.map((node) => node.id));
  const storedShapes = Array.isArray(value.ownedShapeIds)
    ? value.ownedShapeIds.filter(
        (id): id is string => typeof id === "string" && knownShapes.has(id),
      )
    : [];
  const owned = new Set<string>([...startingShapeIds, ...storedShapes]);
  return {
    shapePay: count(value.shapePay),
    upgradePay: count(value.upgradePay),
    ownedShapeIds: shapeUnlockOrder.filter((id) => owned.has(id)),
    rerollOwned: value.rerollOwned === true,
    ownedNodes: Array.isArray(value.ownedNodes)
      ? value.ownedNodes.filter(
          (id): id is string => typeof id === "string" && knownNodes.has(id),
        )
      : [],
  };
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function encode(value: unknown): unknown {
  if (value instanceof Set) {
    return { __set: [...value].map((entry) => encode(entry)) };
  }
  if (value instanceof Map) {
    return {
      __map: [...value.entries()].map(([key, entry]) => [encode(key), encode(entry)]),
    };
  }
  if (Array.isArray(value)) {
    return value.map((entry) => encode(entry));
  }
  if (isRecord(value)) {
    const next: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      next[key] = encode(value[key]);
    }
    return next;
  }
  return value;
}

function decode(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => decode(entry));
  }
  if (!isRecord(value)) {
    return value;
  }
  if (Array.isArray(value.__set)) {
    return new Set(value.__set.map((entry) => decode(entry)));
  }
  if (Array.isArray(value.__map)) {
    return new Map(
      value.__map.map((entry) => {
        const pair = Array.isArray(entry) ? entry : [];
        return [decode(pair[0]), decode(pair[1])] as const;
      }),
    );
  }
  const next: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    next[key] = decode(value[key]);
  }
  return next;
}
