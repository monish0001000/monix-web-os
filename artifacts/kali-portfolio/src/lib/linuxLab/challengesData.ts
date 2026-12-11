import { LinuxChallenge } from "./types";
import { cloneState, getNodeAt, resolvePath } from "./sandboxEngine";

export const LINUX_CHALLENGES: LinuxChallenge[] = [
  // ── BEGINNER ────────────────────────────────────────────────────────────────
  {
    id: "beg-inspect-hidden",
    title: "Reveal Hidden Configuration Files",
    level: "beginner",
    category: "file-management",
    objective: "List all files in your home directory including hidden dotfiles with detailed permissions.",
    briefing:
      "Hidden configuration files in Linux start with a dot (like .bashrc and .ssh). Standard 'ls' hides them. Inspect /home/monix using long + all flags.",
    hints: [
      "Use -a to show hidden dotfiles and -l for long permission format.",
      "Combine both flags into 'ls -la' (or 'ls -al').",
    ],
    suggestedCommand: "ls -la",
    verify: (raw, res) => {
      const lower = raw.trim().toLowerCase();
      if (res.exitCode === 0 && /^ls\b/.test(lower) && (lower.includes("-la") || lower.includes("-al") || (lower.includes("-l") && lower.includes("-a")))) {
        return { passed: true, feedback: "Great! You revealed hidden files (.bashrc, .ssh) alongside their full Unix permissions." };
      }
      if (/^ls\b/.test(lower)) {
        return { passed: false, feedback: "Almost there! Make sure to include both -l (long format) and -a (all/hidden files)." };
      }
      return { passed: false, feedback: "Try running 'ls -la' to display hidden dotfiles and permissions." };
    },
  },
  {
    id: "beg-workspace-mkdir",
    title: "Scaffold a Nested Project Tree",
    level: "beginner",
    category: "directories",
    objective: "Create the nested directory path 'Projects/audit/logs' inside /home/monix in a single command.",
    briefing:
      "When parent folders don't exist yet, plain 'mkdir' fails. Use the parent-creation flag to build the entire path at once.",
    hints: [
      "Pass the -p flag to mkdir so missing parent directories are created automatically.",
      "Run: mkdir -p Projects/audit/logs",
    ],
    suggestedCommand: "mkdir -p Projects/audit/logs",
    verify: (_raw, res, _prev, next) => {
      const node = getNodeAt(next.fs, "/home/monix/Projects/audit/logs");
      if (res.exitCode === 0 && node && node.type === "dir") {
        return { passed: true, feedback: "Directory '/home/monix/Projects/audit/logs' created cleanly with mkdir -p!" };
      }
      return { passed: false, feedback: "Directory '/home/monix/Projects/audit/logs' does not exist yet. Try 'mkdir -p Projects/audit/logs'." };
    },
  },
  {
    id: "beg-tail-authlog",
    title: "Inspect Recent Authentication Events",
    level: "beginner",
    category: "file-management",
    objective: "Read only the last 3 lines of /var/log/auth.log.",
    briefing:
      "When investigating suspicious login activity, reading a huge log from the top wastes time. Print just the newest 3 lines of /var/log/auth.log.",
    hints: [
      "Use 'tail' with the -n flag to limit line count.",
      "Run: tail -n 3 /var/log/auth.log",
    ],
    suggestedCommand: "tail -n 3 /var/log/auth.log",
    verify: (raw, res) => {
      const norm = raw.trim();
      if (res.exitCode === 0 && /^tail\b/.test(norm) && norm.includes("/var/log/auth.log") && (norm.includes("-n 3") || norm.includes("-3"))) {
        return { passed: true, feedback: "Spot on! You inspected the 3 most recent authentication log lines." };
      }
      if (/^tail\b/.test(norm)) {
        return { passed: false, feedback: "Specify both '-n 3' and '/var/log/auth.log' to view the last 3 lines." };
      }
      return { passed: false, feedback: "Use 'tail -n 3 /var/log/auth.log' to inspect the newest entries." };
    },
  },
  {
    id: "beg-copy-backup",
    title: "Create a Safe Config Backup",
    level: "beginner",
    category: "file-management",
    objective: "Copy 'config.env' to 'config.env.bak' in /home/monix before editing.",
    briefing:
      "Production engineers always back up configuration files before making edits. Duplicate config.env as config.env.bak.",
    hints: [
      "Use the 'cp' command: cp <source> <destination>.",
      "Run: cp config.env config.env.bak",
    ],
    suggestedCommand: "cp config.env config.env.bak",
    verify: (_raw, res, _prev, next) => {
      const bak = getNodeAt(next.fs, "/home/monix/config.env.bak");
      const orig = getNodeAt(next.fs, "/home/monix/config.env");
      if (res.exitCode === 0 && bak && orig && bak.type === "file") {
        return { passed: true, feedback: "Backup 'config.env.bak' created while keeping original 'config.env' intact." };
      }
      return { passed: false, feedback: "Make sure 'config.env.bak' exists in /home/monix (hint: cp config.env config.env.bak)." };
    },
  },
  {
    id: "beg-disk-health",
    title: "Audit Mounted Filesystem Space",
    level: "beginner",
    category: "system-admin",
    objective: "Display mounted disk usage in human-readable units (GB/MB).",
    briefing:
      "A service alert says disk space may be filling up. Check available space across all mounted filesystems using human-readable units.",
    hints: [
      "Use 'df' (disk free) with the -h (human-readable) flag.",
      "Run: df -h",
    ],
    suggestedCommand: "df -h",
    verify: (raw, res) => {
      if (res.exitCode === 0 && /^df\b/.test(raw.trim()) && raw.includes("-h")) {
        return { passed: true, feedback: "Filesystem capacity verified! '/' is at 30% and '/var/log' is at 36%." };
      }
      return { passed: false, feedback: "Run 'df -h' to inspect disk usage in human-readable GB/MB format." };
    },
  },
  {
    id: "beg-ping-check",
    title: "Verify Network Reachability",
    level: "beginner",
    category: "networking",
    objective: "Send exactly 3 ICMP echo packets to 8.8.8.8.",
    briefing:
      "Unlike Windows, Linux 'ping' runs indefinitely until Ctrl+C unless you pass a count flag. Limit the ping to 3 packets.",
    hints: [
      "Use the -c flag with ping to set the packet count.",
      "Run: ping -c 3 8.8.8.8",
    ],
    suggestedCommand: "ping -c 3 8.8.8.8",
    verify: (raw, res) => {
      const norm = raw.trim();
      if (res.exitCode === 0 && /^ping\b/.test(norm) && norm.includes("-c 3") && norm.includes("8.8.8.8")) {
        return { passed: true, feedback: "Connectivity confirmed with 3 ICMP packets and 0% packet loss." };
      }
      return { passed: false, feedback: "Include '-c 3' and target '8.8.8.8' (e.g., ping -c 3 8.8.8.8)." };
    },
  },

  // ── INTERMEDIATE ────────────────────────────────────────────────────────────
  {
    id: "int-grep-failed",
    title: "Hunt Failed SSH Logins",
    level: "intermediate",
    category: "file-management",
    objective: "Search /var/log/auth.log for all lines containing 'failed' (case-insensitive).",
    briefing:
      "Security logs record 'Failed password' when attackers brute-force SSH. Filter /var/log/auth.log case-insensitively so you catch any casing.",
    hints: [
      "Use 'grep -i' for case-insensitive pattern matching.",
      "Run: grep -i failed /var/log/auth.log",
    ],
    suggestedCommand: "grep -i failed /var/log/auth.log",
    verify: (raw, res) => {
      const norm = raw.trim().toLowerCase();
      const usedGrep = norm.includes("grep") && norm.includes("-i") && norm.includes("failed") && norm.includes("/var/log/auth.log");
      if (res.exitCode === 0 && usedGrep) {
        return { passed: true, feedback: "Found 3 failed login attempts from 203.0.113.55 and 198.51.100.24!" };
      }
      return { passed: false, feedback: "Use 'grep -i failed /var/log/auth.log' (or pipe cat into grep -i failed)." };
    },
  },
  {
    id: "int-find-configs",
    title: "Locate All .conf Files Under /etc",
    level: "intermediate",
    category: "directories",
    objective: "Recursively find every file ending in '.conf' inside /etc.",
    briefing:
      "You need to audit service configurations on a host you just logged into. Use 'find' to locate all .conf files under /etc.",
    hints: [
      "Use 'find /etc -name' followed by a quoted wildcard pattern.",
      "Run: find /etc -name '*.conf'",
    ],
    suggestedCommand: "find /etc -name '*.conf'",
    verify: (raw, res) => {
      const norm = raw.trim();
      if (res.exitCode === 0 && /^find\s+\/etc\b/.test(norm) && norm.includes("-name") && norm.includes("*.conf")) {
        return { passed: true, feedback: "Discovered /etc/nginx/nginx.conf via recursive search!" };
      }
      return { passed: false, feedback: "Run: find /etc -name '*.conf'" };
    },
  },
  {
    id: "int-chmod-script",
    title: "Make Deployment Script Executable",
    level: "intermediate",
    category: "permissions",
    objective: "Grant execute permission on 'scripts/deploy.sh' so it can be run directly.",
    briefing:
      "A teammate committed scripts/deploy.sh with permissions -rw-r--r-- (644). Add execute permissions using chmod.",
    hints: [
      "Use 'chmod +x' or 'chmod 755' on scripts/deploy.sh.",
      "Run: chmod +x scripts/deploy.sh",
    ],
    suggestedCommand: "chmod +x scripts/deploy.sh",
    setupState: (state) => {
      const next = cloneState(state);
      const node = getNodeAt(next.fs, "/home/monix/scripts/deploy.sh");
      if (node) node.permissions = "-rw-r--r--";
      return next;
    },
    verify: (_raw, res, _prev, next) => {
      const node = getNodeAt(next.fs, "/home/monix/scripts/deploy.sh");
      if (res.exitCode === 0 && node && node.permissions.includes("x")) {
        return { passed: true, feedback: `deploy.sh is now executable (${node.permissions})!` };
      }
      return { passed: false, feedback: "scripts/deploy.sh still lacks execute ('x') permission. Try 'chmod +x scripts/deploy.sh'." };
    },
  },
  {
    id: "int-chmod-sshkey",
    title: "Lock Down Exposed SSH Private Key",
    level: "intermediate",
    category: "permissions",
    objective: "Set permissions on '~/.ssh/id_ed25519' to 600 (-rw-------).",
    briefing:
      "OpenSSH refuses to use a private key if group or others can read it! Someone accidentally set ~/.ssh/id_ed25519 to 644. Lock it down to 600.",
    hints: [
      "Use octal mode 600 with chmod so only the owner can read and write.",
      "Run: chmod 600 ~/.ssh/id_ed25519",
    ],
    suggestedCommand: "chmod 600 ~/.ssh/id_ed25519",
    setupState: (state) => {
      const next = cloneState(state);
      const node = getNodeAt(next.fs, "/home/monix/.ssh/id_ed25519");
      if (node) node.permissions = "-rw-r--r--";
      return next;
    },
    verify: (_raw, res, _prev, next) => {
      const node = getNodeAt(next.fs, "/home/monix/.ssh/id_ed25519");
      if (res.exitCode === 0 && node && node.permissions === "-rw-------") {
        return { passed: true, feedback: "Private key secured with -rw------- (0600). OpenSSH will now accept it!" };
      }
      return { passed: false, feedback: "Permissions on ~/.ssh/id_ed25519 must be exactly -rw------- (chmod 600 ~/.ssh/id_ed25519)." };
    },
  },
  {
    id: "int-kill-runaway",
    title: "Terminate Runaway Python Process",
    level: "intermediate",
    category: "processes",
    objective: "Find and terminate the runaway process consuming ~88% CPU.",
    briefing:
      "A background script (/tmp/runaway_worker.py) is pegging CPU. Inspect running processes with 'ps aux' or 'top', then terminate its PID.",
    hints: [
      "Run 'ps aux' first to spot the PID of /tmp/runaway_worker.py (PID 1420).",
      "Send a termination signal with 'kill 1420' or 'pkill runaway'.",
    ],
    suggestedCommand: "kill 1420",
    setupState: (state) => {
      const next = cloneState(state);
      if (!next.processes.some((p) => p.pid === 1420)) {
        next.processes.push({
          pid: 1420,
          user: "monix",
          cpu: 88.4,
          mem: 12.6,
          stat: "R",
          time: "4:19",
          command: "python3 /tmp/runaway_worker.py",
        });
      }
      return next;
    },
    verify: (_raw, res, _prev, next) => {
      const stillAlive = next.processes.some((p) => p.pid === 1420);
      if (res.exitCode === 0 && !stillAlive) {
        return { passed: true, feedback: "Runaway process (PID 1420) terminated. CPU load normalized!" };
      }
      return { passed: false, feedback: "PID 1420 (/tmp/runaway_worker.py) is still running. Use 'ps aux' then 'kill 1420'." };
    },
  },
  {
    id: "int-ss-ports",
    title: "Audit Listening TCP/UDP Ports",
    level: "intermediate",
    category: "networking",
    objective: "List all listening TCP and UDP sockets with numeric ports and owning process names.",
    briefing:
      "Before configuring a firewall, identify every service actively listening on network ports using socket statistics.",
    hints: [
      "Combine ss flags: -t (TCP), -u (UDP), -l (listening), -n (numeric), -p (process).",
      "Run: ss -tulnp",
    ],
    suggestedCommand: "ss -tulnp",
    verify: (raw, res) => {
      const norm = raw.trim().toLowerCase();
      if (res.exitCode === 0 && /^ss\b/.test(norm) && norm.includes("t") && norm.includes("l") && norm.includes("n") && norm.includes("p")) {
        return { passed: true, feedback: "Socket audit complete: sshd (:22), nginx (:80), and postgres (127.0.0.1:5432) are listening." };
      }
      return { passed: false, feedback: "Use 'ss -tulnp' to view numeric listening sockets and owning processes." };
    },
  },
  {
    id: "int-systemctl-nginx",
    title: "Recover Downed Nginx Service",
    level: "intermediate",
    category: "system-admin",
    objective: "Start (or restart) the stopped nginx systemd service using elevated privileges.",
    briefing:
      "Nginx is currently inactive (dead). Use systemctl with sudo to bring nginx back to active (running).",
    hints: [
      "Check status with 'systemctl status nginx' first if you like.",
      "Start it using 'sudo systemctl start nginx' or 'sudo systemctl restart nginx'.",
    ],
    suggestedCommand: "sudo systemctl start nginx",
    setupState: (state) => {
      const next = cloneState(state);
      const nginx = next.services.find((s) => s.name === "nginx");
      if (nginx) {
        nginx.active = "inactive";
        nginx.sub = "dead";
      }
      return next;
    },
    verify: (_raw, res, _prev, next) => {
      const nginx = next.services.find((s) => s.name === "nginx");
      if (res.exitCode === 0 && nginx?.active === "active") {
        return { passed: true, feedback: "nginx.service is back online and active (running)!" };
      }
      return { passed: false, feedback: "nginx.service is still inactive. Run 'sudo systemctl start nginx'." };
    },
  },
  {
    id: "int-useradd-deploy",
    title: "Provision a Deploy User Account",
    level: "intermediate",
    category: "users",
    objective: "Create a new user named 'deploy' along with its home directory (/home/deploy).",
    briefing:
      "Never run CI/CD deployments as root. Create a dedicated 'deploy' user with a home directory.",
    hints: [
      "Remember to use sudo and the -m flag so /home/deploy is created.",
      "Run: sudo useradd -m deploy",
    ],
    suggestedCommand: "sudo useradd -m deploy",
    verify: (_raw, res, _prev, next) => {
      const hasUser = next.users.some((u) => u.username === "deploy");
      const hasHome = getNodeAt(next.fs, "/home/deploy")?.type === "dir";
      if (res.exitCode === 0 && hasUser && hasHome) {
        return { passed: true, feedback: "User 'deploy' and /home/deploy provisioned cleanly!" };
      }
      if (hasUser && !hasHome) {
        return { passed: false, feedback: "User exists, but forgot '-m' to create /home/deploy!" };
      }
      return { passed: false, feedback: "Run 'sudo useradd -m deploy' to create the user with a home folder." };
    },
  },
  {
    id: "int-tar-archive",
    title: "Bundle Scripts into Compressed Tarball",
    level: "intermediate",
    category: "file-management",
    objective: "Compress the 'scripts' directory into 'scripts_backup.tar.gz'.",
    briefing:
      "Package the scripts/ folder into a gzipped tar archive named scripts_backup.tar.gz in /home/monix.",
    hints: [
      "Use tar flags -c (create), -z (gzip), -v (verbose), -f (file).",
      "Run: tar -czvf scripts_backup.tar.gz scripts",
    ],
    suggestedCommand: "tar -czvf scripts_backup.tar.gz scripts",
    verify: (_raw, res, _prev, next) => {
      const arc = getNodeAt(next.fs, resolvePath(next.cwd, "scripts_backup.tar.gz"));
      if (res.exitCode === 0 && arc && (arc.content ?? "").includes("scripts/deploy.sh")) {
        return { passed: true, feedback: "Compressed archive 'scripts_backup.tar.gz' created with all script files!" };
      }
      return { passed: false, feedback: "Create 'scripts_backup.tar.gz' from 'scripts' (e.g. tar -czvf scripts_backup.tar.gz scripts)." };
    },
  },

  // ── ADVANCED ────────────────────────────────────────────────────────────────
  {
    id: "adv-awk-ips",
    title: "Extract Client IPs with AWK",
    level: "advanced",
    category: "file-management",
    objective: "Use awk to extract column 1 (the IP address) from 'logs/access.log'.",
    briefing:
      "When triaging traffic spikes or suspicious requests, awk extracts structured fields from access logs instantaneously.",
    hints: [
      "In logs/access.log, the IP address is the first whitespace-separated column ($1).",
      "Run: awk '{print $1}' logs/access.log",
    ],
    suggestedCommand: "awk '{print $1}' logs/access.log",
    verify: (raw, res) => {
      const norm = raw.trim();
      const ok =
        res.exitCode === 0 &&
        /\bawk\b/.test(norm) &&
        norm.includes("$1") &&
        norm.includes("access.log") &&
        res.output.some((l) => l.text.includes("192.168.1.42"));
      if (ok) {
        return { passed: true, feedback: "Extracted client IP addresses cleanly from logs/access.log using awk!" };
      }
      return { passed: false, feedback: "Use awk '{print $1}' logs/access.log to extract column 1." };
    },
  },
  {
    id: "adv-sed-patch",
    title: "Patch Debug Mode In-Place with SED",
    level: "advanced",
    category: "file-management",
    objective: "Use 'sed -i' to change 'DEBUG=true' to 'DEBUG=false' inside 'config.env'.",
    briefing:
      "Before promoting config.env to production, automate disabling DEBUG mode directly in place using sed.",
    hints: [
      "Use -i for in-place file modification and s/old/new/ substitution syntax.",
      "Run: sed -i 's/DEBUG=true/DEBUG=false/' config.env",
    ],
    suggestedCommand: "sed -i 's/DEBUG=true/DEBUG=false/' config.env",
    setupState: (state) => {
      const next = cloneState(state);
      const cfg = getNodeAt(next.fs, "/home/monix/config.env");
      if (cfg) {
        cfg.content = "APP_ENV=staging\nPORT=8080\nDEBUG=true\nAPI_URL=http://localhost:8080\n";
      }
      return next;
    },
    verify: (_raw, res, _prev, next) => {
      const cfg = getNodeAt(next.fs, "/home/monix/config.env");
      if (res.exitCode === 0 && cfg?.content?.includes("DEBUG=false") && !cfg.content.includes("DEBUG=true")) {
        return { passed: true, feedback: "config.env patched in place: DEBUG=false!" };
      }
      return { passed: false, feedback: "config.env still has DEBUG=true. Use: sed -i 's/DEBUG=true/DEBUG=false/' config.env" };
    },
  },
  {
    id: "adv-ufw-harden",
    title: "Harden Host Firewall Safely",
    level: "advanced",
    category: "security",
    objective: "Allow SSH port 22/tcp AND enable the UFW firewall.",
    briefing:
      "Enabling a firewall without allowing SSH first can lock you out of remote servers. Add an allow rule for 22/tcp and enable ufw (two commands).",
    hints: [
      "First run: sudo ufw allow 22/tcp",
      "Then activate the firewall: sudo ufw enable",
    ],
    suggestedCommand: "sudo ufw allow 22/tcp",
    setupState: (state) => {
      const next = cloneState(state);
      next.firewallEnabled = false;
      next.firewallRules = [];
      return next;
    },
    verify: (_raw, res, _prev, next) => {
      const hasSsh = next.firewallRules.some((r) => r.action === "ALLOW" && r.port.startsWith("22"));
      if (res.exitCode === 0 && next.firewallEnabled && hasSsh) {
        return { passed: true, feedback: "Host firewall is active with SSH (22/tcp) safely permitted!" };
      }
      if (hasSsh && !next.firewallEnabled) {
        return { passed: false, feedback: "SSH rule added! Now enable the firewall with 'sudo ufw enable'." };
      }
      if (next.firewallEnabled && !hasSsh) {
        return { passed: false, feedback: "Firewall is enabled, but SSH 22/tcp is not allowed yet! Run 'sudo ufw allow 22/tcp'." };
      }
      return { passed: false, feedback: "Run 'sudo ufw allow 22/tcp' and then 'sudo ufw enable'." };
    },
  },
  {
    id: "adv-journalctl-errors",
    title: "Filter Systemd Journal Errors",
    level: "advanced",
    category: "system-admin",
    objective: "Query journalctl for error-priority messages (-p err).",
    briefing:
      "During an outage, filtering out informational noise lets you spot failing services and firewall blocks immediately.",
    hints: [
      "Pass '-p err' to journalctl to filter by error priority.",
      "Run: journalctl -p err",
    ],
    suggestedCommand: "journalctl -p err",
    verify: (raw, res) => {
      const norm = raw.trim().toLowerCase();
      if (res.exitCode === 0 && norm.startsWith("journalctl") && norm.includes("-p") && norm.includes("err")) {
        return { passed: true, feedback: "Isolated nginx upstream timeout and UFW block error events!" };
      }
      return { passed: false, feedback: "Run 'journalctl -p err' to display only error-priority journal logs." };
    },
  },
  {
    id: "adv-chown-transfer",
    title: "Transfer Recursive Ownership",
    level: "advanced",
    category: "permissions",
    objective: "Recursively change ownership of 'scripts' to 'www-data:www-data' using sudo.",
    briefing:
      "Web servers run under dedicated unprivileged users like www-data. Transfer recursive ownership of scripts/ to www-data:www-data.",
    hints: [
      "Use -R for recursive ownership updates and sudo for root privilege.",
      "Run: sudo chown -R www-data:www-data scripts",
    ],
    suggestedCommand: "sudo chown -R www-data:www-data scripts",
    verify: (_raw, res, _prev, next) => {
      const dir = getNodeAt(next.fs, "/home/monix/scripts");
      const child = getNodeAt(next.fs, "/home/monix/scripts/deploy.sh");
      if (
        res.exitCode === 0 &&
        dir?.owner === "www-data" &&
        dir?.group === "www-data" &&
        child?.owner === "www-data"
      ) {
        return { passed: true, feedback: "Ownership of scripts/ and all nested files updated to www-data:www-data!" };
      }
      return { passed: false, feedback: "Ensure recursive ownership (-R) is set to www-data:www-data on scripts." };
    },
  },
  {
    id: "adv-apt-install",
    title: "Install JSON Processor via APT",
    level: "advanced",
    category: "package-management",
    objective: "Install the 'jq' package using sudo apt install.",
    briefing:
      "You need 'jq' to parse JSON API responses in automation scripts. Install it via the Debian/Kali package manager.",
    hints: [
      "Package installation requires elevated privileges via sudo.",
      "Run: sudo apt install jq",
    ],
    suggestedCommand: "sudo apt install jq",
    setupState: (state) => {
      const next = cloneState(state);
      const jq = next.packages.find((p) => p.name === "jq");
      if (jq) jq.installed = false;
      return next;
    },
    verify: (_raw, res, _prev, next) => {
      const jq = next.packages.find((p) => p.name === "jq");
      if (res.exitCode === 0 && jq?.installed) {
        return { passed: true, feedback: "Package 'jq' installed cleanly via APT!" };
      }
      return { passed: false, feedback: "Run 'sudo apt install jq' to install jq." };
    },
  },
];
