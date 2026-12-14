"use client";

import { useState } from "react";
import s from "./manage.module.css";

/** Preview of a repeat-visit offer. It stays in the browser; the demo has no way to send it. */
export function OfferComposer({ guests }: { guests: number }) {
  const [text, setText] = useState("Hi! We've missed you at buco. Show this message this week for a filter kaapi on us with any breakfast.");
  return (
    <div className={s.offer}>
      <label>Offer message<textarea value={text} maxLength={300} rows={4} onChange={(e) => setText(e.target.value)} /></label>
      <div>
        <p className={s.muted}>Preview · would go to {guests} repeat {guests === 1 ? "guest" : "guests"} who opted in</p>
        <p className={s.bubble}>{text || "Write a message to see it here."}</p>
        <p className={s.muted}>Simulated. Nothing is sent, and the offer text is an example, not a BuCo. promotion.</p>
      </div>
    </div>
  );
}
