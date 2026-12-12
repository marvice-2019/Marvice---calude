import type { Lead } from "@/lib/prospects";
import { STAGE_LABEL } from "@/lib/stages";

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  return (
    <>
      {ok && <p className="flash flash-ok" role="status">{ok}</p>}
      {error && <p className="flash flash-err" role="alert">{error}</p>}
    </>
  );
}

export const StageBadge = ({ lead }: { lead: Lead }) => (
  <span className={`badge stage-${lead.prospect.stage.toLowerCase()}`}>{STAGE_LABEL[lead.prospect.stage]}</span>
);

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="empty">{children}</p>;

/** Links are shown only for http(s) addresses; anything else is printed as text. */
export const SourceLink = ({ url, children }: { url: string | null; children?: React.ReactNode }) =>
  url && /^https?:\/\//.test(url)
    ? <a href={url} target="_blank" rel="noreferrer noopener" className="source">{children ?? url}</a>
    : <span className="muted">{url ?? "No link recorded"}</span>;
