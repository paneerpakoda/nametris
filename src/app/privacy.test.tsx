import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { howItWorksSeenKey } from "../features/onboarding/howItWorksStorage";
import { playerNameKey } from "../features/onboarding/playerNameStorage";
import { App } from "./App";

describe("player-name privacy boundary", () => {
  it("stores only the name string and keeps it out of URLs, logs, and requests", async () => {
    const user = userEvent.setup();
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const pushState = vi.spyOn(history, "pushState");
    const replaceState = vi.spyOn(history, "replaceState");
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const consoleInfo = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(<App />);
    await user.click(screen.getByRole("button", { name: "Yes, start" }));
    await user.click(screen.getByRole("button", { name: "Play" }));
    await user.click(screen.getByRole("button", { name: "Name game" }));
    await user.type(screen.getByLabelText("Your name"), "Privy");
    await user.click(screen.getByRole("button", { name: "Start building" }));
    await user.click(screen.getByRole("button", { name: "Skip" }));

    expect(
      screen.getByRole("grid", { name: "Name outline for PRIVY" }),
    ).toBeInTheDocument();
    for (const [key, value] of storageWrite.mock.calls) {
      if (key === playerNameKey) {
        continue;
      }
      const stored = String(value);
      expect(stored).not.toContain("PRIVY");
      expect(stored).not.toContain("Privy");
    }
    expect(localStorage.getItem(howItWorksSeenKey)).toBe("1");
    expect(localStorage.getItem(playerNameKey)).toBe("PRIVY");
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key === playerNameKey) {
        continue;
      }
      const stored = localStorage.getItem(key ?? "") ?? "";
      expect(stored).not.toContain("PRIVY");
      expect(stored).not.toContain("Privy");
    }
    expect(pushState).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain("PRIVY");
    for (const logger of [consoleLog, consoleInfo, consoleWarn, consoleError]) {
      expect(logger).not.toHaveBeenCalled();
    }
  });
});
