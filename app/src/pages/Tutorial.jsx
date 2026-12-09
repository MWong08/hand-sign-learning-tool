// Tutorial (#/tutorial): a one-minute, hands-on introduction (lib/tutorial.js). Offered on the
// first visit to Home (TutorialOffer.jsx) and always available under More.
// 1. Welcome: the three habits, with an animated camera picture (hand up, sign, hand out of view).
// 2. Camera set-up: the live framing check (lib/framing.js) until it shows "Good set-up".
// 3. Raise the hand: a pulsing hand outline over the camera picture shows where to put it; the
//    step is done once a hand is tracked for ~0.5 s.
// 4. Take the hand out of view: done once no hand is seen for as long as it takes to end a real
//    attempt, with the reason spelled out (that is how the app knows a sign is finished).
// 5. One real sign (HELLO): the same attempt recorder as the lessons, so it only finishes when the
//    hand leaves the picture; after ~3 s with the hand still up the coach reminds the learner.
// 6. Done: the habits again, then Lesson 1.
// The camera is only turned on from step 2. In a UAT session each step is logged.
import { useEffect, useRef, useState } from "react";
import CameraView from "../components/CameraView.jsx";
import TutorialScene from "../components/TutorialScene.jsx";
import { SignVideo, usePreference } from "../components/ui.jsx";
import { useSignPipeline } from "../hooks/useSignPipeline.js";
import { createAttemptRecorder } from "../lib/attempt.js";
import { recogniseSign } from "../lib/judgeSign.js";
import { setPref } from "../lib/prefs.js";
import {
  CAMERA_STEPS, createHandWatcher, LONG_SIGN_FRAMES, LOWER_FRAMES, nextStep, RAISE_FRAMES, SEEN_KEY,
  signOutcome, STEPS, TUTORIAL_SIGN,
} from "../lib/tutorial.js";
import { labelOf } from "../lib/vocabulary.js";

export default function Tutorial({ vocab, progress }) {
  const [step, setStep] = useState("welcome");
  useEffect(() => setPref(SEEN_KEY, true), []); // opened once = not offered again on Home
  const go = (s) => {
    setStep(s);
    progress.logAction(`tutorial-${s}`, "tutorial");
  };
  const at = STEPS.indexOf(step);
  return (
    <section className="lesson tutorial">
      <header className="lesson-top">
        <a className="lesson-close" href="#/" aria-label="Close tutorial">✕</a>
        <div className="lesson-progress" aria-label={`Step ${at + 1} of ${STEPS.length}`}>
          <span style={{ width: `${(at / (STEPS.length - 1)) * 100}%` }} />
        </div>
        {step !== "done" && <button type="button" className="link skip" onClick={() => go("done")}>Skip</button>}
      </header>
      {step === "welcome" && <Welcome onNext={() => go("setup")} />}
      {CAMERA_STEPS.includes(step) && <CameraSteps step={step} go={go} vocab={vocab} />}
      {step === "done" && <Done />}
    </section>
  );
}

const HABITS = [
  ["✋", "Raise your hand into view", "Sign in front of your chest, where the camera can see your hand."],
  ["🤟", "Sign", "Copy the demo video. The camera checks your handshape, position and movement."],
  ["⬇️", "Take your hand out of view after every sign", "Drop it below the camera picture. That tells Finger Go you've finished, and only then do you get feedback."],
];

function Habits() {
  return (
    <ol className="tut-habits">
      {HABITS.map(([icon, title, text], i) => (
        <li key={title} className={i === 2 ? "key" : ""}>
          <span className="tut-habit-icon" aria-hidden="true">{icon}</span>
          <span><strong>{title}</strong><span className="muted">{text}</span></span>
        </li>
      ))}
    </ol>
  );
}

function Welcome({ onNext }) {
  return (
    <div className="tut-card">
      <span className="prompt-kicker">Tutorial · about 1 minute</span>
      <h2>How to sign to Finger Go</h2>
      <TutorialScene motion="cycle" caption="Hand up, sign, hand out of view. Every time." />
      <Habits />
      <p className="muted tut-privacy">Next, your camera turns on. Everything stays on this device: nothing is recorded or uploaded.</p>
      <button type="button" className="button primary" onClick={onNext}>📷 Turn on my camera</button>
    </div>
  );
}

function Done() {
  return (
    <div className="tut-card">
      <span className="prompt-kicker">Tutorial complete</span>
      <h2>You're ready! 🎉</h2>
      <p>Remember the three habits in every lesson, quiz and phrase:</p>
      <Habits />
      <p className="muted">You can do this tutorial again any time from <strong>More</strong>.</p>
      <div className="celebrate-actions">
        <a className="button primary" href="#/lesson/0/0">Start Lesson 1</a>
        <a className="button" href="#/">Back to the path</a>
      </div>
    </div>
  );
}

// steps 2-5 share one camera, so it stays on between them
function CameraSteps({ step, go, vocab }) {
  const stepRef = useRef(step);
  stepRef.current = step;
  const watcher = useRef(createHandWatcher());
  const recorder = useRef(createAttemptRecorder());
  const signFrames = useRef(0);
  const resultRef = useRef(null);
  const [up, setUp] = useState(0);
  const [phase, setPhase] = useState("waiting"); // practice sign: waiting | signing
  const [long, setLong] = useState(false);
  const [result, setResult] = useState(null);
  const [toast, setToast] = useState(null);
  const [hand] = usePreference("hand", "right");

  const signId = vocab.units.flatMap((u) => u.signs).some((s) => s.id === TUTORIAL_SIGN) ? TUTORIAL_SIGN : vocab.units[0].signs[0].id;
  const signLabel = labelOf(vocab, signId);

  // frames keep arriving before React re-renders, so move the ref on straight away (no double step)
  const advance = (message) => {
    const next = nextStep(stepRef.current);
    stepRef.current = next;
    setToast(message);
    go(next);
  };
  // every step counts from its own start (a hand already up during set-up doesn't pass "hand up")
  useEffect(() => watcher.current.reset(), [step]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const pipeline = useSignPipeline((frame, size, classifier) => {
    const s = stepRef.current;
    const h = watcher.current.push(frame);
    setUp(Math.min(h.up, RAISE_FRAMES));
    if (s === "raise" && h.raised) advance("✓ Got your hand!");
    else if (s === "lower" && h.lowered) advance("✓ Hand out of view: sign finished.");
    else if (s === "sign" && !resultRef.current) {
      const out = recorder.current.push(frame);
      if (out === "started") {
        signFrames.current = 0;
        setPhase("signing");
      } else if (out) {
        const guess = recogniseSign(out.frames, size, classifier);
        resultRef.current = { outcome: signOutcome(guess, signId), guess };
        setResult(resultRef.current);
        setPhase("waiting");
        setLong(false);
      } else if (recorder.current.state === "signing") {
        signFrames.current += 1;
        if (signFrames.current === LONG_SIGN_FRAMES) setLong(true);
      }
    }
  }, { autoStart: true, noCountdown: true });

  const tryAgain = () => {
    recorder.current = createAttemptRecorder();
    resultRef.current = null;
    setResult(null);
  };

  const ready = pipeline.status === "ready";
  const setupOk = ready && pipeline.framing.ready && pipeline.framing.ok;
  const side = hand === "left" ? "left" : "right";
  const overlay = step === "raise" ? (
    <div className={`hand-guide ${side}`} aria-hidden="true">
      <span className="hand-guide-hand">✋</span>
      <span className="hand-guide-label">Your hand here</span>
    </div>
  ) : step === "lower" ? (
    <div className="hand-guide out" aria-hidden="true">
      <span className="hand-guide-arrow">⬇</span>
      <span className="hand-guide-label">Out of view</span>
    </div>
  ) : null;

  let card;
  if (step === "setup") {
    card = (
      <>
        <span className="prompt-kicker">Step 1 of 4 · Camera</span>
        <h2>Get into position</h2>
        <p>Sit facing the camera, about an arm's length away, with your <strong>head and shoulders</strong> in the picture and a light in front of you.</p>
        <p className="muted">A message over the camera tells you what to fix. When it shows <strong>✓ Good set-up</strong>, carry on.</p>
        <div className="tut-actions">
          <button type="button" className="button primary" disabled={!setupOk} onClick={() => go("raise")}>
            {setupOk ? "Next" : ready ? "Waiting for a good set-up…" : "Starting the camera…"}
          </button>
          {ready && !setupOk && <button type="button" className="link" onClick={() => go("raise")}>Continue anyway</button>}
        </div>
      </>
    );
  } else if (step === "raise") {
    card = (
      <>
        <span className="prompt-kicker">Step 2 of 4 · Hand up</span>
        <h2>Put your hand up to the camera</h2>
        <TutorialScene motion="raise" />
        <p>Raise your {side} hand, palm facing the camera, where the outline shows. Hold it there for a moment.</p>
        <div className={`coach ${up ? "signing" : "waiting"}`}>
          <span className="coach-icon still-ring" style={{ "--still": up / RAISE_FRAMES }} aria-hidden="true">✋</span>
          {up ? "Found it… keep holding." : "Looking for your hand…"}
        </div>
      </>
    );
  } else if (step === "lower") {
    card = (
      <>
        <span className="prompt-kicker">Step 3 of 4 · Hand out of view</span>
        <h2>Now take your hand out of view</h2>
        <TutorialScene motion="lower" />
        <p>Drop your hand below the camera picture, so the camera can't see it.</p>
        <p className="tut-rule"><strong>Do this after every sign.</strong> It's how Finger Go knows your sign is finished. If your hand stays in view, the app keeps watching and you won't get feedback.</p>
      </>
    );
  } else {
    const message = {
      match: <>Finger Go read your sign as <strong>{signLabel}</strong>. 🎉</>,
      other: <>Finger Go read it as <strong>{labelOf(vocab, result?.guess?.sign)}</strong>. No problem: the lessons show you exactly what to fix.</>,
      missed: <>That was too short to read. Raise your hand, sign, then take it out of view.</>,
    };
    card = (
      <>
        <span className="prompt-kicker">Step 4 of 4 · Try a real sign</span>
        <h2>Sign <span className="prompt-word">{signLabel}</span></h2>
        <SignVideo signId={signId} className="tut-video" />
        <p>Copy the video, then <strong>take your hand out of view</strong> to finish.</p>
        {result ? (
          <div className={`tut-result ${result.outcome}`} role="status">
            <p>{message[result.outcome]}</p>
            <div className="tut-actions">
              {result.outcome !== "missed" && <button type="button" className="button primary" onClick={() => go("done")}>Finish tutorial</button>}
              <button type="button" className="button" onClick={tryAgain}>Try again</button>
            </div>
          </div>
        ) : (
          <div className={`coach ${phase}`}>
            <span className="coach-icon" aria-hidden="true">{phase === "signing" ? (long ? "⬇️" : "👀") : "✋"}</span>
            {phase === "signing"
              ? (long ? "Finished? Take your hand out of view so Finger Go can check it." : "Watching… take your hand out of view when you finish.")
              : `Raise your hand and sign ${signLabel}.`}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {toast && <p className="toast" role="status">{toast}</p>}
      <div className="practice-grid tut-grid">
        <div className="tut-card">{card}</div>
        <CameraView {...pipeline} start={null} pause={null} overlay={overlay} />
      </div>
    </>
  );
}
