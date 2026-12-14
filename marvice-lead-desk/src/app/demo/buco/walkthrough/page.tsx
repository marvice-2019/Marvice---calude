import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "@fontsource-variable/hanken-grotesk";
import { TABLE } from "@/lib/walkthrough";
import { Walkthrough } from "./Walkthrough";
import s from "./walkthrough.module.css";

export const metadata: Metadata = {
  title: "BuCo Table Ordering | Concept demo",
  description: "A concept walkthrough of table ordering for BuCo. by Marvice Media. Sample data only; not BuCo.'s official site.",
  robots: { index: false, follow: false },
};

const STEPS = [
  ["Scan", "A guest scans the QR on their table. The menu opens with the table number already filled in."],
  ["Order", "They choose a dish, add a modifier and a quantity, and place the order from their seat."],
  ["Acknowledge", "The order appears on the counter screen. Staff acknowledge it, prepare it and mark it ready; the guest sees each step."],
] as const;

const PILOT = [
  ["BuCo. supplies", ["The approved menu", "Modifiers for each dish", "The table list", "One staff lead for the pilot"]],
  ["Marvice sets up", ["A QR for each table", "The menu, as approved", "The staff view", "A staff walkthrough and handover"]],
  ["What we test", ["Orders reach the right table", "Modifiers come through as chosen", "How long acknowledgement takes"]],
] as const;

const LATER = ["Online payments", "POS integration", "Kitchen printers", "Delivery", "Cake preorders"];

export default async function WalkthroughPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;

  return (
    <div className={s.page}>
      <p className={s.ribbon}>Concept by Marvice Media. Not BuCo.&rsquo;s official site. Nothing here is sent anywhere.</p>

      <header className={s.intro}>
        <p className={s.badge}>Concept demo · Sample data only</p>
        <h1>BuCo Table Ordering</h1>
        <p className={s.lede}>A guided example for <b>Table {TABLE}</b>: one order, from the guest&rsquo;s phone to the counter and back. No sign-in and no personal details.</p>
        <ol className={s.steps}>
          {STEPS.map(([title, text], i) => (
            <li key={title}><span>{i + 1}</span><b>{title}</b><p>{text}</p></li>
          ))}
        </ol>
      </header>

      <main>
        <Walkthrough initialView={view === "staff" ? "staff" : "diner"} />

        <section className={s.pilot} aria-labelledby="pilot">
          <p className={s.eyebrow}>Next step, if this is useful</p>
          <h2 id="pilot">One-outlet pilot</h2>
          <div className={s.split}>
            <div>
              <h3>What you just used</h3>
              <p>A concept. It runs only in your browser on sample data, to show how an order moves. It is free to look at and commits nobody to anything.</p>
            </div>
            <div>
              <h3>What a pilot would be</h3>
              <p>A proposed paid pilot in one outlet, on BuCo.&rsquo;s real menu and tables. Scope, price and dates are agreed together after a meeting; none are quoted here.</p>
            </div>
          </div>
          <div className={s.columns}>
            {PILOT.map(([title, points]) => (
              <div key={title} className={s.card}>
                <h3>{title}</h3>
                <ul>{points.map((point) => <li key={point}>{point}</li>)}</ul>
              </div>
            ))}
          </div>
          <div className={s.later}>
            <h3>Not in this demo. Options to scope later</h3>
            <ul>{LATER.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
          <div className={s.more}>
            <h3>The rest of the product</h3>
            <p>Table ordering is one part. The pack covers the website, online ordering and the outlet dashboard as well.</p>
            <nav>
              <a href="/demo/buco/BuCo-direct-ordering-product-pack.pdf" download>Download the product pack (PDF)</a>
              <Link href="/demo/buco/modules">Choose your modules</Link>
              <Link href="/demo/buco">Concept website</Link>
              <Link href="/demo/buco/order">Online ordering demo</Link>
              <Link href="/demo/buco/manage">Outlet dashboard demo</Link>
            </nav>
          </div>
        </section>
      </main>

      <footer className={s.foot}>
        Prepared by Marvice Media Private Limited · Yuvarajgs@marvice.in · +91 78456 67204. BuCo. name and dish names belong to BuCo.
      </footer>
    </div>
  );
}
