// Webcam with the landmark overlay. Mirrored for display only, so it feels like a mirror;
// landmarks are computed on the unmirrored frame, as in training.
// The framing check's advice (lib/framing.js) is shown over the top of the picture.
//
// Controls: before detection starts, a Start button sits over the picture (the learner can get
// into position first, with the skeleton and set-up check already live). Once started, a row
// below has Pause, and Restart when the page passes onRestart (restartLabel names what restarts).
// count: the 3-2-1 countdown before an attempt (a profile preference), shown over the picture.
// While loading, a loading screen covers the picture (manual testing: "add a loading screen until
// the system is ready"): a waving hand and the two steps, models (slow on the first visit, then
// cached) and the camera (waits for the learner to allow it).
const LOADING_STEPS = [["models", "Loading the sign models"], ["camera", "Starting your camera"]];

function CameraLoading({ step }) {
  const at = LOADING_STEPS.findIndex(([id]) => id === step);
  return (
    <div className="camera-loading" role="status" aria-live="polite">
      <span className="loading-hand" aria-hidden="true">🤟</span>
      <ol className="loading-steps">
        {LOADING_STEPS.map(([id, text], i) => (
          <li key={id} className={i < at ? "done" : i === at ? "now" : ""}>
            <span className="loading-mark" aria-hidden="true">{i < at ? "✓" : ""}</span>
            {text}{i === at ? "…" : ""}
          </li>
        ))}
      </ol>
      <span className="loading-hint">
        {step === "camera" ? "If your browser asks, allow the camera." : "The first time can take a few seconds."}
      </span>
    </div>
  );
}

// overlay: optional guide drawn over the picture (the tutorial's "your hand here" outline).
export default function CameraView({ videoRef, canvasRef, status, error, loadingStep = "models", framing, detecting, start, pause, count = 0, onRestart, restartLabel = "Restart", overlay = null }) {
  const ready = status === "ready";
  return (
    <div className="camera-block">
      <div className={`camera ${status === "ready" ? "" : "not-ready"}`}>
        <div className="camera-mirror">
          <video ref={videoRef} playsInline muted />
          <canvas ref={canvasRef} />
        </div>
        {ready && overlay}
        {ready && framing?.ready && (framing.issue
          ? <p className="framing-tip" role="status">{framing.issue.message}</p>
          : <p className="framing-ok" role="status" aria-label="Camera set-up looks good">✓ Good set-up</p>)}
        {ready && start && !detecting && (
          <div className="camera-start">
            <button type="button" className="button primary start-button" onClick={start}>▶ Start</button>
            <span>Get into position, then press Start.</span>
          </div>
        )}
        {ready && detecting && count > 0 && (
          <div className="camera-countdown" role="timer" aria-live="assertive">
            <span key={count}>{count}</span>
            Get ready…
          </div>
        )}
        {status === "loading" && <CameraLoading step={loadingStep} />}
        {status === "error" && <p className="camera-message error">Camera unavailable: {error}</p>}
      </div>
      {ready && start && detecting && (
        <div className="camera-controls">
          <button type="button" className="button small" onClick={pause}>⏸ Pause</button>
          {onRestart && <button type="button" className="button small" onClick={onRestart}>↺ {restartLabel}</button>}
        </div>
      )}
    </div>
  );
}
