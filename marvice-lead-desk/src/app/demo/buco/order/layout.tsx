import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "@fontsource-variable/hanken-grotesk";
import s from "./order.module.css";

export const metadata: Metadata = {
  title: "buco. | Order online (concept demo)",
  description: "A concept ordering demo for BuCo. by Marvice Media. No real orders or payments.",
  robots: { index: false, follow: false },
};

export default function OrderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={s.shell}>
      <p className={s.ribbon}>Ordering demo by Marvice Media. No real order is placed and no money is taken.</p>
      <header className={s.top}>
        <Link href="/demo/buco" className={s.logo} aria-label="Back to the buco. concept site">
          <Image src="/demo/buco/logo.webp" alt="bu co." width={320} height={320} />
        </Link>
        <nav><Link href="/demo/buco/order">Menu</Link><Link href="/demo/buco/manage">Outlet dashboard</Link><Link href="/demo/buco">Concept site</Link></nav>
      </header>
      <main className={s.main}>{children}</main>
      <footer className={s.foot}>
        Concept by Marvice Media Private Limited · Yuvarajgs@marvice.in · +91 78456 67204. BuCo. name, dishes and photographs belong to BuCo.
      </footer>
    </div>
  );
}
