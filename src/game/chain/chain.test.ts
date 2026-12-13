import { describe, expect, it } from "vitest";

import { createSeededRandom } from "../engine/bag";
import { getPieceCells } from "../engine/pieces";
import {
  bankNow,
  armPracticeLine,
  beginPractice,
  cancelShapePiece,
  chooseOffer,
  finishPractice,
  lockShapePiece,
  moveShapePiece,
  notePracticeDrop,
  playBoard,
  purchaseShape,
  routeToShape,
  startChain,
} from "./play";
import {
  applyBank,
  availableNodes,
  buyNode,
  buyReroll,
  createChainMeta,
  createOffers,
  shapeUnlockCost,
  unlockNextShape,
} from "./progress";
import { chainStorageKey, readChainRun, writeChainRun } from "./storage";
import {
  applyStamp,
  cellCap,
  deriveShape,
  findLegalShapePlacement,
  shapeCatalog,
  shapeIsReady,
  stampFits,
  startingShapeIds,
} from "./shapes";
import type { PieceType } from "../model/types";

const marks = ["gaps", "required", "optional"] as const;

describe("chain shapes", () => {
  it("derives every shape through depth 4 on every mark", () => {
    for (const shape of shapeCatalog) {
      for (const mark of marks) {
        expect(deriveShape(shape.id, 4, mark)?.cells.length).toBeGreaterThan(0);
      }
    }
  });

  it("finds a starting stamp without searching the whole shape", () => {
    const shape = deriveShape("ring", 1, null);
    expect(shape).not.toBeNull();
    if (shape === null) {
      return;
    }
    const started = performance.now();
    const placement = findLegalShapePlacement(shape, "T");
    expect(performance.now() - started).toBeLessThan(40);
    expect(placement).not.toBeNull();
    if (placement === null) {
      return;
    }
    expect(stampFits(shape, placement)).toBe(true);
  });

  it("makes a deeper shape stricter", () => {
    const easy = deriveShape("ring", 1, null);
    const hard = deriveShape("ring", 4, "gaps");
    expect(easy).not.toBeNull();
    expect(hard).not.toBeNull();
    const easyOptional =
      easy?.cells.filter((cell) => cell.job === "optional").length ?? 0;
    const hardOptional =
      hard?.cells.filter((cell) => cell.job === "optional").length ?? 0;
    expect(hardOptional).toBeLessThan(easyOptional);
  });

  it("lets an ordinary stamp take one layer and a strong stamp take two", () => {
    const shape = deriveShape("cross", 1, null);
    expect(shape).not.toBeNull();
    if (shape === null) {
      return;
    }
    const types: readonly PieceType[] = ["I", "O", "T", "S", "Z", "J", "L"];
    const placement = types.flatMap((type) => {
      const hits = [];
      for (let row = -2; row < shape.rows; row += 1) {
        for (let column = -2; column < shape.columns; column += 1) {
          const candidate = { type, rotation: 0 as const, row, column };
          const coversThick = getPieceCells(candidate).some((cell) =>
            shape.cells.some(
              (target) =>
                target.thick &&
                target.row === cell.row &&
                target.column === cell.column,
            ),
          );
          if (coversThick && stampFits(shape, candidate)) {
            hits.push(candidate);
          }
        }
      }
      return hits;
    })[0];
    expect(placement).toBeDefined();
    if (placement === undefined) {
      return;
    }
    const covered = getPieceCells(placement).find((cell) =>
      shape.cells.some(
        (target) =>
          target.thick && target.row === cell.row && target.column === cell.column,
      ),
    );
    const strong = applyStamp(shape, placement, true);
    const ordinary = applyStamp(shape, placement, false);
    expect(strong).not.toBeNull();
    expect(ordinary).not.toBeNull();
    expect(covered).toBeDefined();
    if (covered === undefined || strong === null || ordinary === null) {
      return;
    }
    const strongLayers = strong.cells.find(
      (cell) => cell.row === covered.row && cell.column === covered.column,
    )?.layers;
    const ordinaryLayers = ordinary.cells.find(
      (cell) => cell.row === covered.row && cell.column === covered.column,
    )?.layers;
    expect(strongLayers).toBe(2);
    expect(ordinaryLayers).toBe(1);
  });

  it("discards the overhang and keeps the cells that land", () => {
    const shape = deriveShape("ring", 1, null);
    expect(shape).not.toBeNull();
    if (shape === null) {
      return;
    }
    const piece = { type: "O" as const, rotation: 0 as const, row: 1, column: 1 };
    const stamped = applyStamp(shape, piece, false);
    expect(stamped).not.toBeNull();
    if (stamped === null) {
      return;
    }
    const landed = stamped.cells.filter((cell) => cell.layers > 0);
    expect(landed.length).toBeGreaterThan(0);
    expect(landed.length).toBeLessThan(4);
    expect(landed.every((cell) => cell.job !== "gap")).toBe(true);
    expect(stamped.cells.find((cell) => cell.job === "gap")?.layers).toBe(0);
  });

  it("can send every piece onto an opening shape", () => {
    const types = ["I", "O", "T", "S", "Z", "J", "L"] as const;
    for (const id of ["ring", "cross", "steps"]) {
      const shape = deriveShape(id, 1, null);
      expect(shape).not.toBeNull();
      if (shape === null) {
        return;
      }
      for (const type of types) {
        const placement = findLegalShapePlacement(shape, type);
        expect(placement).not.toBeNull();
        if (placement === null) {
          return;
        }
        expect(applyStamp(shape, placement, false)).not.toBeNull();
      }
    }
  });
});

describe("chain play", () => {
  it("sends as soon as a shift is stored, wherever the piece is", () => {
    const state = startChain(createChainMeta(), 3);
    expect(routeToShape(state)).toBe(state);

    const spawned = {
      ...state,
      board: {
        ...state.board,
        transferCount: 1,
        activePiece: { type: "O" as const, rotation: 0 as const, row: 0, column: 3 },
      },
    };
    expect(routeToShape(spawned).phase).toBe("place");

    const low = {
      ...spawned,
      board: {
        ...spawned.board,
        activePiece: { type: "O" as const, rotation: 0 as const, row: 16, column: 3 },
      },
    };
    expect(routeToShape(low).phase).toBe("place");
  });

  it("spends a transfer only when the stamp locks", () => {
    let state = startChain(createChainMeta(), 3);
    state = {
      ...state,
      board: {
        ...state.board,
        transferCount: 1,
        activePiece: { type: "O", rotation: 0, row: 2, column: 3 },
      },
    };

    const routed = routeToShape(state);
    expect(routed.phase).toBe("place");
    expect(routed.board.transferCount).toBe(1);
    expect(routed.shapePiece).not.toBeNull();
    if (routed.shapePiece === null) {
      return;
    }
    expect(stampFits(routed.shape, routed.shapePiece)).toBe(true);
    const canceled = cancelShapePiece(routed);
    expect(canceled.phase).toBe("play");
    expect(canceled.board.transferCount).toBe(1);

    let placing = routeToShape(canceled);
    for (let step = 0; step < 12 && placing.shapePiece !== null; step += 1) {
      if (stampFits(placing.shape, placing.shapePiece)) {
        break;
      }
      placing = moveShapePiece(placing, 0, 1);
    }
    expect(placing.shapePiece).not.toBeNull();
    if (placing.shapePiece === null) {
      return;
    }
    expect(stampFits(placing.shape, placing.shapePiece)).toBe(true);
    const locked = lockShapePiece(placing);
    expect(locked.phase).toBe("play");
    expect(locked.board.transferCount).toBe(0);
    expect(locked.shapePiece).toBeNull();
  });

  it("moves to the next layout when the last required cells are filled", () => {
    let state = startChain(createChainMeta(), 3);
    const ring = deriveShape("ring", 1, null);
    expect(ring).not.toBeNull();
    if (ring === null) {
      return;
    }
    const open = new Set(["1:2", "1:3"]);
    state = {
      ...state,
      board: {
        ...state.board,
        transferCount: 1,
        activePiece: { type: "O", rotation: 0, row: 2, column: 3 },
      },
      shape: {
        ...ring,
        cells: ring.cells.map((cell) =>
          cell.job === "required" && !open.has(`${cell.row}:${cell.column}`)
            ? { ...cell, layers: cellCap(cell) }
            : cell,
        ),
      },
    };
    const placing = routeToShape(state);
    const piece = { type: "O" as const, rotation: 0 as const, row: 1, column: 1 };
    const locked = lockShapePiece({ ...placing, shapePiece: piece });
    expect(shapeIsReady(locked.shape)).toBe(true);
    expect(locked.phase).toBe("between");
  });

  it("drops one block in practice, then starts the real layout empty", () => {
    const practice = beginPractice(startChain(createChainMeta(), 4));
    expect(practice.shape.name).toBe("Square");
    expect(practice.shape.cells).toHaveLength(4);
    expect(
      practice.board.board.every((row) => row.every((cell) => cell === null)),
    ).toBe(true);

    const dropped = notePracticeDrop(playBoard(practice, { type: "hard-drop" }));
    expect(dropped.board.transferCount).toBe(1);
    expect(dropped.board.board.every((row) => row.every((cell) => cell === null))).toBe(
      true,
    );

    const locked = finishPractice(lockShapePiece(routeToShape(dropped)));
    expect(locked.phase).toBe("play");
    expect(locked.shape.name).toBe("Ring");
    expect(locked.shape.cells.every((cell) => cell.layers === 0)).toBe(true);
    expect(locked.board.board.every((row) => row.every((cell) => cell === null))).toBe(
      true,
    );
  });

  it("clears the lined-up practice row and stores a shift", () => {
    const armed = armPracticeLine(startChain(createChainMeta(), 4));
    expect(armed.board.activePiece.type).toBe("I");
    const dropped = playBoard(armed, { type: "hard-drop" });
    expect(dropped.board.linesCleared).toBe(1);
    expect(dropped.board.transferCount).toBe(1);
  });

  it("keeps the level earned from cleared lines into the next layout", () => {
    const state = startChain(createChainMeta(), 5);
    const progressed = {
      ...state,
      board: { ...state.board, linesCleared: 20, level: 3, score: 500 },
    };
    const moved = playBoard(progressed, { type: "move", columnDelta: -1 });
    expect(moved.board.level).toBe(3);
    expect(moved.board.linesCleared).toBe(20);

    const between = {
      ...progressed,
      phase: "between" as const,
      offers: createOffers(["ring", "cross", "steps"], 2, createSeededRandom(1)),
    };
    const next = chooseOffer(between, 0);
    expect(next.phase).toBe("play");
    expect(next.board.linesCleared).toBe(20);
    expect(next.board.level).toBe(3);
    expect(next.board.score).toBe(500);
    expect(next.board.board.every((row) => row.every((cell) => cell === null))).toBe(
      true,
    );
  });
});

describe("chain progress", () => {
  it("pays shape currency until the pool is full, then only upgrade currency", () => {
    let meta = createChainMeta();
    meta = applyBank(meta, [1, 2, 3, 4], 0, 2);
    expect(meta.shapePay).toBe(10);
    expect(meta.upgradePay).toBe(2);
    meta = { ...meta, ownedShapeIds: shapeCatalog.map((shape) => shape.id) };
    const full = applyBank(meta, [4], 3, 1);
    expect(full.shapePay).toBe(meta.shapePay);
    expect(full.upgradePay).toBe(3);
  });

  it("buys the reroll, the next shape, and a child node only after its parent", () => {
    let meta = applyBank(createChainMeta(), [1], 0, 1);
    const reroll = buyReroll(meta);
    expect(reroll?.rerollOwned).toBe(true);
    expect(reroll?.shapePay).toBe(0);
    meta = applyBank(reroll ?? meta, [1, 2, 3, 4], 0, 0);
    const unlocked = unlockNextShape(meta);
    expect(unlocked?.ownedShapeIds).toContain("fork");
    expect(buyNode(createChainMeta(), "strong-two")).toBeNull();
    const rooted = buyNode({ ...createChainMeta(), upgradePay: 1 }, "strong-charge");
    expect(rooted?.ownedNodes).toEqual(["strong-charge"]);
    expect(
      availableNodes({
        ...createChainMeta(),
        upgradePay: 2,
        ownedNodes: ["strong-charge"],
      }).map((node) => node.id),
    ).toEqual(["strong-two", "second-offer"]);
  });

  it("deals three marked shapes", () => {
    const offers = createOffers(["ring", "cross", "steps"], 2, createSeededRandom(4));
    expect(offers).toHaveLength(3);
    expect(new Set(offers.map((offer) => offer.mark))).toEqual(
      new Set(["gaps", "required", "optional"]),
    );
  });

  it("banks shape pay and unlocks the next layout only from the shop", () => {
    const state = {
      ...startChain(createChainMeta(), 2),
      phase: "between" as const,
      finished: [
        { depth: 1, optional: 0, thick: 0 },
        { depth: 2, optional: 0, thick: 0 },
        { depth: 3, optional: 0, thick: 0 },
        { depth: 4, optional: 0, thick: 0 },
      ],
    };
    const banked = bankNow(state);
    expect(banked.phase).toBe("shop");
    expect(banked.meta.ownedShapeIds).toEqual([...startingShapeIds]);
    expect(banked.meta.shapePay).toBe(10);
    const bought = purchaseShape(banked);
    expect(bought.meta.ownedShapeIds).toContain("fork");
    expect(bought.meta.shapePay).toBe(banked.meta.shapePay - shapeUnlockCost);
    expect(purchaseShape(bought).meta.shapePay).toBe(0);
  });

  it("reports a finished shape only when required cells are full", () => {
    const shape = deriveShape("ring", 1, null);
    expect(shape).not.toBeNull();
    if (shape === null) {
      return;
    }
    expect(shapeIsReady(shape)).toBe(false);
  });
});

describe("chain save", () => {
  it("restores an in-progress run, including sets and maps", () => {
    const state = startChain(createChainMeta(), 9);
    const mid = {
      ...state,
      depth: 2,
      charges: 1,
      board: { ...state.board, score: 40, linesCleared: 12, level: 2 },
    };
    writeChainRun(mid);
    const restored = readChainRun(1);
    expect(restored.depth).toBe(2);
    expect(restored.charges).toBe(1);
    expect(restored.board.score).toBe(40);
    expect(restored.board.level).toBe(2);
    expect(restored.board.distinctStencilPieceTypes).toBeInstanceOf(Set);
    expect(restored.board.stencil.mask).toBeInstanceOf(Set);
    expect(restored.board.stencil.filledCells).toBeInstanceOf(Map);
    expect(restored.seed).toBe(mid.seed);
  });

  it("starts a fresh run from an older meta-only save", () => {
    localStorage.setItem(
      chainStorageKey,
      JSON.stringify({
        ...createChainMeta(),
        shapePay: 4,
      }),
    );
    const restored = readChainRun(3);
    expect(restored.meta.shapePay).toBe(4);
    expect(restored.depth).toBe(1);
    expect(restored.phase).toBe("play");
    expect(restored.seed).toBe(3);
  });
});
