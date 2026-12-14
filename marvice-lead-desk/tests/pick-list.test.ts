import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanPicks, GROUPS, picksText, togglePick } from "@/lib/pick-list";

const modules = GROUPS.flatMap((group) => group.modules);

describe("BuCo. module pick-list", () => {
  it("has unique ids and quotes no price, duration or result", () => {
    expect(new Set(modules.map((module) => module.id)).size).toBe(modules.length);
    const words = JSON.stringify(GROUPS);
    expect(words).not.toMatch(/₹|\bRs\b|INR|\d+\s*(h|hours?|days?|weeks?|%)\b|guarantee|increase|boost/i);
  });

  it("only links demo screens for the group that is already built", () => {
    for (const group of GROUPS) {
      for (const item of group.modules) {
        if (group.id === "core") expect(item.demo).toMatch(/^\/demo\/buco\//);
        else expect(item.demo).toBeUndefined();
      }
    }
  });

  it("drops unknown ids and keeps list order", () => {
    expect(cleanPicks(["payments", "free-money", "site", 7])).toEqual(["site", "payments"]);
    expect(cleanPicks("payments")).toEqual([]);
    expect(togglePick(["site"], "payments")).toEqual(["site", "payments"]);
    expect(togglePick(["site", "payments"], "site")).toEqual(["payments"]);
  });

  it("writes the selection as plain text grouped by section", () => {
    expect(picksText([])).toBe("");
    expect(picksText(["payments", "site"])).toBe(
      "BuCo. modules we would like to discuss:\n\nAlready in the demo:\n- Website with online ordering\n\nGrow direct orders:\n- UPI and card payment",
    );
  });

  it("sends nothing: no network call, server action or form in the page", () => {
    for (const file of ["src/lib/pick-list.ts", "src/app/demo/buco/modules/PickList.tsx", "src/app/demo/buco/modules/page.tsx"]) {
      expect(readFileSync(file, "utf8")).not.toMatch(/fetch\(|use server|<form|XMLHttpRequest|sendBeacon|type="(email|tel)"/);
    }
  });
});
