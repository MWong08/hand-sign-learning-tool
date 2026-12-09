// First visit to Home: offer the tutorial (pages/Tutorial.jsx) once. Either choice marks it as
// offered (preference "tutorialSeen"); afterwards it is under More. Escape = "Skip for now".
import { useEffect, useRef } from "react";
import { setPref } from "../lib/prefs.js";
import { SEEN_KEY } from "../lib/tutorial.js";
import TutorialScene from "./TutorialScene.jsx";

export default function TutorialOffer({ progress }) {
  const startRef = useRef(null);
  const skip = () => {
    setPref(SEEN_KEY, true);
    progress.logAction("tutorial-skip", "home");
  };
  const skipRef = useRef(skip);
  skipRef.current = skip;
  useEffect(() => {
    startRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && skipRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="celebrate-backdrop" role="dialog" aria-modal="true" aria-labelledby="tutorial-offer-title">
      <div className="celebrate-card tutorial-offer">
        <TutorialScene motion="cycle" />
        <h2 id="tutorial-offer-title">Welcome to Finger Go! 👋</h2>
        <p className="muted">
          Take the one-minute tutorial: set up your camera, put your hand up to it, and learn the one habit that makes
          recognition work: taking your hand out of view after every sign.
        </p>
        <div className="celebrate-actions">
          <a className="button primary" href="#/tutorial" ref={startRef}>Start the tutorial</a>
          <button type="button" className="button" onClick={skip}>Skip for now</button>
        </div>
        <p className="muted tut-later">You can find it later under <strong>More</strong>.</p>
      </div>
    </div>
  );
}
