import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  FileUp,
  LogOut,
  Stethoscope,
} from "lucide-react";

const navItems = [
  { to: "/", label: "Dashboard", icon: BarChart3 },
  { to: "/upload", label: "Upload Material", icon: FileUp },
  { to: "/quiz", label: "Diagnostic Quiz", icon: ClipboardCheck },
  { to: "/gap-report", label: "Gap Report", icon: Activity },
  { to: "/revision-plan", label: "Revision Plan", icon: CalendarClock },
];

export default function Layout({ user, health, onLogout }) {
  const navigate = useNavigate();

  const handleLogout = () => {
    onLogout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <aside className="flex w-full flex-col justify-between border-b border-slate-200 bg-white p-4 md:min-h-screen md:w-64 md:border-r md:border-b-0">
        <div>
          <div className="mb-6 flex items-center gap-2.5 px-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                GapFinder AI
              </h1>
              <p className="text-[11px] font-medium text-slate-500">
                Study Diagnosis Engine
              </p>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="mt-6 space-y-3 border-t border-slate-100 pt-4">
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-600">Backend API</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  health?.status === "ok" ? "text-emerald-600" : "text-amber-600"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    health?.status === "ok" ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {health?.status === "ok" ? "Connected" : "Checking"}
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-slate-400">
              {health?.phase || "Phase 0 - Foundation"}
            </p>
          </div>

          <div className="flex items-center justify-between px-1">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-800">
                {user?.full_name || "Student"}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {user?.email}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 p-6 md:p-8">
        <Outlet />
      </main>
    </div>
  );
}
