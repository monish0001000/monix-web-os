import { describe, it, expect, beforeEach } from "vitest";
import { LINUX_COMMANDS, filterCommands, getCommandDoc } from "../commandsData";
import {
  createInitialSandboxState,
  executeSandboxCommand,
  getAutocompleteCandidates,
  getNodeAt,
} from "../sandboxEngine";
import { LINUX_CHALLENGES } from "../challengesData";
import { SandboxState } from "../types";

describe("Linux Command Learning Lab — Catalog", () => {
  it("covers all skill levels and all 9 categories", () => {
    const levels = new Set(LINUX_COMMANDS.map((c) => c.level));
    const categories = new Set(LINUX_COMMANDS.map((c) => c.category));
    expect(levels.has("beginner")).toBe(true);
    expect(levels.has("intermediate")).toBe(true);
    expect(levels.has("advanced")).toBe(true);
    expect(categories.size).toBe(9);
  });

  it("includes every essential Linux command with syntax, explanation, and examples", () => {
    const required = [
      "ls", "cd", "pwd", "mkdir", "rm", "cp", "mv", "cat", "less", "head", "tail",
      "find", "grep", "chmod", "chown", "ps", "top", "htop", "kill", "ss", "netstat",
      "ip", "ifconfig", "curl", "ping", "dig", "systemctl", "journalctl", "df", "du",
      "free", "apt", "pacman", "useradd", "passwd", "sudo", "su", "ufw", "iptables",
      "ssh", "tar", "awk", "sed",
    ];
    for (const name of required) {
      const doc = getCommandDoc(name);
      expect(doc, `missing doc for ${name}`).toBeDefined();
      expect(doc!.explanation.length).toBeGreaterThan(20);
      expect(doc!.syntax.length).toBeGreaterThan(0);
      expect(doc!.examples.length).toBeGreaterThan(0);
      expect(doc!.useCases.length).toBeGreaterThan(0);
    }
  });

  it("filters commands by query, level, and category", () => {
    const netIntermediate = filterCommands({ level: "intermediate", category: "networking" });
    expect(netIntermediate.some((c) => c.name === "ss")).toBe(true);
    expect(netIntermediate.every((c) => c.level === "intermediate" && c.category === "networking")).toBe(true);

    const search = filterCommands({ query: "firewall" });
    expect(search.some((c) => c.name === "ufw")).toBe(true);
  });
});

describe("Linux Command Learning Lab — Sandbox Engine", () => {
  let state: SandboxState;

  beforeEach(() => {
    state = createInitialSandboxState();
  });

  it("navigates directories and lists hidden files with ls -la", () => {
    const pwdRes = executeSandboxCommand("pwd", state);
    expect(pwdRes.output[0].text).toBe("/home/monix");

    const lsRes = executeSandboxCommand("ls -la", pwdRes.nextState);
    expect(lsRes.exitCode).toBe(0);
    expect(lsRes.output.some((l) => l.text.includes(".bashrc"))).toBe(true);

    const cdRes = executeSandboxCommand("cd /var/log", lsRes.nextState);
    expect(cdRes.exitCode).toBe(0);
    expect(cdRes.nextState.cwd).toBe("/var/log");
  });

  it("creates, copies, moves, and safely deletes files & nested dirs", () => {
    let res = executeSandboxCommand("mkdir -p Projects/demo/sub", state);
    expect(res.exitCode).toBe(0);
    expect(getNodeAt(res.nextState.fs, "/home/monix/Projects/demo/sub")?.type).toBe("dir");

    res = executeSandboxCommand("cp config.env config.env.bak", res.nextState);
    expect(res.exitCode).toBe(0);
    expect(getNodeAt(res.nextState.fs, "/home/monix/config.env.bak")?.type).toBe("file");

    res = executeSandboxCommand("mv config.env.bak Projects/demo/backup.env", res.nextState);
    expect(res.exitCode).toBe(0);
    expect(getNodeAt(res.nextState.fs, "/home/monix/Projects/demo/backup.env")?.type).toBe("file");

    const danger = executeSandboxCommand("rm -rf /", res.nextState);
    expect(danger.exitCode).toBe(1);
  });

  it("supports pipes and output redirection", () => {
    const pipeRes = executeSandboxCommand("cat /var/log/auth.log | grep -i failed", state);
    expect(pipeRes.exitCode).toBe(0);
    expect(pipeRes.output).toHaveLength(3);

    let redir = executeSandboxCommand('echo "line1" > out.txt', state);
    expect(redir.exitCode).toBe(0);
    redir = executeSandboxCommand('echo "line2" >> out.txt', redir.nextState);
    const file = getNodeAt(redir.nextState.fs, "/home/monix/out.txt");
    expect(file?.content).toContain("line1");
    expect(file?.content).toContain("line2");
  });

  it("handles chmod, sudo chown, awk, sed, and tar", () => {
    let res = executeSandboxCommand("chmod 600 ~/.ssh/id_ed25519", state);
    expect(res.exitCode).toBe(0);
    expect(getNodeAt(res.nextState.fs, "/home/monix/.ssh/id_ed25519")?.permissions).toBe("-rw-------");

    const noSudo = executeSandboxCommand("chown root:root notes.txt", res.nextState);
    expect(noSudo.exitCode).toBe(1);

    res = executeSandboxCommand("sudo chown -R www-data:www-data scripts", res.nextState);
    expect(res.exitCode).toBe(0);
    expect(getNodeAt(res.nextState.fs, "/home/monix/scripts/deploy.sh")?.owner).toBe("www-data");

    const awkRes = executeSandboxCommand("awk '{print $1}' logs/access.log", res.nextState);
    expect(awkRes.exitCode).toBe(0);
    expect(awkRes.output[0].text).toBe("192.168.1.42");

    res = executeSandboxCommand("sed -i 's/DEBUG=true/DEBUG=false/' config.env", res.nextState);
    expect(res.exitCode).toBe(0);
    expect(getNodeAt(res.nextState.fs, "/home/monix/config.env")?.content).toContain("DEBUG=false");

    res = executeSandboxCommand("tar -czvf scripts.tar.gz scripts", res.nextState);
    expect(res.exitCode).toBe(0);
    expect(getNodeAt(res.nextState.fs, "/home/monix/scripts.tar.gz")?.content).toContain("scripts/deploy.sh");
  });

  it("handles processes, systemctl, useradd, apt, and ufw mutations", () => {
    let res = executeSandboxCommand("kill 1420", state);
    expect(res.exitCode).toBe(0);
    expect(res.nextState.processes.some((p) => p.pid === 1420)).toBe(false);

    res = executeSandboxCommand("sudo systemctl stop nginx", res.nextState);
    expect(res.nextState.services.find((s) => s.name === "nginx")?.active).toBe("inactive");

    res = executeSandboxCommand("sudo useradd -m deploy", res.nextState);
    expect(res.exitCode).toBe(0);
    expect(res.nextState.users.some((u) => u.username === "deploy")).toBe(true);
    expect(getNodeAt(res.nextState.fs, "/home/deploy")?.type).toBe("dir");

    res = executeSandboxCommand("sudo apt install jq", res.nextState);
    expect(res.exitCode).toBe(0);
    expect(res.nextState.packages.find((p) => p.name === "jq")?.installed).toBe(true);

    res = executeSandboxCommand("sudo ufw allow 22/tcp", res.nextState);
    res = executeSandboxCommand("sudo ufw enable", res.nextState);
    expect(res.nextState.firewallEnabled).toBe(true);
    expect(res.nextState.firewallRules).toHaveLength(1);
  });

  it("provides autocomplete candidates for commands and paths", () => {
    expect(getAutocompleteCandidates("sys", state)).toContain("systemctl");
    expect(getAutocompleteCandidates("cat no", state)).toContain("notes.txt");
  });
});

describe("Linux Command Learning Lab — Guided Challenges", () => {
  it("verifies beginner, intermediate, and advanced challenges accurately", () => {
    for (const challenge of LINUX_CHALLENGES) {
      const initial = challenge.setupState
        ? challenge.setupState(createInitialSandboxState())
        : createInitialSandboxState();

      // Wrong command gives constructive feedback and fails
      const wrong = executeSandboxCommand("pwd", initial);
      if (challenge.suggestedCommand !== "pwd") {
        const wrongVerdict = challenge.verify("pwd", wrong, initial, wrong.nextState);
        expect(wrongVerdict.passed, `${challenge.id} should not pass on pwd`).toBe(false);
        expect(wrongVerdict.feedback.length).toBeGreaterThan(5);
      }

      // Special case: ufw challenge requires allow 22/tcp then enable
      if (challenge.id === "adv-ufw-harden") {
        const step1 = executeSandboxCommand("sudo ufw allow 22/tcp", initial);
        const partial = challenge.verify("sudo ufw allow 22/tcp", step1, initial, step1.nextState);
        expect(partial.passed).toBe(false);
        const step2 = executeSandboxCommand("sudo ufw enable", step1.nextState);
        const finalVerdict = challenge.verify("sudo ufw enable", step2, step1.nextState, step2.nextState);
        expect(finalVerdict.passed).toBe(true);
        continue;
      }

      const right = executeSandboxCommand(challenge.suggestedCommand, initial);
      const rightVerdict = challenge.verify(
        challenge.suggestedCommand,
        right,
        initial,
        right.nextState
      );
      expect(rightVerdict.passed, `${challenge.id} suggestedCommand failed: ${rightVerdict.feedback}`).toBe(true);
    }
  });
});
