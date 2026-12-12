import Link from "next/link";
import { loadConfig } from "@/lib/config";
import "./desk.css";

export const dynamic = "force-dynamic";

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  const config = loadConfig();
  return (
    <div className="desk">
      <header className="topbar">
        <Link href="/" className="brand">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span>
            <strong>Lead Desk</strong>
            <small>Marvice Media Private Limited</small>
          </span>
        </Link>
        <p className={`mode mode-${config.mode.toLowerCase()}`}>
          <strong>{config.mode}</strong>
          <span>{config.mode === "DEMO" ? "Nothing leaves this machine" : "Each send needs your approval"}</span>
        </p>
      </header>
      <main>{children}</main>
      <footer className="deskfoot">
        Sender {config.sender} ({config.senderVerified ? "verified" : "not verified, cannot send"}). CC is blank unless chosen for a specific email.
      </footer>
    </div>
  );
}
