import { Plus } from "lucide-react";
import type { AppSection } from "../types/studio";

interface TopNavProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onNewProject: () => void;
}

const NAV_LINKS: Array<{ id: AppSection; label: string }> = [
  { id: "dashboard", label: "Projects" },
  { id: "studio", label: "Studio" },
  { id: "characters", label: "Characters" },
  { id: "diagnostics", label: "Diagnostics" },
  { id: "guide", label: "Guide" },
];

export function TopNav({
  activeSection,
  onSelectSection,
  onNewProject,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onSelectSection("dashboard")}
          className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          Stickman AI Studio
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_LINKS.map((link) => {
            const active = activeSection === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => onSelectSection(link.id)}
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? "text-slate-900"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {link.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Video</span>
          </button>
        </div>
      </div>

      {/* Mobile horizontal nav */}
      <div className="flex md:hidden border-t border-slate-100 px-4 overflow-x-auto gap-5">
        {NAV_LINKS.map((link) => {
          const active = activeSection === link.id;
          return (
            <button
              key={link.id}
              type="button"
              onClick={() => onSelectSection(link.id)}
              className={`py-2.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                active
                  ? "border-blue-600 text-slate-900"
                  : "border-transparent text-slate-500"
              }`}
            >
              {link.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
