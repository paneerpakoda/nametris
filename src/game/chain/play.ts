import { createPieceQueue, createSeededRandom, type RandomSource } from "../engine/bag";
import { HIDDEN_BOARD_ROWS, createEmptyBoard } from "../engine/board";
import { canPlacePiece } from "../engine/collision";
import {
  createBoardSession,
  reduceBoardSession,
  type BoardAction,
  type BoardSession,
} from "../engine/session";
import { spawnColumn, spawnRow } from "../config/gameplay";
import { getLevel } from "../engine/scoring";
import type { ActivePiece, Rotation } from "../model/types";
import {
  applyBank,
  buyNode,
  buyReroll,
  createOffers,
  depthValue,
  finishedShapePay,
  pickPowerUps,
  unlockNextShape,
  type ChainMeta,
  type PowerUpId,
  type ShapeOffer,
} from "./progress";
import {
  applyStamp,
  clampStampPiece,
  deriveShape,
  findLegalShapePlacement,
  pieceCoversThickCell,
  shapeCatalog,
  shapeIsReady,
  type LiveShape,
} from "./shapes";

export type ChainPhase = "play" | "place" | "between" | "shop" | "pause";

export interface FinishedShape {
  readonly depth: number;
  readonly optional: number;
  readonly thick: number;
}

export interface ChainState {
  readonly meta: ChainMeta;
  readonly board: BoardSession;
  readonly shape: LiveShape;
  readonly depth: number;
  readonly finished: readonly FinishedShape[];
  readonly phase: ChainPhase;
  readonly pausedFrom: "play" | "place" | null;
  readonly offers: readonly ShapeOffer[];
  readonly powerOffers: readonly PowerUpId[];
  readonly takenPower: readonly PowerUpId[];
  readonly charges: number;
  readonly clearCharges: boolean;
  readonly doubleLayers: boolean;
  readonly shapePiece: ActivePiece | null;
  readonly useStrong: boolean;
  readonly rerollUsed: boolean;
  readonly seed: number;
  readonly lost: boolean;
}

function easiestOwnedShape(ids: readonly string[]): string {
  return ids.reduce((best, id) => {
    const required = (shapeId: string) =>
      shapeCatalog
        .find((shape) => shape.id === shapeId)
        ?.cells.filter((cell) => cell.job === "required").length ??
      Number.POSITIVE_INFINITY;
    return required(id) < required(best) ? id : best;
  }, ids[0] ?? "ring");
}

export function startChain(meta: ChainMeta, seed: number): ChainState {
  const shapeId = easiestOwnedShape(meta.ownedShapeIds);
  const shape = deriveShape(shapeId, 1, null) ?? deriveShape("ring", 1, null);
  if (shape === null) {
    throw new Error("The opening shape could not be built.");
  }
  return {
    meta,
    board: freshBoard(createSeededRandom(seed + 17), 0),
    shape,
    depth: 1,
    finished: [],
    phase: "play",
    pausedFrom: null,
    offers: [],
    powerOffers: [],
    takenPower: [],
    charges: startingCharges(meta),
    clearCharges: false,
    doubleLayers: false,
    shapePiece: null,
    useStrong: false,
    rerollUsed: false,
    seed,
    lost: false,
  };
}

const practiceShape: LiveShape = {
  id: "practice",
  name: "Square",
  rows: 2,
  columns: 2,
  cells: [0, 1].flatMap((row) =>
    [0, 1].map((column) => ({
      row,
      column,
      job: "required" as const,
      thick: false,
      layers: 0,
    })),
  ),
};

export function armPracticeLine(state: ChainState): ChainState {
  const practice = beginPractice(state);
  const board = practice.board.board.map((row) => [...row]);
  const bottom = board[board.length - 1];
  if (bottom !== undefined) {
    for (let column = 0; column < bottom.length; column += 1) {
      if (column < spawnColumn || column > spawnColumn + 3) {
        bottom[column] = "T";
      }
    }
  }
  return {
    ...practice,
    board: {
      ...practice.board,
      board,
      activePiece: { type: "I", rotation: 0, row: 6, column: spawnColumn },
      transferCount: 0,
    },
  };
}

export function beginPractice(state: ChainState): ChainState {
  return {
    ...state,
    phase: "play",
    shape: practiceShape,
    shapePiece: null,
    pausedFrom: null,
    board: {
      ...state.board,
      board: createEmptyBoard(),
      activePiece: { type: "O", rotation: 0, row: 6, column: spawnColumn },
      linesCleared: 0,
      level: 1,
      transferCount: 0,
      score: 0,
      phase: "playing",
      gravityAccumulatorMilliseconds: 0,
      lockAccumulatorMilliseconds: 0,
      lockResetCount: 0,
    },
  };
}

export function notePracticeDrop(state: ChainState): ChainState {
  const ready =
    state.board.transferCount > 0
      ? state
      : {
          ...state,
          board: { ...state.board, transferCount: 1 },
        };
  return settlePractice(ready);
}

export function settlePractice(state: ChainState): ChainState {
  if (state.phase !== "play" || state.board.transferCount < 1) {
    return state;
  }
  const board = createEmptyBoard();
  const parkedRow = [6, HIDDEN_BOARD_ROWS].find((row) =>
    canPlacePiece(board, { ...state.board.activePiece, row }),
  );
  if (parkedRow === undefined) {
    return state;
  }
  return {
    ...state,
    board: {
      ...state.board,
      board,
      activePiece: { type: "O", rotation: 0, row: parkedRow, column: spawnColumn },
      gravityAccumulatorMilliseconds: 0,
      lockAccumulatorMilliseconds: 0,
    },
  };
}

export function finishPractice(state: ChainState): ChainState {
  const fresh = startChain(state.meta, state.seed + 41);
  return {
    ...fresh,
    meta: state.meta,
  };
}

export function playBoard(state: ChainState, action: BoardAction): ChainState {
  if (state.phase !== "play" || state.board.phase === "lost") {
    return state;
  }
  const before = state.board.linesCleared;
  const board = reduceBoardSession(state.board, action);
  let charges = state.charges;
  if (state.clearCharges && board.linesCleared - before >= 2) {
    charges += 1;
  }
  if (board.phase === "lost") {
    return { ...state, board, charges, phase: "shop", lost: true, shapePiece: null };
  }
  return { ...state, board, charges };
}

export function canShiftPiece(state: ChainState): boolean {
  return (
    state.phase === "play" &&
    state.board.phase === "playing" &&
    state.board.transferCount > 0
  );
}

export function routeToShape(state: ChainState): ChainState {
  if (!canShiftPiece(state)) {
    return state;
  }
  const placement =
    findLegalShapePlacement(state.shape, state.board.activePiece.type) ??
    clampStampPiece(state.shape, {
      type: state.board.activePiece.type,
      rotation: 0,
      row: 0,
      column: 0,
    });
  return {
    ...state,
    phase: "place",
    shapePiece: placement,
    useStrong: state.charges > 0,
  };
}

export function moveShapePiece(
  state: ChainState,
  rowDelta: number,
  columnDelta: number,
): ChainState {
  if (state.phase !== "place" || state.shapePiece === null) {
    return state;
  }
  return {
    ...state,
    shapePiece: clampStampPiece(state.shape, {
      ...state.shapePiece,
      row: state.shapePiece.row + rowDelta,
      column: state.shapePiece.column + columnDelta,
    }),
  };
}

export function rotateShapePiece(state: ChainState, direction: 1 | -1): ChainState {
  if (state.phase !== "place" || state.shapePiece === null) {
    return state;
  }
  const rotation = ((state.shapePiece.rotation + direction + 4) % 4) as Rotation;
  return {
    ...state,
    shapePiece: clampStampPiece(state.shape, { ...state.shapePiece, rotation }),
  };
}

export function toggleStrong(state: ChainState): ChainState {
  if (state.charges < 1) {
    return state;
  }
  return { ...state, useStrong: !state.useStrong };
}

export function lockShapePiece(state: ChainState): ChainState {
  if (state.phase !== "place" || state.shapePiece === null) {
    return state;
  }
  const strong = stampIsStrong(state, state.shapePiece);
  const shape = applyStamp(state.shape, state.shapePiece, strong);
  if (shape === null) {
    return state;
  }
  const spent =
    state.useStrong &&
    state.charges > 0 &&
    pieceCoversThickCell(state.shape, state.shapePiece)
      ? 1
      : 0;
  const board = consumePiece(state.board);
  const locked = {
    ...state,
    shape,
    board,
    charges: state.charges - spent,
    phase: "play" as const,
    shapePiece: null,
  };
  if (shapeIsReady(shape)) {
    return finishShape(locked);
  }
  if (board.phase === "lost") {
    return { ...locked, phase: "shop", lost: true };
  }
  return locked;
}

export function cancelShapePiece(state: ChainState): ChainState {
  if (state.phase !== "place") {
    return state;
  }
  return { ...state, phase: "play", shapePiece: null };
}

export function finishShape(state: ChainState): ChainState {
  if (
    state.phase !== "play" ||
    !shapeIsReady(state.shape) ||
    state.finished.length >= 4
  ) {
    return state;
  }
  const pay = finishedShapePay(state.shape, state.depth);
  const nextFinished = [
    ...state.finished,
    {
      depth: state.depth,
      optional: pay.shapePay - depthValue(state.depth),
      thick: pay.upgradePay,
    },
  ];
  if (nextFinished.length >= 4) {
    return bankRun({ ...state, finished: nextFinished, shapePiece: null });
  }
  const random = createSeededRandom(state.seed + nextFinished.length * 97);
  return {
    ...state,
    finished: nextFinished,
    offers: createOffers(state.meta.ownedShapeIds, state.depth + 1, random),
    powerOffers: pickPowerUps(
      state.meta.ownedNodes.includes("second-offer") ? 2 : 1,
      random,
    ),
    phase: "between",
    shapePiece: null,
    lost: false,
  };
}

export function rerollOffers(state: ChainState): ChainState {
  if (state.phase !== "between" || !state.meta.rerollOwned || state.rerollUsed) {
    return state;
  }
  const random = createSeededRandom(state.seed + 500 + state.finished.length);
  return {
    ...state,
    offers: createOffers(state.meta.ownedShapeIds, state.depth + 1, random),
    rerollUsed: true,
  };
}

export function chooseOffer(state: ChainState, index: number): ChainState {
  const offer = state.offers[index];
  if (state.phase !== "between" || offer === undefined) {
    return state;
  }
  const taken = state.takenPower;
  return {
    ...state,
    shape: offer.shape,
    depth: offer.depth,
    board: carryRunBoard(
      state.board,
      createSeededRandom(state.seed + offer.depth * 13),
    ),
    phase: "play",
    offers: [],
    powerOffers: [],
    doubleLayers: taken.includes("double-layers"),
    clearCharges: state.clearCharges || taken.includes("clear-charge"),
    charges: state.charges,
    takenPower: taken.filter((id) => id !== "double-layers" && id !== "next-strong"),
    shapePiece: null,
  };
}

export function skipPower(state: ChainState, id: PowerUpId): ChainState {
  if (state.phase !== "between" || !state.powerOffers.includes(id)) {
    return state;
  }
  return {
    ...state,
    powerOffers: state.powerOffers.filter((offer) => offer !== id),
  };
}

export function takePower(state: ChainState, id: PowerUpId): ChainState {
  if (
    state.phase !== "between" ||
    state.takenPower.includes(id) ||
    !state.powerOffers.includes(id)
  ) {
    return state;
  }
  return {
    ...state,
    takenPower: [...state.takenPower, id],
    powerOffers: state.powerOffers.filter((offer) => offer !== id),
    charges: state.charges + (id === "next-strong" ? 1 : 0),
    clearCharges: state.clearCharges || id === "clear-charge",
  };
}

export function bankNow(state: ChainState): ChainState {
  if (state.phase !== "between") {
    return state;
  }
  return bankRun(state);
}

export function purchaseReroll(state: ChainState): ChainState {
  const meta = buyReroll(state.meta);
  return meta === null ? state : { ...state, meta };
}

export function purchaseNode(state: ChainState, nodeId: string): ChainState {
  const meta = buyNode(state.meta, nodeId);
  return meta === null ? state : { ...state, meta };
}

export function purchaseShape(state: ChainState): ChainState {
  const meta = unlockNextShape(state.meta);
  return meta === null ? state : { ...state, meta };
}

export function togglePause(state: ChainState): ChainState {
  if (state.phase === "pause") {
    return { ...state, phase: state.pausedFrom ?? "play", pausedFrom: null };
  }
  if (state.phase === "play" || state.phase === "place") {
    return {
      ...state,
      phase: "pause",
      pausedFrom: state.phase,
    };
  }
  return state;
}

function bankRun(state: ChainState): ChainState {
  const meta = applyBank(
    state.meta,
    state.finished.map((shape) => shape.depth),
    state.finished.reduce((total, shape) => total + shape.optional, 0),
    state.finished.reduce((total, shape) => total + shape.thick, 0),
  );
  return {
    ...state,
    meta,
    phase: "shop",
    lost: false,
    offers: [],
    powerOffers: [],
    shapePiece: null,
  };
}

function startingCharges(meta: ChainMeta): number {
  return (
    (meta.ownedNodes.includes("strong-charge") ? 1 : 0) +
    (meta.ownedNodes.includes("strong-two") ? 1 : 0)
  );
}

function stampIsStrong(state: ChainState, piece: ActivePiece): boolean {
  if (state.doubleLayers) {
    return true;
  }
  return (
    state.useStrong && state.charges > 0 && pieceCoversThickCell(state.shape, piece)
  );
}

function carryRunBoard(previous: BoardSession, random: RandomSource): BoardSession {
  const next = freshBoard(random, previous.transferCount);
  return {
    ...next,
    score: previous.score,
    linesCleared: previous.linesCleared,
    level: getLevel(previous.linesCleared),
    fourLineClears: previous.fourLineClears,
    activeMilliseconds: previous.activeMilliseconds,
    maximumBoardStackHeight: previous.maximumBoardStackHeight,
  };
}

function freshBoard(random: RandomSource, transfers: number): BoardSession {
  return {
    ...createBoardSession(createPieceQueue(random, 12)),
    level: 1,
    transferCount: transfers,
  };
}

function consumePiece(board: BoardSession): BoardSession {
  const type = board.pieceQueue[0];
  if (type === undefined) {
    return { ...board, phase: "lost" };
  }
  const pieceQueue = board.pieceQueue.slice(1);
  const activePiece = {
    type,
    row: spawnRow,
    column: spawnColumn,
    rotation: 0 as const,
  };
  return {
    ...board,
    transferCount: Math.max(0, board.transferCount - 1),
    activePiece,
    nextPiece: pieceQueue[0] ?? type,
    pieceQueue,
    phase: canPlacePiece(board.board, activePiece) ? "playing" : "lost",
  };
}

export function previewStrong(state: ChainState): boolean {
  return state.shapePiece !== null && stampIsStrong(state, state.shapePiece);
}
