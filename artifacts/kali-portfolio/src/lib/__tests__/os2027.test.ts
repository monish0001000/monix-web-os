import { describe, it, expect, beforeEach } from "vitest";
import { buildDeterministicPlan } from "../auraKernel";
import { loadLocalOSMemory, saveLocalOSMemory, getDefaultOSMemory } from "../osMemoryService";
import { useOSStore } from "../store";
import { resolveVoiceAppId } from "../AuraService";

const mockStorage: Record<string, string> = {};
globalThis.localStorage = {
  getItem: (k: string) => (k in mockStorage ? mockStorage[k] : null),
  setItem: (k: string, v: string) => {
    mockStorage[k] = String(v);
  },
  removeItem: (k: string) => {
    delete mockStorage[k];
  },
  clear: () => {
    for (const k of Object.keys(mockStorage)) delete mockStorage[k];
  },
  key: (i: number) => Object.keys(mockStorage)[i] ?? null,
  get length() {
    return Object.keys(mockStorage).length;
  },
} as Storage;

describe("MONIX 2027 Agentic OS Upgrades", () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  it("plans chained multi-app workflows deterministically", () => {
    const steps = buildDeterministicPlan(
      "switch to workspace 2 then open terminal then search linux ls then forge a subnet CIDR calculator"
    );
    expect(steps).toHaveLength(4);
    expect(steps[0].tool).toBe("switch_workspace");
    expect(steps[0].args.workspace).toBe(2);
    expect(steps[1].tool).toBe("open_app");
    expect(steps[1].args.appId).toBe("terminal");
    expect(steps[2].tool).toBe("browser_search");
    expect(steps[2].args.query).toBe("linux ls");
    expect(steps[3].tool).toBe("forge_app");
    expect(steps[3].args.prompt).toBe("subnet CIDR calculator");
  });

  it("persists and loads Unified OS Memory per user", () => {
    const snap = getDefaultOSMemory();
    snap.activeWorkspace = 3;
    snap.pinnedWorkflows.push({
      id: "wf_1",
      name: "Recon",
      prompt: "open terminal then open browser",
      createdAt: 1000,
    });
    saveLocalOSMemory(snap, "uid_test_1");

    const loaded = loadLocalOSMemory("uid_test_1");
    expect(loaded.activeWorkspace).toBe(3);
    expect(loaded.pinnedWorkflows).toHaveLength(1);
    expect(loaded.pinnedWorkflows[0].name).toBe("Recon");
  });

  it("manages workspace switching, forge apps, and pinned workflows in useOSStore", () => {
    const s = useOSStore.getState();
    s.setActiveWorkspace(4);
    expect(useOSStore.getState().activeWorkspace).toBe(4);

    s.addForgeApp({
      id: "forge_1",
      title: "CIDR Calc",
      prompt: "Subnet CIDR Calculator",
      html: "<html></html>",
      pinnedToDesktop: true,
      createdAt: 1234,
    });
    expect(useOSStore.getState().forgeApps).toHaveLength(1);
    s.removeForgeApp("forge_1");
    expect(useOSStore.getState().forgeApps).toHaveLength(0);
  });

  it("resolves natural voice app phrases for Aura AI", () => {
    expect(resolveVoiceAppId("chrome browser")).toBe("browser");
    expect(resolveVoiceAppId("any browser inside a website")).toBe("browser");
    expect(resolveVoiceAppId("game")).toBe("chess");
    expect(resolveVoiceAppId("portfolio")).toBe("portfolio");
    expect(resolveVoiceAppId("nonexistent app xyz")).toBeNull();
  });
});
