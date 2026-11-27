"use client";

import { useEffect, useRef, useState } from "react";

// "?" button in the masthead with the short app introduction video.
// Each person sees the video automatically once (their first visit); after
// that it only plays from the "?". When the video closes it is pulled back
// into the "?" so people learn where to find it again.
export default function HelpVideo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);
  const recorded = useRef(false);
  const [needsClick, setNeedsClick] = useState(false);
  const [hint, setHint] = useState(false);

  // Always plays with sound. If the browser blocks sound because the person
  // has not clicked anything on the page yet, wait for one click instead of
  // playing muted.
  const play = async () => {
    const v = video.current;
    if (!v) return;
    v.muted = false;
    v.volume = 1;
    try { await v.play(); setNeedsClick(false); }
    catch { v.pause(); setNeedsClick(true); }
  };

  const open = () => {
    const d = dialog.current;
    if (!d || d.open) return;
    closing.current = false;
    d.showModal();
    void play();
  };

  const recordSeen = () => {
    if (recorded.current) return;
    recorded.current = true;
    void fetch("/api/intro-video", { method: "POST" }).catch(() => {});
  };

  const finish = () => {
    const d = dialog.current, v = video.current;
    d?.getAnimations({ subtree: false }).forEach(a => a.cancel());
    d?.close();
    if (v) { v.pause(); v.currentTime = 0; v.muted = false; }
    setNeedsClick(false);
    closing.current = false;
    setHint(true);
  };

  // Pull the video into the "?" button, then close it.
  const close = () => {
    const d = dialog.current, b = button.current;
    if (!d?.open || closing.current) return;
    closing.current = true;
    recordSeen();
    video.current?.pause();
    if (!b || window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof d.animate !== "function") { finish(); return; }
    const from = d.getBoundingClientRect(), to = b.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const scale = Math.max(to.width / from.width, 0.01);
    const suction = d.animate([
      { transform: "translate(0, 0) scale(1)", opacity: 1, borderRadius: "2px", filter: "none" },
      { transform: `translate(${dx * 0.12}px, ${dy * 0.12}px) scale(0.9, 0.82)`, opacity: 1, borderRadius: "10px", offset: 0.2 },
      { transform: `translate(${dx * 0.7}px, ${dy * 0.7}px) scale(0.18, 0.12)`, opacity: 0.9, borderRadius: "40%", filter: "brightness(1.4) saturate(1.3)", offset: 0.78 },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0, borderRadius: "50%", filter: "brightness(1.8)" },
    ], { duration: 640, easing: "cubic-bezier(.42, 0, .8, .45)", fill: "forwards" });
    try { d.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, easing: "ease-in", fill: "forwards", pseudoElement: "::backdrop" }); } catch {}
    suction.onfinish = finish;
    suction.oncancel = () => { if (closing.current) finish(); };
  };

  // First visit for this person: show the video automatically.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/intro-video", { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then((result: { seen?: boolean } | null) => {
        if (cancelled || !result || result.seen !== false) return;
        recorded.current = false;
        open();
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Stop the "?" glowing a few seconds after the video goes into it.
  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(false), 4200);
    return () => clearTimeout(id);
  }, [hint]);

  return <>
    <button ref={button} type="button" className={`masthead-help ${hint ? "is-hint" : ""}`} onClick={open} aria-haspopup="dialog" aria-label="Watch the app introduction video" title="What is this app? Watch the 25-second introduction">?</button>
    <dialog ref={dialog} className="help-video" aria-label="AFSS Control Desk introduction"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === dialog.current) close(); }}>
      <div className="help-video-head">
        <strong>AFSS Control Desk in 25 seconds</strong>
        <button type="button" onClick={close} aria-label="Close video">Close</button>
      </div>
      <div className="help-video-frame">
        <video ref={video} src="/help/afss-intro.mp4" poster="/help/afss-intro.jpg" controls playsInline preload="none" onEnded={close} onPlay={() => setNeedsClick(false)} />
        {needsClick && <button type="button" className="help-video-play" onClick={() => void play()}><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>Play with sound</button>}
      </div>
      <p>Names and dollar amounts in this video are examples. Watch it again any time from the <b>?</b> at the top.</p>
    </dialog>
  </>;
}
