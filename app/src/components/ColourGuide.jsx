// A small key to the learning path's circles and the result colours (manual testing: "add a
// colour and icon guide"). Collapsed on the home page, always open in Help. The circles reuse the
// path's own .node styles, shrunk, in Unit 1's colour.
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
      <p className="muted legend-note">Each unit has its own colour. Gold ★ means you signed it right twice in a row.</p>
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
