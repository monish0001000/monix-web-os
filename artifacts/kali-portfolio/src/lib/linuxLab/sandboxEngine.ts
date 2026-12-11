import {
  CommandExecResult,
  OutputLine,
  SandboxFileNode,
  SandboxState,
} from "./types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeFile(
  name: string,
  content: string,
  opts: Partial<SandboxFileNode> = {}
): SandboxFileNode {
  return {
    type: "file",
    name,
    permissions: opts.permissions ?? "-rw-r--r--",
    owner: opts.owner ?? "monix",
    group: opts.group ?? "monix",
    size: content.length,
    modified: opts.modified ?? "Oct 22 10:15",
    content,
  };
}

function makeDir(
  name: string,
  children: Record<string, SandboxFileNode> = {},
  opts: Partial<SandboxFileNode> = {}
): SandboxFileNode {
  return {
    type: "dir",
    name,
    permissions: opts.permissions ?? "drwxr-xr-x",
    owner: opts.owner ?? "monix",
    group: opts.group ?? "monix",
    size: 4096,
    modified: opts.modified ?? "Oct 22 09:00",
    children,
  };
}

export function cloneState(state: SandboxState): SandboxState {
  return JSON.parse(JSON.stringify(state)) as SandboxState;
}

export function createInitialSandboxState(): SandboxState {
  const fs = makeDir(
    "/",
    {
      home: makeDir(
        "home",
        {
          monix: makeDir("monix", {
            Desktop: makeDir("Desktop", {
              "README.txt": makeFile(
                "README.txt",
                "Welcome to MONIX Linux Lab!\nTry commands like ls -la, grep, find, chmod, ss -tulnp, and systemctl.\n"
              ),
            }),
            Documents: makeDir("Documents", {
              "checklist.md": makeFile(
                "checklist.md",
                "# Server Hardening Checklist\n1. Verify sshd config\n2. Enable ufw firewall\n3. Rotate SSH keys\n"
              ),
            }),
            Downloads: makeDir("Downloads", {}),
            Pictures: makeDir("Pictures", {}),
            Projects: makeDir("Projects", {}),
            scripts: makeDir("scripts", {
              "deploy.sh": makeFile(
                "deploy.sh",
                "#!/bin/bash\necho \"Deploying MONIX service...\"\ncurl -s http://localhost:8080/health\n",
                { permissions: "-rw-r--r--" }
              ),
              "cleanup.sh": makeFile(
                "cleanup.sh",
                "#!/bin/bash\nfind /tmp -name '*.tmp' -delete\n",
                { permissions: "-rwxr-xr-x" }
              ),
            }),
            logs: makeDir("logs", {
              "access.log": makeFile(
                "access.log",
                [
                  '192.168.1.42 - - [22/Oct/2026:10:01:12] "GET /index.html HTTP/1.1" 200 1024',
                  '10.0.0.19 - - [22/Oct/2026:10:02:05] "POST /api/login HTTP/1.1" 401 256',
                  '192.168.1.42 - - [22/Oct/2026:10:03:18] "GET /dashboard HTTP/1.1" 200 4096',
                  '203.0.113.77 - - [22/Oct/2026:10:04:49] "GET /admin HTTP/1.1" 403 189',
                  '172.16.0.8 - - [22/Oct/2026:10:05:11] "GET /api/status HTTP/1.1" 200 512',
                ].join("\n") + "\n"
              ),
            }),
            ".ssh": makeDir(
              ".ssh",
              {
                "id_ed25519": makeFile(
                  "id_ed25519",
                  "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAA...\n-----END OPENSSH PRIVATE KEY-----\n",
                  { permissions: "-rw-------" }
                ),
                "id_ed25519.pub": makeFile(
                  "id_ed25519.pub",
                  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMonixLabPublicKey monix@lab\n",
                  { permissions: "-rw-r--r--" }
                ),
              },
              { permissions: "drwx------" }
            ),
            ".bashrc": makeFile(
              ".bashrc",
              'export PATH="/usr/local/bin:/usr/bin:/bin"\nexport EDITOR=nano\nalias ll="ls -la"\n'
            ),
            "notes.txt": makeFile(
              "notes.txt",
              "MONIX Lab Notes\nLine 2: Always check permissions with ls -l\nLine 3: Inspect ports with ss -tulnp\nLine 4: Tail logs before restarting services\n"
            ),
            "config.env": makeFile(
              "config.env",
              "APP_ENV=staging\nPORT=8080\nDEBUG=true\nAPI_URL=http://localhost:8080\n"
            ),
          }),
        },
        { owner: "root", group: "root" }
      ),
      etc: makeDir(
        "etc",
        {
          hosts: makeFile(
            "hosts",
            "127.0.0.1\tlocalhost\n127.0.1.1\tmonix-lab\n10.0.0.12\tprod-api.internal\n",
            { owner: "root", group: "root" }
          ),
          passwd: makeFile(
            "passwd",
            [
              "root:x:0:0:root:/root:/bin/bash",
              "daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin",
              "www-data:x:33:33:www-data:/var/www:/usr/sbin/nologin",
              "monix:x:1000:1000:Monish,,,:/home/monix:/bin/bash",
            ].join("\n") + "\n",
            { owner: "root", group: "root" }
          ),
          nginx: makeDir(
            "nginx",
            {
              "nginx.conf": makeFile(
                "nginx.conf",
                "user www-data;\nworker_processes auto;\nevents {\n  worker_connections 768;\n}\nhttp {\n  listen 80;\n  server_name monix-lab.local;\n}\n",
                { owner: "root", group: "root" }
              ),
            },
            { owner: "root", group: "root" }
          ),
          ssh: makeDir(
            "ssh",
            {
              "sshd_config": makeFile(
                "sshd_config",
                "Port 22\nPermitRootLogin no\nPasswordAuthentication no\nPubkeyAuthentication yes\n",
                { owner: "root", group: "root", permissions: "-rw-r--r--" }
              ),
            },
            { owner: "root", group: "root" }
          ),
        },
        { owner: "root", group: "root" }
      ),
      var: makeDir(
        "var",
        {
          log: makeDir(
            "log",
            {
              "auth.log": makeFile(
                "auth.log",
                [
                  "Oct 22 09:41:02 monix-lab sshd[912]: Accepted publickey for monix from 192.168.1.10 port 51234 ssh2",
                  "Oct 22 09:44:15 monix-lab sshd[945]: Failed password for invalid user admin from 203.0.113.55 port 44120 ssh2",
                  "Oct 22 09:44:19 monix-lab sshd[945]: Failed password for invalid user root from 203.0.113.55 port 44122 ssh2",
                  "Oct 22 09:45:01 monix-lab sudo[960]: monix : TTY=pts/0 ; PWD=/home/monix ; USER=root ; COMMAND=/usr/bin/apt update",
                  "Oct 22 09:51:33 monix-lab sshd[1002]: Failed password for invalid user test from 198.51.100.24 port 39201 ssh2",
                  "Oct 22 09:58:10 monix-lab sshd[1021]: Accepted publickey for monix from 192.168.1.10 port 51990 ssh2",
                ].join("\n") + "\n",
                { owner: "root", group: "adm" }
              ),
              "syslog": makeFile(
                "syslog",
                [
                  "Oct 22 09:00:01 monix-lab systemd[1]: Started OpenBSD Secure Shell server.",
                  "Oct 22 09:00:02 monix-lab systemd[1]: Started A high performance web server (nginx).",
                  "Oct 22 09:15:44 monix-lab kernel: [ 1204.221] eth0: Link is Up - 1Gbps/Full",
                  "Oct 22 09:32:10 monix-lab CRON[812]: (root) CMD (/usr/local/bin/backup.sh)",
                ].join("\n") + "\n",
                { owner: "root", group: "adm" }
              ),
            },
            { owner: "root", group: "root" }
          ),
        },
        { owner: "root", group: "root" }
      ),
      tmp: makeDir(
        "tmp",
        {
          "session.tmp": makeFile("session.tmp", "temp_session_id=99182\n"),
        },
        { permissions: "drwxrwxrwt", owner: "root", group: "root" }
      ),
      root: makeDir(
        "root",
        {
          "root_notes.txt": makeFile("root_notes.txt", "Restricted root workspace.\n", {
            owner: "root",
            group: "root",
            permissions: "-rw-------",
          }),
        },
        { permissions: "drwx------", owner: "root", group: "root" }
      ),
    },
    { owner: "root", group: "root" }
  );

  return {
    cwd: "/home/monix",
    user: "monix",
    isRoot: false,
    umask: "0022",
    env: {
      HOME: "/home/monix",
      USER: "monix",
      SHELL: "/bin/bash",
      PATH: "/usr/local/bin:/usr/bin:/bin",
      TERM: "xterm-256color",
    },
    fs,
    processes: [
      { pid: 1, user: "root", cpu: 0.1, mem: 0.4, stat: "Ss", time: "0:04", command: "/sbin/init" },
      { pid: 412, user: "root", cpu: 0.2, mem: 0.8, stat: "Ss", time: "0:01", command: "sshd: /usr/sbin/sshd -D" },
      { pid: 615, user: "www-data", cpu: 0.5, mem: 1.4, stat: "S", time: "0:03", command: "nginx: worker process" },
      { pid: 780, user: "postgres", cpu: 0.8, mem: 3.1, stat: "Ss", time: "0:12", command: "/usr/lib/postgresql/15/bin/postgres" },
      { pid: 1024, user: "monix", cpu: 0.3, mem: 0.9, stat: "Ss", time: "0:01", command: "-bash" },
      { pid: 1420, user: "monix", cpu: 88.4, mem: 12.6, stat: "R", time: "4:19", command: "python3 /tmp/runaway_worker.py" },
    ],
    services: [
      { name: "ssh", active: "active", sub: "running", enabled: true, description: "OpenBSD Secure Shell server" },
      { name: "nginx", active: "active", sub: "running", enabled: true, description: "A high performance web server" },
      { name: "postgresql", active: "active", sub: "running", enabled: true, description: "PostgreSQL RDBMS" },
      { name: "ufw", active: "inactive", sub: "dead", enabled: false, description: "Uncomplicated Firewall" },
    ],
    users: [
      { username: "root", uid: 0, gid: 0, groups: ["root"], home: "/root", shell: "/bin/bash" },
      { username: "monix", uid: 1000, gid: 1000, groups: ["monix", "sudo"], home: "/home/monix", shell: "/bin/bash" },
      { username: "www-data", uid: 33, gid: 33, groups: ["www-data"], home: "/var/www", shell: "/usr/sbin/nologin" },
    ],
    packages: [
      { name: "nginx", version: "1.24.0", installed: true, manager: "apt", description: "small, powerful web server" },
      { name: "openssh-server", version: "9.6p1", installed: true, manager: "apt", description: "secure shell server" },
      { name: "curl", version: "8.5.0", installed: true, manager: "apt", description: "command line tool for transferring data with URLs" },
      { name: "ufw", version: "0.36.2", installed: true, manager: "apt", description: "program for managing a Netfilter firewall" },
      { name: "jq", version: "1.7.1", installed: false, manager: "apt", description: "lightweight and flexible command-line JSON processor" },
      { name: "htop", version: "3.3.0", installed: false, manager: "apt", description: "interactive processes viewer" },
      { name: "nmap", version: "7.94", installed: true, manager: "apt", description: "The Network Mapper" },
      { name: "tmux", version: "3.4-1", installed: false, manager: "pacman", description: "terminal multiplexer" },
      { name: "neovim", version: "0.10.0-1", installed: false, manager: "pacman", description: "Fork of Vim aiming to improve user experience" },
      { name: "git", version: "2.45.1-1", installed: true, manager: "pacman", description: "fast distributed version control system" },
    ],
    firewallEnabled: false,
    firewallRules: [],
    commandLog: [],
  };
}

// ─── Path Resolution & VFS Helpers ────────────────────────────────────────────

export function resolvePath(cwd: string, target: string, home = "/home/monix"): string {
  if (!target || target === ".") return cwd;
  let expanded = target;
  if (expanded === "~") expanded = home;
  else if (expanded.startsWith("~/")) expanded = `${home}/${expanded.slice(2)}`;

  const baseParts = expanded.startsWith("/") ? [] : cwd.split("/").filter(Boolean);
  const rawParts = expanded.split("/").filter(Boolean);

  for (const part of rawParts) {
    if (part === ".") continue;
    if (part === "..") {
      baseParts.pop();
    } else {
      baseParts.push(part);
    }
  }
  return "/" + baseParts.join("/");
}

export function getParentAndName(absPath: string): { parentPath: string; name: string } {
  const parts = absPath.split("/").filter(Boolean);
  if (parts.length === 0) return { parentPath: "/", name: "/" };
  const name = parts.pop()!;
  return { parentPath: "/" + parts.join("/"), name };
}

export function getNodeAt(fs: SandboxFileNode, absPath: string): SandboxFileNode | null {
  if (absPath === "/") return fs;
  const parts = absPath.split("/").filter(Boolean);
  let curr: SandboxFileNode | undefined = fs;
  for (const part of parts) {
    if (!curr || curr.type !== "dir" || !curr.children) return null;
    curr = curr.children[part];
  }
  return curr ?? null;
}

function splitPattern(rawPath: string): { dirPath: string; pattern: string } {
  const idx = rawPath.lastIndexOf("/");
  if (idx === -1) return { dirPath: ".", pattern: rawPath };
  return { dirPath: rawPath.slice(0, idx) || "/", pattern: rawPath.slice(idx + 1) };
}

function wildcardToRegex(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`);
}

function octalToPermString(octal: string, isDir: boolean): string | null {
  const clean = octal.length === 4 ? octal.slice(1) : octal;
  if (!/^[0-7]{3}$/.test(clean)) return null;
  const map = ["---", "--x", "-w-", "-wx", "r--", "r-x", "rw-", "rwx"];
  const prefix = isDir ? "d" : "-";
  return prefix + clean.split("").map((d) => map[Number(d)]).join("");
}

function applySymbolicChmod(currentPerms: string, spec: string): string | null {
  const prefix = currentPerms[0] === "d" ? "d" : "-";
  const chars = currentPerms.slice(1).split("");
  if (chars.length !== 9) return null;

  for (const clause of spec.split(",")) {
    const match = clause.match(/^([ugoa]*)([+\-=])([rwx]+)$/);
    if (!match) return null;
    const who = match[1] || "a";
    const op = match[2];
    const perms = match[3];
    const targets: number[] = [];
    if (who.includes("u") || who.includes("a")) targets.push(0);
    if (who.includes("g") || who.includes("a")) targets.push(3);
    if (who.includes("o") || who.includes("a")) targets.push(6);

    for (const base of targets) {
      if (op === "=") {
        chars[base] = "-";
        chars[base + 1] = "-";
        chars[base + 2] = "-";
      }
      for (const p of perms) {
        const offset = p === "r" ? 0 : p === "w" ? 1 : 2;
        if (op === "+" || op === "=") chars[base + offset] = p;
        else if (op === "-") chars[base + offset] = "-";
      }
    }
  }
  return prefix + chars.join("");
}

function formatSize(bytes: number, human: boolean): string {
  if (!human) return String(bytes).padStart(5);
  if (bytes < 1024) return `${bytes}B`.padStart(5);
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`.padStart(5);
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`.padStart(5);
}

// ─── Shell Tokenizer (Quotes, Pipes, Redirection) ─────────────────────────────

export function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === "\\" && quote === '"' && i + 1 < input.length) {
        current += input[++i];
      } else {
        current += ch;
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
    } else if (ch === "|" || ch === ">") {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      if (ch === ">" && input[i + 1] === ">") {
        tokens.push(">>");
        i++;
      } else {
        tokens.push(ch);
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

function splitPipeline(tokens: string[]): { stages: string[][]; redirect?: { mode: ">" | ">>"; file: string } } {
  const stages: string[][] = [];
  let current: string[] = [];
  let redirect: { mode: ">" | ">>"; file: string } | undefined;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === "|") {
      stages.push(current);
      current = [];
    } else if ((tok === ">" || tok === ">>") && i + 1 < tokens.length) {
      redirect = { mode: tok, file: tokens[i + 1] };
      i++;
    } else {
      current.push(tok);
    }
  }
  if (current.length > 0) stages.push(current);
  return { stages, redirect };
}

function line(text: string, tone: OutputLine["tone"] = "normal"): OutputLine {
  return { text, tone };
}

// ─── Core Execution Engine ────────────────────────────────────────────────────

export function executeSandboxCommand(
  rawInput: string,
  prevState: SandboxState
): CommandExecResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { output: [], exitCode: 0, nextState: prevState };
  }

  const state = cloneState(prevState);
  state.commandLog.push(trimmed);

  const tokens = tokenizeCommand(trimmed);
  const { stages, redirect } = splitPipeline(tokens);

  if (stages.length === 0) {
    return { output: [], exitCode: 0, nextState: state };
  }

  let stdinLines: string[] | null = null;
  let lastOutput: OutputLine[] = [];
  let exitCode = 0;
  let clearFlag = false;

  for (let s = 0; s < stages.length; s++) {
    const stageTokens = stages[s];
    const res = executeSingleStage(stageTokens, state, stdinLines);
    lastOutput = res.output;
    exitCode = res.exitCode;
    if (res.clear) clearFlag = true;
    if (exitCode !== 0 && s < stages.length - 1) {
      break;
    }
    stdinLines = res.output.map((o) => o.text);
  }

  if (redirect && exitCode === 0) {
    const home = state.env.HOME || "/home/monix";
    const absTarget = resolvePath(state.cwd, redirect.file, home);
    const { parentPath, name } = getParentAndName(absTarget);
    const parentNode = getNodeAt(state.fs, parentPath);
    if (!parentNode || parentNode.type !== "dir" || !parentNode.children) {
      return {
        output: [line(`bash: ${redirect.file}: No such file or directory`, "red")],
        exitCode: 1,
        nextState: state,
      };
    }
    const textBody = lastOutput.map((o) => o.text).join("\n") + (lastOutput.length > 0 ? "\n" : "");
    const existing = parentNode.children[name];
    if (existing && existing.type === "dir") {
      return {
        output: [line(`bash: ${redirect.file}: Is a directory`, "red")],
        exitCode: 1,
        nextState: state,
      };
    }
    if (redirect.mode === ">>" && existing) {
      const nextContent = (existing.content ?? "") + textBody;
      existing.content = nextContent;
      existing.size = nextContent.length;
    } else {
      parentNode.children[name] = makeFile(name, textBody, {
        owner: state.user,
        group: state.user,
      });
    }
    return { output: [], exitCode: 0, nextState: state };
  }

  return {
    output: lastOutput,
    exitCode,
    clear: clearFlag,
    nextState: state,
  };
}

function executeSingleStage(
  rawTokens: string[],
  state: SandboxState,
  stdin: string[] | null
): { output: OutputLine[]; exitCode: number; clear?: boolean } {
  let tokens = [...rawTokens];
  let elevated = state.isRoot;

  if (tokens[0] === "sudo") {
    if (tokens.length === 1) {
      return { output: [line("usage: sudo <command> | sudo su", "yellow")], exitCode: 1 };
    }
    if (tokens[1] === "su") {
      state.isRoot = true;
      state.user = "root";
      state.env.USER = "root";
      state.env.HOME = "/root";
      return {
        output: [
          line("[sudo] password for monix: ********", "dim"),
          line("Switched to root user (uid=0).", "green"),
        ],
        exitCode: 0,
      };
    }
    elevated = true;
    tokens = tokens.slice(1);
  }

  const cmd = tokens[0];
  const args = tokens.slice(1);
  const home = state.env.HOME || "/home/monix";

  switch (cmd) {
    case "clear":
      return { output: [], exitCode: 0, clear: true };

    case "help":
      return {
        output: [
          line("MONIX Linux Lab Sandbox — Supported Commands:", "cyan"),
          line("  Files/Dirs : ls, pwd, cd, mkdir, rmdir, touch, cp, mv, rm, cat, less, head, tail, wc, tree, find, ln, tar, du"),
          line("  Text/Pipes : grep, awk, sed, echo (supports | pipes and > / >> redirection)"),
          line("  Perms      : chmod, chown, umask"),
          line("  Processes  : ps, top, htop, kill, pkill, lsof"),
          line("  Network    : ping, curl, ip, ifconfig, ss, netstat, dig, ssh, scp"),
          line("  SysAdmin   : uname, df, free, systemctl, journalctl, crontab"),
          line("  Packages   : apt, dpkg, pacman"),
          line("  Users/Sec  : whoami, id, sudo, su, useradd, usermod, passwd, ufw, iptables, ssh-keygen"),
        ],
        exitCode: 0,
      };

    case "pwd":
      return { output: [line(state.cwd)], exitCode: 0 };

    case "whoami":
      return { output: [line(state.user)], exitCode: 0 };

    case "id": {
      const targetName = args.find((a) => !a.startsWith("-")) ?? state.user;
      const u = state.users.find((x) => x.username === targetName);
      if (!u) return { output: [line(`id: '${targetName}': no such user`, "red")], exitCode: 1 };
      if (args.includes("-u")) return { output: [line(String(u.uid))], exitCode: 0 };
      if (args.includes("-nG")) return { output: [line(u.groups.join(" "))], exitCode: 0 };
      const groupsStr = u.groups.map((g, idx) => `${idx === 0 ? u.gid : 27 + idx}(${g})`).join(",");
      return { output: [line(`uid=${u.uid}(${u.username}) gid=${u.gid}(${u.groups[0] ?? u.username}) groups=${groupsStr}`)], exitCode: 0 };
    }

    case "su": {
      const target = args.find((a) => a !== "-") ?? "root";
      const u = state.users.find((x) => x.username === target);
      if (!u) return { output: [line(`su: user ${target} does not exist`, "red")], exitCode: 1 };
      state.user = u.username;
      state.isRoot = u.uid === 0;
      state.env.USER = u.username;
      state.env.HOME = u.home;
      if (args.includes("-")) state.cwd = u.home;
      return { output: [line(`Switched identity to ${u.username}`, "green")], exitCode: 0 };
    }

    case "echo": {
      const text = args.map((a) => (a.startsWith("$") ? state.env[a.slice(1)] ?? "" : a)).join(" ");
      return { output: [line(text)], exitCode: 0 };
    }

    case "env":
      return {
        output: Object.entries(state.env).map(([k, v]) => line(`${k}=${v}`)),
        exitCode: 0,
      };

    case "export": {
      for (const a of args) {
        const eq = a.indexOf("=");
        if (eq > 0) state.env[a.slice(0, eq)] = a.slice(eq + 1);
      }
      return { output: [], exitCode: 0 };
    }

    case "cd": {
      const target = args[0] ?? "~";
      const resolved = resolvePath(state.cwd, target, home);
      const node = getNodeAt(state.fs, resolved);
      if (!node) return { output: [line(`bash: cd: ${target}: No such file or directory`, "red")], exitCode: 1 };
      if (node.type !== "dir") return { output: [line(`bash: cd: ${target}: Not a directory`, "red")], exitCode: 1 };
      state.cwd = resolved;
      return { output: [], exitCode: 0 };
    }

    case "ls": {
      let showAll = false;
      let longFmt = false;
      let human = false;
      let recursive = false;
      const targets: string[] = [];

      for (const a of args) {
        if (a.startsWith("-")) {
          if (a.includes("a")) showAll = true;
          if (a.includes("l")) longFmt = true;
          if (a.includes("h")) human = true;
          if (a.includes("R")) recursive = true;
        } else {
          targets.push(a);
        }
      }

      const targetPath = resolvePath(state.cwd, targets[0] ?? ".", home);
      const node = getNodeAt(state.fs, targetPath);
      if (!node) {
        return { output: [line(`ls: cannot access '${targets[0]}': No such file or directory`, "red")], exitCode: 2 };
      }
      if (node.type !== "dir") {
        if (longFmt) {
          return {
            output: [
              line(
                `${node.permissions} 1 ${node.owner.padEnd(7)} ${node.group.padEnd(7)} ${formatSize(node.size, human)} ${node.modified} ${node.name}`
              ),
            ],
            exitCode: 0,
          };
        }
        return { output: [line(node.name)], exitCode: 0 };
      }

      const out: OutputLine[] = [];
      const listDir = (dirNode: SandboxFileNode, prefix?: string) => {
        if (prefix) out.push(line(`${prefix}:`, "cyan"));
        const entries = Object.values(dirNode.children ?? {}).filter(
          (c) => showAll || !c.name.startsWith(".")
        );
        entries.sort((a, b) => a.name.localeCompare(b.name));
        if (longFmt) {
          out.push(line(`total ${entries.length * 4}`, "dim"));
          if (showAll) {
            out.push(line(`${dirNode.permissions} 2 ${dirNode.owner.padEnd(7)} ${dirNode.group.padEnd(7)} ${formatSize(4096, human)} ${dirNode.modified} .`, "cyan"));
            out.push(line(`drwxr-xr-x 4 root    root    ${formatSize(4096, human)} ${dirNode.modified} ..`, "cyan"));
          }
          for (const e of entries) {
            const suffix = e.type === "symlink" && e.target ? ` -> ${e.target}` : "";
            const tone: OutputLine["tone"] =
              e.type === "dir" ? "cyan" : e.permissions.includes("x") ? "green" : "normal";
            out.push(
              line(
                `${e.permissions} 1 ${e.owner.padEnd(7)} ${e.group.padEnd(7)} ${formatSize(e.size, human)} ${e.modified} ${e.name}${suffix}`,
                tone
              )
            );
          }
        } else {
          const names = entries.map((e) => (e.type === "dir" ? `${e.name}/` : e.name));
          if (names.length > 0) out.push(line(names.join("  ")));
        }
        if (recursive) {
          for (const sub of entries.filter((e) => e.type === "dir")) {
            out.push(line(""));
            listDir(sub, `${prefix || targetPath}/${sub.name}`.replace("//", "/"));
          }
        }
      };

      listDir(node, recursive ? targetPath : undefined);
      return { output: out, exitCode: 0 };
    }

    case "mkdir": {
      const parents = args.includes("-p") || args.includes("-pv");
      const dirs = args.filter((a) => !a.startsWith("-"));
      if (dirs.length === 0) return { output: [line("mkdir: missing operand", "red")], exitCode: 1 };

      const out: OutputLine[] = [];
      for (const d of dirs) {
        const abs = resolvePath(state.cwd, d, home);
        const parts = abs.split("/").filter(Boolean);
        let curr = state.fs;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          const isLast = i === parts.length - 1;
          if (!curr.children) curr.children = {};
          if (!curr.children[p]) {
            if (!isLast && !parents) {
              return { output: [line(`mkdir: cannot create directory '${d}': No such file or directory`, "red")], exitCode: 1 };
            }
            curr.children[p] = makeDir(p, {}, { owner: state.user, group: state.user });
            if (args.includes("-v") || args.includes("-pv")) {
              out.push(line(`mkdir: created directory '${d}'`, "green"));
            }
          } else if (isLast && !parents) {
            return { output: [line(`mkdir: cannot create directory '${d}': File exists`, "red")], exitCode: 1 };
          }
          curr = curr.children[p];
        }
      }
      return { output: out, exitCode: 0 };
    }

    case "rmdir": {
      const dirs = args.filter((a) => !a.startsWith("-"));
      if (dirs.length === 0) return { output: [line("rmdir: missing operand", "red")], exitCode: 1 };
      for (const d of dirs) {
        const abs = resolvePath(state.cwd, d, home);
        const { parentPath, name } = getParentAndName(abs);
        const parent = getNodeAt(state.fs, parentPath);
        const node = parent?.children?.[name];
        if (!node) return { output: [line(`rmdir: failed to remove '${d}': No such file or directory`, "red")], exitCode: 1 };
        if (node.type !== "dir") return { output: [line(`rmdir: failed to remove '${d}': Not a directory`, "red")], exitCode: 1 };
        if (Object.keys(node.children ?? {}).length > 0) {
          return { output: [line(`rmdir: failed to remove '${d}': Directory not empty`, "red")], exitCode: 1 };
        }
        delete parent!.children![name];
      }
      return { output: [], exitCode: 0 };
    }

    case "touch": {
      const files = args.filter((a) => !a.startsWith("-"));
      if (files.length === 0) return { output: [line("touch: missing file operand", "red")], exitCode: 1 };
      for (const f of files) {
        const abs = resolvePath(state.cwd, f, home);
        const { parentPath, name } = getParentAndName(abs);
        const parent = getNodeAt(state.fs, parentPath);
        if (!parent || parent.type !== "dir" || !parent.children) {
          return { output: [line(`touch: cannot touch '${f}': No such file or directory`, "red")], exitCode: 1 };
        }
        if (parent.children[name]) {
          parent.children[name].modified = "Oct 22 10:30";
        } else if (!args.includes("-c")) {
          parent.children[name] = makeFile(name, "", { owner: state.user, group: state.user });
        }
      }
      return { output: [], exitCode: 0 };
    }

    case "cp": {
      const recursive = args.includes("-r") || args.includes("-R") || args.includes("-a");
      const paths = args.filter((a) => !a.startsWith("-"));
      if (paths.length < 2) return { output: [line("cp: missing file operand", "red")], exitCode: 1 };
      const srcAbs = resolvePath(state.cwd, paths[0], home);
      const dstAbs = resolvePath(state.cwd, paths[1], home);
      const srcNode = getNodeAt(state.fs, srcAbs);
      if (!srcNode) return { output: [line(`cp: cannot stat '${paths[0]}': No such file or directory`, "red")], exitCode: 1 };
      if (srcNode.type === "dir" && !recursive) {
        return { output: [line(`cp: -r not specified; omitting directory '${paths[0]}'`, "red")], exitCode: 1 };
      }
      const existingDst = getNodeAt(state.fs, dstAbs);
      const copyClone = JSON.parse(JSON.stringify(srcNode)) as SandboxFileNode;
      if (existingDst && existingDst.type === "dir" && existingDst.children) {
        existingDst.children[srcNode.name] = copyClone;
      } else {
        const { parentPath, name } = getParentAndName(dstAbs);
        const parent = getNodeAt(state.fs, parentPath);
        if (!parent || parent.type !== "dir" || !parent.children) {
          return { output: [line(`cp: cannot create '${paths[1]}': No such file or directory`, "red")], exitCode: 1 };
        }
        copyClone.name = name;
        parent.children[name] = copyClone;
      }
      return {
        output: args.includes("-v") ? [line(`'${paths[0]}' -> '${paths[1]}'`, "green")] : [],
        exitCode: 0,
      };
    }

    case "mv": {
      const paths = args.filter((a) => !a.startsWith("-"));
      if (paths.length < 2) return { output: [line("mv: missing file operand", "red")], exitCode: 1 };
      const srcAbs = resolvePath(state.cwd, paths[0], home);
      const dstAbs = resolvePath(state.cwd, paths[1], home);
      const { parentPath: srcParentPath, name: srcName } = getParentAndName(srcAbs);
      const srcParent = getNodeAt(state.fs, srcParentPath);
      const srcNode = srcParent?.children?.[srcName];
      if (!srcNode) return { output: [line(`mv: cannot stat '${paths[0]}': No such file or directory`, "red")], exitCode: 1 };
      const existingDst = getNodeAt(state.fs, dstAbs);
      if (existingDst && existingDst.type === "dir" && existingDst.children) {
        existingDst.children[srcName] = srcNode;
        delete srcParent!.children![srcName];
      } else {
        const { parentPath: dstParentPath, name: dstName } = getParentAndName(dstAbs);
        const dstParent = getNodeAt(state.fs, dstParentPath);
        if (!dstParent || dstParent.type !== "dir" || !dstParent.children) {
          return { output: [line(`mv: cannot move to '${paths[1]}': No such file or directory`, "red")], exitCode: 1 };
        }
        srcNode.name = dstName;
        dstParent.children[dstName] = srcNode;
        delete srcParent!.children![srcName];
      }
      return { output: [], exitCode: 0 };
    }

    case "rm": {
      const recursive = args.some((a) => a.startsWith("-") && (a.includes("r") || a.includes("R")));
      const force = args.some((a) => a.startsWith("-") && a.includes("f"));
      const targets = args.filter((a) => !a.startsWith("-"));
      if (targets.length === 0) return { output: [line("rm: missing operand", "red")], exitCode: 1 };
      for (const t of targets) {
        const abs = resolvePath(state.cwd, t, home);
        if (abs === "/" || abs === "/home" || abs === "/home/monix") {
          return { output: [line(`rm: refusing dangerous removal of '${abs}' in sandbox`, "red")], exitCode: 1 };
        }
        const { parentPath, name } = getParentAndName(abs);
        const parent = getNodeAt(state.fs, parentPath);
        const targetNode = parent?.children?.[name];
        if (!targetNode) {
          if (!force) return { output: [line(`rm: cannot remove '${t}': No such file or directory`, "red")], exitCode: 1 };
          continue;
        }
        if (targetNode.type === "dir" && !recursive) {
          return { output: [line(`rm: cannot remove '${t}': Is a directory`, "red")], exitCode: 1 };
        }
        delete parent!.children![name];
      }
      return { output: [], exitCode: 0 };
    }

    case "ln": {
      const symbolic = args.includes("-s");
      const paths = args.filter((a) => !a.startsWith("-"));
      if (paths.length < 2) return { output: [line("ln: missing file operand", "red")], exitCode: 1 };
      const linkAbs = resolvePath(state.cwd, paths[1], home);
      const { parentPath, name } = getParentAndName(linkAbs);
      const parent = getNodeAt(state.fs, parentPath);
      if (!parent || parent.type !== "dir" || !parent.children) {
        return { output: [line(`ln: failed to create link '${paths[1]}': No such file or directory`, "red")], exitCode: 1 };
      }
      parent.children[name] = {
        type: symbolic ? "symlink" : "file",
        name,
        permissions: symbolic ? "lrwxrwxrwx" : "-rw-r--r--",
        owner: state.user,
        group: state.user,
        size: paths[0].length,
        modified: "Oct 22 10:32",
        target: paths[0],
        content: getNodeAt(state.fs, resolvePath(state.cwd, paths[0], home))?.content ?? "",
      };
      return { output: [], exitCode: 0 };
    }

    case "cat":
    case "less": {
      const numbered = args.includes("-n") || args.includes("-N");
      const files = args.filter((a) => !a.startsWith("-"));
      if (files.length === 0 && stdin) {
        return {
          output: stdin.map((l, i) => line(numbered ? `${String(i + 1).padStart(4)}  ${l}` : l)),
          exitCode: 0,
        };
      }
      if (files.length === 0) return { output: [line(`${cmd}: missing file operand`, "red")], exitCode: 1 };
      const out: OutputLine[] = [];
      for (const f of files) {
        const node = getNodeAt(state.fs, resolvePath(state.cwd, f, home));
        if (!node) return { output: [line(`${cmd}: ${f}: No such file or directory`, "red")], exitCode: 1 };
        if (node.type === "dir") return { output: [line(`${cmd}: ${f}: Is a directory`, "red")], exitCode: 1 };
        const rawLines = (node.content ?? "").replace(/\n$/, "").split("\n");
        if (cmd === "less") {
          out.push(line(`── [less preview: ${f} (${rawLines.length} lines)] ──`, "dim"));
        }
        rawLines.forEach((l, idx) => {
          out.push(line(numbered ? `${String(idx + 1).padStart(4)}  ${l}` : l));
        });
      }
      return { output: out, exitCode: 0 };
    }

    case "head":
    case "tail": {
      let count = 10;
      const files: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-n" && args[i + 1]) {
          count = Math.max(0, parseInt(args[++i], 10) || 10);
        } else if (/^-\d+$/.test(args[i])) {
          count = Math.max(0, parseInt(args[i].slice(1), 10) || 10);
        } else if (!args[i].startsWith("-")) {
          files.push(args[i]);
        }
      }
      let lines: string[] = [];
      if (files.length === 0 && stdin) {
        lines = stdin;
      } else if (files.length > 0) {
        const node = getNodeAt(state.fs, resolvePath(state.cwd, files[0], home));
        if (!node) return { output: [line(`${cmd}: ${files[0]}: No such file or directory`, "red")], exitCode: 1 };
        if (node.type === "dir") return { output: [line(`${cmd}: ${files[0]}: Is a directory`, "red")], exitCode: 1 };
        lines = (node.content ?? "").replace(/\n$/, "").split("\n");
      } else {
        return { output: [line(`${cmd}: missing file operand`, "red")], exitCode: 1 };
      }
      const sliced = cmd === "head" ? lines.slice(0, count) : lines.slice(-count);
      return { output: sliced.map((l) => line(l)), exitCode: 0 };
    }

    case "wc": {
      const onlyL = args.includes("-l");
      const onlyW = args.includes("-w");
      const onlyC = args.includes("-c");
      const files = args.filter((a) => !a.startsWith("-"));
      let text = "";
      let label = "";
      if (files.length === 0 && stdin) {
        text = stdin.join("\n") + (stdin.length ? "\n" : "");
      } else if (files.length > 0) {
        const node = getNodeAt(state.fs, resolvePath(state.cwd, files[0], home));
        if (!node || node.type === "dir") return { output: [line(`wc: ${files[0]}: invalid file`, "red")], exitCode: 1 };
        text = node.content ?? "";
        label = ` ${files[0]}`;
      }
      const lCount = text ? text.replace(/\n$/, "").split("\n").length : 0;
      const wCount = text.trim() ? text.trim().split(/\s+/).length : 0;
      const cCount = text.length;
      if (onlyL) return { output: [line(`${lCount}${label}`)], exitCode: 0 };
      if (onlyW) return { output: [line(`${wCount}${label}`)], exitCode: 0 };
      if (onlyC) return { output: [line(`${cCount}${label}`)], exitCode: 0 };
      return { output: [line(`  ${lCount}  ${wCount} ${cCount}${label}`)], exitCode: 0 };
    }

    case "grep": {
      let caseInsensitive = false;
      let lineNumbers = false;
      let invert = false;
      let countOnly = false;
      let recursive = false;
      const positional: string[] = [];

      for (const a of args) {
        if (a.startsWith("-") && a.length > 1) {
          if (a.includes("i")) caseInsensitive = true;
          if (a.includes("n")) lineNumbers = true;
          if (a.includes("v")) invert = true;
          if (a.includes("c")) countOnly = true;
          if (a.includes("r") || a.includes("R")) recursive = true;
        } else {
          positional.push(a);
        }
      }

      if (positional.length === 0) return { output: [line("Usage: grep [OPTIONS] PATTERN [FILE...]", "red")], exitCode: 2 };
      const pattern = positional[0];
      const files = positional.slice(1);
      const regex = new RegExp(pattern, caseInsensitive ? "i" : "");
      const out: OutputLine[] = [];

      const searchLines = (lines: string[], prefix = "") => {
        let count = 0;
        lines.forEach((l, idx) => {
          const matched = regex.test(l);
          if (invert ? !matched : matched) {
            count++;
            if (!countOnly) {
              const numPart = lineNumbers ? `${idx + 1}:` : "";
              out.push(line(`${prefix}${numPart}${l}`, "green"));
            }
          }
        });
        if (countOnly) out.push(line(`${prefix}${count}`));
      };

      if (files.length === 0 && stdin) {
        searchLines(stdin);
        return { output: out, exitCode: out.length > 0 ? 0 : 1 };
      }

      const walkFile = (node: SandboxFileNode, pathLabel: string, showPrefix: boolean) => {
        if (node.type === "dir" && recursive && node.children) {
          for (const child of Object.values(node.children)) {
            walkFile(child, `${pathLabel}/${child.name}`.replace("//", "/"), true);
          }
        } else if (node.type === "file") {
          const lines = (node.content ?? "").replace(/\n$/, "").split("\n");
          searchLines(lines, showPrefix ? `${pathLabel}:` : "");
        }
      };

      for (const f of files) {
        const abs = resolvePath(state.cwd, f, home);
        const node = getNodeAt(state.fs, abs);
        if (!node) return { output: [line(`grep: ${f}: No such file or directory`, "red")], exitCode: 2 };
        if (node.type === "dir" && !recursive) {
          return { output: [line(`grep: ${f}: Is a directory`, "red")], exitCode: 2 };
        }
        walkFile(node, f, files.length > 1 || recursive);
      }

      return { output: out, exitCode: out.length > 0 ? 0 : 1 };
    }

    case "find": {
      let startPath = ".";
      let namePattern: string | null = null;
      let typeFilter: "f" | "d" | null = null;
      let maxDepth = Infinity;

      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (!a.startsWith("-") && i === 0) startPath = a;
        else if (a === "-name" && args[i + 1]) namePattern = args[++i];
        else if (a === "-type" && args[i + 1]) {
          const t = args[++i];
          if (t === "f" || t === "d") typeFilter = t;
        } else if (a === "-maxdepth" && args[i + 1]) {
          maxDepth = parseInt(args[++i], 10) || Infinity;
        }
      }

      const absStart = resolvePath(state.cwd, startPath, home);
      const startNode = getNodeAt(state.fs, absStart);
      if (!startNode) return { output: [line(`find: '${startPath}': No such file or directory`, "red")], exitCode: 1 };

      const nameRx = namePattern ? wildcardToRegex(namePattern) : null;
      const out: OutputLine[] = [];

      const walk = (node: SandboxFileNode, displayPath: string, depth: number) => {
        const matchesType =
          !typeFilter ||
          (typeFilter === "f" && node.type === "file") ||
          (typeFilter === "d" && node.type === "dir");
        const matchesName = !nameRx || nameRx.test(node.name);
        if (matchesType && matchesName) out.push(line(displayPath));

        if (node.type === "dir" && node.children && depth < maxDepth) {
          for (const child of Object.values(node.children)) {
            const nextDisplay = displayPath === "/" ? `/${child.name}` : `${displayPath}/${child.name}`;
            walk(child, nextDisplay, depth + 1);
          }
        }
      };

      walk(startNode, startPath === "." ? "." : absStart, 0);
      return { output: out, exitCode: 0 };
    }

    case "tree": {
      let maxDepth = Infinity;
      let showAll = false;
      let target = ".";
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-L" && args[i + 1]) maxDepth = parseInt(args[++i], 10) || Infinity;
        else if (args[i] === "-a") showAll = true;
        else if (!args[i].startsWith("-")) target = args[i];
      }
      const abs = resolvePath(state.cwd, target, home);
      const rootNode = getNodeAt(state.fs, abs);
      if (!rootNode || rootNode.type !== "dir") {
        return { output: [line(`${target} [error opening dir]`, "red")], exitCode: 1 };
      }
      const out: OutputLine[] = [line(target, "cyan")];
      let dirCount = 0;
      let fileCount = 0;

      const draw = (node: SandboxFileNode, prefix: string, depth: number) => {
        if (depth >= maxDepth || !node.children) return;
        const children = Object.values(node.children)
          .filter((c) => showAll || !c.name.startsWith("."))
          .sort((a, b) => a.name.localeCompare(b.name));
        children.forEach((child, idx) => {
          const isLast = idx === children.length - 1;
          const branch = isLast ? "└── " : "├── ";
          out.push(line(`${prefix}${branch}${child.name}`, child.type === "dir" ? "cyan" : "normal"));
          if (child.type === "dir") {
            dirCount++;
            draw(child, prefix + (isLast ? "    " : "│   "), depth + 1);
          } else {
            fileCount++;
          }
        });
      };
      draw(rootNode, "", 0);
      out.push(line(""));
      out.push(line(`${dirCount} directories, ${fileCount} files`, "dim"));
      return { output: out, exitCode: 0 };
    }

    case "chmod": {
      const cleanArgs = args.filter((a) => a !== "-R");
      if (cleanArgs.length < 2) return { output: [line("chmod: missing operand", "red")], exitCode: 1 };
      const mode = cleanArgs[0];
      const target = cleanArgs[1];
      const abs = resolvePath(state.cwd, target, home);
      const node = getNodeAt(state.fs, abs);
      if (!node) return { output: [line(`chmod: cannot access '${target}': No such file or directory`, "red")], exitCode: 1 };
      const nextPerms =
        /^[0-7]{3,4}$/.test(mode)
          ? octalToPermString(mode, node.type === "dir")
          : applySymbolicChmod(node.permissions, mode);
      if (!nextPerms) return { output: [line(`chmod: invalid mode: '${mode}'`, "red")], exitCode: 1 };
      node.permissions = nextPerms;
      return { output: [line(`Updated permissions of '${target}' to ${nextPerms}`, "green")], exitCode: 0 };
    }

    case "chown": {
      if (!elevated) {
        return { output: [line("chown: operation not permitted (try with sudo)", "red")], exitCode: 1 };
      }
      const recursive = args.includes("-R");
      const cleanArgs = args.filter((a) => !a.startsWith("-"));
      if (cleanArgs.length < 2) return { output: [line("chown: missing operand", "red")], exitCode: 1 };
      const [newOwner, newGroup] = cleanArgs[0].split(":");
      const target = cleanArgs[1];
      const abs = resolvePath(state.cwd, target, home);
      const node = getNodeAt(state.fs, abs);
      if (!node) return { output: [line(`chown: cannot access '${target}': No such file or directory`, "red")], exitCode: 1 };

      const applyOwner = (n: SandboxFileNode) => {
        if (newOwner) n.owner = newOwner;
        if (newGroup) n.group = newGroup;
        if (recursive && n.type === "dir" && n.children) {
          Object.values(n.children).forEach(applyOwner);
        }
      };
      applyOwner(node);
      return {
        output: [line(`Changed ownership of '${target}' to ${newOwner || node.owner}:${newGroup || node.group}`, "green")],
        exitCode: 0,
      };
    }

    case "umask": {
      if (args.length === 0) return { output: [line(state.umask)], exitCode: 0 };
      if (!/^[0-7]{3,4}$/.test(args[0])) return { output: [line(`umask: '${args[0]}': octal number out of range`, "red")], exitCode: 1 };
      state.umask = args[0].padStart(4, "0");
      return { output: [], exitCode: 0 };
    }

    case "tar": {
      const flags = args[0] ?? "";
      const archiveArg = args[1];
      if (!archiveArg) return { output: [line("tar: missing archive operand", "red")], exitCode: 1 };
      const archiveAbs = resolvePath(state.cwd, archiveArg, home);
      if (flags.includes("c")) {
        const sources = args.slice(2);
        if (sources.length === 0) return { output: [line("tar: Cowardly refusing to create an empty archive", "red")], exitCode: 1 };
        const collected: string[] = [];
        for (const src of sources) {
          const srcNode = getNodeAt(state.fs, resolvePath(state.cwd, src, home));
          if (!srcNode) return { output: [line(`tar: ${src}: Cannot stat: No such file or directory`, "red")], exitCode: 2 };
          const gather = (n: SandboxFileNode, p: string) => {
            collected.push(p + (n.type === "dir" ? "/" : ""));
            if (n.type === "dir" && n.children) {
              Object.values(n.children).forEach((c) => gather(c, `${p}/${c.name}`));
            }
          };
          gather(srcNode, src.replace(/\/$/, ""));
        }
        const { parentPath, name } = getParentAndName(archiveAbs);
        const parent = getNodeAt(state.fs, parentPath);
        if (!parent || !parent.children) return { output: [line(`tar: ${archiveArg}: Cannot open`, "red")], exitCode: 2 };
        parent.children[name] = makeFile(name, `TAR_ARCHIVE:\n${collected.join("\n")}\n`, {
          owner: state.user,
          group: state.user,
        });
        return {
          output: flags.includes("v") ? collected.map((c) => line(c, "green")) : [],
          exitCode: 0,
        };
      }
      const arcNode = getNodeAt(state.fs, archiveAbs);
      if (!arcNode) return { output: [line(`tar: ${archiveArg}: Cannot open: No such file or directory`, "red")], exitCode: 2 };
      const entries = (arcNode.content ?? "").replace(/^TAR_ARCHIVE:\n/, "").trim().split("\n").filter(Boolean);
      if (flags.includes("t") || flags.includes("x")) {
        return { output: entries.map((e) => line(e, "cyan")), exitCode: 0 };
      }
      return { output: [line("tar: specify -c (create), -t (list), or -x (extract)", "yellow")], exitCode: 1 };
    }

    case "awk": {
      let delim: RegExp = /\s+/;
      const clean: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-F" && args[i + 1]) {
          delim = new RegExp(args[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
        } else if (args[i].startsWith("-F") && args[i].length > 2) {
          delim = new RegExp(args[i].slice(2).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
        } else {
          clean.push(args[i]);
        }
      }
      if (clean.length === 0) return { output: [line("awk: missing program", "red")], exitCode: 1 };
      const prog = clean[0];
      const fileArg = clean[1];
      let lines: string[] = [];
      if (fileArg) {
        const node = getNodeAt(state.fs, resolvePath(state.cwd, fileArg, home));
        if (!node || node.type === "dir") return { output: [line(`awk: ${fileArg}: No such file`, "red")], exitCode: 1 };
        lines = (node.content ?? "").replace(/\n$/, "").split("\n");
      } else if (stdin) {
        lines = stdin;
      } else {
        return { output: [line("awk: missing input file or pipe", "red")], exitCode: 1 };
      }

      const printMatch = prog.match(/\{print\s+([^}]+)\}/);
      const patternMatch = prog.match(/^\/([^/]+)\//);
      const filterRx = patternMatch ? new RegExp(patternMatch[1]) : null;
      const out: OutputLine[] = [];

      for (const l of lines) {
        if (filterRx && !filterRx.test(l)) continue;
        const fields = l.trim().split(delim);
        if (!printMatch) {
          out.push(line(l));
          continue;
        }
        const exprs = printMatch[1].split(",").map((s) => s.trim());
        const rendered = exprs
          .map((e) => {
            if (e === "$0") return l;
            if (e === "$NF") return fields[fields.length - 1] ?? "";
            const m = e.match(/^\$(\d+)$/);
            if (m) return fields[Number(m[1]) - 1] ?? "";
            return e.replace(/^["']|["']$/g, "");
          })
          .join(" ");
        out.push(line(rendered));
      }
      return { output: out, exitCode: 0 };
    }

    case "sed": {
      const inPlace = args.includes("-i");
      const suppress = args.includes("-n");
      const clean = args.filter((a) => a !== "-i" && a !== "-n" && a !== "-E");
      if (clean.length === 0) return { output: [line("sed: missing script", "red")], exitCode: 1 };
      const script = clean[0];
      const fileArg = clean[1];
      let lines: string[] = [];
      let targetNode: SandboxFileNode | null = null;
      if (fileArg) {
        targetNode = getNodeAt(state.fs, resolvePath(state.cwd, fileArg, home));
        if (!targetNode || targetNode.type === "dir") {
          return { output: [line(`sed: can't read ${fileArg}: No such file or directory`, "red")], exitCode: 1 };
        }
        lines = (targetNode.content ?? "").replace(/\n$/, "").split("\n");
      } else if (stdin) {
        lines = stdin;
      } else {
        return { output: [line("sed: missing input file or pipe", "red")], exitCode: 1 };
      }

      const rangeMatch = script.match(/^(\d+),(\d+)p$/);
      if (rangeMatch) {
        const start = Number(rangeMatch[1]) - 1;
        const end = Number(rangeMatch[2]);
        return { output: lines.slice(start, end).map((l) => line(l)), exitCode: 0 };
      }

      const subMatch = script.match(/^s(.)(.*?)\1(.*?)\1([gi]*)$/);
      if (!subMatch) {
        return { output: [line(`sed: unsupported expression '${script}'`, "red")], exitCode: 1 };
      }
      const [, , findStr, replaceStr, flags] = subMatch;
      const rx = new RegExp(findStr, flags);
      const transformed = lines.map((l) => l.replace(rx, replaceStr));

      if (inPlace && targetNode) {
        targetNode.content = transformed.join("\n") + "\n";
        targetNode.size = targetNode.content.length;
        return { output: [], exitCode: 0 };
      }
      if (suppress) return { output: [], exitCode: 0 };
      return { output: transformed.map((l) => line(l)), exitCode: 0 };
    }

    case "ps": {
      const header = "USER       PID %CPU %MEM STAT   TIME COMMAND";
      const rows = state.processes.map(
        (p) =>
          `${p.user.padEnd(9)} ${String(p.pid).padStart(4)} ${p.cpu.toFixed(1).padStart(4)} ${p.mem.toFixed(1).padStart(4)} ${p.stat.padEnd(4)} ${p.time.padStart(6)} ${p.command}`
      );
      return { output: [line(header, "cyan"), ...rows.map((r) => line(r))], exitCode: 0 };
    }

    case "top":
    case "htop": {
      const totalCpu = state.processes.reduce((acc, p) => acc + p.cpu, 0).toFixed(1);
      const out: OutputLine[] = [
        line(`${cmd} - 10:15:30 up 2 days,  4:12,  1 user,  load average: 1.12, 0.85, 0.64`, "cyan"),
        line(`Tasks: ${state.processes.length} total,   1 running, ${state.processes.length - 1} sleeping,   0 zombie`),
        line(`%Cpu(s): ${totalCpu} us,  1.2 sy,  0.0 ni, ${(100 - Math.min(99, Number(totalCpu))).toFixed(1)} id`),
        line("MiB Mem :   4096.0 total,   1842.0 free,   1320.0 used,    934.0 buff/cache"),
        line(""),
        line("  PID USER      %CPU %MEM STAT COMMAND", "yellow"),
      ];
      [...state.processes]
        .sort((a, b) => b.cpu - a.cpu)
        .forEach((p) => {
          out.push(
            line(
              `${String(p.pid).padStart(5)} ${p.user.padEnd(9)} ${p.cpu.toFixed(1).padStart(4)} ${p.mem.toFixed(1).padStart(4)} ${p.stat.padEnd(4)} ${p.command}`,
              p.cpu > 50 ? "red" : "normal"
            )
          );
        });
      return { output: out, exitCode: 0 };
    }

    case "kill": {
      const pidArgs = args.filter((a) => !a.startsWith("-"));
      if (pidArgs.length === 0) return { output: [line("kill: usage: kill [-s sigspec] pid ...", "red")], exitCode: 1 };
      const pid = parseInt(pidArgs[0], 10);
      if (Number.isNaN(pid)) return { output: [line(`kill: ${pidArgs[0]}: arguments must be process or job IDs`, "red")], exitCode: 1 };
      if (pid === 1) return { output: [line("kill: cannot terminate PID 1 (/sbin/init)", "red")], exitCode: 1 };
      const idx = state.processes.findIndex((p) => p.pid === pid);
      if (idx === -1) return { output: [line(`bash: kill: (${pid}) - No such process`, "red")], exitCode: 1 };
      const killed = state.processes[idx];
      state.processes.splice(idx, 1);
      return { output: [line(`Terminated PID ${pid} (${killed.command})`, "green")], exitCode: 0 };
    }

    case "pkill": {
      const pattern = args.find((a) => !a.startsWith("-"));
      if (!pattern) return { output: [line("pkill: no matching criteria specified", "red")], exitCode: 1 };
      const before = state.processes.length;
      state.processes = state.processes.filter((p) => p.pid === 1 || !p.command.includes(pattern));
      const killedCount = before - state.processes.length;
      if (killedCount === 0) return { output: [line(`pkill: no process matching '${pattern}'`, "yellow")], exitCode: 1 };
      return { output: [line(`Sent SIGTERM to ${killedCount} matching process(es)`, "green")], exitCode: 0 };
    }

    case "lsof": {
      const portArg = args.find((a) => a.startsWith(":"))?.slice(1);
      const rows = [
        { cmd: "sshd", pid: 412, user: "root", node: "TCP *:22 (LISTEN)", port: "22" },
        { cmd: "nginx", pid: 615, user: "www-data", node: "TCP *:80 (LISTEN)", port: "80" },
        { cmd: "postgres", pid: 780, user: "postgres", node: "TCP 127.0.0.1:5432 (LISTEN)", port: "5432" },
      ].filter((r) => !portArg || r.port === portArg);
      return {
        output: [
          line("COMMAND    PID USER     TYPE DEVICE NAME", "cyan"),
          ...rows.map((r) => line(`${r.cmd.padEnd(10)} ${String(r.pid).padStart(3)} ${r.user.padEnd(8)} IPv4 ${r.node}`)),
        ],
        exitCode: 0,
      };
    }

    case "ip": {
      const sub = args[0] ?? "a";
      if (sub.startsWith("r")) {
        return {
          output: [
            line("default via 192.168.1.1 dev eth0 proto dhcp metric 100", "cyan"),
            line("192.168.1.0/24 dev eth0 proto kernel scope link src 192.168.1.42 metric 100"),
          ],
          exitCode: 0,
        };
      }
      return {
        output: [
          line("1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 state UNKNOWN", "cyan"),
          line("    inet 127.0.0.1/8 scope host lo"),
          line("2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 state UP", "cyan"),
          line("    link/ether 00:1b:44:11:3a:b7 brd ff:ff:ff:ff:ff:ff"),
          line("    inet 192.168.1.42/24 brd 192.168.1.255 scope global eth0", "green"),
        ],
        exitCode: 0,
      };
    }

    case "ifconfig":
      return {
        output: [
          line("eth0: flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500", "cyan"),
          line("        inet 192.168.1.42  netmask 255.255.255.0  broadcast 192.168.1.255"),
          line("        ether 00:1b:44:11:3a:b7  txqueuelen 1000  (Ethernet)"),
          line("lo: flags=73<UP,LOOPBACK,RUNNING>  mtu 65536", "cyan"),
          line("        inet 127.0.0.1  netmask 255.0.0.0"),
        ],
        exitCode: 0,
      };

    case "ss":
    case "netstat": {
      const nginxUp = state.services.find((s) => s.name === "nginx")?.active === "active";
      const pgUp = state.services.find((s) => s.name === "postgresql")?.active === "active";
      const sshUp = state.services.find((s) => s.name === "ssh")?.active === "active";
      const out: OutputLine[] = [line("Netid State   Recv-Q Send-Q Local Address:Port  Peer Address:Port Process", "cyan")];
      if (sshUp) out.push(line('tcp   LISTEN  0      128          0.0.0.0:22         0.0.0.0:*    users:(("sshd",pid=412,fd=3))', "green"));
      if (nginxUp) out.push(line('tcp   LISTEN  0      511          0.0.0.0:80         0.0.0.0:*    users:(("nginx",pid=615,fd=6))', "green"));
      if (pgUp) out.push(line('tcp   LISTEN  0      244        127.0.0.1:5432       0.0.0.0:*    users:(("postgres",pid=780,fd=5))', "green"));
      return { output: out, exitCode: 0 };
    }

    case "ping": {
      let count = 4;
      let host = "8.8.8.8";
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-c" && args[i + 1]) count = Math.min(6, Math.max(1, parseInt(args[++i], 10) || 4));
        else if (!args[i].startsWith("-")) host = args[i];
      }
      const ip = host === "localhost" || host === "127.0.0.1" ? "127.0.0.1" : "142.250.190.78";
      const out: OutputLine[] = [line(`PING ${host} (${ip}) 56(84) bytes of data.`, "cyan")];
      for (let seq = 1; seq <= count; seq++) {
        out.push(line(`64 bytes from ${host} (${ip}): icmp_seq=${seq} ttl=117 time=${(11.4 + seq * 0.7).toFixed(1)} ms`, "green"));
      }
      out.push(line(`--- ${host} ping statistics ---`, "cyan"));
      out.push(line(`${count} packets transmitted, ${count} received, 0% packet loss`, "green"));
      return { output: out, exitCode: 0 };
    }

    case "curl": {
      const headOnly = args.includes("-I");
      const url = args.find((a) => !a.startsWith("-")) ?? "http://localhost";
      if (headOnly) {
        return {
          output: [
            line("HTTP/1.1 200 OK", "green"),
            line("Server: nginx/1.24.0 (Ubuntu)"),
            line("Content-Type: text/html; charset=UTF-8"),
            line("X-Frame-Options: SAMEORIGIN"),
            line("Connection: keep-alive"),
          ],
          exitCode: 0,
        };
      }
      return {
        output: [
          line(`{"status":"ok","service":"monix-lab","endpoint":"${url}"}`, "green"),
        ],
        exitCode: 0,
      };
    }

    case "dig": {
      const short = args.includes("+short");
      const domain = args.find((a) => !a.startsWith("+") && !a.startsWith("@") && !["A", "MX", "TXT", "AAAA"].includes(a.toUpperCase())) ?? "example.com";
      const recordType = args.find((a) => ["A", "MX", "TXT", "AAAA"].includes(a.toUpperCase()))?.toUpperCase() ?? "A";
      const value = recordType === "MX" ? `10 mail.${domain}.` : recordType === "TXT" ? `"v=spf1 include:_spf.${domain} ~all"` : "93.184.216.34";
      if (short) return { output: [line(value, "green")], exitCode: 0 };
      return {
        output: [
          line(`; <<>> DiG 9.18.24 <<>> ${domain} ${recordType}`, "cyan"),
          line(";; ANSWER SECTION:", "yellow"),
          line(`${domain}.\t\t300\tIN\t${recordType}\t${value}`, "green"),
          line(";; Query time: 14 msec", "dim"),
          line(";; SERVER: 1.1.1.1#53(1.1.1.1)", "dim"),
        ],
        exitCode: 0,
      };
    }

    case "ssh": {
      const target = args.find((a) => a.includes("@")) ?? args.find((a) => !a.startsWith("-")) ?? "monix@192.168.1.50";
      return {
        output: [
          line(`[Sandbox SSH] Authenticating to ${target}...`, "cyan"),
          line("Authenticated using ED25519 key (fingerprint SHA256:MonixLabSimKey).", "green"),
          line(`Welcome to Ubuntu 24.04 LTS (GNU/Linux 6.8.0-generic x86_64) [simulated session: ${target}]`, "dim"),
        ],
        exitCode: 0,
      };
    }

    case "scp": {
      const paths = args.filter((a) => !a.startsWith("-"));
      if (paths.length < 2) return { output: [line("usage: scp [-r] source target", "red")], exitCode: 1 };
      return {
        output: [
          line(`${paths[0]}                                100%  4096    12.4MB/s   00:00`, "green"),
        ],
        exitCode: 0,
      };
    }

    case "ssh-keygen": {
      const keyDir = getNodeAt(state.fs, `${home}/.ssh`);
      const algo = args.includes("rsa") ? "rsa" : "ed25519";
      const privName = `id_${algo}_lab`;
      if (keyDir && keyDir.type === "dir" && keyDir.children) {
        keyDir.children[privName] = makeFile(privName, "-----BEGIN OPENSSH PRIVATE KEY-----\n...simulated...\n", {
          permissions: "-rw-------",
          owner: state.user,
          group: state.user,
        });
        keyDir.children[`${privName}.pub`] = makeFile(`${privName}.pub`, `ssh-${algo} AAAAC3NzaC1lZDI1NTE5AAAAIMonixGenerated ${state.user}@monix-lab\n`, {
          owner: state.user,
          group: state.user,
        });
      }
      return {
        output: [
          line(`Generating public/private ${algo} key pair.`, "cyan"),
          line(`Your identification has been saved in ${home}/.ssh/${privName}`, "green"),
          line(`Your public key has been saved in ${home}/.ssh/${privName}.pub`, "green"),
        ],
        exitCode: 0,
      };
    }

    case "uname": {
      if (args.includes("-r")) return { output: [line("6.8.0-45-kali-amd64")], exitCode: 0 };
      if (args.includes("-m")) return { output: [line("x86_64")], exitCode: 0 };
      if (args.includes("-a")) return { output: [line("Linux monix-lab 6.8.0-45-kali-amd64 #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux")], exitCode: 0 };
      return { output: [line("Linux")], exitCode: 0 };
    }

    case "df":
      return {
        output: [
          line("Filesystem     Type      Size  Used Avail Use% Mounted on", "cyan"),
          line("/dev/sda1      ext4       64G   18G   43G  30% /"),
          line("tmpfs          tmpfs     2.0G   12M  2.0G   1% /tmp"),
          line("/dev/sdb1      ext4      120G   41G   73G  36% /var/log"),
        ],
        exitCode: 0,
      };

    case "du": {
      const target = args.find((a) => !a.startsWith("-")) ?? ".";
      const abs = resolvePath(state.cwd, target, home);
      const node = getNodeAt(state.fs, abs);
      if (!node) return { output: [line(`du: cannot access '${target}': No such file or directory`, "red")], exitCode: 1 };
      const sumBytes = (n: SandboxFileNode): number =>
        n.type === "dir" && n.children
          ? Object.values(n.children).reduce((a, c) => a + sumBytes(c), 4096)
          : n.size;
      const total = sumBytes(node);
      const label = args.includes("-h") || args.includes("-sh") ? `${Math.max(4, Math.ceil(total / 1024))}K` : String(Math.ceil(total / 1024));
      return { output: [line(`${label}\t${target}`)], exitCode: 0 };
    }

    case "free":
      return {
        output: [
          line("               total        used        free      shared  buff/cache   available", "cyan"),
          line("Mem:           4.0Gi       1.3Gi       1.8Gi        64Mi       934Mi       2.5Gi"),
          line("Swap:          2.0Gi          0B       2.0Gi"),
        ],
        exitCode: 0,
      };

    case "systemctl": {
      const action = args[0];
      const unit = args[1]?.replace(/\.service$/, "");
      if (!action || action === "list-units") {
        return {
          output: [
            line("UNIT               LOAD   ACTIVE   SUB     DESCRIPTION", "cyan"),
            ...state.services.map((s) =>
              line(
                `${(s.name + ".service").padEnd(18)} loaded ${s.active.padEnd(8)} ${s.sub.padEnd(7)} ${s.description}`,
                s.active === "active" ? "green" : "red"
              )
            ),
          ],
          exitCode: 0,
        };
      }
      const svc = state.services.find((s) => s.name === unit);
      if (!svc) return { output: [line(`Unit ${unit ?? ""}.service could not be found.`, "red")], exitCode: 4 };

      if (action === "status") {
        return {
          output: [
            line(`● ${svc.name}.service - ${svc.description}`, svc.active === "active" ? "green" : "red"),
            line(`     Loaded: loaded (/lib/systemd/system/${svc.name}.service; ${svc.enabled ? "enabled" : "disabled"})`),
            line(`     Active: ${svc.active} (${svc.sub})`, svc.active === "active" ? "green" : "red"),
          ],
          exitCode: svc.active === "active" ? 0 : 3,
        };
      }

      if (["start", "stop", "restart", "enable", "disable"].includes(action)) {
        if (!elevated) {
          return { output: [line(`Failed to ${action} ${svc.name}.service: Access denied (use sudo)`, "red")], exitCode: 1 };
        }
        if (action === "start" || action === "restart") {
          svc.active = "active";
          svc.sub = "running";
        } else if (action === "stop") {
          svc.active = "inactive";
          svc.sub = "dead";
        } else if (action === "enable") {
          svc.enabled = true;
        } else if (action === "disable") {
          svc.enabled = false;
        }
        return { output: [line(`systemd: ${action} ${svc.name}.service completed (${svc.active}).`, "green")], exitCode: 0 };
      }
      return { output: [line(`systemctl: unknown command '${action}'`, "red")], exitCode: 1 };
    }

    case "journalctl": {
      let unit: string | null = null;
      let count = 10;
      let errOnly = false;
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-u" && args[i + 1]) unit = args[++i].replace(/\.service$/, "");
        else if (args[i] === "-n" && args[i + 1]) count = parseInt(args[++i], 10) || 10;
        else if (args[i] === "-p" && args[i + 1]) {
          if (args[++i].startsWith("err")) errOnly = true;
        }
      }
      const entries = [
        { unit: "ssh", level: "info", msg: "Oct 22 09:00:01 monix-lab sshd[412]: Server listening on 0.0.0.0 port 22." },
        { unit: "nginx", level: "info", msg: "Oct 22 09:00:02 monix-lab nginx[615]: Starting high performance web server..." },
        { unit: "nginx", level: "err", msg: "Oct 22 09:14:22 monix-lab nginx[615]: [error] upstream timed out (110: Connection timed out)" },
        { unit: "postgresql", level: "info", msg: "Oct 22 09:18:05 monix-lab postgres[780]: database system is ready to accept connections" },
        { unit: "ufw", level: "err", msg: "Oct 22 09:22:11 monix-lab kernel: [UFW BLOCK] IN=eth0 SRC=203.0.113.55 DPT=3306" },
      ]
        .filter((e) => (!unit || e.unit === unit) && (!errOnly || e.level === "err"))
        .slice(-count);
      return {
        output: entries.map((e) => line(e.msg, e.level === "err" ? "red" : "normal")),
        exitCode: 0,
      };
    }

    case "crontab": {
      if (args.includes("-l")) {
        return {
          output: [
            line("# m h  dom mon dow   command", "dim"),
            line("0 2 * * * /home/monix/scripts/cleanup.sh"),
            line("*/15 * * * * /usr/bin/curl -s http://localhost:8080/health >/dev/null"),
          ],
          exitCode: 0,
        };
      }
      return { output: [line("crontab: use 'crontab -l' to list scheduled jobs in the sandbox", "yellow")], exitCode: 0 };
    }

    case "apt": {
      const sub = args[0];
      const aptPkgs = state.packages.filter((p) => p.manager === "apt");
      if (sub === "update") {
        if (!elevated) return { output: [line("E: Could not open lock file (try 'sudo apt update')", "red")], exitCode: 100 };
        return {
          output: [
            line("Hit:1 http://http.kali.org/kali kali-rolling InRelease", "cyan"),
            line("Reading package lists... Done", "green"),
          ],
          exitCode: 0,
        };
      }
      if (sub === "list") {
        return {
          output: aptPkgs.filter((p) => p.installed).map((p) => line(`${p.name}/kali-rolling ${p.version} amd64 [installed]`)),
          exitCode: 0,
        };
      }
      if (sub === "search") {
        const q = (args[1] ?? "").toLowerCase();
        const matches = aptPkgs.filter((p) => p.name.includes(q) || p.description.includes(q));
        return {
          output: matches.map((p) => line(`${p.name} - ${p.description} [${p.installed ? "installed" : "available"}]`, "cyan")),
          exitCode: 0,
        };
      }
      if (sub === "install" || sub === "remove") {
        if (!elevated) return { output: [line(`E: Permission denied (try 'sudo apt ${sub} ...')`, "red")], exitCode: 100 };
        const pkgName = args[1];
        const pkg = aptPkgs.find((p) => p.name === pkgName);
        if (!pkg) return { output: [line(`E: Unable to locate package ${pkgName ?? ""}`, "red")], exitCode: 100 };
        pkg.installed = sub === "install";
        return {
          output: [line(`${sub === "install" ? "Setting up" : "Removing"} ${pkg.name} (${pkg.version}) ... done.`, "green")],
          exitCode: 0,
        };
      }
      return { output: [line("Usage: apt [update | list --installed | search <pkg> | install <pkg> | remove <pkg>]", "yellow")], exitCode: 1 };
    }

    case "dpkg": {
      const aptPkgs = state.packages.filter((p) => p.manager === "apt" && p.installed);
      if (args.includes("-s") && args[1]) {
        const p = aptPkgs.find((x) => x.name === args[1]);
        if (!p) return { output: [line(`dpkg-query: package '${args[1]}' is not installed`, "red")], exitCode: 1 };
        return {
          output: [line(`Package: ${p.name}`), line("Status: install ok installed"), line(`Version: ${p.version}`), line(`Description: ${p.description}`)],
          exitCode: 0,
        };
      }
      return {
        output: [
          line("ii  Name                Version       Description", "cyan"),
          ...aptPkgs.map((p) => line(`ii  ${p.name.padEnd(19)} ${p.version.padEnd(13)} ${p.description}`)),
        ],
        exitCode: 0,
      };
    }

    case "pacman": {
      const flag = args[0] ?? "";
      const pacPkgs = state.packages.filter((p) => p.manager === "pacman");
      if (flag === "-Q") {
        return {
          output: pacPkgs.filter((p) => p.installed).map((p) => line(`${p.name} ${p.version}`)),
          exitCode: 0,
        };
      }
      if (flag === "-Syu") {
        if (!elevated) return { output: [line("error: you cannot perform this operation unless you are root.", "red")], exitCode: 1 };
        return { output: [line(":: Synchronizing package databases...", "cyan"), line(":: there is nothing to do", "green")], exitCode: 0 };
      }
      if (flag === "-S" || flag === "-R") {
        if (!elevated) return { output: [line("error: you cannot perform this operation unless you are root.", "red")], exitCode: 1 };
        const pkg = pacPkgs.find((p) => p.name === args[1]);
        if (!pkg) return { output: [line(`error: target not found: ${args[1] ?? ""}`, "red")], exitCode: 1 };
        pkg.installed = flag === "-S";
        return { output: [line(`(${flag === "-S" ? "installing" : "removing"} ${pkg.name} ${pkg.version}) done.`, "green")], exitCode: 0 };
      }
      return { output: [line("usage: pacman [-Q | -S <pkg> | -R <pkg> | -Syu]", "yellow")], exitCode: 1 };
    }

    case "useradd": {
      if (!elevated) return { output: [line("useradd: Permission denied (use sudo)", "red")], exitCode: 1 };
      const createHome = args.includes("-m");
      let shell = "/bin/sh";
      let extraGroups: string[] = [];
      let username = "";
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-s" && args[i + 1]) shell = args[++i];
        else if (args[i] === "-G" && args[i + 1]) extraGroups = args[++i].split(",");
        else if (!args[i].startsWith("-")) username = args[i];
      }
      if (!username) return { output: [line("useradd: missing username", "red")], exitCode: 2 };
      if (state.users.some((u) => u.username === username)) {
        return { output: [line(`useradd: user '${username}' already exists`, "red")], exitCode: 9 };
      }
      const nextUid = Math.max(...state.users.map((u) => u.uid)) + 1;
      state.users.push({
        username,
        uid: nextUid,
        gid: nextUid,
        groups: [username, ...extraGroups],
        home: `/home/${username}`,
        shell,
      });
      if (createHome) {
        const homeRoot = getNodeAt(state.fs, "/home");
        if (homeRoot?.children) {
          homeRoot.children[username] = makeDir(username, {}, { owner: username, group: username });
        }
      }
      const passwdNode = getNodeAt(state.fs, "/etc/passwd");
      if (passwdNode && passwdNode.type === "file") {
        passwdNode.content = `${passwdNode.content ?? ""}${username}:x:${nextUid}:${nextUid}::/home/${username}:${shell}\n`;
      }
      return { output: [line(`Created user '${username}' (uid=${nextUid}${createHome ? ", home created" : ""}).`, "green")], exitCode: 0 };
    }

    case "usermod": {
      if (!elevated) return { output: [line("usermod: Permission denied (use sudo)", "red")], exitCode: 1 };
      let addGroups: string[] = [];
      let shell = "";
      let username = "";
      for (let i = 0; i < args.length; i++) {
        if ((args[i] === "-aG" || args[i] === "-G") && args[i + 1]) addGroups = args[++i].split(",");
        else if (args[i] === "-s" && args[i + 1]) shell = args[++i];
        else if (!args[i].startsWith("-")) username = args[i];
      }
      const u = state.users.find((x) => x.username === username);
      if (!u) return { output: [line(`usermod: user '${username}' does not exist`, "red")], exitCode: 6 };
      for (const g of addGroups) {
        if (!u.groups.includes(g)) u.groups.push(g);
      }
      if (shell) u.shell = shell;
      return { output: [line(`Updated account '${username}' (groups: ${u.groups.join(",")}).`, "green")], exitCode: 0 };
    }

    case "passwd": {
      const target = args.find((a) => !a.startsWith("-")) ?? state.user;
      const u = state.users.find((x) => x.username === target);
      if (!u) return { output: [line(`passwd: user '${target}' does not exist`, "red")], exitCode: 1 };
      if (args.includes("-S")) {
        return { output: [line(`${u.username} ${u.locked ? "L" : "P"} 2026-10-22 0 99999 7 -1`)], exitCode: 0 };
      }
      if (target !== state.user && !elevated) {
        return { output: [line("passwd: You may not view or modify password information for others without sudo.", "red")], exitCode: 1 };
      }
      if (args.includes("-l")) {
        u.locked = true;
        return { output: [line(`passwd: password expiry information changed (account ${target} locked).`, "green")], exitCode: 0 };
      }
      if (args.includes("-u")) {
        u.locked = false;
        return { output: [line(`passwd: password expiry information changed (account ${target} unlocked).`, "green")], exitCode: 0 };
      }
      return { output: [line(`passwd: password updated successfully for ${target}`, "green")], exitCode: 0 };
    }

    case "ufw": {
      if (!elevated) return { output: [line("ERROR: You need to be root to run this script (use sudo)", "red")], exitCode: 1 };
      const sub = args[0] ?? "status";
      if (sub === "status") {
        if (!state.firewallEnabled) return { output: [line("Status: inactive", "yellow")], exitCode: 0 };
        const numbered = args.includes("numbered");
        return {
          output: [
            line("Status: active", "green"),
            line(""),
            line("     To                         Action      From", "cyan"),
            line("     --                         ------      ----"),
            ...state.firewallRules.map((r, idx) =>
              line(`${numbered ? `[${idx + 1}] ` : "     "}${r.port.padEnd(26)} ${r.action.padEnd(11)} ${r.from}`)
            ),
          ],
          exitCode: 0,
        };
      }
      if (sub === "enable") {
        state.firewallEnabled = true;
        return { output: [line("Firewall is active and enabled on system startup", "green")], exitCode: 0 };
      }
      if (sub === "disable") {
        state.firewallEnabled = false;
        return { output: [line("Firewall stopped and disabled on system startup", "yellow")], exitCode: 0 };
      }
      if ((sub === "allow" || sub === "deny") && args[1]) {
        const portSpec = args[1];
        const [port, proto = "any"] = portSpec.split("/");
        state.firewallRules.push({
          id: state.firewallRules.length + 1,
          action: sub === "allow" ? "ALLOW" : "DENY",
          port: portSpec,
          proto,
          from: "Anywhere",
          direction: "IN",
        });
        return { output: [line(`Rule added for ${port} (${sub.toUpperCase()})`, "green")], exitCode: 0 };
      }
      return { output: [line("Usage: sudo ufw [status | enable | disable | allow <port> | deny <port>]", "yellow")], exitCode: 1 };
    }

    case "iptables": {
      if (!elevated) return { output: [line("iptables: Permission denied (you must be root)", "red")], exitCode: 1 };
      if (args.includes("-A") && args[1] === "INPUT") {
        const dportIdx = args.indexOf("--dport");
        const jIdx = args.indexOf("-j");
        const port = dportIdx !== -1 ? args[dportIdx + 1] : "any";
        const target = jIdx !== -1 ? args[jIdx + 1] : "ACCEPT";
        state.firewallRules.push({
          id: state.firewallRules.length + 1,
          action: target === "ACCEPT" ? "ALLOW" : "DENY",
          port: `${port}/tcp`,
          proto: "tcp",
          from: "0.0.0.0/0",
          direction: "IN",
        });
        return { output: [line(`iptables: appended INPUT rule (${port} -> ${target})`, "green")], exitCode: 0 };
      }
      return {
        output: [
          line("Chain INPUT (policy ACCEPT 128 packets, 9412 bytes)", "cyan"),
          line(" pkts bytes target     prot opt in     out     source               destination"),
          ...state.firewallRules.map((r) =>
            line(`   42  2520 ${r.action === "ALLOW" ? "ACCEPT" : "DROP  "}     ${r.proto.padEnd(4)} --  *      *       0.0.0.0/0            0.0.0.0/0            dpt:${r.port}`)
          ),
        ],
        exitCode: 0,
      };
    }

    default:
      return {
        output: [line(`lab-sh: ${cmd}: command not found (type 'help' for sandbox commands)`, "red")],
        exitCode: 127,
      };
  }
}

export function getAutocompleteCandidates(input: string, state: SandboxState): string[] {
  const parts = input.split(/\s+/);
  const last = parts[parts.length - 1] ?? "";
  if (parts.length <= 1) {
    const builtins = [
      "ls", "cd", "pwd", "mkdir", "rmdir", "touch", "cp", "mv", "rm",
      "cat", "less", "head", "tail", "wc", "grep", "find", "tree", "ln",
      "chmod", "chown", "umask", "tar", "awk", "sed", "ps", "top", "htop",
      "kill", "pkill", "lsof", "ip", "ifconfig", "ss", "netstat", "ping",
      "curl", "dig", "ssh", "scp", "ssh-keygen", "uname", "df", "du", "free",
      "systemctl", "journalctl", "crontab", "apt", "dpkg", "pacman",
      "whoami", "id", "sudo", "su", "useradd", "usermod", "passwd",
      "ufw", "iptables", "clear", "help",
    ];
    return builtins.filter((b) => b.startsWith(last));
  }

  const { dirPath, pattern } = splitPattern(last);
  const home = state.env.HOME || "/home/monix";
  const resolvedDir = resolvePath(state.cwd, dirPath, home);
  const dirNode = getNodeAt(state.fs, resolvedDir);
  if (!dirNode || dirNode.type !== "dir" || !dirNode.children) return [];
  const prefix = dirPath === "." ? "" : dirPath.endsWith("/") ? dirPath : `${dirPath}/`;
  return Object.values(dirNode.children)
    .filter((c) => c.name.startsWith(pattern))
    .map((c) => `${prefix}${c.name}${c.type === "dir" ? "/" : ""}`);
}
