// How to sign it: the reference clip of a real Deaf signer (with slow motion / mirror).
// (16 Dec: the "Hand shape" tab, an animated skeleton of the average signer, was removed after
// testing showed the averaged hand was harder to read than the video. The skeleton is still used
// after an attempt, where it compares the learner's own hand with the template.)
import { SignVideo } from "./ui.jsx";

export default function ReferencePanel({ signId, label }) {
  return (
    <figure className="reference card">
      <SignVideo key={signId} signId={signId} controls />
      <figcaption>
        How to sign <strong>{label}</strong>. Clip: PopSign ASL v1.0 (Georgia Tech / DPAN), CC BY 4.0
      </figcaption>
    </figure>
  );
}
