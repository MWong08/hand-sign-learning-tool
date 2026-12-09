// A little camera picture for the tutorial: a person, and a hand that rises into view, signs and
// leaves the picture through its bottom edge (motion: "cycle" the whole sign, "raise" or "lower"
// one half). Drawn with CSS animation (App.css .tut-scene); still for reduced-motion users.
import { usePreference } from "./ui.jsx";

export default function TutorialScene({ motion = "cycle", caption }) {
  const [hand] = usePreference("hand", "right");
  return (
    <figure className={`tut-scene ${motion} ${hand === "left" ? "left" : ""}`} aria-hidden="true">
      <div className="tut-frame">
        <span className="tut-person">🧑</span>
        <span className="tut-hand">✋</span>
        <span className="tut-edge">camera edge</span>
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
