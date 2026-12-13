import type { RandomSource } from "../engine/bag";
import {
  countFilledOptional,
  countFilledThick,
  deriveShape,
  shapeCatalog,
  shapePoolSize,
  shapeUnlockOrder,
  startingShapeIds,
  type LiveShape,
  type StrictnessMark,
} from "./shapes";

export const shapeUnlockCost = 10;
export const rerollCost = 1;
export const depthPay = [1, 2, 3, 4] as const;

export type PowerUpId = "next-strong" | "double-layers" | "clear-charge";

export const powerUpLabels: Readonly<Record<PowerUpId, string>> = {
  "next-strong": "Next stamp is strong",
  "double-layers": "Next shape: ordinary stamps clear two layers",
  "clear-charge": "A double clear makes the next piece strong",
};

export interface UpgradeNode {
  readonly id: string;
  readonly parent: string | null;
  readonly cost: number;
  readonly label: string;
}

export const upgradeNodes: readonly UpgradeNode[] = [
  {
    id: "strong-charge",
    parent: null,
    cost: 1,
    label: "Start each run with one strong stamp",
  },
  {
    id: "strong-two",
    parent: "strong-charge",
    cost: 2,
    label: "Start each run with a second strong stamp",
  },
  {
    id: "second-offer",
    parent: "strong-charge",
    cost: 2,
    label: "A second power-up offer",
  },
];

export interface ChainMeta {
  readonly shapePay: number;
  readonly upgradePay: number;
  readonly ownedShapeIds: readonly string[];
  readonly rerollOwned: boolean;
  readonly ownedNodes: readonly string[];
}

export interface ShapeOffer {
  readonly shapeId: string;
  readonly name: string;
  readonly mark: StrictnessMark;
  readonly depth: number;
  readonly shape: LiveShape;
}

export function createChainMeta(): ChainMeta {
  return {
    shapePay: 0,
    upgradePay: 0,
    ownedShapeIds: [...startingShapeIds],
    rerollOwned: false,
    ownedNodes: [],
  };
}

export function depthValue(depth: number): number {
  return depthPay[depth - 1] ?? depthPay[depthPay.length - 1] ?? 1;
}

export function bankShapePay(depths: readonly number[], optionalCells: number): number {
  return depths.reduce((total, depth) => total + depthValue(depth), 0) + optionalCells;
}

export function applyBank(
  meta: ChainMeta,
  depths: readonly number[],
  optionalCells: number,
  thickCells: number,
): ChainMeta {
  const poolFull = meta.ownedShapeIds.length >= shapePoolSize;
  const shapePay = poolFull
    ? meta.shapePay
    : meta.shapePay + bankShapePay(depths, optionalCells);
  return {
    ...meta,
    shapePay,
    upgradePay: meta.upgradePay + thickCells,
  };
}

export function buyReroll(meta: ChainMeta): ChainMeta | null {
  if (meta.rerollOwned || meta.shapePay < rerollCost) {
    return null;
  }
  return {
    ...meta,
    rerollOwned: true,
    shapePay: meta.shapePay - rerollCost,
  };
}

export function unlockNextShape(meta: ChainMeta): ChainMeta | null {
  const nextId = shapeUnlockOrder.find((id) => !meta.ownedShapeIds.includes(id));
  if (nextId === undefined || meta.shapePay < shapeUnlockCost) {
    return null;
  }
  return {
    ...meta,
    shapePay: meta.shapePay - shapeUnlockCost,
    ownedShapeIds: [...meta.ownedShapeIds, nextId],
  };
}

export function availableNodes(meta: ChainMeta): readonly UpgradeNode[] {
  return upgradeNodes.filter((node) => {
    if (meta.ownedNodes.includes(node.id)) {
      return false;
    }
    if (node.parent !== null && !meta.ownedNodes.includes(node.parent)) {
      return false;
    }
    return meta.upgradePay >= node.cost;
  });
}

export function buyNode(meta: ChainMeta, nodeId: string): ChainMeta | null {
  const node = availableNodes(meta).find((entry) => entry.id === nodeId);
  if (node === undefined) {
    return null;
  }
  return {
    ...meta,
    upgradePay: meta.upgradePay - node.cost,
    ownedNodes: [...meta.ownedNodes, node.id],
  };
}

export function createOffers(
  ownedIds: readonly string[],
  depth: number,
  random: RandomSource,
): readonly ShapeOffer[] {
  const marks: readonly StrictnessMark[] = ["gaps", "required", "optional"];
  const shuffled = shuffle([...ownedIds], random);
  const offers: ShapeOffer[] = [];

  for (const shapeId of shuffled) {
    if (offers.length === 3) {
      break;
    }
    const mark = marks[offers.length];
    if (mark === undefined) {
      break;
    }
    const shape = deriveShape(shapeId, depth, mark);
    const base = shapeCatalog.find((entry) => entry.id === shapeId);
    if (shape === null || base === undefined) {
      continue;
    }
    offers.push({
      shapeId,
      name: base.name,
      mark,
      depth,
      shape,
    });
  }

  return offers;
}

export function pickPowerUps(
  count: number,
  random: RandomSource,
): readonly PowerUpId[] {
  const pool: PowerUpId[] = ["next-strong", "double-layers", "clear-charge"];
  return shuffle(pool, random).slice(0, count);
}

export function finishedShapePay(
  shape: LiveShape,
  depth: number,
): {
  readonly shapePay: number;
  readonly upgradePay: number;
} {
  return {
    shapePay: depthValue(depth) + countFilledOptional(shape),
    upgradePay: countFilledThick(shape),
  };
}

function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.min(index, Math.floor(Math.max(0, random()) * (index + 1)));
    const current = copy[index];
    const swap = copy[swapIndex];
    if (current !== undefined && swap !== undefined) {
      copy[index] = swap;
      copy[swapIndex] = current;
    }
  }
  return copy;
}
