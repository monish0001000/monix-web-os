import { LinuxCommandDoc, CommandCategory, SkillLevel } from "./types";

export const LINUX_COMMANDS: LinuxCommandDoc[] = [
  // ── FILE MANAGEMENT ─────────────────────────────────────────────────────────
  {
    name: "ls",
    title: "List Directory Contents",
    level: "beginner",
    category: "file-management",
    summary: "Lists files and subdirectories inside the current or specified directory.",
    explanation:
      "ls is the primary command for inspecting filesystem contents. With flags, it reveals hidden dotfiles, Unix permission strings, ownership, human-readable sizes, and modification timestamps.",
    syntax: "ls [OPTIONS] [PATH]",
    flags: [
      { flag: "-l", description: "Long listing format showing permissions, owner, size, and date", example: "ls -l /var/log" },
      { flag: "-a", description: "Include hidden files starting with '.' (such as .bashrc)", example: "ls -a ~" },
      { flag: "-h", description: "Human-readable sizes (K, M, G) when combined with -l", example: "ls -lh" },
      { flag: "-R", description: "Recursively list subdirectories", example: "ls -R projects" },
    ],
    useCases: [
      "Audit permissions and ownership before executing or editing scripts",
      "Discover hidden configuration files like .env, .bashrc, or .ssh keys",
      "Check file sizes in log or artifact directories",
    ],
    examples: [
      { command: "ls -la", description: "Show all files including hidden dotfiles in detailed view" },
      { command: "ls -lh /var/log", description: "List system logs with human-readable file sizes" },
      { command: "ls -la ~/.ssh", description: "Verify SSH key permissions in ~/.ssh" },
    ],
    relatedCommands: ["cd", "pwd", "tree", "find"],
  },
  {
    name: "cat",
    title: "Concatenate and Print Files",
    level: "beginner",
    category: "file-management",
    summary: "Reads file contents and prints them sequentially to standard output.",
    explanation:
      "cat outputs the full content of one or more files directly to the terminal. It is ideal for small config files, scripts, and logs, or for piping text into filters like grep and awk.",
    syntax: "cat [OPTIONS] [FILE...]",
    flags: [
      { flag: "-n", description: "Number all output lines starting from 1", example: "cat -n /etc/hosts" },
      { flag: "-b", description: "Number only non-blank lines", example: "cat -b notes.txt" },
    ],
    useCases: [
      "Quickly inspect configuration files such as /etc/hosts or /etc/passwd",
      "Combine multiple text fragments into one output stream",
      "Pipe file contents to grep, sort, wc, or awk",
    ],
    examples: [
      { command: "cat /etc/hosts", description: "View local DNS host mappings" },
      { command: "cat -n scripts/deploy.sh", description: "Display a deployment script with line numbers" },
      { command: "cat /var/log/auth.log | grep Failed", description: "Stream auth log into grep to find failures" },
    ],
    relatedCommands: ["less", "head", "tail", "grep"],
  },
  {
    name: "less",
    title: "Paginated File Viewer",
    level: "beginner",
    category: "file-management",
    summary: "Views large files one screen at a time without loading the entire file into memory.",
    explanation:
      "Unlike cat, less lets you scroll forward and backward through huge log files, search with /pattern, and jump to the start (g) or end (G) without cluttering your terminal scrollback.",
    syntax: "less [OPTIONS] FILE",
    flags: [
      { flag: "-N", description: "Display line numbers on the left margin", example: "less -N /var/log/syslog" },
      { flag: "-S", description: "Chop long lines instead of wrapping them", example: "less -S logs/access.log" },
    ],
    useCases: [
      "Safely browse multi-megabyte log files on production servers",
      "Search interactively through configuration files",
    ],
    examples: [
      { command: "less /var/log/syslog", description: "Open syslog in paginated preview" },
      { command: "less -N /etc/nginx/nginx.conf", description: "Inspect Nginx config with line numbers" },
    ],
    relatedCommands: ["cat", "head", "tail"],
  },
  {
    name: "head",
    title: "Output First Lines of Files",
    level: "beginner",
    category: "file-management",
    summary: "Displays the first 10 lines (or specified count) of a file or piped stream.",
    explanation:
      "head is useful for previewing CSV headers, verifying the top of a log file, or limiting output from another command in a pipeline.",
    syntax: "head [-n LINES] [FILE...]",
    flags: [
      { flag: "-n NUM", description: "Print the first NUM lines instead of the default 10", example: "head -n 5 /etc/passwd" },
      { flag: "-c NUM", description: "Print the first NUM bytes of each file", example: "head -c 64 notes.txt" },
    ],
    useCases: [
      "Inspect file headers or shebang lines without printing huge files",
      "Take the top N lines from sorted command output",
    ],
    examples: [
      { command: "head -n 5 /etc/passwd", description: "Inspect the first 5 user records" },
      { command: "ps aux | head -n 6", description: "Show header and top 5 processes" },
    ],
    relatedCommands: ["tail", "cat", "less"],
  },
  {
    name: "tail",
    title: "Output Last Lines of Files",
    level: "beginner",
    category: "file-management",
    summary: "Displays the last lines of a file; supports real-time log following.",
    explanation:
      "tail shows the most recent entries appended to log files. On live Linux systems, -f keeps the terminal attached to watch events arrive in real time.",
    syntax: "tail [-n LINES] [-f] [FILE...]",
    flags: [
      { flag: "-n NUM", description: "Output the last NUM lines instead of 10", example: "tail -n 5 /var/log/auth.log" },
      { flag: "-f", description: "Follow appended data as the file grows (live log monitoring)", example: "tail -f /var/log/syslog" },
    ],
    useCases: [
      "Check the most recent authentication or web server errors",
      "Monitor deployments or service startups in real time",
    ],
    examples: [
      { command: "tail -n 5 /var/log/auth.log", description: "Read the last 5 authentication events" },
      { command: "tail -n 3 logs/access.log", description: "Inspect the latest 3 HTTP requests" },
    ],
    relatedCommands: ["head", "journalctl", "grep"],
  },
  {
    name: "touch",
    title: "Create Empty Files or Update Timestamps",
    level: "beginner",
    category: "file-management",
    summary: "Creates a zero-byte file if missing, or updates the access/modification timestamp.",
    explanation:
      "touch is the quickest way to create placeholder files, lock files, or test files before editing them or verifying permissions.",
    syntax: "touch FILE...",
    flags: [
      { flag: "-c", description: "Do not create any files if they do not exist", example: "touch -c existing.txt" },
    ],
    useCases: [
      "Create empty config, script, or .gitkeep files quickly",
      "Update file modification timestamps for build tools",
    ],
    examples: [
      { command: "touch notes_backup.txt", description: "Create a new empty file" },
      { command: "touch app.log error.log", description: "Create multiple files in one command" },
    ],
    relatedCommands: ["mkdir", "cp", "rm"],
  },
  {
    name: "cp",
    title: "Copy Files and Directories",
    level: "beginner",
    category: "file-management",
    summary: "Duplicates files or directory trees to a new destination.",
    explanation:
      "cp copies data from source to destination. Copying directories requires the recursive -r flag, and backups often use -a (archive) to preserve permissions and timestamps.",
    syntax: "cp [OPTIONS] SOURCE DEST",
    flags: [
      { flag: "-r", description: "Copy directories recursively", example: "cp -r scripts scripts_bak" },
      { flag: "-i", description: "Prompt before overwriting an existing file", example: "cp -i a.txt b.txt" },
      { flag: "-v", description: "Verbose mode showing copied file paths", example: "cp -v notes.txt notes.bak" },
    ],
    useCases: [
      "Back up critical config files before modifying them",
      "Duplicate project templates or scripts",
    ],
    examples: [
      { command: "cp notes.txt notes.bak", description: "Create a backup copy of notes.txt" },
      { command: "cp -r scripts scripts_backup", description: "Recursively duplicate a directory" },
    ],
    relatedCommands: ["mv", "rm", "scp", "tar"],
  },
  {
    name: "mv",
    title: "Move or Rename Files and Directories",
    level: "beginner",
    category: "file-management",
    summary: "Moves files/directories to another location or renames them in place.",
    explanation:
      "In Linux, renaming a file and moving it into another directory are the exact same operation performed by mv.",
    syntax: "mv [OPTIONS] SOURCE DEST",
    flags: [
      { flag: "-i", description: "Prompt before overwriting destination", example: "mv -i draft.txt final.txt" },
      { flag: "-f", description: "Force overwrite without prompting", example: "mv -f tmp.log app.log" },
      { flag: "-v", description: "Explain what is being moved", example: "mv -v file.txt Documents/" },
    ],
    useCases: [
      "Rename files or folders cleanly",
      "Relocate downloaded artifacts into project directories",
    ],
    examples: [
      { command: "mv notes.txt Documents/notes.txt", description: "Move notes.txt into Documents" },
      { command: "mv old_name.txt new_name.txt", description: "Rename a file in the current directory" },
    ],
    relatedCommands: ["cp", "rm", "ln"],
  },
  {
    name: "rm",
    title: "Remove Files and Directories",
    level: "beginner",
    category: "file-management",
    summary: "Permanently deletes files or recursively deletes directory trees.",
    explanation:
      "rm unlinks files directly from the filesystem without sending them to a Trash bin. Always double-check paths before combining -r and -f.",
    syntax: "rm [OPTIONS] TARGET...",
    flags: [
      { flag: "-r", description: "Recursively delete directories and their contents", example: "rm -r old_dir" },
      { flag: "-f", description: "Force deletion without prompts or errors for missing files", example: "rm -f stale.lock" },
      { flag: "-i", description: "Interactive prompt before each removal", example: "rm -i *.tmp" },
    ],
    useCases: [
      "Remove obsolete temporary files or build folders",
      "Clean up stale PID or lock files",
    ],
    examples: [
      { command: "rm temp.txt", description: "Delete a single file" },
      { command: "rm -rf build_cache", description: "Recursively force-remove a directory" },
    ],
    safetyNote: "Never run 'rm -rf /' or 'rm -rf *' carelessly — deletions bypass trash and cannot be undone.",
    relatedCommands: ["rmdir", "mv", "touch"],
  },
  {
    name: "wc",
    title: "Word, Line, and Byte Count",
    level: "intermediate",
    category: "file-management",
    summary: "Counts lines, words, and bytes in files or piped streams.",
    explanation:
      "wc is indispensable in pipelines for counting log matches, active processes, or lines of code.",
    syntax: "wc [OPTIONS] [FILE...]",
    flags: [
      { flag: "-l", description: "Count newline characters (line count)", example: "wc -l /var/log/auth.log" },
      { flag: "-w", description: "Count whitespace-delimited words", example: "wc -w notes.txt" },
      { flag: "-c", description: "Count bytes", example: "wc -c notes.txt" },
    ],
    useCases: [
      "Count how many failed login lines match a grep query",
      "Measure total records in a CSV or passwd file",
    ],
    examples: [
      { command: "wc -l /var/log/auth.log", description: "Count lines in auth.log" },
      { command: "cat /etc/passwd | wc -l", description: "Count total local user entries" },
    ],
    relatedCommands: ["grep", "cat", "awk"],
  },
  {
    name: "tar",
    title: "Tape Archive Compression & Extraction",
    level: "intermediate",
    category: "file-management",
    summary: "Bundles directories and files into .tar or compressed .tar.gz archives.",
    explanation:
      "tar preserves directory structure and Unix file permissions when packaging backups, releases, or log bundles.",
    syntax: "tar [OPTIONS] ARCHIVE [FILES...]",
    flags: [
      { flag: "-c", description: "Create a new archive", example: "tar -czvf backup.tar.gz scripts" },
      { flag: "-x", description: "Extract files from an archive", example: "tar -xzvf backup.tar.gz" },
      { flag: "-z", description: "Compress or decompress with gzip (.tar.gz)", example: "tar -czvf logs.tar.gz logs" },
      { flag: "-v", description: "Verbose output listing processed files", example: "tar -tvf backup.tar.gz" },
      { flag: "-f", description: "Specify archive filename (must precede filename)", example: "tar -cf out.tar notes.txt" },
      { flag: "-t", description: "List contents of an archive without extracting", example: "tar -tvf backup.tar.gz" },
    ],
    useCases: [
      "Package project directories for deployment or backup",
      "Inspect and extract downloaded source tarballs",
    ],
    examples: [
      { command: "tar -czvf backup.tar.gz scripts", description: "Compress scripts/ into backup.tar.gz" },
      { command: "tar -tvf backup.tar.gz", description: "List files inside backup.tar.gz" },
      { command: "tar -xzvf backup.tar.gz", description: "Extract a gzipped tarball" },
    ],
    relatedCommands: ["cp", "scp", "du"],
  },
  {
    name: "grep",
    title: "Global Regular Expression Print",
    level: "intermediate",
    category: "file-management",
    summary: "Searches files or piped output for lines matching a pattern.",
    explanation:
      "grep is the fastest tool in a Linux engineer's toolkit for isolating errors in logs, locating config directives, or filtering process lists.",
    syntax: "grep [OPTIONS] PATTERN [FILE...]",
    flags: [
      { flag: "-i", description: "Case-insensitive pattern matching", example: "grep -i failed /var/log/auth.log" },
      { flag: "-n", description: "Prefix each matching line with its line number", example: "grep -n server /etc/nginx/nginx.conf" },
      { flag: "-v", description: "Invert match: show lines that do NOT match", example: "grep -v '^#' /etc/hosts" },
      { flag: "-c", description: "Print only a count of matching lines", example: "grep -c Failed /var/log/auth.log" },
      { flag: "-r", description: "Recursively search directories", example: "grep -r 'PORT' /etc" },
    ],
    useCases: [
      "Hunt down failed SSH attempts in /var/log/auth.log",
      "Strip comments from configuration files using grep -v '^#'",
      "Filter running services in ps aux | grep nginx",
    ],
    examples: [
      { command: "grep -in failed /var/log/auth.log", description: "Case-insensitive search with line numbers" },
      { command: "ps aux | grep nginx", description: "Filter active processes matching nginx" },
      { command: "grep -c Accepted /var/log/auth.log", description: "Count successful logins" },
    ],
    relatedCommands: ["find", "awk", "sed", "cat"],
  },
  {
    name: "sed",
    title: "Stream Editor",
    level: "advanced",
    category: "file-management",
    summary: "Transforms, substitutes, deletes, or extracts text streams line by line.",
    explanation:
      "sed applies scripted edits to text streams or files in place (-i). It excels at automated config patching, find-and-replace across files, and extracting line ranges.",
    syntax: "sed [OPTIONS] 'SCRIPT' [FILE...]",
    flags: [
      { flag: "-i", description: "Edit files in place instead of printing to stdout", example: "sed -i 's/DEBUG=true/DEBUG=false/g' .env" },
      { flag: "-n", description: "Suppress automatic printing (often paired with 'p')", example: "sed -n '1,5p' /etc/passwd" },
      { flag: "-E", description: "Use extended regular expressions", example: "sed -E 's/[0-9]+/NUM/g' data.txt" },
    ],
    useCases: [
      "Automate configuration updates inside CI/CD or provisioning scripts",
      "Replace URLs, ports, or environment flags cleanly without opening an editor",
    ],
    examples: [
      { command: "sed 's/http:/https:/g' scripts/deploy.sh", description: "Preview replacing http: with https:" },
      { command: "sed -n '1,3p' /etc/hosts", description: "Print only lines 1 through 3" },
      { command: "sed -i 's/DEBUG=true/DEBUG=false/g' config.env", description: "Patch DEBUG flag directly inside config.env" },
    ],
    relatedCommands: ["awk", "grep", "cat"],
  },
  {
    name: "awk",
    title: "Pattern Scanning & Column Processor",
    level: "advanced",
    category: "file-management",
    summary: "Processes structured text records and extracts/computes column fields.",
    explanation:
      "awk splits every line into fields ($1, $2, ..., $NF) using whitespace or a custom delimiter (-F). It is ideal for parsing logs, /etc/passwd, ps output, and tabular metrics.",
    syntax: "awk [-F DELIM] '[PATTERN] { ACTION }' [FILE...]",
    flags: [
      { flag: "-F CHAR", description: "Set input field separator (e.g. -F: for /etc/passwd)", example: "awk -F: '{print $1, $7}' /etc/passwd" },
    ],
    useCases: [
      "Extract client IP addresses or status codes from Nginx/Apache access logs",
      "Parse usernames and login shells from /etc/passwd",
      "Summarize numeric columns or filter rows conditionally",
    ],
    examples: [
      { command: "awk '{print $1, $6, $7}' logs/access.log", description: "Extract IP, HTTP method, and path from access log" },
      { command: "awk -F: '{print $1, $7}' /etc/passwd", description: "List usernames and their login shells" },
      { command: "ps aux | awk '{print $1, $2, $11}'", description: "Show user, PID, and command name" },
    ],
    relatedCommands: ["grep", "sed", "wc"],
  },

  // ── DIRECTORIES & NAVIGATION ────────────────────────────────────────────────
  {
    name: "pwd",
    title: "Print Working Directory",
    level: "beginner",
    category: "directories",
    summary: "Displays the full absolute path of your current directory.",
    explanation:
      "Always verify your working directory with pwd before running destructive operations like rm or relative deployments.",
    syntax: "pwd",
    flags: [
      { flag: "-P", description: "Resolve symlinks to show the physical directory path", example: "pwd -P" },
    ],
    useCases: [
      "Confirm current directory before running rm, mv, or tar",
      "Capture current path inside shell scripts",
    ],
    examples: [{ command: "pwd", description: "Print absolute path of current working folder" }],
    relatedCommands: ["cd", "ls"],
  },
  {
    name: "cd",
    title: "Change Directory",
    level: "beginner",
    category: "directories",
    summary: "Navigates your shell session to another directory.",
    explanation:
      "cd moves between absolute paths (/etc/nginx), relative paths (projects/app), your home directory (~), parent directory (..), or previous directory (-).",
    syntax: "cd [DIRECTORY]",
    flags: [
      { flag: "~", description: "Shortcut for current user's home directory", example: "cd ~" },
      { flag: "..", description: "Move up one parent directory", example: "cd .." },
      { flag: "-", description: "Switch back to the previous working directory", example: "cd -" },
    ],
    useCases: [
      "Navigate into /var/log, /etc, or project folders",
      "Jump quickly back to home or previous location",
    ],
    examples: [
      { command: "cd /var/log", description: "Navigate to system log directory" },
      { command: "cd ~", description: "Return to home directory" },
      { command: "cd ..", description: "Move up one directory level" },
    ],
    relatedCommands: ["pwd", "ls", "mkdir"],
  },
  {
    name: "mkdir",
    title: "Make Directories",
    level: "beginner",
    category: "directories",
    summary: "Creates one or more new directories.",
    explanation:
      "mkdir creates folders. Passing -p creates missing parent directories automatically and avoids errors if the folder already exists.",
    syntax: "mkdir [OPTIONS] DIRECTORY...",
    flags: [
      { flag: "-p", description: "Create parent directories as needed; no error if existing", example: "mkdir -p projects/app/src" },
      { flag: "-v", description: "Print a message for each created directory", example: "mkdir -pv logs/archive" },
    ],
    useCases: [
      "Scaffold nested project or log archive trees in one command",
      "Idempotently ensure directories exist in automation scripts",
    ],
    examples: [
      { command: "mkdir workspace", description: "Create a single directory" },
      { command: "mkdir -p projects/linux-lab/scripts", description: "Create nested directories in one step" },
    ],
    relatedCommands: ["rmdir", "cd", "touch"],
  },
  {
    name: "rmdir",
    title: "Remove Empty Directories",
    level: "beginner",
    category: "directories",
    summary: "Safely deletes directories only when they are completely empty.",
    explanation:
      "Unlike rm -r, rmdir refuses to delete non-empty directories, making it a safe guard against accidental data loss.",
    syntax: "rmdir DIRECTORY...",
    flags: [
      { flag: "-p", description: "Remove directory and its empty parent ancestors", example: "rmdir -p a/b/c" },
    ],
    useCases: ["Clean up empty staging or temporary folders safely"],
    examples: [{ command: "rmdir empty_folder", description: "Delete an empty directory" }],
    relatedCommands: ["rm", "mkdir"],
  },
  {
    name: "tree",
    title: "Visualize Directory Hierarchy",
    level: "beginner",
    category: "directories",
    summary: "Prints a visual ASCII tree of directories and files.",
    explanation:
      "tree gives an immediate structural overview of projects, /etc layouts, or backup archives.",
    syntax: "tree [OPTIONS] [PATH]",
    flags: [
      { flag: "-L DEPTH", description: "Limit max display depth of the directory tree", example: "tree -L 2 /home/monix" },
      { flag: "-a", description: "Include hidden dotfiles in the tree", example: "tree -a" },
    ],
    useCases: ["Understand unfamiliar project layouts quickly"],
    examples: [
      { command: "tree -L 2", description: "Show directory tree 2 levels deep" },
      { command: "tree /etc", description: "Inspect /etc configuration layout" },
    ],
    relatedCommands: ["ls", "find"],
  },
  {
    name: "find",
    title: "Search Files in Directory Hierarchy",
    level: "intermediate",
    category: "directories",
    summary: "Recursively searches paths matching names, types, sizes, or permissions.",
    explanation:
      "find walks directory trees in real time and filters entries by filename patterns (-name), entry type (-type f or -type d), depth, or permissions.",
    syntax: "find [PATH] [EXPRESSION]",
    flags: [
      { flag: "-name PATTERN", description: "Match filename against shell wildcard pattern", example: "find /etc -name '*.conf'" },
      { flag: "-type f|d", description: "Filter regular files (f) or directories (d)", example: "find . -type f" },
      { flag: "-maxdepth N", description: "Descend at most N directory levels", example: "find / -maxdepth 2 -type d" },
    ],
    useCases: [
      "Locate all .conf or .log files anywhere under /etc or /var",
      "Audit scripts or world-writable files on a host",
    ],
    examples: [
      { command: "find /etc -name '*.conf'", description: "Find all configuration files under /etc" },
      { command: "find . -type f -name '*.sh'", description: "Locate all shell scripts in current tree" },
    ],
    relatedCommands: ["grep", "ls", "tree"],
  },
  {
    name: "du",
    title: "Estimate File & Directory Disk Usage",
    level: "intermediate",
    category: "directories",
    summary: "Reports disk space consumed by files and directories.",
    explanation:
      "When df reports a full disk, du pinpoints which specific directory or log file is consuming the storage.",
    syntax: "du [OPTIONS] [PATH]",
    flags: [
      { flag: "-s", description: "Display only a summary total for each argument", example: "du -sh /var/log" },
      { flag: "-h", description: "Human-readable units (K, M, G)", example: "du -h ." },
    ],
    useCases: ["Track down bloated log directories or large build artifacts"],
    examples: [
      { command: "du -sh /var/log", description: "Show total size of /var/log" },
      { command: "du -h .", description: "Inspect disk usage of subdirectories" },
    ],
    relatedCommands: ["df", "ls"],
  },
  {
    name: "ln",
    title: "Create Links Between Files",
    level: "advanced",
    category: "directories",
    summary: "Creates hard links or symbolic (soft) links pointing to files or directories.",
    explanation:
      "Symbolic links (ln -s) act like filesystem shortcuts used heavily for Nginx sites-enabled, shared binaries, and zero-downtime release switching.",
    syntax: "ln [-s] TARGET LINK_NAME",
    flags: [
      { flag: "-s", description: "Create a symbolic link instead of a hard link", example: "ln -s scripts/deploy.sh deploy" },
    ],
    useCases: [
      "Enable Nginx virtual hosts by symlinking sites-available to sites-enabled",
      "Point a 'current' symlink at the active release directory",
    ],
    examples: [
      { command: "ln -s /etc/nginx/nginx.conf current_nginx.conf", description: "Create a symbolic link to nginx.conf" },
    ],
    relatedCommands: ["ls", "cp", "mv"],
  },

  // ── PERMISSIONS & OWNERSHIP ─────────────────────────────────────────────────
  {
    name: "chmod",
    title: "Change File Mode Bits (Permissions)",
    level: "intermediate",
    category: "permissions",
    summary: "Modifies read (r=4), write (w=2), and execute (x=1) permissions.",
    explanation:
      "Linux controls access for User (owner), Group, and Others. Use octal modes (e.g. 755 = rwxr-xr-x, 600 = rw-------) or symbolic notation (e.g. +x, go-w).",
    syntax: "chmod [OPTIONS] MODE FILE...",
    flags: [
      { flag: "+x / u+x", description: "Add execute permission to make a script runnable", example: "chmod +x scripts/deploy.sh" },
      { flag: "755", description: "Owner rwx, group rx, others rx (standard executables)", example: "chmod 755 scripts/deploy.sh" },
      { flag: "600", description: "Owner rw only (required for SSH private keys)", example: "chmod 600 ~/.ssh/id_ed25519" },
      { flag: "644", description: "Owner rw, everyone else read-only (standard files)", example: "chmod 644 notes.txt" },
    ],
    useCases: [
      "Make newly written shell scripts executable",
      "Lock down SSH private keys to 600 so ssh accepts them",
      "Remove accidental world-write permissions on configs",
    ],
    examples: [
      { command: "chmod +x scripts/deploy.sh", description: "Grant execute permission on deploy.sh" },
      { command: "chmod 600 ~/.ssh/id_ed25519", description: "Restrict SSH private key to owner only" },
    ],
    relatedCommands: ["chown", "umask", "ls"],
  },
  {
    name: "chown",
    title: "Change File Owner and Group",
    level: "intermediate",
    category: "permissions",
    summary: "Transfers ownership of files or directories to another user and/or group.",
    explanation:
      "Service accounts like www-data or deploy often need ownership over web roots or log folders. Changing ownership generally requires sudo/root.",
    syntax: "chown [OPTIONS] OWNER[:GROUP] FILE...",
    flags: [
      { flag: "-R", description: "Recursively change ownership of directories and contents", example: "sudo chown -R www-data:www-data /var/www" },
    ],
    useCases: [
      "Assign application directories to a dedicated service account",
      "Fix root-owned files inside a user's home directory",
    ],
    examples: [
      { command: "sudo chown monix:monix notes.txt", description: "Set user and group owner to monix" },
      { command: "sudo chown -R deploy:deploy scripts", description: "Recursively assign scripts/ to deploy" },
    ],
    relatedCommands: ["chmod", "useradd", "id"],
  },
  {
    name: "umask",
    title: "Display or Set File Creation Mask",
    level: "advanced",
    category: "permissions",
    summary: "Defines which permission bits are masked out for newly created files and folders.",
    explanation:
      "Default permissions start at 666 for files and 777 for directories, minus the umask. A umask of 022 yields 644 files and 755 directories; 077 yields private 600/700.",
    syntax: "umask [OCTAL_MASK]",
    flags: [
      { flag: "022", description: "Standard mask: owner full, group/other read-only", example: "umask 022" },
      { flag: "077", description: "Strict private mask: no access for group or others", example: "umask 077" },
    ],
    useCases: ["Enforce strict default permissions for sensitive workspaces"],
    examples: [
      { command: "umask", description: "Print current file creation mask" },
      { command: "umask 027", description: "Set mask so others receive zero permissions" },
    ],
    relatedCommands: ["chmod", "touch", "mkdir"],
  },

  // ── PROCESSES & JOBS ────────────────────────────────────────────────────────
  {
    name: "ps",
    title: "Report Running Process Snapshot",
    level: "beginner",
    category: "processes",
    summary: "Displays a point-in-time snapshot of active processes and their PIDs.",
    explanation:
      "ps shows who owns each process, its PID, CPU/memory percentage, state, and command line. Combining ps aux with grep is a staple debugging workflow.",
    syntax: "ps [aux | -ef]",
    flags: [
      { flag: "aux", description: "BSD format: all users' processes including background daemons", example: "ps aux" },
      { flag: "-ef", description: "Standard UNIX full-format listing with PPID", example: "ps -ef" },
    ],
    useCases: [
      "Find the PID of a hung or runaway process before killing it",
      "Verify whether nginx, postgres, or sshd is running",
    ],
    examples: [
      { command: "ps aux", description: "List all active system processes" },
      { command: "ps aux | grep nginx", description: "Check running nginx worker processes" },
    ],
    relatedCommands: ["top", "htop", "kill", "pkill", "lsof"],
  },
  {
    name: "top",
    title: "Display Linux Processes & Resource Usage",
    level: "intermediate",
    category: "processes",
    summary: "Monitors CPU, memory, load average, and top resource-consuming processes.",
    explanation:
      "top surfaces real-time CPU saturation, memory pressure, and process states so you can diagnose slow servers immediately.",
    syntax: "top [-n COUNT] [-u USER]",
    flags: [
      { flag: "-n NUM", description: "Exit after NUM iterations (useful for snapshots)", example: "top -n 1" },
      { flag: "-u USER", description: "Show only processes belonging to USER", example: "top -u monix" },
    ],
    useCases: ["Identify CPU spikes or memory leaks immediately"],
    examples: [{ command: "top", description: "View system resource summary and top processes" }],
    relatedCommands: ["htop", "ps", "free", "kill"],
  },
  {
    name: "htop",
    title: "Interactive Process Viewer",
    level: "intermediate",
    category: "processes",
    summary: "Enhanced colorized process monitor showing per-core CPU, memory bars, and tree view.",
    explanation:
      "htop improves on top with mouse/keyboard navigation, visual CPU & RAM meters, easy filtering, and direct signal sending.",
    syntax: "htop",
    flags: [
      { flag: "-u USER", description: "Filter processes by username", example: "htop -u www-data" },
    ],
    useCases: ["Visually inspect CPU cores, memory utilization, and process trees"],
    examples: [{ command: "htop", description: "Launch interactive resource overview" }],
    relatedCommands: ["top", "ps", "kill"],
  },
  {
    name: "kill",
    title: "Send a Signal to a Process",
    level: "intermediate",
    category: "processes",
    summary: "Terminates or signals a running process by its Process ID (PID).",
    explanation:
      "By default, kill sends SIGTERM (15), allowing graceful shutdown. Use -9 (SIGKILL) only if a process refuses to terminate cleanly.",
    syntax: "kill [-SIGNAL] PID...",
    flags: [
      { flag: "-15 / -TERM", description: "Graceful termination signal (default)", example: "kill -15 1420" },
      { flag: "-9 / -KILL", description: "Immediate forceful termination (cannot be caught)", example: "kill -9 1420" },
    ],
    useCases: ["Stop a runaway or frozen background process cleanly"],
    examples: [
      { command: "kill 1420", description: "Send SIGTERM to PID 1420" },
      { command: "kill -9 1420", description: "Force-kill stubborn PID 1420" },
    ],
    safetyNote: "Prefer SIGTERM (kill <pid>) before resorting to SIGKILL (kill -9 <pid>) so processes can flush buffers and clean up locks.",
    relatedCommands: ["ps", "pkill", "systemctl"],
  },
  {
    name: "pkill",
    title: "Signal Processes by Name",
    level: "intermediate",
    category: "processes",
    summary: "Sends termination signals to processes matching a name pattern.",
    explanation:
      "pkill eliminates the need to look up PIDs manually with ps | grep when stopping processes by command name.",
    syntax: "pkill [-SIGNAL] PATTERN",
    flags: [
      { flag: "-9", description: "Send SIGKILL to matching processes", example: "pkill -9 runaway" },
      { flag: "-f", description: "Match against the full command line", example: "pkill -f python3" },
    ],
    useCases: ["Quickly stop all instances of a named worker or script"],
    examples: [{ command: "pkill runaway", description: "Terminate processes matching 'runaway'" }],
    relatedCommands: ["kill", "ps"],
  },
  {
    name: "lsof",
    title: "List Open Files & Network Sockets",
    level: "advanced",
    category: "processes",
    summary: "Reveals which process holds an open file handle or listens on a TCP/UDP port.",
    explanation:
      "In Linux, everything is a file — including sockets. lsof -i :80 immediately tells you which PID is occupying port 80.",
    syntax: "lsof [OPTIONS]",
    flags: [
      { flag: "-i [:PORT]", description: "List open network connections or processes on a port", example: "lsof -i :80" },
      { flag: "-p PID", description: "List files opened by a specific PID", example: "lsof -p 112" },
    ],
    useCases: ["Diagnose 'Address already in use' port conflicts"],
    examples: [
      { command: "lsof -i", description: "List all active network files and sockets" },
      { command: "lsof -i :80", description: "Find which process owns port 80" },
    ],
    relatedCommands: ["ss", "netstat", "ps"],
  },

  // ── NETWORKING ──────────────────────────────────────────────────────────────
  {
    name: "ping",
    title: "Send ICMP Echo Requests",
    level: "beginner",
    category: "networking",
    summary: "Tests basic IP reachability, packet loss, and round-trip latency to a host.",
    explanation:
      "ping uses ICMP Echo Request/Reply packets to verify whether a remote host or gateway is reachable and measure network latency.",
    syntax: "ping [-c COUNT] HOST",
    flags: [
      { flag: "-c COUNT", description: "Stop after sending COUNT packets (essential on Linux)", example: "ping -c 4 8.8.8.8" },
    ],
    useCases: [
      "Verify DNS resolution and internet connectivity",
      "Measure packet loss or latency spikes to a gateway",
    ],
    examples: [
      { command: "ping -c 4 8.8.8.8", description: "Send 4 ICMP pings to Google DNS" },
      { command: "ping -c 3 localhost", description: "Verify local loopback stack" },
    ],
    relatedCommands: ["dig", "curl", "ip"],
  },
  {
    name: "curl",
    title: "Transfer Data Over URLs",
    level: "intermediate",
    category: "networking",
    summary: "Performs HTTP/HTTPS requests, inspects headers, and tests APIs from the shell.",
    explanation:
      "curl is the universal CLI HTTP client for checking web service health, inspecting TLS/HTTP headers, sending JSON payloads, and downloading files.",
    syntax: "curl [OPTIONS] URL",
    flags: [
      { flag: "-I", description: "Fetch HTTP response headers only (HEAD request)", example: "curl -I https://example.com" },
      { flag: "-s", description: "Silent mode (hide progress meter)", example: "curl -s https://api.github.com" },
      { flag: "-L", description: "Follow HTTP redirects", example: "curl -IL http://example.com" },
      { flag: "-X METHOD", description: "Specify custom HTTP method (POST, PUT, DELETE)", example: "curl -X POST http://localhost:8080/health" },
    ],
    useCases: [
      "Verify local API or Nginx endpoints are returning 200 OK",
      "Debug response headers, caching, and redirects",
    ],
    examples: [
      { command: "curl -I https://example.com", description: "Inspect HTTP response headers" },
      { command: "curl -s http://localhost:8080/api/health", description: "Query local service health endpoint" },
    ],
    relatedCommands: ["ss", "dig", "ping"],
  },
  {
    name: "ip",
    title: "Show / Manipulate Routing & Interfaces",
    level: "intermediate",
    category: "networking",
    summary: "Modern iproute2 tool for inspecting IP addresses, interfaces, and routing tables.",
    explanation:
      "ip replaces legacy ifconfig/route tools on modern Linux distributions, providing clean subcommands for addresses (ip a) and routes (ip r).",
    syntax: "ip [OBJECT] [COMMAND]",
    flags: [
      { flag: "a / addr", description: "Display all network interfaces and IPv4/IPv6 addresses", example: "ip a" },
      { flag: "r / route", description: "Display the kernel routing table and default gateway", example: "ip r" },
      { flag: "link", description: "Show link-layer state (UP/DOWN) and MAC addresses", example: "ip link" },
    ],
    useCases: [
      "Check assigned IP addresses and subnet masks",
      "Verify default gateway routing",
    ],
    examples: [
      { command: "ip a", description: "Show all interface IP configurations" },
      { command: "ip r", description: "Print kernel IP routing table" },
    ],
    relatedCommands: ["ifconfig", "ss", "ping"],
  },
  {
    name: "ifconfig",
    title: "Configure Network Interfaces (Legacy)",
    level: "intermediate",
    category: "networking",
    summary: "Displays interface IP addresses, MAC addresses, and packet RX/TX counters.",
    explanation:
      "Part of the older net-tools suite; still widely recognized and used on many systems alongside the modern 'ip' command.",
    syntax: "ifconfig [INTERFACE]",
    flags: [
      { flag: "-a", description: "Show all interfaces including inactive ones", example: "ifconfig -a" },
    ],
    useCases: ["Inspect eth0 IP address and RX/TX packet statistics"],
    examples: [{ command: "ifconfig", description: "Show active network interfaces" }],
    relatedCommands: ["ip", "netstat"],
  },
  {
    name: "ss",
    title: "Socket Statistics",
    level: "intermediate",
    category: "networking",
    summary: "Fast replacement for netstat showing listening TCP/UDP ports and owning processes.",
    explanation:
      "ss queries the Linux kernel directly to display open sockets. The classic combo 'ss -tulnp' reveals every service listening on the machine.",
    syntax: "ss [OPTIONS]",
    flags: [
      { flag: "-t", description: "Show TCP sockets", example: "ss -tl" },
      { flag: "-u", description: "Show UDP sockets", example: "ss -ul" },
      { flag: "-l", description: "Show only listening sockets", example: "ss -tuln" },
      { flag: "-n", description: "Do not resolve port numbers to service names", example: "ss -tn" },
      { flag: "-p", description: "Show the process/PID using each socket", example: "ss -tulnp" },
    ],
    useCases: [
      "Audit exposed ports during security hardening",
      "Verify a web server or database bound to 0.0.0.0 vs 127.0.0.1",
    ],
    examples: [
      { command: "ss -tulnp", description: "List all listening TCP/UDP ports with numeric ports and PIDs" },
    ],
    relatedCommands: ["netstat", "lsof", "ufw"],
  },
  {
    name: "netstat",
    title: "Network Statistics (Legacy)",
    level: "intermediate",
    category: "networking",
    summary: "Displays active network connections, listening ports, and routing tables.",
    explanation:
      "Classic net-tools utility equivalent to ss. Many runbooks still reference netstat -tulnp.",
    syntax: "netstat [OPTIONS]",
    flags: [
      { flag: "-tulnp", description: "Show listening TCP/UDP sockets numerically with PIDs", example: "netstat -tulnp" },
      { flag: "-an", description: "Show all connections with numeric addresses", example: "netstat -an" },
    ],
    useCases: ["Inspect listening sockets on legacy distributions"],
    examples: [{ command: "netstat -tulnp", description: "List listening ports and owning programs" }],
    relatedCommands: ["ss", "lsof", "ip"],
  },
  {
    name: "dig",
    title: "DNS Lookup Utility",
    level: "intermediate",
    category: "networking",
    summary: "Queries DNS servers for A, AAAA, MX, TXT, and NS records.",
    explanation:
      "dig provides detailed DNS resolution diagnostics including query time, authoritative server, TTL, and record answers.",
    syntax: "dig [@SERVER] DOMAIN [TYPE] [+short]",
    flags: [
      { flag: "+short", description: "Return only concise record values", example: "dig +short example.com" },
      { flag: "MX / TXT", description: "Query specific DNS record types", example: "dig example.com MX" },
    ],
    useCases: [
      "Troubleshoot domain propagation and mail (MX/TXT) records",
      "Confirm a hostname resolves to the expected IP",
    ],
    examples: [
      { command: "dig example.com", description: "Full DNS lookup for example.com" },
      { command: "dig +short github.com", description: "Get clean IP answer only" },
    ],
    relatedCommands: ["ping", "curl"],
  },
  {
    name: "ssh",
    title: "OpenSSH Remote Login Client",
    level: "intermediate",
    category: "networking",
    summary: "Connects securely to remote Linux servers over encrypted SSH.",
    explanation:
      "ssh authenticates via password or cryptographic key pairs (-i) and opens an encrypted interactive shell or runs remote commands.",
    syntax: "ssh [-p PORT] [-i KEYFILE] USER@HOST",
    flags: [
      { flag: "-p PORT", description: "Connect to a non-default SSH port (default is 22)", example: "ssh -p 2222 monix@10.0.0.5" },
      { flag: "-i FILE", description: "Specify private key file for key-based auth", example: "ssh -i ~/.ssh/id_ed25519 deploy@prod" },
    ],
    useCases: [
      "Administer remote Linux cloud servers securely",
      "Forward local/remote ports via encrypted tunnels",
    ],
    examples: [
      { command: "ssh monix@192.168.1.50", description: "Open remote shell as monix" },
      { command: "ssh -i ~/.ssh/id_ed25519 -p 2222 deploy@10.0.0.12", description: "Connect with private key on port 2222" },
    ],
    relatedCommands: ["scp", "ssh-keygen", "ufw"],
  },
  {
    name: "scp",
    title: "Secure Copy Over SSH",
    level: "advanced",
    category: "networking",
    summary: "Transfers files securely between local and remote hosts using SSH.",
    explanation:
      "scp encrypts file transfers over the same SSH channel and supports recursive directory copying with -r.",
    syntax: "scp [-r] [-P PORT] SOURCE DEST",
    flags: [
      { flag: "-r", description: "Recursively copy entire directories", example: "scp -r ./dist deploy@server:/var/www/" },
      { flag: "-P PORT", description: "Note uppercase -P for remote SSH port", example: "scp -P 2222 backup.tar.gz monix@host:~/" },
    ],
    useCases: ["Upload deployment tarballs or download remote logs securely"],
    examples: [
      { command: "scp backup.tar.gz deploy@10.0.0.12:/tmp/", description: "Copy archive securely to remote host" },
    ],
    relatedCommands: ["ssh", "tar", "cp"],
  },

  // ── SYSTEM ADMINISTRATION ───────────────────────────────────────────────────
  {
    name: "uname",
    title: "Print System & Kernel Information",
    level: "beginner",
    category: "system-admin",
    summary: "Reports kernel version, hostname, architecture, and OS details.",
    explanation:
      "uname -a quickly verifies whether you are on x86_64 vs arm64 and which Linux kernel release is booted.",
    syntax: "uname [OPTIONS]",
    flags: [
      { flag: "-a", description: "Print all system information", example: "uname -a" },
      { flag: "-r", description: "Print kernel release string", example: "uname -r" },
      { flag: "-m", description: "Print machine hardware architecture", example: "uname -m" },
    ],
    useCases: ["Verify CPU architecture before downloading binaries or packages"],
    examples: [{ command: "uname -a", description: "Display full kernel and OS summary" }],
    relatedCommands: ["df", "free", "systemctl"],
  },
  {
    name: "df",
    title: "Report Filesystem Disk Space Usage",
    level: "beginner",
    category: "system-admin",
    summary: "Shows total, used, and available disk space across mounted filesystems.",
    explanation:
      "df -h is one of the first diagnostic commands run during server incidents to check if / or /var has reached 100% capacity.",
    syntax: "df [OPTIONS]",
    flags: [
      { flag: "-h", description: "Print sizes in human-readable format (GB, MB)", example: "df -h" },
      { flag: "-T", description: "Include filesystem type (ext4, tmpfs, overlay)", example: "df -hT" },
    ],
    useCases: ["Detect full partitions before databases or logs crash"],
    examples: [{ command: "df -h", description: "Check available space on all mounted disks" }],
    relatedCommands: ["du", "free"],
  },
  {
    name: "free",
    title: "Display Memory & Swap Usage",
    level: "beginner",
    category: "system-admin",
    summary: "Reports total, used, free, cached, and available RAM and swap.",
    explanation:
      "Focus on the 'available' column in free -h rather than 'free', because Linux uses unused RAM for disk cache that can be reclaimed immediately.",
    syntax: "free [OPTIONS]",
    flags: [
      { flag: "-h", description: "Human-readable units (Mi, Gi)", example: "free -h" },
      { flag: "-m", description: "Display memory values in megabytes", example: "free -m" },
    ],
    useCases: ["Check RAM headroom and swap pressure during OOM investigations"],
    examples: [{ command: "free -h", description: "Inspect human-readable memory and swap stats" }],
    relatedCommands: ["top", "htop", "df"],
  },
  {
    name: "systemctl",
    title: "Control Systemd Services & Units",
    level: "intermediate",
    category: "system-admin",
    summary: "Starts, stops, restarts, enables, and checks status of systemd services.",
    explanation:
      "systemctl manages background daemons such as nginx, ssh, postgresql, and docker on modern Linux distributions.",
    syntax: "systemctl COMMAND [UNIT]",
    flags: [
      { flag: "status", description: "Show active/inactive state and description of a unit", example: "systemctl status nginx" },
      { flag: "start / stop / restart", description: "Control runtime state of a service", example: "sudo systemctl restart nginx" },
      { flag: "enable / disable", description: "Toggle automatic start at system boot", example: "sudo systemctl enable nginx" },
      { flag: "list-units", description: "List loaded systemd service units", example: "systemctl list-units" },
    ],
    useCases: [
      "Restart a web server after updating its config",
      "Verify whether a failed daemon is active and enabled on boot",
    ],
    examples: [
      { command: "systemctl status nginx", description: "Check nginx service health" },
      { command: "sudo systemctl restart nginx", description: "Restart nginx service" },
      { command: "systemctl list-units", description: "List all managed systemd services" },
    ],
    relatedCommands: ["journalctl", "ps", "ss"],
  },
  {
    name: "journalctl",
    title: "Query Systemd Journal Logs",
    level: "advanced",
    category: "system-admin",
    summary: "Queries structured kernel and systemd service logs.",
    explanation:
      "journalctl provides unified, indexed access to logs from every systemd unit, filtered by service (-u), severity (-p err), or line count (-n).",
    syntax: "journalctl [OPTIONS]",
    flags: [
      { flag: "-u UNIT", description: "Show logs for a specific systemd unit", example: "journalctl -u nginx -n 10" },
      { flag: "-n NUM", description: "Limit output to the most recent NUM entries", example: "journalctl -n 20" },
      { flag: "-p err", description: "Filter messages at error priority or higher", example: "journalctl -p err" },
    ],
    useCases: [
      "Investigate why a systemd service failed to start",
      "Isolate recent system-wide errors cleanly",
    ],
    examples: [
      { command: "journalctl -u nginx -n 10", description: "Inspect latest 10 log lines for nginx" },
      { command: "journalctl -p err", description: "View all error-level journal entries" },
    ],
    relatedCommands: ["systemctl", "tail", "grep"],
  },
  {
    name: "crontab",
    title: "Manage Scheduled Cron Jobs",
    level: "advanced",
    category: "system-admin",
    summary: "Views or schedules recurring background jobs using cron expressions.",
    explanation:
      "Cron syntax uses 5 time fields (minute, hour, day-of-month, month, day-of-week) followed by the command to run automatically.",
    syntax: "crontab [-l | -e | -r]",
    flags: [
      { flag: "-l", description: "List current user's scheduled cron entries", example: "crontab -l" },
      { flag: "-e", description: "Open crontab for editing", example: "crontab -e" },
    ],
    useCases: ["Verify automated nightly backups and log rotation schedules"],
    examples: [{ command: "crontab -l", description: "List scheduled cron jobs" }],
    relatedCommands: ["systemctl", "journalctl"],
  },

  // ── PACKAGE MANAGEMENT ──────────────────────────────────────────────────────
  {
    name: "apt",
    title: "Debian / Ubuntu / Kali Package Manager",
    level: "beginner",
    category: "package-management",
    summary: "Updates package indexes and installs, searches, or removes .deb packages.",
    explanation:
      "apt is the high-level package manager on Debian, Ubuntu, and Kali Linux. Always run 'sudo apt update' before installing new packages.",
    syntax: "sudo apt [update | install | remove | search | list] [PKG]",
    flags: [
      { flag: "update", description: "Refresh local package index from configured repositories", example: "sudo apt update" },
      { flag: "install PKG", description: "Install a package and its dependencies", example: "sudo apt install htop" },
      { flag: "remove PKG", description: "Uninstall a package", example: "sudo apt remove htop" },
      { flag: "search QUERY", description: "Search available packages by keyword", example: "apt search nmap" },
      { flag: "list --installed", description: "List installed packages", example: "apt list --installed" },
    ],
    useCases: [
      "Install security tools or utilities on Kali/Ubuntu",
      "Check which packages and versions are currently installed",
    ],
    examples: [
      { command: "sudo apt update", description: "Refresh APT package lists" },
      { command: "sudo apt install jq", description: "Install jq JSON processor" },
      { command: "apt list --installed", description: "List installed APT packages" },
    ],
    relatedCommands: ["dpkg", "pacman", "sudo"],
  },
  {
    name: "dpkg",
    title: "Low-Level Debian Package Tool",
    level: "intermediate",
    category: "package-management",
    summary: "Inspects, installs, and queries local .deb packages directly.",
    explanation:
      "dpkg operates directly on installed package databases and .deb files without fetching remote repositories.",
    syntax: "dpkg [-l | -s PKG | -i FILE.deb]",
    flags: [
      { flag: "-l", description: "List installed Debian packages and versions", example: "dpkg -l" },
      { flag: "-s PKG", description: "Show detailed status metadata for a package", example: "dpkg -s nginx" },
    ],
    useCases: ["Verify exact installed version or status of a Debian package"],
    examples: [{ command: "dpkg -l", description: "List installed .deb packages" }],
    relatedCommands: ["apt"],
  },
  {
    name: "pacman",
    title: "Arch Linux Package Manager",
    level: "intermediate",
    category: "package-management",
    summary: "Installs, upgrades, queries, and removes packages on Arch-based distros.",
    explanation:
      "pacman uses concise uppercase operation flags: -S (sync/install), -Q (query installed), -R (remove), and -Syu (full system sync & upgrade).",
    syntax: "sudo pacman [-Syu | -S PKG | -Q | -R PKG]",
    flags: [
      { flag: "-Syu", description: "Sync package databases and upgrade all packages", example: "sudo pacman -Syu" },
      { flag: "-S PKG", description: "Install a package from repositories", example: "sudo pacman -S neovim" },
      { flag: "-Q", description: "Query all locally installed packages", example: "pacman -Q" },
      { flag: "-R PKG", description: "Remove an installed package", example: "sudo pacman -R neovim" },
    ],
    useCases: ["Manage software and system updates on Arch Linux systems"],
    examples: [
      { command: "pacman -Q", description: "List installed pacman packages" },
      { command: "sudo pacman -S tmux", description: "Install tmux via pacman" },
    ],
    relatedCommands: ["apt", "sudo"],
  },

  // ── USERS & IDENTITY ────────────────────────────────────────────────────────
  {
    name: "whoami",
    title: "Print Effective Username",
    level: "beginner",
    category: "users",
    summary: "Prints the username of the currently active shell session.",
    explanation:
      "Useful when switching between regular users, deploy accounts, and root to avoid running commands under the wrong identity.",
    syntax: "whoami",
    flags: [],
    useCases: ["Verify whether your shell is currently operating as root or a standard user"],
    examples: [{ command: "whoami", description: "Print current user name" }],
    relatedCommands: ["id", "su", "sudo"],
  },
  {
    name: "id",
    title: "Print User and Group IDs",
    level: "beginner",
    category: "users",
    summary: "Displays UID, primary GID, and all supplementary groups for a user.",
    explanation:
      "Permissions in Linux depend on UIDs and group memberships (like sudo or docker). id confirms immediately whether a user belongs to a privileged group.",
    syntax: "id [USERNAME]",
    flags: [
      { flag: "-u", description: "Print only numeric effective user ID", example: "id -u" },
      { flag: "-nG", description: "Print all group names the user belongs to", example: "id -nG monix" },
    ],
    useCases: ["Confirm whether a user is in the sudo or docker group"],
    examples: [
      { command: "id", description: "Show UID/GID and groups for current user" },
      { command: "id monix", description: "Inspect identity details for monix" },
    ],
    relatedCommands: ["whoami", "useradd", "usermod"],
  },
  {
    name: "sudo",
    title: "Execute a Command as Superuser",
    level: "beginner",
    category: "users",
    summary: "Runs a single command with elevated root privileges while logging the action.",
    explanation:
      "Follows the principle of least privilege: instead of staying logged in as root, prefix administrative commands with sudo.",
    syntax: "sudo COMMAND [ARGS...]",
    flags: [
      { flag: "-u USER", description: "Run command as a specific target user", example: "sudo -u postgres psql" },
    ],
    useCases: ["Modify /etc configs, restart services, or manage users safely"],
    examples: [
      { command: "sudo systemctl restart nginx", description: "Restart nginx with root privileges" },
      { command: "sudo ufw status", description: "Inspect firewall rules" },
    ],
    relatedCommands: ["su", "whoami", "chown"],
  },
  {
    name: "su",
    title: "Switch User Identity",
    level: "intermediate",
    category: "users",
    summary: "Switches the current shell session to another user (or root by default).",
    explanation:
      "Without arguments, su switches to root. Including '-' loads the target user's login environment and home directory.",
    syntax: "su [-] [USERNAME]",
    flags: [
      { flag: "-", description: "Start a full login shell with target user's environment", example: "su - deploy" },
    ],
    useCases: ["Test permissions or environment paths as another user account"],
    examples: [
      { command: "sudo su", description: "Escalate shell to root" },
      { command: "su monix", description: "Switch back to standard monix user" },
    ],
    relatedCommands: ["sudo", "whoami", "id"],
  },
  {
    name: "useradd",
    title: "Create a New User Account",
    level: "intermediate",
    category: "users",
    summary: "Adds a new Linux user account to /etc/passwd and optionally creates their home.",
    explanation:
      "Always include -m to create the home directory and -s /bin/bash to assign a usable interactive shell on Debian/Ubuntu.",
    syntax: "sudo useradd [OPTIONS] USERNAME",
    flags: [
      { flag: "-m", description: "Create the user's home directory (/home/username)", example: "sudo useradd -m deploy" },
      { flag: "-s SHELL", description: "Specify login shell (e.g. /bin/bash)", example: "sudo useradd -m -s /bin/bash deploy" },
      { flag: "-G GROUPS", description: "Add user to supplementary groups", example: "sudo useradd -m -G sudo ops" },
    ],
    useCases: ["Provision dedicated deployment or service accounts on a server"],
    examples: [
      { command: "sudo useradd -m deploy", description: "Create user 'deploy' with home directory" },
      { command: "sudo useradd -m -s /bin/bash -G sudo secops", description: "Create sudo-enabled secops user" },
    ],
    relatedCommands: ["usermod", "passwd", "id"],
  },
  {
    name: "passwd",
    title: "Update User Password or Lock Account",
    level: "intermediate",
    category: "users",
    summary: "Changes a user's password or locks/unlocks authentication.",
    explanation:
      "Regular users can change only their own password; root/sudo can reset or lock (-l) any user account.",
    syntax: "passwd [OPTIONS] [USERNAME]",
    flags: [
      { flag: "-l", description: "Lock the password of the named account", example: "sudo passwd -l deploy" },
      { flag: "-u", description: "Unlock the password of the named account", example: "sudo passwd -u deploy" },
      { flag: "-S", description: "Display account password status summary", example: "passwd -S monix" },
    ],
    useCases: ["Rotate credentials or lock compromised accounts immediately"],
    examples: [
      { command: "sudo passwd deploy", description: "Set or rotate password for deploy" },
      { command: "passwd -S monix", description: "Check password lock status" },
    ],
    relatedCommands: ["useradd", "usermod", "su"],
  },
  {
    name: "usermod",
    title: "Modify an Existing User Account",
    level: "advanced",
    category: "users",
    summary: "Updates group memberships, login shell, or lock status for an existing user.",
    explanation:
      "When adding a user to a group like sudo or docker, always combine -a (append) with -G so existing group memberships are not overwritten!",
    syntax: "sudo usermod [OPTIONS] USERNAME",
    flags: [
      { flag: "-aG GROUPS", description: "Append user to supplementary groups without removing existing ones", example: "sudo usermod -aG sudo deploy" },
      { flag: "-s SHELL", description: "Change user's login shell", example: "sudo usermod -s /bin/zsh monix" },
    ],
    useCases: ["Grant sudo or docker group access to an existing user"],
    examples: [{ command: "sudo usermod -aG sudo deploy", description: "Add deploy to the sudo group safely" }],
    safetyNote: "Never forget -a when using -G, or usermod -G will strip the user from all other supplementary groups.",
    relatedCommands: ["useradd", "id", "passwd"],
  },

  // ── SECURITY & FIREWALLS ────────────────────────────────────────────────────
  {
    name: "ufw",
    title: "Uncomplicated Firewall",
    level: "intermediate",
    category: "security",
    summary: "User-friendly frontend for managing Netfilter host firewall rules.",
    explanation:
      "ufw makes configuring safe allow/deny rules straightforward. Always allow SSH (22/tcp) before enabling ufw on remote servers so you do not lock yourself out!",
    syntax: "sudo ufw [status | enable | disable | allow PORT | deny PORT]",
    flags: [
      { flag: "status", description: "Display active state and configured rules", example: "sudo ufw status" },
      { flag: "allow PORT", description: "Permit incoming traffic on port/service", example: "sudo ufw allow 22/tcp" },
      { flag: "deny PORT", description: "Block incoming traffic on port", example: "sudo ufw deny 3306/tcp" },
      { flag: "enable / disable", description: "Activate or deactivate the firewall", example: "sudo ufw enable" },
    ],
    useCases: [
      "Allow only SSH, HTTP (80), and HTTPS (443) on a public server",
      "Block database ports such as 3306 or 5432 from external access",
    ],
    examples: [
      { command: "sudo ufw allow 22/tcp", description: "Allow incoming SSH traffic" },
      { command: "sudo ufw enable", description: "Activate the firewall" },
      { command: "sudo ufw status numbered", description: "List numbered firewall rules" },
    ],
    safetyNote: "Always run 'sudo ufw allow 22/tcp' BEFORE 'sudo ufw enable' on remote machines.",
    relatedCommands: ["iptables", "ss", "ssh"],
  },
  {
    name: "iptables",
    title: "Kernel Netfilter Packet Filter Administration",
    level: "advanced",
    category: "security",
    summary: "Configures low-level Linux kernel firewall chains (INPUT, FORWARD, OUTPUT).",
    explanation:
      "iptables gives granular control over packet inspection, NAT, and rate limiting across Netfilter tables and chains.",
    syntax: "sudo iptables [OPTIONS] [CHAIN] [RULE_SPEC]",
    flags: [
      { flag: "-L", description: "List all rules in selected chains", example: "sudo iptables -L -n -v" },
      { flag: "-n", description: "Numeric output without DNS/port lookups", example: "sudo iptables -L -n" },
      { flag: "-v", description: "Verbose packet and byte counters", example: "sudo iptables -L -n -v" },
      { flag: "-A CHAIN", description: "Append a new rule to CHAIN (e.g. INPUT)", example: "sudo iptables -A INPUT -p tcp --dport 443 -j ACCEPT" },
    ],
    useCases: [
      "Inspect exact kernel packet counters and drop rules",
      "Write custom firewall rules or NAT masquerading",
    ],
    examples: [
      { command: "sudo iptables -L -n -v", description: "Inspect active firewall chains with packet counts" },
      { command: "sudo iptables -A INPUT -p tcp --dport 443 -j ACCEPT", description: "Allow HTTPS traffic on INPUT chain" },
    ],
    relatedCommands: ["ufw", "ss"],
  },
  {
    name: "ssh-keygen",
    title: "Generate SSH Authentication Key Pairs",
    level: "intermediate",
    category: "security",
    summary: "Creates public/private cryptographic keys for passwordless SSH authentication.",
    explanation:
      "Ed25519 keys (-t ed25519) are fast, compact, and cryptographically modern compared to legacy RSA keys.",
    syntax: "ssh-keygen [-t TYPE] [-C COMMENT]",
    flags: [
      { flag: "-t ed25519", description: "Generate modern Ed25519 elliptic curve key pair", example: "ssh-keygen -t ed25519 -C 'monix@lab'" },
      { flag: "-t rsa -b 4096", description: "Generate 4096-bit RSA key for legacy compatibility", example: "ssh-keygen -t rsa -b 4096" },
    ],
    useCases: ["Set up secure key-based SSH login to servers and GitHub"],
    examples: [
      { command: "ssh-keygen -t ed25519", description: "Generate an Ed25519 key pair in ~/.ssh/" },
    ],
    relatedCommands: ["ssh", "chmod"],
  },
];

export function getCommandDoc(name: string): LinuxCommandDoc | undefined {
  return LINUX_COMMANDS.find((c) => c.name.toLowerCase() === name.toLowerCase());
}

export function filterCommands(opts: {
  query?: string;
  level?: SkillLevel | "all";
  category?: CommandCategory | "all";
}): LinuxCommandDoc[] {
  const q = opts.query?.trim().toLowerCase() ?? "";
  return LINUX_COMMANDS.filter((cmd) => {
    if (opts.level && opts.level !== "all" && cmd.level !== opts.level) return false;
    if (opts.category && opts.category !== "all" && cmd.category !== opts.category) return false;
    if (!q) return true;
    return (
      cmd.name.toLowerCase().includes(q) ||
      cmd.title.toLowerCase().includes(q) ||
      cmd.summary.toLowerCase().includes(q) ||
      cmd.category.toLowerCase().includes(q) ||
      cmd.flags.some((f) => f.flag.toLowerCase().includes(q) || f.description.toLowerCase().includes(q))
    );
  });
}
