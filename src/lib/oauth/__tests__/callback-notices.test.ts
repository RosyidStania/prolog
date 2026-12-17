import { describe, expect, it } from "vitest";
import { resolveOAuthCallbackState } from "../callback-notices";

function paramsFrom(record: Record<string, string>) {
  const sp = new URLSearchParams(record);
  return sp;
}

describe("resolveOAuthCallbackState", () => {
  it("routes v2 provider OAuth callbacks (?vercel, ?supabase, ?jira) to Step 3 and integrations tab with user notices", () => {
    const vercelRes = resolveOAuthCallbackState(paramsFrom({ vercel: "connected" }));
    expect(vercelRes.initialOnboardingStep).toBe(3);
    expect(vercelRes.initialSettingsTab).toBe("integrations");
    expect(vercelRes.notices).toEqual([
      expect.objectContaining({
        provider: "vercel",
        status: "connected",
        role: "status",
      }),
    ]);

    const supabaseRes = resolveOAuthCallbackState(paramsFrom({ supabase: "denied" }));
    expect(supabaseRes.initialOnboardingStep).toBe(3);
    expect(supabaseRes.initialSettingsTab).toBe("integrations");
    expect(supabaseRes.notices).toEqual([
      expect.objectContaining({
        provider: "supabase",
        status: "denied",
        role: "alert",
      }),
    ]);

    const jiraRes = resolveOAuthCallbackState(paramsFrom({ jira: "error" }));
    expect(jiraRes.initialOnboardingStep).toBe(3);
    expect(jiraRes.initialSettingsTab).toBe("integrations");
    expect(jiraRes.notices).toEqual([
      expect.objectContaining({
        provider: "jira",
        status: "error",
        role: "alert",
      }),
    ]);
  });

  it("preserves GitHub Step 2, Google Step 3, and explicit tab routing", () => {
    expect(
      resolveOAuthCallbackState(paramsFrom({ github: "connected" }))
        .initialOnboardingStep
    ).toBe(2);
    expect(
      resolveOAuthCallbackState(paramsFrom({ google: "connected" }))
        .initialOnboardingStep
    ).toBe(3);
    expect(
      resolveOAuthCallbackState(paramsFrom({ tab: "integrations" }))
        .initialSettingsTab
    ).toBe("integrations");
    expect(resolveOAuthCallbackState(paramsFrom({})).initialOnboardingStep).toBe(1);
    expect(resolveOAuthCallbackState(paramsFrom({})).initialSettingsTab).toBe(
      "profile"
    );
  });
});
