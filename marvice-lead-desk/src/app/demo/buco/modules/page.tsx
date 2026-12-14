import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/hanken-grotesk";
import w from "../walkthrough/walkthrough.module.css";
import { PickList } from "./PickList";

export const metadata: Metadata = {
  title: "BuCo. | Choose your modules | Concept demo",
  description: "A pick-list of modules for BuCo.'s ordering system, by Marvice Media. A concept; not BuCo.'s official site.",
  robots: { index: false, follow: false },
};

export default function ModulesPage() {
  return (
    <div className={w.page}>
      <p className={w.ribbon}>Concept by Marvice Media. Not BuCo.&rsquo;s official site. Nothing here is sent anywhere.</p>

      <header className={w.intro}>
        <p className={w.badge}>Concept demo · Pick-list</p>
        <h1>Choose your modules</h1>
        <p className={w.lede}>Tick what matters to BuCo. The first group is already working in the demo; the rest are proposals to scope together. No prices or dates are quoted here: both are agreed after a meeting.</p>
      </header>

      <main>
        <PickList />
        <div className={w.more}>
          <h3>See it working</h3>
          <nav>
            <Link href="/demo/buco/manage">Outlet dashboard demo</Link>
            <Link href="/demo/buco/order">Online ordering demo</Link>
            <Link href="/demo/buco/walkthrough">Table ordering walkthrough</Link>
          </nav>
        </div>
      </main>

      <footer className={w.foot}>
        Prepared by Marvice Media Private Limited · Yuvarajgs@marvice.in · +91 78456 67204. BuCo. name and dish names belong to BuCo. Swiggy and Zomato are named only as platforms BuCo. may already use.
      </footer>
    </div>
  );
}
