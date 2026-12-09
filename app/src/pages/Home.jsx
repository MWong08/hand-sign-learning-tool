// Home: the curriculum as a learning path (IR FR4). Each unit is a coloured banner followed by
// a trail of round buttons, then the unit review; units unlock in order as the previous one is
// mastered. Signs are taught in lessons of 2-4 (lib/lesson.js), one button per lesson, with its
// signs named beside it and a dot per sign (gold once mastered), so every sign stays on the path
// (supervisor's sketch) while one tap = one lesson (manual testing: one lesson used to show as
// 2-4 buttons). The next lesson is marked "Start". A 💬 phrase stop follows the lesson that
// teaches a phrase's last sign (lib/lesson.js phraseStops; one stop per lesson, however many
// phrases). Supervisor meeting 2 found the path too long: the buttons zigzag left and right,
// joined by a line (App.css .trail.zigzag).
// First visit: the tutorial is offered once in a dialog (TutorialOffer.jsx); afterwards it is under More.
// Before the path (beside it on wide screens): daily goal, colour guide, weak-sign review, phrases, quiz, free signing and text to sign.
import ColourGuide from "../components/ColourGuide.jsx";
import TutorialOffer from "../components/TutorialOffer.jsx";
import { usePreference } from "../components/ui.jsx";
import { useSkipAhead } from "../components/SkipDialog.jsx";
import { bestStars, lessonsOf, phraseStops, unfinishedBefore, unitReviewKey } from "../lib/lesson.js";
import { isPhraseUnlocked, isUnitUnlocked, unitStatus } from "../lib/progress.js";
import { weakSigns } from "../lib/review.js";
import { SEEN_KEY } from "../lib/tutorial.js";
import { labelOf } from "../lib/vocabulary.js";

export const UNIT_COLORS = ["#22a35a", "#1d8fe0", "#9b51e0", "#e8590c", "#d6336c", "#0ca678", "#f59f00", "#5c7cfa"];

// lesson stars, e.g. ★★☆
function Stars({ n }) {
  return <span className="node-stars">{"★".repeat(n)}<span className="off">{"★".repeat(3 - n)}</span></span>;
}

// a link on the path; when locked, a button that offers to skip ahead (SkipDialog.jsx).
// onSkip (optional): the link skips earlier lessons, so a click asks first instead of opening it.
function PathLink({ open, href, onLocked, onSkip = null, label, lockedLabel, className, children }) {
  const ask = onSkip && ((e) => { e.preventDefault(); onSkip(); });
  return open
    ? <a className={className} href={href} aria-label={label} onClick={ask ?? undefined}>{children}</a>
    : <button type="button" className={className} onClick={onLocked} aria-label={lockedLabel}>{children}</button>;
}

export default function Home({ vocab, progress }) {
  const { records, unlockAll, skipped, game, attempts } = progress;
  const stars = bestStars(progress.lessons);
  const unlockedSigns = vocab.units.filter((_, k) => isUnitUnlocked(vocab.units, k, records, unlockAll, skipped)).flatMap((x) => x.signs.map((sg) => sg.id));
  const toReview = weakSigns(attempts, unlockedSigns).length;
  const firstLocked = vocab.units.findIndex((_, k) => !isUnitUnlocked(vocab.units, k, records, unlockAll, skipped));
  const skipper = useSkipAhead(vocab, progress);
  const [tutorialSeen] = usePreference(SEEN_KEY, false);
  const phrasesOpen = vocab.phrases.filter((p) => isPhraseUnlocked(p, records, unlockAll, skipped)).length;
  const newcomer = Object.keys(records).length === 0;
  const stops = phraseStops(vocab);
  const phrasesDone = new Set(progress.lessons.map((l) => l.key));
  const phraseText = (p) => p.english.replace(/\s*\([^)]*\)/g, ""); // "Hello, (this is) my mom." -> "Hello, my mom."
  // the "current" unit: first unlocked one not yet complete
  const currentUnit = vocab.units.findIndex((u, i) => isUnitUnlocked(vocab.units, i, records, unlockAll, skipped) && !unitStatus(u, records).complete);

  return (
    <section className="home">
      {/* daily goal, colour guide and the other modes come first (UAT: they were only reached by
          scrolling past the whole path); on wide screens they sit beside the path instead */}
      <div className="home-side">
        <div className="daily-card">
          <div>
            <h1>{newcomer ? "Welcome! Let's learn to sign 👋" : game.goalMet ? "Daily goal reached! 🎉" : "Keep it going!"}</h1>
            <p className="muted">
              {newcomer
                ? <>Real-time feedback on your American Sign Language, right from your camera. New here? <a href="#/tutorial">Take the 1-minute tutorial</a>.</>
                : <>Daily goal: <strong>{Math.min(game.todayXp, game.goal)} / {game.goal} XP</strong>{game.streak > 0 && <> · 🔥 {game.streak}-day streak</>}</>}
            </p>
            <div className="goal-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (game.todayXp / game.goal) * 100)}%` }} /></div>
          </div>
        </div>

        <ColourGuide />

        <div className="home-modes">
        <h2 className="section-title">Beyond single words</h2>
        <div className="mode-tiles">
          <a className="mode-tile review" href="#/review">
            <span className="mode-icon" aria-hidden="true">🔁</span>
            <span className="mode-name">Practise weak signs</span>
            <span className="mode-desc">{toReview ? `${toReview} sign${toReview > 1 ? "s" : ""} to go over again, with a side-by-side replay.` : "Signs you find hard will show up here."}</span>
          </a>
          <a className="mode-tile phrases" href="#/phrases">
            <span className="mode-icon" aria-hidden="true">💬</span>
            <span className="mode-name">Phrases</span>
            <span className="mode-desc">Sign short phrases like “Hello, my mom”. {phrasesOpen} of {vocab.phrases.length} unlocked.</span>
          </a>
          <a className="mode-tile quiz" href="#/quiz">
            <span className="mode-icon" aria-hidden="true">🎯</span>
            <span className="mode-name">Quiz</span>
            <span className="mode-desc">Sign words from memory. The answer appears after you try.</span>
          </a>
          <a className="mode-tile free" href="#/free">
            <span className="mode-icon" aria-hidden="true">✋</span>
            <span className="mode-name">Free signing</span>
            <span className="mode-desc">Sign any words in any order and watch them appear.</span>
          </a>
          <a className="mode-tile translate" href="#/translate">
            <span className="mode-icon" aria-hidden="true">🔤</span>
            <span className="mode-name">Text to sign</span>
            <span className="mode-desc">Type or drag words into a sentence and watch it signed.</span>
          </a>
        </div>
        </div>
      </div>

      <ol className="path">
        {vocab.units.map((unit, u) => {
          const open = isUnitUnlocked(vocab.units, u, records, unlockAll, skipped);
          const status = unitStatus(unit, records);
          const color = UNIT_COLORS[u % UNIT_COLORS.length];
          const lessons = lessonsOf(vocab, u);
          const allMastered = (signs) => signs.every((id) => records[id]?.mastered);
          // opening lesson i (or the review, i = lessons.length) with earlier lessons not done: confirm first
          const skipCheck = (i, href) => {
            const earlier = unfinishedBefore(lessons, i, stars, records);
            return earlier.length ? () => skipper.askLesson(i === lessons.length ? "review" : i, href, earlier) : null;
          };
          // the next step in the current unit: the first lesson not done yet, then the unit review
          // (only until it has been done once: manual testing found "Start" left on a finished review)
          const reviewed = stars[unitReviewKey(unit)] > 0;
          let next = -1;
          if (u === currentUnit) {
            next = lessons.findIndex((l) => !stars[l.key] && !allMastered(l.signs));
            if (next === -1 && !status.complete && !reviewed) next = lessons.length;
          }
          return (
            <li key={unit.id} className={`path-unit ${open ? "" : "locked"}`} style={{ "--unit": color }}>
              <PathLink className="unit-banner" open={open} href={`#/unit/${u}`} onLocked={() => skipper.askUnit(u)}
                lockedLabel={`Unit ${u + 1}, ${unit.title}: locked. Skip ahead?`}>
                <span>
                  <span className="unit-number">Unit {u + 1}</span>
                  <span className="unit-name">{unit.title}</span>
                </span>
                <span className="unit-banner-side">
                  {status.complete ? "🏆" : open ? `${status.mastered}/${status.total}` : "🔒 Skip ahead"}
                </span>
              </PathLink>
              {/* one button per lesson, zigzagging left and right (supervisor's sketch), with phrase stops */}
              <ol className="trail zigzag">
                {lessons.flatMap((l, i) => {
                  const done = stars[l.key] ?? 0;
                  const allDone = allMastered(l.signs);
                  const masteredCount = l.signs.filter((id) => records[id]?.mastered).length;
                  const isNext = open && i === next;
                  const state = !open ? "locked" : allDone ? "mastered" : isNext ? "current" : done ? "done" : "open";
                  const href = `#/lesson/${u}/${i}`;
                  const names = l.signs.map((id) => labelOf(vocab, id));
                  const items = [(
                    <li key={l.key}>
                      <PathLink className={`node ${state}`} open={open} href={href} onLocked={() => skipper.askUnit(u)} onSkip={skipCheck(i, href)}
                        label={`Lesson ${i + 1}: ${names.join(", ")}. ${masteredCount} of ${names.length} signs mastered${done ? `, ${done} of 3 stars` : ""}`}
                        lockedLabel={`Lesson ${i + 1}: ${names.join(", ")}. Locked. Skip ahead to Unit ${u + 1}?`}>
                        {isNext && <span className="node-start">Start</span>}
                        <span className="node-face" aria-hidden="true">{state === "locked" ? "🔒" : allDone ? "★" : done ? "✓" : "✋"}</span>
                      </PathLink>
                      <span className="node-label" aria-hidden="true">
                        <span className="node-kicker">Lesson {i + 1}{done > 0 && <> <Stars n={done} /></>}</span>
                        <strong>{names.join(" · ")}</strong>
                        <span className="node-dots">{l.signs.map((id) => <span key={id} className={records[id]?.mastered ? "on" : ""} />)}</span>
                      </span>
                    </li>
                  )];
                  // the phrases this lesson completes: one stop (several would crowd the path, e.g. 9 in Unit 8);
                  // one phrase opens it, several open the Phrases page
                  const group = (stops[`${u}:${i}`] ?? []).map((k) => ({ k, phrase: vocab.phrases[k] }));
                  if (group.length) {
                    const ready = group.filter(({ phrase }) => isPhraseUnlocked(phrase, records, unlockAll, skipped));
                    const allDone = group.every(({ phrase }) => phrasesDone.has(`phrase:${phrase.gloss}`));
                    const single = group.length === 1 ? group[0] : null;
                    const first = phraseText(group[0].phrase);
                    const what = single ? `Phrase “${first}”` : `${group.length} phrases: ${group.map(({ phrase }) => phraseText(phrase)).join(" ")}`;
                    // a single phrase whose signs aren't all mastered asks first, as on the Phrases page
                    const canOpen = open && (!single || ready.length > 0);
                    items.push(
                      <li key={`phrases-${i}`}>
                        <PathLink className={`node phrase ${!open ? "locked" : allDone ? "done" : ready.length ? "" : "open"}`} open={canOpen}
                          href={single ? `#/phrase/${single.k}` : "#/phrases"} onLocked={() => (open ? skipper.askPhrase(single.k) : skipper.askUnit(u))}
                          label={`${what}${allDone ? ", done" : ""}`}
                          lockedLabel={open ? `${what}: try it before mastering its signs?` : `${what}: locked. Skip ahead?`}>
                          <span className="node-face" aria-hidden="true">{open ? "💬" : "🔒"}</span>
                        </PathLink>
                        <span className="node-label" aria-hidden="true">
                          <span className="node-kicker">{single ? "Phrase" : `${group.length} phrases`}{allDone && " ✓"}</span>
                          <strong>{first}</strong>
                          {!single && <span className="node-more">+ {group.length - 1} more</span>}
                        </span>
                      </li>,
                    );
                  }
                  return items;
                })}
                <li>
                  <PathLink className={`node review ${!open ? "locked" : status.complete ? "mastered" : next === lessons.length ? "current" : reviewed ? "done" : "open"}`}
                    open={open} href={`#/lesson/${u}/review`} onLocked={() => skipper.askUnit(u)} onSkip={skipCheck(lessons.length, `#/lesson/${u}/review`)}
                    label={`Unit ${u + 1} review: every sign of the unit, mixed`} lockedLabel={`Unit ${u + 1} review: locked. Skip ahead?`}>
                    {open && next === lessons.length && <span className="node-start">Start</span>}
                    <span className="node-face" aria-hidden="true">🏆</span>
                  </PathLink>
                  <span className="node-label" aria-hidden="true">
                    <span className="node-kicker">Unit review{reviewed && <> <Stars n={stars[unitReviewKey(unit)]} /></>}</span>
                    <strong>All {unit.signs.length} signs</strong>
                  </span>
                </li>
              </ol>
              {/* the hint only under the first locked unit: the later banners already say "Skip ahead" */}
              {!open && u === firstLocked && (
                <p className="unit-hint">
                  Master Unit {u} to unlock{" "}
                  <button type="button" className="link-button" onClick={() => skipper.askUnit(u)}>or skip ahead ⏭️</button>
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {skipper.dialog}
      {!tutorialSeen && <TutorialOffer progress={progress} />}
    </section>
  );
}
