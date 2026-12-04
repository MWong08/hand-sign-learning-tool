// A small key to the learning path's circles and the result colours (manual testing: "add a
// colour and icon guide"). Collapsed on the home page, always open in Help. The circles reuse the
// path's own .node styles, shrunk, in Unit 1's colour. units (optional): adds a row with each
// unit's own colour (UNIT_COLORS, as on the path), since only Unit 1's green is shown above it.
import { UNIT_COLORS } from "../pages/Home.jsx";
const NODES = [
  ["open", "✋", "Not started"],
  ["current", "✋", "Next up"],
  ["done", "✓", "Lesson done"],
  ["mastered", "★", "Sign mastered"],
  ["locked", "🔒", "Locked"],
];
const RESULTS = [
  ["correct", "Correct"],
  ["close", "Almost"],
  ["incorrect", "Not quite"],
];

function Guide({ units }) {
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
      <p className="muted legend-note">
        Shown in Unit 1's green: every unit has its own colour, so the same circles look blue in
        Unit 2, purple in Unit 3, and so on. Gold ★ always means you signed it right twice in a row.
      </p>
      {units?.length > 0 && (
        <ul className="legend units" aria-label="Unit colours">
          {units.map((unit, u) => (
            <li key={unit.id}>
              <span className="unit-swatch" style={{ background: UNIT_COLORS[u % UNIT_COLORS.length] }} aria-hidden="true" />
              Unit {u + 1}<span className="muted">{unit.title}</span>
            </li>
          ))}
        </ul>
      )}
      <ul className="legend results">
        {RESULTS.map(([verdict, text]) => <li key={verdict}><span className={`mark ${verdict}`}>{text}</span></li>)}
      </ul>
      <p className="muted legend-note">Colours of your result after each sign.</p>
    </div>
  );
}

export default function ColourGuide({ open = false, units = null }) {
  if (open) return <Guide units={units} />;
  return (
    <details className="colour-guide">
      <summary>What do the colours mean?</summary>
      <Guide units={units} />
    </details>
  );
}
