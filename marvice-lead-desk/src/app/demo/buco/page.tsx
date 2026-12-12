import type { Metadata } from "next";
import Image from "next/image";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/montserrat";
import { replyAction } from "./actions";
import s from "./buco.module.css";

export const metadata: Metadata = {
  title: "buco. | Breakfast, 8AM onwards (concept)",
  description: "A concept website for BuCo. by Marvice Media. Not BuCo's official site.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const img = (name: string) => `/demo/buco/${name}.jpg`;

/** Names exactly as written on BuCo's own posts. No descriptions or prices: none have been verified. */
const BREAKFAST = [
  ["buco. Brekkie Bun", "brekkie-bun"],
  ["Anda Kejriwal Toast", "anda-kejriwal-toast"],
  ["Desi Kimchi Omelette", "desi-kimchi-omelette"],
  ["Toastu", "toastu"],
  ["Anna Banana", "anna-banana"],
  ["Omelette Kra Pao", "omelette-kra-pao"],
  ["Cheese Podi Pao", "cheese-podi-pao"],
  ["French Vanilla", "french-vanilla"],
  ["Berryamma", "berryamma"],
] as const;

export default async function BucoDemo({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { sent, error } = await searchParams;

  return (
    <div className={s.page}>
      <p className={s.ribbon}>Concept by Marvice Media. Not BuCo&apos;s official website.</p>

      <header className={s.nav}>
        <a href="#top" className={s.wordmark} aria-label="buco. home">buco<span>.</span></a>
        <nav aria-label="Sections">
          <a href="#breakfast">Breakfast</a>
          <a href="#weekends">Weekends</a>
          <a href="#space">The space</a>
        </nav>
      </header>

      <section id="top" className={s.hero}>
        <div className={s.heroText}>
          <h1>
            <span className={s.shout}>Breakfast</span>
            <span className={s.at}>at</span>
            <span className={s.heroMark}>buco<span>.</span></span>
          </h1>
          <p className={s.hours}>8AM onwards</p>
          <a href="#breakfast" className={s.cta}>See what&apos;s on the plate <span aria-hidden="true">&gt;&gt;&gt;</span></a>
        </div>
        <div className={s.heroArt}>
          <div className={s.arch}>
            <Image src={img("plate")} alt="A plate from the BuCo. kitchen, shot from above on a mustard table" fill priority sizes="(min-width: 900px) 40vw, 80vw" />
          </div>
          <div className={s.coin}>
            <Image src={img("sandwich")} alt="A toasted sandwich with crisps and two dips" fill sizes="(min-width: 900px) 18vw, 36vw" />
          </div>
        </div>
      </section>

      <div className={s.ticker} aria-hidden="true">
        <div>
          {[...BREAKFAST, ...BREAKFAST].map(([name], i) => (
            <span key={i}>{name}</span>
          ))}
        </div>
      </div>

      <section id="breakfast" className={s.menu}>
        <h2>The breakfast line-up</h2>
        <p className={s.lede}>Nine plates. One good morning.</p>
        <ul className={s.dishes}>
          {BREAKFAST.map(([name, file], i) => (
            <li key={file}>
              <div className={s.dishPhoto}>
                <Image src={img(file)} alt={name} fill sizes="(min-width: 900px) 30vw, 46vw" />
              </div>
              <p><span>{String(i + 1).padStart(2, "0")}</span>{name}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="weekends" className={s.weekends}>
        <div className={s.weekendPhoto}>
          <Image src={img("weekends")} alt="Weekends at buco. poster: a thick toast topped with crisps and a side salad" fill sizes="(min-width: 900px) 40vw, 90vw" />
        </div>
        <div>
          <h2><span className={s.shout}>Weekends</span><span className={s.at}>at</span><span className={s.heroMark}>buco<span>.</span></span></h2>
          <p className={s.big}>We have a special brunch menu!!</p>
        </div>
      </section>

      <section id="space" className={s.space}>
        <Image src={img("interior")} alt="Inside BuCo.: terracotta walls, built-in seating and globe lamps" fill sizes="100vw" />
        <div className={s.spaceText}>
          <p>Mangalore-based</p>
          <h2>BuCo. opens in Bengaluru</h2>
        </div>
      </section>

      <section id="reply" className={s.reply}>
        <div>
          <p className={s.kicker}>A note from Marvice Media</p>
          <h2>This is a concept we built for BuCo.</h2>
          <p>
            The dish names and photographs are from BuCo.&apos;s own public posts. Nothing here is live, and no menu
            details, prices, address or timings have been added that we could not see for ourselves.
          </p>
          <p>
            If you run BuCo. and like the direction, we will send you a free review of your website and social presence.
            Building the site, and any campaign after it, is paid work.
          </p>
        </div>
        <form action={replyAction} className={s.form}>
          {sent && <p className={s.ok} role="status">Thank you. We have your note and will get back to you.</p>}
          {error && <p className={s.err} role="alert">{error}</p>}
          <label>Your name<input name="name" type="text" autoComplete="name" required maxLength={120} /></label>
          <label>Phone or email<input name="contact" type="text" autoComplete="tel" required maxLength={160} /></label>
          <label>Anything you want us to know<textarea name="message" rows={3} maxLength={2000} /></label>
          <label className={s.trap} aria-hidden="true">Website<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label>
          <button>Send me the free review</button>
        </form>
      </section>

      <footer className={s.foot}>
        <p>Concept by Marvice Media Private Limited · Yuvarajgs@marvice.in · +91 78456 67204</p>
        <p>BuCo. name, dishes and photographs belong to BuCo. Shown here only to illustrate this concept.</p>
      </footer>
    </div>
  );
}
