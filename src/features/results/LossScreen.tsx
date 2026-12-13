import { Type } from "lucide-react";

import { CabinetShell } from "../../components/CabinetShell";
import { ControlDeck } from "../../components/ControlDeck";
import type { LossResult } from "../../game/engine/result";
import { formatActiveTime } from "../reward/exportCard";
import { ResultStencil } from "../reward/ResultStencil";
import "../../styles/reward.css";

interface LossScreenProps {
  readonly result: LossResult;
  readonly onPlayAgain: () => void;
  readonly onNewName: () => void;
  readonly onBackToCast?: () => void;
}

export function LossScreen({
  result,
  onPlayAgain,
  onNewName,
  onBackToCast,
}: LossScreenProps) {
  return (
    <CabinetShell
      screenLabel="Loss display"
      screenClassName="result-crt-screen"
      controlDeck={<ControlDeck />}
    >
      <main className="result-shell loss-shell">
        <div className="loss-card">
          <h1>STACK OVERFLOW</h1>
          <p className="loss-name">{result.name}</p>
          <p className="loss-message">
            The stack reached the top before you claimed the name. Your name still
            reached:
          </p>
          <strong className="loss-progress">{result.displayPercent}%</strong>
          <ResultStencil
            name={result.name}
            displayPercent={result.displayPercent}
            stencil={result.stencil}
            className="loss-stencil"
          />
          <dl className="loss-metrics">
            <div>
              <dt>Score</dt>
              <dd>{result.score.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Active time</dt>
              <dd>{formatActiveTime(result.activeMilliseconds)}</dd>
            </div>
            <div>
              <dt>Lines</dt>
              <dd>{result.linesCleared}</dd>
            </div>
            <div>
              <dt>Level</dt>
              <dd>{result.level}</dd>
            </div>
          </dl>
          <div className="loss-actions">
            <button type="button" className="primary-button" onClick={onPlayAgain}>
              Play again
            </button>
            <button type="button" className="secondary-button" onClick={onNewName}>
              <Type aria-hidden="true" />
              Try another name
            </button>
            {onBackToCast !== undefined && (
              <button type="button" className="secondary-button" onClick={onBackToCast}>
                Back to Cast
              </button>
            )}
          </div>
        </div>
      </main>
    </CabinetShell>
  );
}
