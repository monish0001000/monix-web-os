export type SkillLevel = "beginner" | "intermediate" | "advanced";

export type CommandCategory =
  | "file-management"
  | "directories"
  | "permissions"
  | "processes"
  | "networking"
  | "system-admin"
  | "package-management"
  | "users"
  | "security";

export interface CommandFlag {
  flag: string;
  description: string;
  example?: string;
}

export interface CommandExample {
  command: string;
  description: string;
  outputPreview?: string;
}

export interface LinuxCommandDoc {
  name: string;
  title: string;
  level: SkillLevel;
  category: CommandCategory;
  summary: string;
  explanation: string;
  syntax: string;
  flags: CommandFlag[];
  useCases: string[];
  examples: CommandExample[];
  safetyNote?: string;
  relatedCommands?: string[];
}

export interface SandboxFileNode {
  type: "file" | "dir" | "symlink";
  name: string;
  permissions: string;
  owner: string;
  group: string;
  size: number;
  modified: string;
  content?: string;
  target?: string;
  children?: Record<string, SandboxFileNode>;
}

export interface SandboxProcess {
  pid: number;
  user: string;
  cpu: number;
  mem: number;
  stat: string;
  time: string;
  command: string;
}

export interface SandboxService {
  name: string;
  active: "active" | "inactive" | "failed";
  sub: "running" | "dead" | "failed";
  enabled: boolean;
  description: string;
}

export interface SandboxUser {
  username: string;
  uid: number;
  gid: number;
  groups: string[];
  home: string;
  shell: string;
  locked?: boolean;
}

export interface SandboxPackage {
  name: string;
  version: string;
  installed: boolean;
  manager: "apt" | "pacman";
  description: string;
}

export interface FirewallRule {
  id: number;
  action: "ALLOW" | "DENY";
  port: string;
  proto: string;
  from: string;
  direction: "IN" | "OUT";
}

export interface SandboxState {
  cwd: string;
  user: string;
  isRoot: boolean;
  umask: string;
  env: Record<string, string>;
  fs: SandboxFileNode;
  processes: SandboxProcess[];
  services: SandboxService[];
  users: SandboxUser[];
  packages: SandboxPackage[];
  firewallEnabled: boolean;
  firewallRules: FirewallRule[];
  commandLog: string[];
}

export type OutputTone = "normal" | "cyan" | "green" | "yellow" | "red" | "dim";

export interface OutputLine {
  text: string;
  tone?: OutputTone;
}

export interface CommandExecResult {
  output: OutputLine[];
  exitCode: number;
  clear?: boolean;
  nextState: SandboxState;
}

export interface ChallengeVerification {
  passed: boolean;
  feedback: string;
}

export interface LinuxChallenge {
  id: string;
  title: string;
  level: SkillLevel;
  category: CommandCategory;
  objective: string;
  briefing: string;
  hints: string[];
  suggestedCommand: string;
  setupState?: (state: SandboxState) => SandboxState;
  verify: (
    rawInput: string,
    result: CommandExecResult,
    prevState: SandboxState,
    nextState: SandboxState
  ) => ChallengeVerification;
}

export interface LabProgress {
  completedChallengeIds: string[];
  triedCommands: string[];
  totalExecutions: number;
  lastUpdated: number;
}

export const CATEGORY_LABELS: Record<CommandCategory, string> = {
  "file-management": "File Management",
  directories: "Directories & Navigation",
  permissions: "Permissions & Ownership",
  processes: "Processes & Jobs",
  networking: "Networking",
  "system-admin": "System Administration",
  "package-management": "Package Management",
  users: "Users & Identity",
  security: "Security & Firewalls",
};

export const LEVEL_LABELS: Record<SkillLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};
