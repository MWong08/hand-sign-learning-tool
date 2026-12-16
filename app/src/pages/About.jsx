import { DAILY_GOAL } from "../lib/gamify.js";
import { splitLessons } from "../lib/lesson.js";
import { MASTERY_STREAK } from "../lib/progress.js";

// What Finger Go is and what each part does (the Help page covers how to sign to the camera).
// Counts come from the vocabulary, so they stay right if units or phrases change.
export default function About({ vocab }) {
  const signs = vocab.units.reduce((n, u) => n + u.signs.length, 0);
  const lessons = vocab.units.reduce((n, u) => n + splitLessons(u.signs.map((s) => s.id)).length, 0);
  const phrases = vocab.phrases.length;
  const twice = MASTERY_STREAK === 2 ? "twice" : `${MASTERY_STREAK} times`;
  return (
    <section className="help">
      <h2>About Finger Go</h2>
      <p>
        Finger Go teaches <strong>American Sign Language (ASL)</strong> with your webcam. You watch a sign, copy it,
        and the app tells you straight away whether you got it right and what to fix. It is made for hearing
        beginners: no signing experience needed.
      </p>

      <h3>What you'll learn</h3>
      <p><strong>{signs} everyday signs in {vocab.units.length} units</strong>, from greetings to food:</p>
      <ol>
        {vocab.units.map((u) => (
          <li key={u.id}><strong>{u.title}:</strong> {u.signs.map((s) => s.label).join(", ")}</li>
        ))}
      </ol>
      <p>
        Plus <strong>{phrases} short phrases</strong> to sign once you know their words, such as{" "}
        <em>HELLO MY MOM</em> and <em>DAD THIRSTY DRINK WATER</em>.
      </p>

      <h3>What each part does</h3>
      <ul>
        <li><strong>Learning path:</strong> {lessons} short lessons and {vocab.units.length} unit reviews, in order.
          Master every sign in a unit to unlock the next one.</li>
        <li><strong>Lessons:</strong> 2–4 new signs that come back several times. You copy each sign with the video,
          pick it out in a quick quiz, then sign it from memory. Anything you miss comes back at the end.</li>
        <li><strong>Practice:</strong> sign any unlocked word as many times as you like.</li>
        <li><strong>Phrases:</strong> sign a whole phrase in one go, moving straight from one sign to the next.</li>
        <li><strong>Quiz:</strong> test yourself on the signs you've learned, from memory.</li>
        <li><strong>Review:</strong> practise the signs you find hardest; the app picks them for you.</li>
        <li><strong>Text to sign:</strong> type a sentence and watch it signed, word by word.</li>
        <li><strong>Progress:</strong> your mastered signs, stars, XP and history.</li>
      </ul>

      <h3>How feedback works</h3>
      <p>After each sign you see:</p>
      <ul>
        <li><strong>green, amber or red</strong> for correct, almost, or not quite;</li>
        <li>a <strong>closeness</strong> score: how near your hand shape, position and movement were to real signers;</li>
        <li><strong>what to fix</strong>, such as straightening a finger or signing closer to your face;</li>
        <li><strong>side by side</strong>: a replay of your attempt next to the reference video;</li>
        <li>reference videos you can <strong>slow down</strong> to 0.5× or 0.75×.</li>
      </ul>
      <p>A sign is <strong>mastered</strong> when you sign it correctly {twice} in a row.</p>

      <h3>Staying motivated</h3>
      <p>
        Earn <strong>XP</strong> for correct signs, <strong>stars</strong> for each lesson and <strong>badges</strong>{" "}
        for milestones, keep a <strong>streak</strong> of days in a row, and aim for the <strong>daily goal</strong>{" "}
        of {DAILY_GOAL} XP (about five correct signs).
      </p>

      <h3>Make it yours</h3>
      <p>
        In <a href="#/settings">More</a> you can set your <strong>dominant hand</strong>, choose a{" "}
        <strong>light or dark theme</strong>, make the <strong>text larger</strong>, add a{" "}
        <strong>3-2-1 countdown</strong> before each sign, and start the camera <strong>automatically</strong>.
      </p>

      <h3>Your privacy</h3>
      <ul>
        <li><strong>Your video never leaves your device.</strong> Recognition runs entirely in your browser; nothing
          is uploaded or recorded.</li>
        <li>Your progress is saved in this browser on this device. Clearing your browser data deletes it, and it
          does not carry over to another device.</li>
      </ul>

      <h3>What you need</h3>
      <ul>
        <li>A webcam, and a well-lit spot where your head, shoulders and hand are in view.</li>
        <li>A recent Chrome or Edge browser.</li>
      </ul>

      <h3>About the recognition</h3>
      <p>
        The app learned from <strong>PopSign ASL</strong>, a public dataset recorded by 47 Deaf signers, and
        recognises about <strong>9 in 10 signs</strong> from people it has never seen before. It is good, but not
        perfect:
      </p>
      <ul>
        <li>signs that look alike (such as <em>Please</em> and <em>My</em>) can be mixed up;</li>
        <li>some two-handed signs are taught one-handed, as they appear in the dataset;</li>
        <li>regional variants of a sign may be marked as different.</li>
      </ul>
      <p>Treat the feedback as a helpful guide, not a teacher's final judgement.</p>

      <p className="muted">
        Finger Go was developed as a Final Year Project at Asia Pacific University of Technology &amp; Innovation (APU).
      </p>
      <p><a href="#/help">How to sign to the camera →</a></p>
    </section>
  );
}
