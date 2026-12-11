import {
  Activity,
  FileCode2,
  FolderLock,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Phone,
  RefreshCw,
  Settings,
  Terminal,
} from "lucide-react";
import { toast } from "sonner";
import { useOSStore } from "@/lib/store";
import ContextMenuSurface, { type ContextMenuEntry } from "./ContextMenuSurface";

interface RightClickMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  onOpenWindow: (id: string) => void;
  onOpenWallpaperPicker: () => void;
  onRefresh: () => void;
  onArrangeIcons?: () => void;
}

export default function RightClickMenu({
  x,
  y,
  onClose,
  onOpenWindow,
  onOpenWallpaperPicker,
  onRefresh,
  onArrangeIcons,
}: RightClickMenuProps) {
  const handleCreateDesktopFolder = () => {
    const { localFileSystem, addVFSNode } = useOSStore.getState();
    const existingNames = new Set(
      localFileSystem.filter((n) => n.parentId === "root").map((n) => n.name)
    );
    let folderName = "New Folder";
    let suffix = 2;
    while (existingNames.has(folderName)) {
      folderName = `New Folder (${suffix++})`;
    }
    addVFSNode({
      id: folderName,
      name: folderName,
      type: "folder",
      parentId: "root",
      isUserCreated: true,
    });
    toast.success(`Folder "${folderName}" created in VFS (/storage)`);
  };

  const items: ContextMenuEntry[] = [
    {
      id: "refresh",
      label: "Refresh Desktop",
      icon: <RefreshCw className="w-3.5 h-3.5" />,
      action: onRefresh,
    },
    ...(onArrangeIcons
      ? [
          {
            id: "arrange",
            label: "Auto-Arrange Icons",
            icon: <LayoutGrid className="w-3.5 h-3.5" />,
            action: onArrangeIcons,
          } satisfies ContextMenuEntry,
        ]
      : []),
    { type: "separator", id: "sep-1" },
    {
      id: "terminal",
      label: "Open Terminal",
      icon: <Terminal className="w-3.5 h-3.5" />,
      action: () => onOpenWindow("terminal"),
    },
    {
      id: "new-folder",
      label: "New Folder",
      icon: <FolderPlus className="w-3.5 h-3.5" />,
      action: handleCreateDesktopFolder,
    },
    {
      id: "wallpaper",
      label: "Change Wallpaper",
      icon: <ImageIcon className="w-3.5 h-3.5" />,
      action: onOpenWallpaperPicker,
    },
    { type: "separator", id: "sep-2" },
    {
      id: "taskmanager",
      label: "Task Manager",
      icon: <Activity className="w-3.5 h-3.5" />,
      shortcut: "Ctrl+Shift+Esc",
      action: () => onOpenWindow("taskmanager"),
    },
    {
      id: "threatmap",
      label: "Live Threat Map",
      icon: <Globe className="w-3.5 h-3.5" />,
      action: () => onOpenWindow("threatmap"),
    },
    {
      id: "codepad",
      label: "CodePad",
      icon: <FileCode2 className="w-3.5 h-3.5" />,
      action: () => onOpenWindow("codepad"),
    },
    {
      id: "securecomm",
      label: "MONIX-COMM",
      icon: <Phone className="w-3.5 h-3.5" />,
      action: () => onOpenWindow("securecomm"),
    },
    {
      id: "dossier",
      label: "Classified Dossier",
      icon: <FolderLock className="w-3.5 h-3.5" />,
      action: () => onOpenWindow("dossier"),
    },
    { type: "separator", id: "sep-3" },
    {
      id: "settings",
      label: "Settings",
      icon: <Settings className="w-3.5 h-3.5" />,
      action: () => onOpenWindow("settings"),
    },
    {
      id: "about",
      label: "About This System",
      icon: <Info className="w-3.5 h-3.5" />,
      action: () => toast.info("MONIX OS v2.0 — Cyber Defense & Security Workstation"),
    },
  ];

  return (
    <ContextMenuSurface
      x={x}
      y={y}
      items={items}
      onClose={onClose}
      zIndex={500}
      minWidth={232}
      bottomReserve={56}
      variant="desktop"
      ariaLabel="Desktop context menu"
    />
  );
}
