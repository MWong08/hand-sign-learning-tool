// The result of one attempt, as a coloured sheet (education-app style): verdict, XP earned,
// closeness, what it looked like, what to fix, and a side-by-side "compare" skeleton of the
// learner's attempt over the correct sign with the flagged finger / position highlighted.
// In lessons the attempt's pictures are kept in memory (frames with snapshots), so "compare" opens
// the side-by-side replay instead: the demo clip next to the learner's own attempt.
//
// "Show more details" (remembered) adds:
//   - compared with your last try: closeness change, parts fixed / still off / new
//   - what the app saw: its top 3 guesses with their confidence
//   - every fix with WHEN in the sign it applies (start / middle / end / throughout)
//   - a timeline strip of the sign (green / amber / red per moment); tapping a moment opens the
//     side-by-side replay there
import { useState } from "react";
import { compareTries, describeIssue, describePart, fixesFor, lookAlikeMessage, WHEN_TEXT } from "../lib/diagnose.js";
import { xpFor } from "../lib/gamify.js";
import { labelOf } from "../lib/vocabulary.js";
import GhostHand from "./GhostHand.jsx";
import SideBySide from "./SideBySide.jsx";
import TimelineStrip from "./TimelineStrip.jsx";
import { usePreference } from "./ui.jsx";

const TITLE = {
  correct: ["🎉", "Nicely done!"],
  close: ["💪", "Almost there!"],
  incorrect: ["🤔", "Not quite"],
  unclear: ["👀", "Couldn't see your hand"],
};
const VERDICT_WORD = { correct: "correct", close: "almost", incorrect: "not quite", unclear: "unclear" };

// attempt: a running number, so tests and assistive tech can tell a new result from the previous one
// frames: the attempt's camera frames with snapshots (lessons), for the side-by-side replay
// previous: the learner's previous try at the same sign (this session), for "compared with your last try"
export default function ResultSheet({ result, vocab, template, onContinue, onRetry, continueLabel = "Continue", note, attempt,
  frames = null, signId, label, previous = null }) {
  const [compare, setCompare] = useState(false);
  const [details, setDetails] = usePreference("result-details", false);
  const [seek, setSeek] = useState(null); // { at: 0-1, n } jump the replay to this point of the sign
  const v = result.verdict;
  const [emoji, title] = TITLE[v];
  // when the sign was recognised, show at most one tip; otherwise up to two things to fix,
  // starting with the part that made it look like another sign
  const issues = fixesFor(result, v === "correct" ? 1 : 2);
  const xp = xpFor(result);
  const replay = Boolean(frames?.some((f) => f.snap)) && v !== "unclear";
  const canCompare = replay || (template && result.features && v !== "unclear");
  const lookAlike = lookAlikeMessage(result, (id) => labelOf(vocab, id));
  const hasDetails = v !== "unclear" && (result.top3 || result.steps);

  const openAt = (step, total) => {
    if (!replay) return;
    setCompare(true);
    setSeek((s) => ({ at: (step + 0.5) / total, n: (s?.n ?? 0) + 1 }));
  };

  return (
    <div className={`sheet ${v}`} role="status" data-attempt={attempt}>
      <div className="sheet-body">
        <div className="sheet-head">
          <span className="sheet-emoji" aria-hidden="true">{emoji}</span>
          <strong className="sheet-title">{title}</strong>
          {xp > 0 && <span className="xp-gain">+{xp} XP</span>}
        </div>
        {v === "unclear" && <p>Keep your head, shoulders and signing hand in view, then try again.</p>}
        {result.closeness !== undefined && (
          <div className="score" title="How close your hand shape, position and movement were to real signers of this sign">
            <span>Closeness</span>
            <span className="meter"><span style={{ width: `${result.closeness}%` }} /></span>
            <strong>{Math.round(result.closeness)}%</strong>
          </div>
        )}
        {lookAlike && <p>{lookAlike}</p>}
        {result.repeatAccepted && (
          <p>Accepted: your last two tries matched “{labelOf(vocab, result.target)}” closely, even though the app kept mixing it up with a similar sign.</p>
        )}
        {issues.length > 0 && (
          <ul className="issues">
            {issues.map((issue) => <li key={issue.component}>{v === "correct" ? "Tip: " : ""}{describeIssue(issue)}</li>)}
          </ul>
        )}
        {note && <p className="sheet-note">{note}</p>}
        {details && hasDetails && (
          <Details result={result} previous={previous} vocab={vocab} replay={replay} onPick={openAt} />
        )}
        {compare && canCompare && (replay
          ? <SideBySide signId={signId} label={label} frames={frames} issues={issues} template={template} features={result.features}
            steps={result.steps} seek={seek} />
          : <GhostHand template={template} attempt={result.features} issues={issues} size={220}
            label="Your attempt (orange) over the correct sign (green)" />)}
      </div>
      <div className="sheet-actions">
        {hasDetails && (
          <button type="button" className="button" onClick={() => setDetails(!details)} aria-expanded={details}>
            {details ? "Hide details" : "📋 Show more details"}
          </button>
        )}
        {canCompare && (
          <button type="button" className="button" onClick={() => setCompare(!compare)} aria-expanded={compare}>
            {compare ? "Hide comparison" : replay ? "🎬 Compare side by side" : "🦴 Compare with the sign"}
          </button>
        )}
        {onRetry && <button type="button" className="button" onClick={onRetry}>↺ Try again</button>}
        {onContinue && <button type="button" className={`button primary ${v}`} onClick={onContinue}>{continueLabel}</button>}
      </div>
    </div>
  );
}

function Details({ result, previous, vocab, replay, onPick }) {
  const change = compareTries(previous, result);
  const all = fixesFor(result, 7); // every flagged part, the look-alike part first
  const name = (c) => describePart(c).replace(/^your /, "");
  return (
    <div className="result-details">
      {change && (
        <section>
          <h3>Compared with your last try</h3>
          <p>
            Closeness {change.closenessBefore}% → <strong>{change.closenessNow}%</strong>{" "}
            <span className={`delta ${change.change > 0 ? "up" : change.change < 0 ? "down" : ""}`}>
              ({change.change > 0 ? "+" : ""}{change.change})
            </span>
            {change.verdictBefore !== result.verdict && <> · was “{VERDICT_WORD[change.verdictBefore]}”, now “{VERDICT_WORD[result.verdict]}”</>}
          </p>
          <ul className="change-list">
            {change.fixed.map((c) => <li key={c} className="fixed">✓ Fixed: {name(c)}</li>)}
            {change.still.map((c) => <li key={c} className="still">• Still to fix: {name(c)}</li>)}
            {change.added.map((c) => <li key={c} className="added">! New: {name(c)}</li>)}
            {!change.fixed.length && !change.still.length && !change.added.length && <li>No parts flagged either time.</li>}
          </ul>
        </section>
      )}
      {result.top3 && (
        <section>
          <h3>What the app saw</h3>
          <ol className="top3">
            {result.top3.map((g) => (
              <li key={g.sign} className={g.sign === result.target ? "target" : ""}>
                <span className="top3-label">{labelOf(vocab, g.sign)}{g.sign === result.target && " (your sign)"}</span>
                <span className="meter"><span style={{ width: `${g.prob * 100}%` }} /></span>
                <strong>{Math.round(g.prob * 100)}%</strong>
              </li>
            ))}
          </ol>
          {!result.top3.some((g) => g.sign === result.target) && <p className="muted-small">Your sign wasn't in the app's top 3.</p>}
        </section>
      )}
      {all.length > 0 && (
        <section>
          <h3>What to fix, and when</h3>
          <ul className="issues">
            {all.map((i) => (
              <li key={i.component}>{describeIssue(i)}{i.when && <span className="when"> ({WHEN_TEXT[i.when]})</span>}</li>
            ))}
          </ul>
        </section>
      )}
      {result.steps && (
        <section>
          <h3>Your sign, start to end</h3>
          <TimelineStrip steps={result.steps} onPick={replay ? onPick : null} />
          <p className="muted-small">
            Green: like real signers · amber: a bit off · red: clearly off.{replay && " Tap a moment to see it in the replay."}
          </p>
        </section>
      )}
    </div>
  );
}
