import {
  Activity,
  Clapperboard,
  Cloud,
  FolderKanban,
  Link2,
  LogIn,
  LogOut,
  Plus,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";
import { useFirebaseAuth } from "../contexts/FirebaseContext";
import { useSocialAccounts } from "../contexts/SocialAccountsContext";
import logoImg from "../assets/images/bigexplainer_logo_1797785465492.jpg";
import type { AppSection } from "../types/studio";

interface TopNavProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onNewProject: () => void;
}

const NAV_LINKS: Array<{
  id: AppSection;
  label: string;
  mobileLabel: string;
  icon: typeof Clapperboard;
}> = [
  { id: "shorts", label: "Shorts 60", mobileLabel: "Shorts", icon: Clapperboard },
  { id: "studio", label: "Editor", mobileLabel: "Editor", icon: SlidersHorizontal },
  { id: "dashboard", label: "Projects", mobileLabel: "Projects", icon: FolderKanban },
  { id: "characters", label: "Character", mobileLabel: "JAVI", icon: UserRound },
  { id: "diagnostics", label: "Agent Monitor", mobileLabel: "Monitor", icon: Activity },
];

export function TopNav({
  activeSection,
  onSelectSection,
  onNewProject,
}: TopNavProps) {
  const { user, authReady, authBusy, signIn, signOut } = useFirebaseAuth();
  const { connectedCount, openModal } = useSocialAccounts();

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#e3e4df]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-[52px] md:h-14 flex items-center justify-between gap-3 md:gap-6">
          <button
            type="button"
            onClick={() => onSelectSection("shorts")}
            title="Go to 2BigExplainer Home"
            className="inline-flex items-center gap-2 text-base sm:text-lg font-display font-bold tracking-tight text-[#121316] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] rounded"
          >
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg overflow-hidden shrink-0 inline-flex items-center justify-center bg-[#121316]">
              <img
                src={logoImg}
                alt="2BigExplainer logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.95]"
              />
            </span>
            <span>2BigExplainer</span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 lg:gap-7"
          >
            {NAV_LINKS.map((link) => {
              const active = activeSection === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => onSelectSection(link.id)}
                  title={`Switch to ${link.label} view`}
                  className={`relative py-4 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] ${
                    active
                      ? "text-[#121316]"
                      : "text-[#6e737d] hover:text-[#121316]"
                  }`}
                >
                  {link.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#15803d]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={openModal}
              title={
                connectedCount > 0
                  ? `${connectedCount} social account${connectedCount > 1 ? "s" : ""} connected — Manage TikTok & Facebook`
                  : "Connect your own TikTok and Facebook Page accounts"
              }
              aria-label="Connect TikTok and Facebook accounts"
              className="relative min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#4a4e57] hover:text-[#121316] hover:bg-[#f1f2ef] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
              <span className="hidden sm:inline">Accounts</span>
              {connectedCount > 0 && (
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-[#15803d]"
                />
              )}
            </button>

            {authReady &&
              (user ? (
                <div
                  className="inline-flex items-center gap-1.5 text-xs text-[#4a4e57]"
                  title={`Cloud synchronization active: Signed in as ${user.email || user.displayName || "Google user"}`}
                >
                  <Cloud className="w-3.5 h-3.5 text-[#15803d] shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline max-w-[132px] truncate font-medium text-[#121316]">
                    {user.displayName || user.email || "Cloud synced"}
                  </span>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => signOut()}
                    title={`Signed in as ${user.email || "Google user"} — Click to sign out`}
                    aria-label="Sign out"
                    className="p-1.5 rounded-md text-[#6e737d] hover:text-[#121316] hover:bg-[#f1f2ef] transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => signIn()}
                  title="Sign in with Google account for cloud synchronization and cross-device sync"
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#4a4e57] hover:text-[#121316] hover:bg-[#f1f2ef] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#15803d]" aria-hidden="true" />
                  <span>{authBusy ? "Signing in..." : "Sign in"}</span>
                </button>
              ))}

            <button
              type="button"
              onClick={onNewProject}
              title="Create a new short or long-form video project (30s to 15 min)"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white bg-[#121316] hover:bg-[#26282e] rounded-lg transition-[background-color,transform] duration-150 hover:-translate-y-px active:translate-y-px active:scale-[0.985] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] focus-visible:ring-offset-2"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">New Video</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile thumb-zone bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#e3e4df] grid grid-cols-5 h-14 pb-safe"
      >
        {NAV_LINKS.map((link) => {
          const active = activeSection === link.id;
          const Icon = link.icon;
          return (
            <button
              key={link.id}
              type="button"
              onClick={() => onSelectSection(link.id)}
              title={`Switch to ${link.label} view`}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#15803d] ${
                active ? "text-[#15803d] font-semibold" : "text-[#6e737d]"
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
              <span className="truncate max-w-full px-1">{link.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

