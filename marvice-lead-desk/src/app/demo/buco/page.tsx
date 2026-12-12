import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "@fontsource-variable/hanken-grotesk";
import { replyAction } from "./actions";
import { Motion } from "./Motion";
import s from "./buco.module.css";

export const metadata: Metadata = {
  title: "buco. | Breakfast, 8AM onwards (concept)",
  description: "A concept website for BuCo. by Marvice Media. Not BuCo's official site.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const file = (name: string) => `/demo/buco/${name}`;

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

/** Names exactly as lettered on BuCo's own posts. */
const BAKEHOUSE = [
  ["Mr. Bobs", "mr-bobs"],
  ["Naughty Bob", "naughty-bob"],
  ["The Grinch", "the-grinch"],
  ["Chicken Pad Kra Pao Bun", "chicken-pad-kra-pao-bun"],
  ["Motte Roast Bun", "motte-roast-bun"],
  ["Kimchi Korean Bun", "kimchi-korean-bun"],
  ["Chilly Cheese Toast", "chilly-cheese-toast"],
  ["Roast Chicken Sandwich", "roast-chicken-sandwich"],
  ["The Fun-Gui", "the-fun-gui"],
  ["The Cucu Sandwich", "the-cucu-sandwich"],
] as const;

const film = (name: string) => `/demo/buco/film/${name}`;

/** Short silent loops cut from BuCo.'s two public reels. Food, hands and the room only. */
const HERO_LOOPS = [["hero-toast", "cardL"], ["hero-plate", "cardR"], ["hero-wall", "cardC"]] as const;
const FILM = ["film-1", "film-2", "film-3", "film-4", "film-5", "film-6"] as const;

/** Stills from BuCo.'s own reel. None shows a person. */
const SPACE = [
  ["outside", "Outside", "The red building from the street, with trees in front"],
  ["counter", "The counter", "Pastries on a glass display counter"],
  ["table", "A table", "Plates, a glass of filter coffee and an iced drink on a wooden table"],
  ["wall", "The wall", "The bu co. wordmark painted on the red wall"],
] as const;

const two = (n: number) => String(n).padStart(2, "0");

export default async function BucoDemo({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { sent, error } = await searchParams;

  return (
    <div className={s.page}>
      <Motion />
      <p className={s.ribbon}>A concept by Marvice Media. Not BuCo.&apos;s official website.</p>

      <header className={s.nav}>
        <a href="#top" className={s.logo} aria-label="buco. home">
          <Image src={file("logo.webp")} alt="bu co. Artisanal Bakery & Cafe" width={320} height={320} priority />
        </a>
        <nav aria-label="Sections">
          <a href="#breakfast">Breakfast</a>
          <a href="#kitchen">Kitchen</a>
          <a href="#bakehouse">Bakehouse</a>
          <a href="#weekends">Weekends</a>
          <a href="#space">The space</a>
          <Link href="/demo/buco/order" className={s.cta}>Order online</Link>
        </nav>
      </header>

      <section id="top" className={s.hero} data-progress="exit">
        <div className={s.stage} aria-hidden="true">
          <div className={s.fan}>
            <div className={s.sun} />
            {HERO_LOOPS.map(([name, place]) => (
              <div key={name} className={`${s.card} ${s[place]}`}>
                <div><video src={film(`${name}.mp4`)} poster={film(`${name}.jpg`)} muted loop playsInline preload="metadata" data-autoplay /></div>
              </div>
            ))}
            <div className={s.plate}><Image src={file("round-plate.webp")} alt="" width={640} height={640} priority /></div>
          </div>
        </div>

        <h1 className={s.title}>
          <span className={s.line} data-reveal><span>Breakfast</span></span>
          <span className={s.line} data-reveal><span>at <em>buco.</em></span></span>
        </h1>

        <dl className={s.facts}>
          <div><dt>Open</dt><dd>8AM to 9PM</dd></div>
          <div><dt>Closed</dt><dd>Tuesdays</dd></div>
          <div><dt>Instagram</dt><dd>@buco.blr</dd></div>
        </dl>
        <Link href="/demo/buco/order" className={s.order}>Order online <span aria-hidden="true">→</span></Link>
      </section>

      <div className={s.ticker} data-progress="pass" aria-hidden="true">
        <p>{[...BREAKFAST, ...BREAKFAST].map(([name], i) => <span key={i} style={{ display: "contents" }}>{name}<span>·</span></span>)}</p>
      </div>

      <section id="breakfast" className={s.lineup} data-progress="pin" data-steps={BREAKFAST.length} data-active="0">
        <div className={s.pin}>
          <div className={s.lineupHead}>
            <h2>The breakfast line-up</h2>
            <p className={s.count} aria-hidden="true">
              <span className={s.countNow}>
                {BREAKFAST.map((_, i) => <span key={i} data-step={i} data-on={i === 0 ? "" : undefined}>{two(i + 1)}</span>)}
              </span>
              <span>/ {two(BREAKFAST.length)}</span>
            </p>
          </div>

          <div className={s.scene}>
            <ul className={s.ring}>
              {BREAKFAST.map(([name, slug], i) => (
                <li key={slug} style={{ "--i": i } as CSSProperties}>
                  <Image src={file(`round-${slug}.webp`)} alt={name} width={640} height={640} />
                  <p>{name}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className={s.names} aria-hidden="true">
            {BREAKFAST.map(([name], i) => <p key={name} data-step={i} data-on={i === 0 ? "" : undefined}>{name}</p>)}
          </div>
          <div className={s.rule} aria-hidden="true"><span /></div>
        </div>
      </section>

      <section id="kitchen" className={s.film} data-progress="pin" data-steps={FILM.length}>
        <div className={s.filmPin}>
          <div className={s.filmHead}>
            <h2>In the <em>kitchen</em></h2>
            <p className={s.eyebrow}>Film from buco.&apos;s own reels</p>
          </div>
          <div className={s.reelScene}>
            <ul className={s.reel}>
              {FILM.map((name, i) => (
                <li key={name} data-step={i} style={{ "--i": i } as CSSProperties}>
                  <div><video src={film(`${name}.mp4`)} poster={film(`${name}.jpg`)} muted loop playsInline preload="none" aria-label={`Kitchen film, part ${i + 1} of ${FILM.length}`} /></div>
                  <span aria-hidden="true">{two(i + 1)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className={s.filmFoot}>
            <p className={s.quote}>
              &ldquo;It&apos;s a little artisanal bakery and cafe from Mangalore.&rdquo;
              <small>As said in buco.&apos;s reel with The Conservatory</small>
            </p>
            <div className={s.rule} aria-hidden="true"><span /></div>
          </div>
        </div>
      </section>

      <section id="bakehouse" className={s.shelf} data-progress="pin">
        <div className={s.shelfPin}>
          <div className={s.shelfHead}>
            <p className={s.eyebrow}>Artisanal bakehouse and cafe</p>
            <h2>From the <em>bakehouse</em></h2>
          </div>
          <ul className={s.track}>
            {BAKEHOUSE.map(([name, slug], i) => (
              <li key={slug}>
                <Image src={file(`bake-${slug}.jpg`)} alt={name} width={800} height={800} />
                <p><span>{two(i + 1)}</span>{name}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="weekends" className={s.weekends} data-progress="pass">
        <div className={s.weekendText}>
          <p className={s.eyebrow} data-reveal>Saturday and Sunday</p>
          <h2>
            <span className={s.line} data-reveal><span>Weekends</span></span>
            <span className={s.line} data-reveal><span>at <em>buco.</em></span></span>
          </h2>
          <p className={s.statement} data-reveal>We have a special brunch menu.</p>
        </div>
        <div className={s.print}>
          <Image src={file("weekends-toast.jpg")} alt="A thick-cut toast topped with crisps, with a side salad" width={780} height={330} />
        </div>
      </section>

      <section id="space" className={s.space} data-progress="pass">
        <div className={s.spacePhoto}>
          <Image src={file("interior.jpg")} alt="Inside BuCo.: terracotta walls, built-in seating and globe lamps" fill sizes="100vw" />
          <video src={film("space.mp4")} poster={film("space.jpg")} muted loop playsInline preload="none" data-inview aria-hidden="true" />
        </div>
        <div className={s.spaceText}>
          <p className={s.eyebrow} data-reveal>From Mangalore with love</p>
          <h2><span className={s.line} data-reveal><span>BuCo. opens</span></span><span className={s.line} data-reveal><span>in <em>Bengaluru</em></span></span></h2>
        </div>
      </section>

      <section className={s.gallery} data-progress="pass" aria-label="More of the space">
        <ul>
          {SPACE.map(([slug, label, alt], i) => (
            <li key={slug} style={{ "--i": i } as CSSProperties}>
              <Image src={file(`space-${slug}.jpg`)} alt={alt} width={720} height={800} />
              <p><span>{two(i + 1)}</span>{label}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={s.try}>
        <p className={s.eyebrow}>Working demo</p>
        <h2>Order from the table, <em>run it from the counter</em></h2>
        <div className={s.tryLinks}>
          <Link href="/demo/buco/order">
            <strong>Order online</strong>
            <span>Menu, basket, a simulated payment and live order tracking, as a guest sees it.</span>
          </Link>
          <Link href="/demo/buco/manage">
            <strong>Outlet dashboard</strong>
            <span>Orders, menu and bulk upload, and the QR menu. Open without a login for this demo; in the live build it is the outlet&apos;s private admin area.</span>
          </Link>
        </div>
      </section>

      <section id="reply" className={s.reply}>
        <div>
          <p className={s.eyebrow}>A note from Marvice Media</p>
          <h2>This is a concept we built for BuCo.</h2>
          <p>
            The dish names, photographs and film are from BuCo.&apos;s own public posts. Nothing here is live, and no menu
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
          <label>Anything you want us to know<textarea name="message" rows={2} maxLength={2000} /></label>
          <label className={s.trap} aria-hidden="true">Website<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label>
          <button>Send me the free review</button>
        </form>
      </section>

      <footer className={s.foot}>
        <p>Concept by Marvice Media Private Limited · Yuvarajgs@marvice.in · +91 78456 67204</p>
        <p>BuCo. name, dishes, photographs and film belong to BuCo. Shown here only to illustrate this concept.</p>
      </footer>
    </div>
  );
}
