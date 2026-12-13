import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  getJuicePreferences,
  updateJuicePreferences,
} from "../features/juice/preferences";

import { playerTitles } from "../game/config/titles";
import type { LossResult, RunResult } from "../game/engine/result";
import { App } from "./App";

const result: RunResult = {
  outcome: "won",
  name: "HARSH",
  completionRatio: 0.8,
  displayPercent: 80,
  score: 8_000,
  activeMilliseconds: 120_000,
  title: playerTitles.blockPoet,
  linesCleared: 8,
  level: 1,
  fourLineClears: 0,
  routedAttempts: 5,
  successfulStencilLocks: 4,
  canceledRoutes: 0,
  distinctStencilPieceTypes: 3,
  maximumBoardStackHeight: 8,
  stencilCellsFilled: 4,
  stencil: {
    rows: 1,
    columns: 5,
    mask: ["0:0", "0:1", "0:2", "0:3", "0:4"],
    filledCells: [
      ["0:0", "I"],
      ["0:1", "I"],
      ["0:2", "I"],
      ["0:3", "I"],
    ],
  },
};

describe("App", () => {
  it("opens on the chain and keeps the name game one step away", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole("region", { name: "Cast display" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Have you played Tetris?" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Yes, start" }));

    expect(
      screen.getByRole("grid", { name: "Normal Tetris board" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Name game" }));

    expect(screen.getByRole("heading", { name: "NAMETRIS" })).toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).toBeInTheDocument();
  });

  it("teaches Tetris one idea at a time before shifting", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Not yet" }));
    expect(
      screen.getByRole("heading", { name: "Where pieces come from" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Next box/)).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "What shifting does" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Where it drops" })).toBeInTheDocument();
    expect(screen.getByText(/pale piece/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(
      screen.getByRole("heading", { name: "While it is falling" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Move or turn the piece" }),
    ).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Move right" }));
    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByRole("heading", { name: "A flat top" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "The long piece" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(
      screen.getByRole("heading", { name: "Squares and the rest" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Quick drops" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Drop the piece" })).toBeDisabled();
  });

  it("returns to Cast from a name win or loss and still opens the name welcome", async () => {
    const user = userEvent.setup();
    const loss: LossResult = {
      outcome: "lost",
      name: result.name,
      completionRatio: result.completionRatio,
      displayPercent: result.displayPercent,
      score: result.score,
      activeMilliseconds: result.activeMilliseconds,
      linesCleared: result.linesCleared,
      level: result.level,
      fourLineClears: result.fourLineClears,
      routedAttempts: result.routedAttempts,
      successfulStencilLocks: result.successfulStencilLocks,
      canceledRoutes: result.canceledRoutes,
      distinctStencilPieceTypes: result.distinctStencilPieceTypes,
      maximumBoardStackHeight: result.maximumBoardStackHeight,
      stencilCellsFilled: result.stencilCellsFilled,
      stencil: result.stencil,
    };
    const { unmount } = render(<App initialOutcome={result} />);

    await user.click(screen.getByRole("button", { name: "Back to Cast" }));
    expect(screen.getByRole("region", { name: "Cast display" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yes, start" }));
    await user.click(screen.getByRole("button", { name: "Name game" }));
    expect(screen.getByLabelText("Your name")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to Cast" }));
    expect(screen.getByRole("region", { name: "Cast display" })).toBeInTheDocument();

    unmount();
    render(<App initialOutcome={loss} />);
    await user.click(screen.getByRole("button", { name: "Back to Cast" }));
    expect(
      screen.queryByRole("heading", { name: "STACK OVERFLOW" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Cast display" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Name game" }));
    expect(screen.getByRole("heading", { name: "NAMETRIS" })).toBeInTheDocument();
  });

  it("shows how it works on the first start, then a playable board", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Name game" }));
    await user.type(screen.getByLabelText("Your name"), "JO");
    await user.click(screen.getByRole("button", { name: "Start building" }));
    expect(
      screen.getByRole("heading", { name: "Fill your name to 80% to win." }),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Skip" }));

    expect(
      screen.getByRole("grid", { name: "Normal Tetris board" }),
    ).toBeInTheDocument();
  });

  it("replays a completed run with the same in-memory name", async () => {
    const user = userEvent.setup();
    render(<App initialOutcome={result} />);

    await user.click(screen.getByRole("button", { name: "Play again" }));

    expect(
      screen.getByRole("grid", { name: "Name outline for HARSH" }),
    ).toBeInTheDocument();
  });

  it("forgets the active name when returning to onboarding", async () => {
    const user = userEvent.setup();
    render(<App initialOutcome={result} />);

    await user.click(screen.getByRole("button", { name: "Try another name" }));

    expect(screen.getByRole("heading", { name: "NAMETRIS" })).toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).toHaveValue("");
  });

  it("keeps the name on this device and fills it in next time", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Name game" }));
    await user.type(screen.getByLabelText("Your name"), "JO");
    await user.click(screen.getByRole("button", { name: "Start building" }));
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(screen.getByRole("button", { name: "Pause game" }));
    await user.click(screen.getByRole("button", { name: "Quit to title screen" }));

    expect(screen.getByLabelText("Your name")).toHaveValue("JO");
  });

  it("uses the address seed for every run in the visit", async () => {
    window.history.pushState(null, "", "/?seed=20260730");
    const random = vi.spyOn(Math, "random").mockReturnValue(0.9);
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Name game" }));
    await user.type(screen.getByLabelText("Your name"), "JO");
    await user.click(screen.getByRole("button", { name: "Start building" }));
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(screen.getByRole("button", { name: "Pause game" }));
    expect(screen.getByTestId("run-seed")).toHaveTextContent("Seed 20260730");

    await user.click(screen.getByRole("button", { name: "Restart run" }));
    await user.click(screen.getByRole("button", { name: "Yes" }));
    await user.click(screen.getByRole("button", { name: "Pause game" }));
    expect(screen.getByTestId("run-seed")).toHaveTextContent("Seed 20260730");
    expect(window.location.href).not.toContain("JO");
    random.mockRestore();
  });

  it("draws a different seed for the next run when the address has none", async () => {
    const random = vi
      .spyOn(Math, "random")
      .mockReturnValueOnce(0.2)
      .mockReturnValueOnce(0.4);
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Name game" }));
    await user.type(screen.getByLabelText("Your name"), "JO");
    await user.click(screen.getByRole("button", { name: "Start building" }));
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(screen.getByRole("button", { name: "Pause game" }));
    expect(screen.getByTestId("run-seed")).toHaveTextContent("Seed 200000000");

    await user.click(screen.getByRole("button", { name: "Restart run" }));
    await user.click(screen.getByRole("button", { name: "Yes" }));
    await user.click(screen.getByRole("button", { name: "Pause game" }));
    expect(screen.getByTestId("run-seed")).toHaveTextContent("Seed 400000000");
    random.mockRestore();
  });

  it("shows how it works again on the next start after quitting", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Name game" }));
    await user.type(screen.getByLabelText("Your name"), "JO");
    await user.click(screen.getByRole("button", { name: "Start building" }));
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(screen.getByRole("button", { name: "Pause game" }));
    await user.click(screen.getByRole("button", { name: "Quit to title screen" }));
    await user.click(screen.getByRole("button", { name: "Start building" }));

    expect(
      screen.getByRole("heading", { name: "Fill your name to 80% to win." }),
    ).toBeVisible();
  });

  it("clears saved data from the welcome reset and leaves cancel alone", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Name game" }));
    await user.type(screen.getByLabelText("Your name"), "JO");
    await user.click(screen.getByRole("button", { name: "Start building" }));
    await user.click(screen.getByRole("button", { name: "Skip" }));
    updateJuicePreferences({ muted: true });
    await user.click(screen.getByRole("button", { name: "Pause game" }));
    await user.click(screen.getByRole("button", { name: "Quit to title screen" }));

    expect(localStorage.getItem("nametris.playerName")).toBe("JO");
    expect(localStorage.getItem("nametris.howItWorksSeen")).toBe("1");
    expect(getJuicePreferences().muted).toBe(true);

    await user.click(screen.getByRole("button", { name: "Reset game" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Reset game" })).toHaveFocus(),
    );
    expect(localStorage.getItem("nametris.playerName")).toBe("JO");
    expect(getJuicePreferences().muted).toBe(true);

    await user.click(screen.getByRole("button", { name: "Reset game" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Reset" })).toHaveFocus(),
    );
    await user.keyboard("{Enter}");

    expect(localStorage.getItem("nametris.playerName")).toBeNull();
    expect(localStorage.getItem("nametris.howItWorksSeen")).toBeNull();
    expect(localStorage.getItem("nametris.juice")).toBeNull();
    expect(localStorage.getItem("nametris.castLesson")).toBeNull();
    const nametrisKeys = [...Array(localStorage.length)]
      .map((_, index) => localStorage.key(index))
      .filter((key) => key?.startsWith("nametris."));
    expect(nametrisKeys).toEqual(["nametris.chain"]);
    expect(screen.getByRole("region", { name: "Cast display" })).toBeInTheDocument();
    expect(getJuicePreferences().muted).toBe(false);
    await user.click(screen.getByRole("button", { name: "Yes, start" }));
    await user.click(screen.getByRole("button", { name: "Name game" }));
    expect(screen.getByLabelText("Your name")).toHaveValue("");
    expect(screen.queryByText(/Run over|STACK OVERFLOW/)).not.toBeInTheDocument();
  });

  it("resets a paused run back to welcome without a loss screen", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Name game" }));
    await user.type(screen.getByLabelText("Your name"), "JO");
    await user.click(screen.getByRole("button", { name: "Start building" }));
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(screen.getByRole("button", { name: "Pause game" }));
    await user.click(screen.getByRole("button", { name: "Reset game" }));
    await user.click(screen.getByRole("button", { name: "Reset" }));

    expect(screen.getByRole("region", { name: "Cast display" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Run over" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "STACK OVERFLOW" }),
    ).not.toBeInTheDocument();
  });
});
