"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { cleanPicks, GROUPS, picksText, togglePick } from "@/lib/pick-list";
import s from "./modules.module.css";

const KEY = "buco-module-picks-v1";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function save(picks: string[]) {
  localStorage.setItem(KEY, JSON.stringify(picks));
  listeners.forEach((listener) => listener());
}

/** Ticks live in this browser only. Nothing is sent anywhere. */
export function PickList() {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? "[]", () => "[]");
  const [copied, setCopied] = useState(false);
  let picks: string[] = [];
  try {
    picks = cleanPicks(JSON.parse(raw));
  } catch {
    picks = [];
  }
  const text = picksText(picks);

  function change(next: string[]) {
    setCopied(false);
    save(next);
  }

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
  }

  return (
    <div className={s.layout}>
      <div className={s.groups}>
        {GROUPS.map((group) => (
          <section key={group.id} aria-labelledby={`group-${group.id}`}>
            <h2 id={`group-${group.id}`}>{group.title}</h2>
            <p className={s.note}>{group.note}</p>
            <ul>
              {group.modules.map((module) => (
                <li key={module.id} className={s.item} data-picked={picks.includes(module.id) || undefined}>
                  <label>
                    <input type="checkbox" checked={picks.includes(module.id)} onChange={() => change(togglePick(picks, module.id))} />
                    <span>
                      <b>{module.name}</b>
                      <span className={s.what}>{module.what}</span>
                      <small>Needs: {module.needs}</small>
                    </span>
                  </label>
                  {module.demo && <Link href={module.demo}>Open in the demo</Link>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <aside className={s.summary} aria-live="polite">
        <h2>Your selection</h2>
        {picks.length === 0 ? (
          <p className={s.note}>Tick the modules you want to talk about. They are listed here, ready to copy.</p>
        ) : (
          <>
            <p className={s.count}>{picks.length} selected</p>
            <pre>{text}</pre>
            <button type="button" className={s.primary} onClick={copy}>{copied ? "Copied" : "Copy my selection"}</button>
            <button type="button" className={s.quiet} onClick={() => change([])}>Clear</button>
          </>
        )}
        <p className={s.note}>Saved in this browser only. Nothing is sent to Marvice or BuCo.; paste the copied list into your own email or message.</p>
      </aside>
    </div>
  );
}
