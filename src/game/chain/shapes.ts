import type { ActivePiece, PieceType, Rotation } from "../model/types";
import { getPieceCells } from "../engine/pieces";

export type CellJob = "required" | "optional" | "gap";
export type StrictnessMark = "gaps" | "required" | "optional";

export interface ShapeCell {
  readonly row: number;
  readonly column: number;
  readonly job: CellJob;
  readonly thick: boolean;
  readonly layers: number;
}

export interface LiveShape {
  readonly id: string;
  readonly name: string;
  readonly rows: number;
  readonly columns: number;
  readonly cells: readonly ShapeCell[];
}

interface BaseCell {
  readonly row: number;
  readonly column: number;
  readonly job: CellJob;
  readonly thick: boolean;
}

const rotations: readonly Rotation[] = [0, 1, 2, 3];

const catalogs: readonly { id: string; name: string; rows: readonly string[] }[] = [
  {
    id: "ring",
    name: "Ring",
    rows: [
      "OOOOOOOO",
      "ORRRRRRO",
      "OR....RO",
      "OR.GG.RO",
      "OR.GG.RO",
      "OR....RO",
      "ORRRRRRO",
      "OOOOOOOO",
    ],
  },
  {
    id: "cross",
    name: "Cross",
    rows: [
      "OOOOOOOO",
      "OOTTTTOO",
      "OOTTTTOO",
      "RRTTTTTR",
      "RRTTTTTR",
      "OOTTTTOO",
      "OOTTTTOO",
      "OOOOOOOO",
    ],
  },
  {
    id: "steps",
    name: "Steps",
    rows: [
      "OOOOOOOO",
      "RRRROOOO",
      ".RRRROOO",
      "..RRRROO",
      "...RRRRO",
      "G..RRRRR",
      "OG.RRRRR",
      "OOOOOOOO",
    ],
  },
  {
    id: "fork",
    name: "Fork",
    rows: [
      "OOOOOOOO",
      "ORR..RRO",
      "ORR..RRO",
      "OORRRROO",
      "OORRRROO",
      "OOORROOO",
      "OOORROOO",
      "OOOOOOOO",
    ],
  },
  {
    id: "gates",
    name: "Gates",
    rows: [
      "OOOOOOOO",
      "ORRGGRRO",
      "ORRRRRRO",
      "OGGGGGG O".replace(" ", ""),
      "ORRRRRRO",
      "ORRGGRRO",
      "OOOOOOOO",
      "OOOOOOOO",
    ],
  },
  {
    id: "snake",
    name: "Snake",
    rows: [
      "OOOOOOOO",
      "RRRRRROO",
      "OOOOORRO",
      "RRRRRRRO",
      "OROOOOOO",
      "ORRRRRRR",
      "OOOOOOOO",
      "OOOOOOOO",
    ],
  },
  {
    id: "frame",
    name: "Frame",
    rows: [
      "OOOOOOOO",
      "ORRRRRRO",
      "OROOOO RO".replace(" ", ""),
      "OROGGORO",
      "OROGGORO",
      "OROOOORO",
      "ORRRRRRO",
      "OOOOOOOO",
    ],
  },
  {
    id: "blocks",
    name: "Blocks",
    rows: [
      "OOOGGOOO",
      "ORROORRO",
      "ORROORRO",
      "GGORROGG",
      "GGORROGG",
      "ORROORRO",
      "ORROORRO",
      "OOOGGOOO",
    ],
  },
];

export const shapeCatalog = catalogs.map((entry) => ({
  id: entry.id,
  name: entry.name,
  rows: entry.rows.length,
  columns: entry.rows[0]?.length ?? 0,
  cells: parseRows(entry.rows),
}));

export const startingShapeIds = ["ring", "cross", "steps"] as const;
export const shapeUnlockOrder = shapeCatalog.map((shape) => shape.id);
export const shapePoolSize = shapeUnlockOrder.length;

export function shapeCellKey(cell: Pick<ShapeCell, "row" | "column">): string {
  return `${cell.row}:${cell.column}`;
}

export function cellCap(cell: Pick<ShapeCell, "thick">): number {
  return cell.thick ? 2 : 1;
}

export function cellFilled(cell: ShapeCell): boolean {
  return cell.layers >= cellCap(cell);
}

export function shapeIsReady(shape: LiveShape): boolean {
  return shape.cells
    .filter((cell) => cell.job === "required")
    .every((cell) => cellFilled(cell));
}

export function countFilledOptional(shape: LiveShape): number {
  return shape.cells.filter((cell) => cell.job === "optional" && cellFilled(cell))
    .length;
}

export function countFilledThick(shape: LiveShape): number {
  return shape.cells.filter((cell) => cell.thick && cellFilled(cell)).length;
}

export function deriveShape(
  id: string,
  depth: number,
  mark: StrictnessMark | null,
): LiveShape | null {
  const base = shapeCatalog.find((shape) => shape.id === id);
  if (base === undefined || depth < 1) {
    return null;
  }

  const cells: BaseCell[] = base.cells.map((cell) => ({ ...cell }));
  for (let step = 1; step < depth; step += 1) {
    if (!applyTrio(cells)) {
      return null;
    }
  }
  if (mark !== null && !applyMark(cells, mark)) {
    return null;
  }

  return {
    id,
    name: base.name,
    rows: base.rows,
    columns: base.columns,
    cells: cells.map((cell) => ({ ...cell, layers: 0 })),
  };
}

export function keptStampCells(
  shape: LiveShape,
  piece: ActivePiece,
): ReadonlySet<string> {
  const kept = new Set<string>();
  const byKey = new Map(shape.cells.map((cell) => [shapeCellKey(cell), cell]));
  for (const cell of getPieceCells(piece)) {
    const target = byKey.get(shapeCellKey(cell));
    if (target === undefined || target.job === "gap" || cellFilled(target)) {
      continue;
    }
    kept.add(shapeCellKey(cell));
  }
  return kept;
}

export function stampFits(shape: LiveShape, piece: ActivePiece): boolean {
  return keptStampCells(shape, piece).size > 0;
}

export function applyStamp(
  shape: LiveShape,
  piece: ActivePiece,
  strong: boolean,
): LiveShape | null {
  const kept = keptStampCells(shape, piece);
  if (kept.size === 0) {
    return null;
  }

  const nextCells = shape.cells.map((cell) => ({ ...cell }));
  const index = new Map(
    nextCells.map((cell, cellIndex) => [shapeCellKey(cell), cellIndex]),
  );
  for (const key of kept) {
    const cell = nextCells[index.get(key) ?? -1];
    if (cell === undefined) {
      continue;
    }
    const gain = cell.thick && strong ? 2 : 1;
    cell.layers = Math.min(cellCap(cell), cell.layers + gain);
  }

  return { ...shape, cells: nextCells };
}

export function findLegalShapePlacement(
  shape: LiveShape,
  type: PieceType,
): ActivePiece | null {
  let best: ActivePiece | null = null;
  let bestKept = 0;
  for (const rotation of rotations) {
    for (let row = -2; row < shape.rows; row += 1) {
      for (let column = -2; column < shape.columns; column += 1) {
        const candidate = { type, rotation, row, column };
        const kept = keptStampCells(shape, candidate).size;
        if (kept > bestKept) {
          best = candidate;
          bestKept = kept;
        }
        if (kept === 4) {
          return candidate;
        }
      }
    }
  }
  return best;
}

export function clampStampPiece(shape: LiveShape, piece: ActivePiece): ActivePiece {
  const cells = getPieceCells({ ...piece, row: 0, column: 0 });
  const minimumRow = Math.min(...cells.map(({ row }) => row));
  const maximumRow = Math.max(...cells.map(({ row }) => row));
  const minimumColumn = Math.min(...cells.map(({ column }) => column));
  const maximumColumn = Math.max(...cells.map(({ column }) => column));
  const bounds = {
    minimumRow: -maximumRow,
    maximumRow: shape.rows - 1 - minimumRow,
    minimumColumn: -maximumColumn,
    maximumColumn: shape.columns - 1 - minimumColumn,
  };
  const touches = (candidate: ActivePiece) =>
    getPieceCells(candidate).some(
      ({ row, column }) =>
        row >= 0 && row < shape.rows && column >= 0 && column < shape.columns,
    );
  const clamped = {
    ...piece,
    row: Math.min(bounds.maximumRow, Math.max(bounds.minimumRow, piece.row)),
    column: Math.min(
      bounds.maximumColumn,
      Math.max(bounds.minimumColumn, piece.column),
    ),
  };
  if (touches(clamped)) {
    return clamped;
  }
  let nearest = clamped;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (let row = bounds.minimumRow; row <= bounds.maximumRow; row += 1) {
    for (
      let column = bounds.minimumColumn;
      column <= bounds.maximumColumn;
      column += 1
    ) {
      const candidate = { ...piece, row, column };
      if (!touches(candidate)) {
        continue;
      }
      const distance =
        Math.abs(piece.row - candidate.row) + Math.abs(piece.column - candidate.column);
      if (distance < nearestDistance) {
        nearest = candidate;
        nearestDistance = distance;
      }
    }
  }
  return nearest;
}

function parseRows(rows: readonly string[]): readonly BaseCell[] {
  const cells: BaseCell[] = [];
  rows.forEach((line, row) => {
    [...line].forEach((symbol, column) => {
      if (symbol === ".") {
        return;
      }
      const job: CellJob =
        symbol === "G" ? "gap" : symbol === "O" ? "optional" : "required";
      cells.push({
        row,
        column,
        job,
        thick: symbol === "T",
      });
    });
  });
  return cells;
}

function optionalIndexes(cells: readonly BaseCell[]): number[] {
  return cells.flatMap((cell, index) => (cell.job === "optional" ? [index] : []));
}

function applyTrio(cells: BaseCell[]): boolean {
  const [gap, required, removed] = optionalIndexes(cells);
  const gapCell = gap === undefined ? undefined : cells[gap];
  const requiredCell = required === undefined ? undefined : cells[required];
  if (
    gap === undefined ||
    required === undefined ||
    removed === undefined ||
    gapCell === undefined ||
    requiredCell === undefined
  ) {
    return false;
  }
  cells[gap] = { ...gapCell, job: "gap", thick: false };
  cells[required] = { ...requiredCell, job: "required", thick: false };
  cells.splice(removed, 1);
  return true;
}

function applyMark(cells: BaseCell[], mark: StrictnessMark): boolean {
  const index = takeOptional(cells);
  const current = index === undefined ? undefined : cells[index];
  if (index === undefined || current === undefined) {
    return false;
  }
  if (mark === "optional") {
    cells.splice(index, 1);
    return true;
  }
  cells[index] = {
    ...current,
    job: mark === "gaps" ? "gap" : "required",
    thick: false,
  };
  return true;
}

function takeOptional(cells: readonly BaseCell[]): number | undefined {
  const index = cells.findIndex((cell) => cell.job === "optional");
  return index === -1 ? undefined : index;
}

export function pieceCoversThickCell(shape: LiveShape, piece: ActivePiece): boolean {
  const kept = keptStampCells(shape, piece);
  return shape.cells.some((cell) => cell.thick && kept.has(shapeCellKey(cell)));
}
