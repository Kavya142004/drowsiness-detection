import {
  Bell,
  Brain,
  CarFront,
  Gauge,
  History,
  ScrollText,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export const roles = ["driver", "admin"];

type NavigationItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  roles?: string[];
};

export const navigation: NavigationItem[] = [
  { to: "/app", label: "Dashboard", icon: Gauge },
  { to: "/app/live", label: "Start a drive", icon: CarFront },
  { to: "/app/drives", label: "My drives", icon: History },
  { to: "/app/model", label: "How good is it?", icon: Brain },
  { to: "/app/users", label: "Users", icon: Users, roles: ["admin"] },
  { to: "/app/audit", label: "Audit log", icon: ScrollText, roles: ["admin"] },
  { to: "/app/notifications", label: "Notifications", icon: Bell },
  { to: "/app/settings", label: "Settings", icon: Settings },
];
