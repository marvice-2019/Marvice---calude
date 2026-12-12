"use client";

import { useEffect, useRef } from "react";

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Drives the page's motion from scroll and pointer position by writing CSS variables.
 *   [data-reveal]            gets data-in once it enters the viewport
 *   video[data-inview]       plays while it is on screen and shown, pauses otherwise
 *   [data-progress="exit"]   --p goes 0 to 1 as the element scrolls out of the top
 *   [data-progress="pass"]   --p goes 0 to 1 as the element crosses the viewport
 *   [data-progress="pin"]    --p goes 0 to 1 across a tall section with a sticky child;
 *                            with data-steps, data-active holds the current step,
 *                            and a film loop inside a step plays only while that step is current
 * The pointer writes --mx and --my (-0.5 to 0.5) on the page root.
 * With reduced motion, nothing here runs except the reveal, and CSS lays the page out flat.
 */
export function Motion() {
  const anchor = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = anchor.current?.parentElement;
    if (!root) return;

    const revealed = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).dataset.in = "1";
            revealed.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.15 },
    );
    root.querySelectorAll("[data-reveal]").forEach((el) => revealed.observe(el));

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => revealed.disconnect();

    root.dataset.motion = "on";
    const play = (video: HTMLVideoElement) => void video.play().catch(() => {});
    root.querySelectorAll<HTMLVideoElement>("video[data-autoplay]").forEach(play);
    const inView = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const video = entry.target as HTMLVideoElement;
        if (entry.isIntersecting && video.offsetParent) play(video);
        else video.pause();
      }
    });
    root.querySelectorAll("video[data-inview]").forEach((el) => inView.observe(el));
    const tracked = [...root.querySelectorAll<HTMLElement>("[data-progress]")];
    let frame = 0;

    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      for (const el of tracked) {
        const r = el.getBoundingClientRect();
        const mode = el.dataset.progress;
        const p =
          mode === "pin" ? clamp(-r.top / (r.height - vh))
          : mode === "exit" ? clamp(-r.top / r.height)
          : clamp((vh - r.top) / (vh + r.height));
        el.style.setProperty("--p", p.toFixed(4));
        if (el.dataset.steps) {
          const active = String(Math.round(p * (Number(el.dataset.steps) - 1)));
          if (el.dataset.active !== active) {
            el.dataset.active = active;
            el.style.setProperty("--step", active);
            el.querySelectorAll<HTMLElement>("[data-step]").forEach((step) => {
              const on = step.dataset.step === active;
              step.toggleAttribute("data-on", on);
              const video = step.querySelector("video");
              if (on && video) play(video);
              else video?.pause();
            });
          }
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onPointer = (e: PointerEvent) => {
      root.style.setProperty("--mx", (e.clientX / window.innerWidth - 0.5).toFixed(3));
      root.style.setProperty("--my", (e.clientY / window.innerHeight - 0.5).toFixed(3));
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("pointermove", onPointer, { passive: true });
    return () => {
      revealed.disconnect();
      inView.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("pointermove", onPointer);
    };
  }, []);

  return <span ref={anchor} hidden />;
}
