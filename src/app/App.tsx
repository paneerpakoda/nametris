import { useEffect, useState } from "react";

import { ChainScreen } from "../features/chain/ChainScreen";
import { GameplayScreen } from "../features/gameplay/GameplayScreen";
import { HowItWorks } from "../features/onboarding/HowItWorks";
import { markHowItWorksSeen } from "../features/onboarding/howItWorksStorage";
import {
  readStoredPlayerName,
  storePlayerName,
} from "../features/onboarding/playerNameStorage";
import { useReducedMotion } from "../features/juice/preferences";
import { WelcomeScreen } from "../features/onboarding/WelcomeScreen";
import { LossScreen } from "../features/results/LossScreen";
import { SuccessScreen } from "../features/results/SuccessScreen";
import type { LossResult, RunResult } from "../game/engine/result";
import { createRunSeed } from "../game/runtime/seed";
import { resetAllGameData } from "./resetGameData";

interface AppProps {
  readonly initialOutcome?: RunResult | LossResult;
}

export function App({ initialOutcome }: AppProps) {
  const [sessionName, setSessionName] = useState<string | null>(
    initialOutcome?.name ?? null,
  );
  const [outcome, setOutcome] = useState<RunResult | LossResult | null>(
    initialOutcome ?? null,
  );
  const [runNumber, setRunNumber] = useState(0);
  const [seed, setSeed] = useState(() => createRunSeed(window.location.search));
  const [showIntro, setShowIntro] = useState(false);
  const [welcomeEpoch, setWelcomeEpoch] = useState(0);
  const [mode, setMode] = useState<"chain" | "name">(initialOutcome ? "name" : "chain");
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    document.documentElement.classList.toggle("is-reduced-motion", reducedMotion);
    return () => document.documentElement.classList.remove("is-reduced-motion");
  }, [reducedMotion]);

  useEffect(() => {
    document.title = mode === "name" ? "Nametris" : "Cast";
  }, [mode]);

  function nextSeed() {
    setSeed(createRunSeed(window.location.search));
    setRunNumber((current) => current + 1);
  }

  function playAgain() {
    nextSeed();
    setOutcome(null);
  }

  function tryAnotherName() {
    setOutcome(null);
    setSessionName(null);
  }

  function backToCast() {
    setOutcome(null);
    setSessionName(null);
    setShowIntro(false);
    setMode("chain");
  }

  function resetGame() {
    resetAllGameData();
    setOutcome(null);
    setSessionName(null);
    setShowIntro(false);
    setMode("chain");
    nextSeed();
    setWelcomeEpoch((current) => current + 1);
  }

  if (outcome?.outcome === "won") {
    return (
      <SuccessScreen
        result={outcome}
        onPlayAgain={playAgain}
        onNewName={tryAnotherName}
        onBackToCast={backToCast}
      />
    );
  }

  if (outcome?.outcome === "lost") {
    return (
      <LossScreen
        result={outcome}
        onPlayAgain={playAgain}
        onNewName={tryAnotherName}
        onBackToCast={backToCast}
      />
    );
  }

  if (mode === "name" && sessionName !== null && showIntro) {
    return (
      <HowItWorks
        onDone={() => {
          markHowItWorksSeen();
          setShowIntro(false);
        }}
      />
    );
  }

  if (mode === "name" && sessionName !== null) {
    return (
      <GameplayScreen
        key={runNumber}
        name={sessionName}
        seed={seed}
        onWon={setOutcome}
        onLost={setOutcome}
        onRestart={nextSeed}
        onNewName={() => setSessionName(null)}
        onReset={resetGame}
      />
    );
  }

  if (mode === "name") {
    const storedName = readStoredPlayerName();
    return (
      <WelcomeScreen
        key={welcomeEpoch}
        initialName={storedName.name}
        initialNameTrimmed={storedName.trimmed}
        onReset={resetGame}
        onBack={() => setMode("chain")}
        onStart={(name) => {
          storePlayerName(name);
          setOutcome(null);
          setSessionName(name);
          setShowIntro(true);
        }}
      />
    );
  }

  return (
    <ChainScreen
      key={welcomeEpoch}
      seed={seed}
      onNameGame={() => setMode("name")}
      onReset={resetGame}
    />
  );
}
