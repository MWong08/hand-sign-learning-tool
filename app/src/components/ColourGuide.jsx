// A small key to the learning path's circles and the result colours (manual testing: "add a
// colour and icon guide"). Collapsed on the home page, always open in Help. The circles reuse the
// path's own .node styles, shrunk, in Unit 1's colour; a short bar of every unit's colour
// (UNIT_COLORS, as on the path) says the circles take their unit's colour.
import { UNIT_COLORS } from "../pages/Home.jsx";
const NODES = [
  ["open", "✋", "Not started"],
  ["current", "✋", "Next up"],
  ["done", "✓", "Lesson done"],
  ["mastered", "★", "Sign mastered"],
  ["locked", "🔒", "Locked"],
];
// the units' colours in rainbow order (pink, orange, yellow, green, teal, blue, indigo, purple)
const RAINBOW = [4, 3, 6, 0, 5, 1, 7, 2].map((u) => UNIT_COLORS[u]);
const RESULTS = [
  ["correct", "Correct"],
  ["close", "Almost"],
  ["incorrect", "Not quite"],
];

function Guide() {
  return (
    <div className="colour-guide-body" style={{ "--unit": "#22a35a", "--unit-dark": "#188046" }}>
      <ul className="legend">
        {NODES.map(([state, face, text]) => (
          <li key={state}>
            <span className={`node legend-node ${state}`} aria-hidden="true"><span className="node-face">{face}</span></span>
            {text}
          </li>
        ))}
      </ul>
      <p className="muted legend-note unit-colours">
        <span className="unit-rainbow" aria-hidden="true" style={{ background: `linear-gradient(90deg, ${RAINBOW.join(", ")})` }} />
        Each unit has its own colour.
      </p>
      <ul className="legend results">
        {RESULTS.map(([verdict, text]) => <li key={verdict}><span className={`mark ${verdict}`}>{text}</span></li>)}
      </ul>
      <p className="muted legend-note">Colours of your result after each sign.</p>
    </div>
  );
}

export default function ColourGuide({ open = false }) {
  if (open) return <Guide />;
  return (
    <details className="colour-guide">
      <summary>What do the colours mean?</summary>
      <Guide />
    </details>
  );
}
