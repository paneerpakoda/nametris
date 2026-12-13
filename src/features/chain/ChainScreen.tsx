import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { CabinetShell } from "../../components/CabinetShell";
import { ControlDeck } from "../../components/ControlDeck";
import { KeyHint } from "../../components/KeyHint";
import { ShortcutLabel } from "../../components/ShortcutLabel";
import { maximumTransferCount } from "../../game/config/gameplay";
import { getGhostPiece } from "../../game/engine/session";
import { formatActiveTime } from "../../game/runtime/clock";
import {
  bankNow,
  beginPractice,
  canShiftPiece,
  cancelShapePiece,
  chooseOffer,
  finishPractice,
  lockShapePiece,
  moveShapePiece,
  notePracticeDrop,
  playBoard,
  purchaseNode,
  purchaseReroll,
  purchaseShape,
  rerollOffers,
  rotateShapePiece,
  routeToShape,
  skipPower,
  startChain,
  takePower,
  togglePause,
  toggleStrong,
  type ChainState,
} from "../../game/chain/play";
import {
  rerollCost,
  shapeUnlockCost,
  upgradeNodes,
  type PowerUpId,
} from "../../game/chain/progress";
import { readChainRun, writeChainRun } from "../../game/chain/storage";
import {
  cellCap,
  cellFilled,
  findLegalShapePlacement,
  keptStampCells,
  pieceCoversThickCell,
  shapeCatalog,
  shapePoolSize,
  shapeUnlockOrder,
  stampFits,
  type LiveShape,
  type StrictnessMark,
} from "../../game/chain/shapes";
import type { ActivePiece } from "../../game/model/types";
import { BoardGrid } from "../gameplay/BoardGrid";
import {
  LineClearFeedback,
  type LineClearFeedbackEvent,
} from "../gameplay/LineClearFeedback";
import { TransferRail } from "../gameplay/TransferRail";
import "../../styles/gameplay.css";
import "../../styles/onboarding.css";
import "../../styles/chain.css";

interface ChainScreenProps {
  readonly seed: number;
  readonly onNameGame: () => void;
  readonly onReset: () => void;
}

const introKey = "nametris.castIntro";

const markChoices: Readonly<
  Record<StrictnessMark, { title: string; tagline: string }>
> = {
  gaps: { title: "Easier", tagline: "One hole — less you must fill." },
  required: { title: "Harder", tagline: "One extra required cell." },
  optional: { title: "Less bonus", tagline: "One fewer optional cell to cash in." },
};

const powerBetweenWhy: Readonly<Record<PowerUpId, string>> = {
  "next-strong": "Your next shift fills a gold thick cell in one drop.",
  "double-layers": "On the next layout, stamps fully fill thick cells.",
  "clear-charge": "Clear two rows at once; the next shift becomes strong.",
};

const powerHelp: Readonly<Record<PowerUpId, { title: string; why: string }>> = {
  "next-strong": {
    title: "Strong stamp",
    why: "Your next shift fills a gold thick cell in one drop. On a layout with no thick cells, nothing changes.",
  },
  "double-layers": {
    title: "Double layers",
    why: "On the next layout, every stamp fills thick cells completely. Pick a layout that has thick cells or you will not see it.",
  },
  "clear-charge": {
    title: "Clear charge",
    why: "Clear two rows at once and the next shift becomes a strong stamp.",
  },
};

function PowerStatus({ state }: { readonly state: ChainState }) {
  const status = powerStatus(state);
  if (status === null) {
    return null;
  }
  return <strong className="chain-power-live">{status} </strong>;
}

function powerStatus(state: ChainState): string | null {
  if (state.doubleLayers) {
    return "Double layers is on. Thick cells fill in one stamp.";
  }
  if (state.charges > 0) {
    return `Strong stamp ready ×${state.charges}. It fills a gold thick cell in one drop.`;
  }
  if (state.clearCharges) {
    return "Clear two rows at once. The next shift becomes strong.";
  }
  return null;
}

type IntroMode = "ask" | "keys" | "teach" | "done";

const castKeys = [
  { keys: ["←", "→", "A", "D"], label: "Move" },
  { keys: ["↑", "X", "Z"], label: "Rotate" },
  { keys: ["↓", "S"], label: "Soft drop" },
  { keys: ["SPACE"], label: "Hard drop" },
  { keys: ["SHIFT"], label: "Stamp the piece onto the layout" },
  { keys: ["ENTER"], label: "Lock the stamp" },
  { keys: ["ESC"], label: "Cancel the stamp" },
  { keys: ["P"], label: "Pause" },
] as const;

function readIntroMode(): IntroMode {
  try {
    return localStorage.getItem(introKey) === "done" ? "done" : "ask";
  } catch {
    return "ask";
  }
}

export function ChainScreen({ seed, onNameGame, onReset }: ChainScreenProps) {
  const [salt, setSalt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dismissedCoach, setDismissedCoach] = useState<string | null>(null);
  const [lineClear, setLineClear] = useState<LineClearFeedbackEvent | null>(null);
  const [introMode, setIntroMode] = useState<IntroMode>(readIntroMode);
  const [keysNext, setKeysNext] = useState<"play" | "teach">("play");
  const [state, setState] = useState<ChainState>(() => readChainRun(seed));
  const shellRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  const helpOpenRef = useRef(false);
  const introRef = useRef(introMode);
  const pausedForHelp = useRef(false);
  const seenLines = useRef(state.board.linesCleared);
  const seenShifts = useRef(state.board.transferCount);
  const clearSerial = useRef(0);
  const handleKeyRef = useRef<(key: string) => void>(() => undefined);
  stateRef.current = state;
  helpOpenRef.current = helpOpen;
  introRef.current = introMode;

  const intro =
    introMode === "ask"
      ? "ask"
      : introMode === "keys"
        ? "keys"
        : introMode === "teach"
          ? state.phase === "place"
            ? "lock"
            : state.board.transferCount > 0
              ? "shift"
              : "clear"
          : null;

  function finishIntro() {
    try {
      localStorage.setItem(introKey, "done");
    } catch {
      // The lesson can end even if the browser blocks storage.
    }
    setIntroMode("done");
  }

  function continueFromKeys() {
    if (keysNext === "teach") {
      setIntroMode("teach");
      setState((current) => beginPractice(current));
      return;
    }
    finishIntro();
  }

  useEffect(() => {
    writeChainRun(state);
  }, [state]);

  useEffect(() => {
    shellRef.current?.focus();
  }, []);

  useEffect(() => {
    if (notice === null) {
      return;
    }
    const timeout = window.setTimeout(() => setNotice(null), 1600);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || event.key === "Tab") {
        return;
      }
      event.preventDefault();
      handleKeyRef.current(event.key);
    };
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);

  useEffect(() => {
    const lineDelta = state.board.linesCleared - seenLines.current;
    const shiftDelta = state.board.transferCount - seenShifts.current;
    seenLines.current = state.board.linesCleared;
    seenShifts.current = state.board.transferCount;
    if (lineDelta <= 0) {
      return;
    }
    if (lineDelta >= 2 && state.clearCharges) {
      setNotice("Two rows cleared. Your next shift is strong.");
    }
    clearSerial.current += 1;
    const stored = Math.max(0, shiftDelta);
    setLineClear({
      id: clearSerial.current,
      linesCleared: lineDelta,
      transfersStored: stored,
      transfersWasted: Math.max(0, lineDelta - stored),
      bankCount: state.board.transferCount,
    });
    const timeout = window.setTimeout(() => setLineClear(null), 1600);
    return () => window.clearTimeout(timeout);
  }, [state.board.linesCleared, state.board.transferCount, state.clearCharges]);

  useEffect(() => {
    if (
      introMode === "ask" ||
      introMode === "keys" ||
      introMode === "teach" ||
      state.phase !== "play" ||
      state.board.phase !== "playing"
    ) {
      return;
    }
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = now - previous;
      previous = now;
      setState((current) =>
        current.phase === "play"
          ? playBoard(current, { type: "tick", elapsedMilliseconds: elapsed })
          : current,
      );
    }, 50);
    return () => window.clearInterval(timer);
  }, [introMode, state.phase, state.board.phase]);

  function update(change: (current: ChainState) => ChainState) {
    setState(change);
  }

  function onDeck(key: string) {
    handleKey(key);
  }

  function closeHelp() {
    setHelpOpen(false);
    if (pausedForHelp.current) {
      pausedForHelp.current = false;
      update(togglePause);
    }
  }

  function openHelp() {
    if (stateRef.current.phase === "play" || stateRef.current.phase === "place") {
      pausedForHelp.current = true;
      update(togglePause);
    }
    setHelpOpen(true);
  }

  function handleKey(key: string) {
    const lowered = key.toLowerCase();
    if (introRef.current === "ask") {
      return;
    }
    if (introRef.current === "keys") {
      if (lowered === "enter") {
        continueFromKeys();
      }
      return;
    }
    if (helpOpenRef.current) {
      if (lowered === "escape" || lowered === "p") {
        closeHelp();
      }
      return;
    }
    const phase = stateRef.current.phase;
    if (phase === "pause") {
      if (lowered === "escape" || lowered === "p") {
        update(togglePause);
      }
      return;
    }
    if (phase === "between") {
      if (key === "1" || key === "2" || key === "3") {
        update((current) => chooseOffer(current, Number(key) - 1));
      } else if (lowered === "b") {
        update(bankNow);
      } else if (lowered === "r") {
        update(rerollOffers);
      }
      return;
    }
    if (phase === "shop") {
      return;
    }
    if (introRef.current === "teach") {
      if (phase === "place") {
        if (lowered === "enter" || key === " ") {
          tryLock();
        }
        return;
      }
      if (phase === "play" && stateRef.current.board.transferCount > 0) {
        if (lowered === "shift") {
          update(routeToShape);
        } else if (lowered === "p" || lowered === "escape") {
          update(togglePause);
        }
        return;
      }
      if (phase === "play") {
        if (key === " ") {
          update((current) =>
            notePracticeDrop(playBoard(current, { type: "hard-drop" })),
          );
        } else if (lowered === "p" || lowered === "escape") {
          update(togglePause);
        }
        return;
      }
    }
    if (phase === "place") {
      if (lowered === "arrowleft" || lowered === "a") {
        update((current) => moveShapePiece(current, 0, -1));
      } else if (lowered === "arrowright" || lowered === "d") {
        update((current) => moveShapePiece(current, 0, 1));
      } else if (lowered === "arrowup" || lowered === "w") {
        update((current) => moveShapePiece(current, -1, 0));
      } else if (lowered === "arrowdown" || lowered === "s") {
        update((current) => moveShapePiece(current, 1, 0));
      } else if (lowered === "x") {
        update((current) => rotateShapePiece(current, 1));
      } else if (lowered === "z") {
        update((current) => rotateShapePiece(current, -1));
      } else if (lowered === "enter" || key === " ") {
        tryLock();
      } else if (lowered === "escape") {
        update(cancelShapePiece);
      } else if (lowered === "f") {
        update(toggleStrong);
      }
      return;
    }
    if (lowered === "shift") {
      const current = stateRef.current;
      if (current.phase !== "play") {
        return;
      }
      if (current.board.transferCount < 1) {
        setNotice("Clear a line to earn a shift.");
        return;
      }
      update((state) => {
        queueMicrotask(() => setNotice(null));
        return routeToShape(state);
      });
      return;
    }
    if (lowered === "arrowleft" || lowered === "a") {
      update((current) => playBoard(current, { type: "move", columnDelta: -1 }));
    } else if (lowered === "arrowright" || lowered === "d") {
      update((current) => playBoard(current, { type: "move", columnDelta: 1 }));
    } else if (lowered === "arrowdown" || lowered === "s") {
      update((current) => playBoard(current, { type: "soft-drop" }));
    } else if (key === " ") {
      update((current) => playBoard(current, { type: "hard-drop" }));
    } else if (lowered === "arrowup" || lowered === "x") {
      update((current) =>
        playBoard(current, { type: "rotate", direction: "clockwise" }),
      );
    } else if (lowered === "z") {
      update((current) =>
        playBoard(current, { type: "rotate", direction: "counterclockwise" }),
      );
    } else if (lowered === "p" || lowered === "escape") {
      update(togglePause);
    }
  }

  function tryLock() {
    update((current) => {
      const piece = current.shapePiece;
      const hitThick = piece !== null && pieceCoversThickCell(current.shape, piece);
      const next = lockShapePiece(current);
      if (next === current) {
        queueMicrotask(() => setNotice("Move the stamp onto open cells."));
      } else if (introRef.current === "teach") {
        queueMicrotask(finishIntro);
        return finishPractice(next);
      } else if (current.doubleLayers && hitThick) {
        queueMicrotask(() => setNotice("Double layers filled the thick cells."));
      } else if (current.doubleLayers) {
        queueMicrotask(() =>
          setNotice("Double layers is on, but that piece missed the thick cells."),
        );
      } else if (current.useStrong && current.charges > 0 && hitThick) {
        queueMicrotask(() => setNotice("Strong stamp filled the thick cells."));
      } else if (current.useStrong && current.charges > 0) {
        queueMicrotask(() =>
          setNotice("Strong stamp kept. That piece missed the thick cells."),
        );
      }
      return next;
    });
  }

  useLayoutEffect(() => {
    handleKeyRef.current = handleKey;
  });

  function startNext() {
    const nextSalt = salt + 1;
    setSalt(nextSalt);
    setState(startChain(state.meta, seed + nextSalt * 1009));
  }

  const deckPhase =
    state.phase === "place"
      ? "placing-stencil"
      : state.phase === "pause"
        ? "paused"
        : "playing";
  const canShift = canShiftPiece(state);
  const canLock =
    state.phase === "place" &&
    state.shapePiece !== null &&
    stampFits(state.shape, state.shapePiece);
  const ghost = getGhostPiece(state.board.board, state.board.activePiece);
  const requiredCells = state.shape.cells.filter((cell) => cell.job === "required");
  const requiredFilled = requiredCells.filter((cell) => cellFilled(cell)).length;
  const optionalFilled = state.shape.cells.filter(
    (cell) => cell.job === "optional" && cellFilled(cell),
  ).length;
  const thickCells = state.shape.cells.filter((cell) => cell.thick);
  const completion =
    requiredCells.length === 0
      ? 100
      : Math.round((requiredFilled / requiredCells.length) * 100);
  const kept =
    state.shapePiece === null ? 0 : keptStampCells(state.shape, state.shapePiece).size;
  const bankFull = state.board.transferCount >= maximumTransferCount;
  const lesson = intro === "clear" || intro === "shift" || intro === "lock";
  const lessonLine =
    intro === "clear"
      ? { title: "Press Space", detail: "The block falls.", key: "SPACE" }
      : intro === "shift"
        ? {
            title: "Press Shift",
            detail: "It jumps onto the blue squares.",
            key: "SHIFT",
          }
        : intro === "lock"
          ? {
              title: "Press Enter",
              detail: "The blue squares stay filled.",
              key: "ENTER",
            }
          : null;
  const lessonLanding =
    intro === "shift"
      ? findLegalShapePlacement(state.shape, state.board.activePiece.type)
      : null;
  const coach = lesson
    ? null
    : state.phase === "place"
      ? { kind: "place", title: "Look at the layout." }
      : bankFull
        ? { kind: "full", title: "Send one before you clear again." }
        : canShift
          ? { kind: "ready", title: "Shift sends this piece." }
          : null;
  const showCoach = coach !== null && dismissedCoach !== coach.kind;

  return (
    <CabinetShell
      screenLabel="Cast display"
      screenClassName="chain-cabinet-screen"
      controlDeck={
        <ControlDeck
          phase={helpOpen ? "paused" : deckPhase}
          canRoute={canShift}
          canLock={canLock}
          shiftReady={canShift}
          onInput={helpOpen ? undefined : onDeck}
        />
      }
    >
      <div
        className={`chain-shell${canShift ? " is-shift-ready" : ""}${
          intro === "ask" ||
          intro === "keys" ||
          state.phase === "pause" ||
          helpOpen ||
          state.phase === "between" ||
          state.phase === "shop"
            ? " is-covered"
            : ""
        }`}
        ref={shellRef}
        tabIndex={0}
      >
        <header className="chain-top">
          <div className="chain-lockup">
            <strong>Cast</strong>
            <span>
              Shape {state.depth} of 4 · {state.shape.name}
            </span>
          </div>
          {showCoach && coach !== null ? (
            <aside
              className="run-guidance"
              data-kind={coach.kind === "full" ? "transfer-cap" : undefined}
              aria-label="Current guidance"
            >
              <span aria-hidden="true">◆</span>
              <strong>{coach.title}</strong>
              <button
                type="button"
                aria-label="Dismiss guidance"
                onClick={() => setDismissedCoach(coach.kind)}
              >
                ×
              </button>
            </aside>
          ) : (
            <span />
          )}
          <div className="chain-top-actions">
            <button type="button" className="chain-text-button" onClick={onNameGame}>
              Name game
            </button>
          </div>
        </header>
        <div className={`chain-play${lesson ? ` is-lesson is-lesson-${intro}` : ""}`}>
          {lessonLine !== null && (
            <div className="chain-lesson-banner" role="status" aria-live="polite">
              <p className="chain-lesson-kicker">Practice</p>
              <h2 className="chain-lesson-title">{lessonLine.title}</h2>
              <p className="chain-lesson-detail">{lessonLine.detail}</p>
              <p className="chain-lesson-keys">
                <KeyHint wide>{lessonLine.key}</KeyHint>
              </p>
            </div>
          )}
          <section className="board-panel" aria-label="Line board">
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">
                  {intro === "clear" || intro === "shift"
                    ? "Do this"
                    : "01 / Clear lines"}
                </p>
                <h2>
                  {intro === "clear"
                    ? "Press Space"
                    : intro === "shift"
                      ? "Press Shift"
                      : "Tetris board"}
                </h2>
              </div>
            </div>
            <div className="board-fit">
              <BoardGrid
                board={state.board.board}
                activePiece={state.board.activePiece}
                ghostPiece={ghost}
                shiftReady={canShift}
                showRouteZone={false}
              />
            </div>
            {lineClear !== null && (
              <div className="board-feedback">
                <LineClearFeedback
                  key={lineClear.id}
                  event={lineClear}
                  singular="SHIFT"
                  plural="SHIFTS"
                />
              </div>
            )}
          </section>
          <TransferRail
            transferCount={state.board.transferCount}
            nextPiece={state.board.nextPiece}
            railLabel="Shifts and next piece"
            countLabel="SHIFTS"
            onTouchSend={() => onDeck("Shift")}
          />
          <section className="chain-side" aria-label={`${state.shape.name} shape`}>
            <div className="chain-side-toolbar">
              <span>Layout</span>
              <button
                type="button"
                className="help-button"
                aria-label="Open controls help"
                onClick={openHelp}
              >
                ? Help
              </button>
            </div>
            <div className="chain-shape-heading">
              <div>
                <p className="panel-kicker">
                  {intro === "clear"
                    ? "After that"
                    : intro === "shift" || intro === "lock"
                      ? "Do this"
                      : "02 / Fill the layout"}
                </p>
                <h2>
                  {intro === "clear"
                    ? "Four squares"
                    : intro === "shift"
                      ? "Press Shift"
                      : intro === "lock"
                        ? "Press Enter"
                        : state.phase === "place"
                          ? `Place the ${state.shapePiece?.type ?? "piece"}`
                          : state.shape.name}
                </h2>
              </div>
              <strong className="completion-value">{completion}%</strong>
            </div>
            <div
              className="completion-track"
              role="progressbar"
              aria-label="Required cells filled"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={completion}
              aria-valuetext={`${requiredFilled} of ${requiredCells.length} required cells filled`}
            >
              <span className="completion-fill" style={{ width: `${completion}%` }} />
            </div>
            <ul className="chain-legend">
              <li>
                <i className="chain-swatch is-required" />
                Required {requiredFilled}/{requiredCells.length}
              </li>
              <li>
                <i className="chain-swatch is-optional" />
                Optional {optionalFilled}
              </li>
              <li>
                <i className="chain-swatch is-gap" />
                Gap
              </li>
              <li>
                <i className="chain-swatch is-thick" />
                Thick {thickCells.length}
              </li>
            </ul>
            <ShapeView shape={state.shape} piece={lessonLanding ?? state.shapePiece} />
            {state.phase === "place" ? (
              <div className="stencil-actions">
                <p className="chain-action-copy">
                  {state.doubleLayers
                    ? `${kept} on the layout · double`
                    : state.useStrong
                      ? `${kept} on the layout · strong`
                      : `${kept} on the layout`}
                </p>
                <div className="stencil-action-buttons">
                  {state.charges > 0 && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => update(toggleStrong)}
                    >
                      {state.useStrong ? "Strong on" : "Strong"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary-button has-shortcut"
                    onClick={() => onDeck("Escape")}
                  >
                    <ShortcutLabel label="Cancel" keys={["Esc"]} />
                  </button>
                  <button
                    type="button"
                    className="primary-button compact has-shortcut"
                    onClick={() => onDeck("Enter")}
                    disabled={!canLock}
                  >
                    <ShortcutLabel label="Lock" keys={["Enter"]} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="stencil-actions">
                <p className="chain-action-copy">
                  {notice ??
                    (state.board.transferCount === 0
                      ? "No shift yet"
                      : "Ready to send")}
                </p>
                <div className="stencil-action-buttons">
                  <button
                    type="button"
                    className={canShift ? "route-button has-shortcut" : "route-button"}
                    onClick={() => onDeck("Shift")}
                    disabled={!canShift}
                  >
                    {state.board.transferCount === 0 ? (
                      "Clear a row first"
                    ) : (
                      <ShortcutLabel label="Send" keys={["Shift"]} />
                    )}
                  </button>
                </div>
              </div>
            )}
            <div className="metric-strip" aria-label="Game metrics">
              <div className="metric">
                <span>Score</span>
                <strong>{state.board.score.toLocaleString()}</strong>
              </div>
              <div className="metric">
                <span>Lines</span>
                <strong>{state.board.linesCleared}</strong>
              </div>
            </div>
            <p className="chain-quiet-stats">
              <PowerStatus state={state} />
              Time {formatActiveTime(state.board.activeMilliseconds)} · Level{" "}
              {state.board.level} · Shape pay {state.meta.shapePay} · Upgrade pay{" "}
              {state.meta.upgradePay} · Layouts {state.meta.ownedShapeIds.length}/
              {shapePoolSize}
            </p>
          </section>
        </div>
        {state.phase === "between" && (
          <BetweenOverlay
            state={state}
            onChoose={(index) => update((current) => chooseOffer(current, index))}
            onTake={(id) => update((current) => takePower(current, id))}
            onSkip={(id) => update((current) => skipPower(current, id))}
            onReroll={() => update(rerollOffers)}
            onBank={() => update(bankNow)}
          />
        )}
        {state.phase === "shop" && (
          <ShopOverlay
            state={state}
            onBuyShape={() => update(purchaseShape)}
            onBuyReroll={() => update(purchaseReroll)}
            onBuyNode={(id) => update((current) => purchaseNode(current, id))}
            onStart={startNext}
          />
        )}
        {helpOpen && <CastHelp onClose={closeHelp} />}
        {intro === "ask" && (
          <div
            className="chain-intro"
            role="dialog"
            aria-modal="true"
            aria-label="Have you played Tetris?"
          >
            <div className="chain-intro-ask">
              <h2>Have you played Tetris?</h2>
              <div className="chain-intro-choices">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    setKeysNext("play");
                    setIntroMode("keys");
                  }}
                >
                  Yes, start
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setKeysNext("teach");
                    setIntroMode("keys");
                  }}
                >
                  Not yet
                </button>
              </div>
            </div>
          </div>
        )}
        {intro === "keys" && (
          <div className="chain-intro is-keys">
            <section
              className="how-it-works"
              role="dialog"
              aria-modal="true"
              aria-labelledby="cast-keys-title"
            >
              <p className="panel-kicker">How it works</p>
              <h2 id="cast-keys-title">The keys</h2>
              <ul className="how-it-works-keys">
                {castKeys.map((row) => (
                  <li key={row.label}>
                    <span>
                      {row.keys.map((key) => (
                        <KeyHint key={key} wide={key.length > 2}>
                          {key}
                        </KeyHint>
                      ))}
                    </span>
                    {row.label}
                  </li>
                ))}
              </ul>
              <div className="how-it-works-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={continueFromKeys}
                >
                  Skip
                </button>
                <button
                  type="button"
                  className="primary-button compact"
                  onClick={continueFromKeys}
                >
                  {keysNext === "teach" ? "Practice" : "Play"}
                </button>
              </div>
            </section>
          </div>
        )}
        {state.phase === "pause" &&
          !helpOpen &&
          intro !== "ask" &&
          intro !== "keys" && (
            <div className="game-overlay" role="dialog" aria-label="Game paused">
              <p className="panel-kicker">Take a breath</p>
              <h2>Game paused</h2>
              <p>Your stack is waiting.</p>
              <div className="overlay-actions">
                <button
                  type="button"
                  className="primary-button compact"
                  onClick={() => update(togglePause)}
                >
                  Resume game
                </button>
                <button type="button" className="secondary-button" onClick={onReset}>
                  Reset game
                </button>
              </div>
            </div>
          )}
      </div>
    </CabinetShell>
  );
}

function ShapeView({
  shape,
  piece,
}: {
  readonly shape: LiveShape;
  readonly piece: ActivePiece | null;
}) {
  const preview = new Set(piece === null ? [] : keptStampCells(shape, piece));
  const style = {
    "--shape-columns": shape.columns,
    "--shape-rows": shape.rows,
  } as CSSProperties;
  return (
    <div className="chain-shape-frame">
      <div
        className="chain-shape-grid"
        style={style}
        role="grid"
        aria-label={`${shape.name} cells`}
      >
        {shape.cells.map((cell) => {
          const key = `${cell.row}:${cell.column}`;
          const full = cellFilled(cell);
          const jobClass =
            cell.job === "gap"
              ? "is-gap"
              : cell.job === "optional"
                ? "is-optional"
                : "is-required";
          return (
            <span
              key={key}
              role="gridcell"
              className={`chain-cell ${jobClass}${full ? " is-full" : ""}${
                cell.thick ? " is-thick" : ""
              }${preview.has(key) && !full ? " is-preview" : ""}`}
              style={{ gridRow: cell.row + 1, gridColumn: cell.column + 1 }}
              title={
                cell.thick
                  ? `${cell.job}, ${cell.layers}/${cellCap(cell)} layers`
                  : cell.job
              }
            />
          );
        })}
      </div>
    </div>
  );
}

function BetweenOverlay({
  state,
  onChoose,
  onTake,
  onSkip,
  onReroll,
  onBank,
}: {
  readonly state: ChainState;
  readonly onChoose: (index: number) => void;
  readonly onTake: (id: PowerUpId) => void;
  readonly onSkip: (id: PowerUpId) => void;
  readonly onReroll: () => void;
  readonly onBank: () => void;
}) {
  const layoutNumber = state.finished.length;
  const nextLayout = layoutNumber + 1;
  return (
    <div className="chain-overlay chain-between">
      <header className="chain-between-lead">
        <p className="panel-kicker">
          {layoutNumber} of 4 filled · you finished {state.shape.name}
        </p>
        <h2>How hard should layout {nextLayout} be?</h2>
        <p className="chain-between-lede">
          Pick one card. Each is a layout with a different difficulty tweak — not a
          power-up.
        </p>
      </header>
      <div className="chain-between-body">
        <p className="chain-between-step">1 · Pick the next layout</p>
        <div className="chain-offers">
          {state.offers.map((offer, index) => {
            const choice = markChoices[offer.mark];
            return (
              <article className="chain-offer" key={`${offer.shapeId}-${offer.mark}`}>
                <p className="chain-offer-mark">{choice.title}</p>
                <h3 className="chain-offer-name">{offer.name}</h3>
                <p className="chain-offer-tagline">{choice.tagline}</p>
                <ShapeView shape={offer.shape} piece={null} />
                <button
                  type="button"
                  className="chain-choice is-primary"
                  onClick={() => onChoose(index)}
                >
                  Play {offer.name}
                </button>
              </article>
            );
          })}
        </div>
        <section className="chain-bonus-card" aria-labelledby="chain-bonus-heading">
          <p className="chain-between-step" id="chain-bonus-heading">
            2 · Optional bonus (separate from the layout)
          </p>
          {state.powerOffers.length === 0 ? (
            <p className="chain-bonus-empty">
              {state.takenPower.length === 0
                ? "No bonus offered this stop."
                : `Bonus armed: ${state.takenPower.map((id) => powerHelp[id].title).join(", ")}. It kicks in after you pick a layout.`}
            </p>
          ) : (
            state.powerOffers.map((id) => {
              const help = powerHelp[id];
              return (
                <div className="chain-bonus-offer" key={id}>
                  <h3 className="chain-bonus-title">{help.title}</h3>
                  <p className="chain-bonus-detail">{powerBetweenWhy[id]}</p>
                  <div className="chain-bonus-actions">
                    <button
                      type="button"
                      className="chain-choice is-primary"
                      onClick={() => onTake(id)}
                    >
                      Take bonus
                    </button>
                    <button
                      type="button"
                      className="chain-choice"
                      onClick={() => onSkip(id)}
                    >
                      Skip bonus
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>
        <section className="chain-reroll-card">
          <h3 className="chain-reroll-title">Want different layout previews?</h3>
          <p className="chain-reroll-detail">
            Show three new layout cards. The optional bonus above does not change.
          </p>
          <button
            type="button"
            className="chain-choice"
            onClick={onReroll}
            disabled={!state.meta.rerollOwned || state.rerollUsed}
          >
            {state.meta.rerollOwned
              ? state.rerollUsed
                ? "Already used this stop"
                : "Show three new layouts"
              : "Get this in the shop after a run (1 shape pay)"}
          </button>
        </section>
      </div>
      <footer className="chain-between-foot">
        <button type="button" className="chain-text-button" onClick={onBank}>
          End run and open shop
        </button>
      </footer>
    </div>
  );
}

function ShopOverlay({
  state,
  onBuyShape,
  onBuyReroll,
  onBuyNode,
  onStart,
}: {
  readonly state: ChainState;
  readonly onBuyShape: () => void;
  readonly onBuyReroll: () => void;
  readonly onBuyNode: (id: string) => void;
  readonly onStart: () => void;
}) {
  const poolFull = state.meta.ownedShapeIds.length >= shapePoolSize;
  const nextShapeId = shapeUnlockOrder.find(
    (id) => !state.meta.ownedShapeIds.includes(id),
  );
  const nextShape = shapeCatalog.find((shape) => shape.id === nextShapeId);
  const owned = new Set(state.meta.ownedNodes);
  const required = state.shape.cells.filter((cell) => cell.job === "required");
  const requiredFilled = required.filter((cell) => cellFilled(cell)).length;
  const won = !state.lost && state.finished.length >= 4;
  const headline = state.lost
    ? "You topped out"
    : won
      ? "You filled four layouts"
      : "You stopped the run";
  const detail = state.lost
    ? `A new piece appeared at the top and those cells were already full, so the run ended. You were on layout ${state.depth} of 4.`
    : won
      ? "That is the win. The shop below is only what you earned."
      : `You filled ${state.finished.length} of 4 layouts, then opened the shop.`;
  return (
    <div className="chain-overlay chain-result">
      <article className="chain-result-card" aria-label={headline}>
        <p className="panel-kicker">
          {state.lost ? "Run lost" : won ? "Run won" : "Run stopped"}
        </p>
        <h2>{headline}</h2>
        <p>{detail}</p>
        <p>
          {state.shape.name}: {requiredFilled} of {required.length} required cells.
        </p>
        <div className="metric-strip" aria-label="Run result">
          <div className="metric">
            <span>Score</span>
            <strong>{state.board.score.toLocaleString()}</strong>
          </div>
          <div className="metric">
            <span>Lines</span>
            <strong>{state.board.linesCleared}</strong>
          </div>
          <div className="metric">
            <span>Time</span>
            <strong>{formatActiveTime(state.board.activeMilliseconds)}</strong>
          </div>
          <div className="metric">
            <span>Layout</span>
            <strong>
              {requiredFilled}/{required.length}
            </strong>
          </div>
        </div>
        <h3>What you keep</h3>
        <p>
          {poolFull
            ? "Every layout is open. Further pay is upgrade pay."
            : `${state.meta.ownedShapeIds.length} of ${shapePoolSize} layouts are open. The next one costs ${shapeUnlockCost} shape pay. You have ${state.meta.shapePay} shape pay and ${state.meta.upgradePay} upgrade pay.`}
        </p>
        <ul className="chain-result-list">
          {nextShape !== undefined && (
            <li>
              <span>Unlock {nextShape.name}</span>
              <button
                type="button"
                className="chain-choice"
                onClick={onBuyShape}
                disabled={state.meta.shapePay < shapeUnlockCost}
              >
                Buy for {shapeUnlockCost} shape pay
              </button>
            </li>
          )}
          {!state.meta.rerollOwned && (
            <li>
              <span>Reroll the next three layouts</span>
              <button
                type="button"
                className="chain-choice"
                onClick={onBuyReroll}
                disabled={state.meta.shapePay < 1}
              >
                Buy for {rerollCost} shape pay
              </button>
            </li>
          )}
          {upgradeNodes.map((node) => (
            <li key={node.id}>
              <span>{node.label}</span>
              {owned.has(node.id) ? (
                <strong>Owned</strong>
              ) : (
                <button
                  type="button"
                  className="chain-choice"
                  onClick={() => onBuyNode(node.id)}
                  disabled={
                    state.meta.upgradePay < node.cost ||
                    (node.parent !== null && !owned.has(node.parent))
                  }
                >
                  Buy for {node.cost} upgrade pay
                </button>
              )}
            </li>
          ))}
        </ul>
        <button type="button" className="primary-button" onClick={onStart}>
          Start the next run
        </button>
      </article>
    </div>
  );
}

const boardHelp = [
  { keys: ["←", "→", "A", "D"], label: "Move left or right" },
  { keys: ["↓", "S"], label: "Soft drop" },
  { keys: ["SPACE"], label: "Hard drop" },
  { keys: ["↑", "X"], label: "Rotate clockwise" },
  { keys: ["Z"], label: "Rotate counter-clockwise" },
  { keys: ["SHIFT"], label: "Send the piece onto the layout" },
  { keys: ["P", "ESC"], label: "Pause" },
] as const;

const layoutHelp = [
  { keys: ["ARROWS", "WASD"], label: "Move the stamp" },
  { keys: ["X"], label: "Rotate clockwise" },
  { keys: ["Z"], label: "Rotate counter-clockwise" },
  { keys: ["ENTER", "SPACE"], label: "Lock; cells that miss are discarded" },
  { keys: ["ESC"], label: "Cancel and keep the shift" },
] as const;

function CastHelp({ onClose }: { readonly onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  return (
    <div
      className="help-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="How to play Cast"
    >
      <section className="help-dialog">
        <p className="panel-kicker">Quick reference</p>
        <h2>How to play Cast</h2>
        <p className="help-intro">
          Clear a full row to earn a shift. You can hold up to three. Press Shift to
          send the piece onto the layout immediately. Cells that miss an open square are
          discarded. When every required cell is full, the next layout and a power-up
          appear on their own. After four layouts, or if a new piece has no room at the
          top of the board, the run ends.
        </p>
        <div className="help-columns">
          <HelpColumn title="Tetris board" controls={boardHelp} />
          <HelpColumn title="Layout" controls={layoutHelp} />
        </div>
        <button
          ref={closeRef}
          type="button"
          className="primary-button help-resume"
          onClick={onClose}
        >
          Resume game
        </button>
      </section>
    </div>
  );
}

function HelpColumn({
  title,
  controls,
}: {
  readonly title: string;
  readonly controls: readonly {
    readonly keys: readonly string[];
    readonly label: string;
  }[];
}) {
  return (
    <section className="help-section">
      <h3>{title}</h3>
      <dl className="help-controls">
        {controls.map((control) => (
          <div key={control.label}>
            <dt className="help-keys">
              {control.keys.map((key) => (
                <KeyHint key={key} wide={key.length > 2}>
                  {key}
                </KeyHint>
              ))}
            </dt>
            <dd>{control.label}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
