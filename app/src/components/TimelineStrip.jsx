// A strip of the sign from start to end: one cell per time step (24), coloured by how far off its
// worst part was (diagnose.js stepLevel: green / amber / red). Each cell names that part.
// onPick(step, total): tapping a cell (e.g. to jump the replay there); playheadRef: a ref the
// side-by-side replay moves along the strip while it plays.
import { describePart, stepLevel, worstPart } from "../lib/diagnose.js";

const LEVEL_TEXT = { green: "fine", amber: "a bit off", red: "clearly off" };

export default function TimelineStrip({ steps, onPick = null, playheadRef = null }) {
  const n = steps.length;
  return (
    <div className="timeline" role="group" aria-label="Your sign from start to end">
      <div className="timeline-cells">
        {steps.map((step, i) => {
          const level = stepLevel(step);
          const what = level === "green" ? "fine" : `${describePart(worstPart(step))} ${LEVEL_TEXT[level]}`;
          const text = `${Math.round(((i + 0.5) / n) * 100)}% through the sign: ${what}`;
          return onPick
            ? <button key={i} type="button" className={`cell ${level}`} title={text} aria-label={text} onClick={() => onPick(i, n)} />
            : <span key={i} className={`cell ${level}`} title={text} />;
        })}
        {playheadRef && <span className="playhead" ref={playheadRef} aria-hidden="true" />}
      </div>
      <div className="timeline-ends" aria-hidden="true"><span>Start</span><span>Middle</span><span>End</span></div>
    </div>
  );
}
