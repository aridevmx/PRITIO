import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, Navigate, useLocation } from "react-router-dom";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";
import { useViewPrefs } from "@/lib/viewPrefs";
import { useIsDesktop } from "@/lib/useMediaQuery";
import { cn } from "@/lib/utils";
import { Sidebar } from "@/components/layout/Sidebar";
import { UserMenu } from "@/components/layout/UserMenu";
import { MemberPresenceStack } from "@/components/layout/MemberPresenceStack";
import { TourOverlay, hasTourBeenSeen } from "@/features/tour/TourOverlay";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { NotificationToastHost } from "@/features/notifications/NotificationToastHost";
import { PendingInvitationsPopover } from "@/features/invitations/PendingInvitationsPopover";
import { PushNotificationInit } from "@/features/pushNotifications/PushNotificationInit";
import { UpgradeHost } from "@/features/billing/UpgradeHost";
import { SpaceView } from "@/features/spaces/SpaceView";
import { useAuth } from "@/features/auth/AuthProvider";
import { useBilling } from "@/features/billing/BillingProvider";
import { spacesForWorkspaceType, spacePath, SLUG_TO_SPACE } from "@/features/spaces/spaces";
import type { SpaceKey } from "@/features/spaces/spaces";
import type { ViewKey } from "@/components/layout/ViewTabs";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { GlobalFAB } from "@/components/layout/GlobalFAB";
import { globalViewFromPath, globalViewPath, type GlobalViewKey } from "@/components/layout/globalNav";
import { InboxView } from "@/features/inbox/InboxView";
import { MiDiaView } from "@/features/home/MiDiaView";
import { GlobalSearch } from "@/components/layout/GlobalSearch";
import { RightWidgetPanel } from "@/components/layout/RightWidgetPanel";
import { AppIcon } from "@/components/AppIcon";
import { CalendarBlank, List } from "@phosphor-icons/react";
import { onAppEvent, emitAppEvent } from "@/lib/appEvents";
import { QuadrantsView } from "@/features/tasks/QuadrantsView";
import { AddTaskDialog } from "@/features/tasks/AddTaskDialog";
import { ProjectsGlobalView } from "@/features/projects/ProjectsGlobalView";
import { DocsGlobalView } from "@/features/docs/DocsGlobalView";
import { StatsGlobalView } from "@/features/stats/StatsGlobalView";
import { CalendarGlobalView } from "@/features/calendar/CalendarGlobalView";
import { WorkspaceSelector } from "@/components/layout/WorkspaceSelector";
import { NOTES_AND_BILLING_ENABLED } from "@/lib/featureAvailability";

const LAST_ROUTE_KEY = "pritio:lastRoute";

function baseViewsFor(_workspaceType: string, _space: SpaceKey): ViewKey[] {
  void _workspaceType;
  void _space;
  const views: ViewKey[] = ["cuadrantes", "plan", "kanban", "calendario", "docs", "indicadores"];
  return NOTES_AND_BILLING_ENABLED ? views : views.filter((view) => view !== "docs");
}

export function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ space?: string; view?: string }>();
  const { currentWorkspace, workspaces, profile } = useWorkspace();
  const { hasFeature } = useBilling();
  const { signOut } = useAuth();
  const { hiddenViews } = useViewPrefs();
  const isDesktop = useIsDesktop();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const mobileSidebarOpen = sidebarOpen && !isDesktop;
  const wasMobileSidebarOpen = useRef(false);
  const sidebarTrigger = useRef<HTMLButtonElement>(null);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [calendarDate, setCalendarDate] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [workspaceSelectorOpen, setWorkspaceSelectorOpen] = useState(false);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  useLayoutEffect(() => {
    if (wasMobileSidebarOpen.current && !mobileSidebarOpen && !isDesktop) {
      sidebarTrigger.current?.focus({ preventScroll: true });
    }
    wasMobileSidebarOpen.current = mobileSidebarOpen;
  }, [isDesktop, mobileSidebarOpen]);

  useEffect(() => {
    if (isDesktop && sidebarOpen) closeSidebar();
  }, [closeSidebar, isDesktop, sidebarOpen]);

  useEffect(() => {
    try {
      const path = location.pathname + location.search;
      if (path && path !== "/" && path !== "/auth" && path !== "/auth/callback" && path !== "/reset-password") {
        localStorage.setItem(LAST_ROUTE_KEY, path);
      }
    } catch {
      /* ignore */
    }
  }, [location.pathname, location.search]);

  const globalView = globalViewFromPath(location.pathname);
  const isGlobal = globalView !== null;

  const workspaceType = currentWorkspace?.type ?? "personal";
  const validSpaces: SpaceKey[] = useMemo(
    () =>
      currentWorkspace
        ? spacesForWorkspaceType(currentWorkspace.type).map((s) => s.key)
        : ["personal"],
    [currentWorkspace],
  );

  // IDs de todos los workspaces del mismo tipo que el actual (vistas agregadas).
  const workspaceIds = useMemo(() => {
    if (!currentWorkspace) return [];
    return workspaces
      .filter((w) => w.type === currentWorkspace.type)
      .map((w) => w.id);
  }, [currentWorkspace, workspaces]);

  const activeSpace = params.space ? SLUG_TO_SPACE[params.space] : undefined;

  // Ruta del primer espacio del workspace actual: destino para "/" y para
  // slugs inválidos (evita el Navigate a sí mismo, que dejaba la app en blanco).
  const defaultSpacePath = useMemo(() => {
    if (!currentWorkspace) return null;
    const first = spacesForWorkspaceType(currentWorkspace.type)[0]?.key ?? "personal";
    return spacePath(first);
  }, [currentWorkspace]);

  const tabsForSpace = useCallback(
    (space: SpaceKey) => {
      return baseViewsFor(workspaceType, space)
        .filter((v) => !hiddenViews.includes(v))
        .filter((v) => v !== "plan" || hasFeature("plan_view"))
        .filter((v) => v !== "kanban" || hasFeature("board_view"));
    },
    [workspaceType, hiddenViews, hasFeature],
  );

  const availableTabs = useMemo(
    () => (activeSpace ? tabsForSpace(activeSpace) : []),
    [activeSpace, tabsForSpace],
  );

  const viewParam = params.view as ViewKey | undefined;

  useEffect(() => {
    if (
      viewParam &&
      activeSpace &&
      (tabsForSpace(activeSpace) as string[]).includes(viewParam) === false &&
      validSpaces.includes(activeSpace)
    ) {
      navigate(spacePath(activeSpace, "cuadrantes"), { replace: true });
    }
  }, [viewParam, activeSpace, validSpaces, tabsForSpace, navigate]);

  const handleNavigateToCalendar = useCallback(
    (dateStr: string) => {
      if (!activeSpace || isGlobal) return;
      setRightPanelOpen(false);
      setCalendarDate(dateStr);
      navigate(spacePath(activeSpace, "calendario"));
    },
    [activeSpace, isGlobal, navigate],
  );

  useEffect(() => {
    if (currentWorkspace && !hasTourBeenSeen()) {
      const t = setTimeout(() => setTourOpen(true), 800);
      return () => clearTimeout(t);
    }
  }, [currentWorkspace]);

  useEffect(() => {
    return onAppEvent("pritio:startTour", () => setTourOpen(true));
  }, []);

  const handleGlobalViewChange = useCallback(
    (key: GlobalViewKey) => {
      navigate(globalViewPath(key));
      closeSidebar();
    },
    [closeSidebar, navigate],
  );

  const handleCreateTask = useCallback((trigger?: HTMLElement) => {
    emitAppEvent("pritio:create-task", { trigger, fromInbox: globalView === "inbox" });
  }, [globalView]);

  // Cmd+K global shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!mobileSidebarOpen && (e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        handleCreateTask();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleCreateTask, mobileSidebarOpen]);

  if (globalView === "docs" && !NOTES_AND_BILLING_ENABLED) {
    return <Navigate to="/inbox" replace />;
  }

  if (!isGlobal) {
    if (!activeSpace || !validSpaces.includes(activeSpace)) {
      if (defaultSpacePath && location.pathname !== defaultSpacePath) {
        return <Navigate to={defaultSpacePath} replace />;
      }
      return null;
    }
  }

  const activeView: ViewKey =
    viewParam && (availableTabs as string[]).includes(viewParam) ? viewParam : "cuadrantes";

  const handleViewChange = (key: ViewKey) => {
    if (activeSpace) navigate(spacePath(activeSpace, key));
  };

  const renderMain = () => {
    if (isGlobal && globalView) {
      switch (globalView) {
        case "inbox":
          return <InboxView key={currentWorkspace?.id} />;
        case "mi-dia":
          return <MiDiaView />;
        case "cuadrantes":
          return <QuadrantsView workspaceIds={workspaceIds} />;
        case "calendario":
          return <CalendarGlobalView workspaceIds={workspaceIds} />;
        case "proyectos":
          return <ProjectsGlobalView workspaceIds={workspaceIds} />;
        case "docs":
          return <DocsGlobalView workspaceIds={workspaceIds} />;
        case "indicadores":
          return <StatsGlobalView workspaceIds={workspaceIds} />;
      }
    }
    return (
      <SpaceView
        space={activeSpace!}
        view={activeView}
        onViewChange={handleViewChange}
        calendarDate={calendarDate}
      />
    );
  };

  return (
    <div className="flex h-screen overflow-hidden bg-surface-muted">
      <Sidebar
        globalView={isGlobal ? globalView : null}
        onGlobalViewChange={handleGlobalViewChange}
        isDesktop={isDesktop}
        isOpen={mobileSidebarOpen}
        onClose={closeSidebar}
        onCreateTask={(trigger) => handleCreateTask(trigger ?? sidebarTrigger.current ?? undefined)}
      />

      <PushNotificationInit />
      <NotificationToastHost />
      {NOTES_AND_BILLING_ENABLED && <UpgradeHost />}
      <AddTaskDialog />
      <TourOverlay open={tourOpen} onClose={() => setTourOpen(false)} />
      <div
        inert={mobileSidebarOpen}
        className={cn(
          "relative z-0 flex flex-1 flex-col overflow-hidden lg:static lg:z-auto",
          mobileSidebarOpen && "[&_[data-quick-capture]]:hidden",
        )}
      >
        <header className="sticky top-0 z-60 flex h-14 items-center gap-3 border-b border-line/70 bg-surface/75 px-4 backdrop-blur-xl lg:px-6">
          <button
            ref={sidebarTrigger}
            onClick={() => {
              setWorkspaceSelectorOpen(false);
              setRightPanelOpen(false);
              setSidebarOpen(true);
            }}
            aria-label="Abrir menú"
            aria-expanded={mobileSidebarOpen}
            aria-controls="app-sidebar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pritio-blue/40 lg:hidden"
          >
            <AppIcon glyph={List} size="xl" />
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {currentWorkspace && (
              <WorkspaceSelector
                currentWorkspace={currentWorkspace}
                workspaces={workspaces}
                isOpen={workspaceSelectorOpen}
                onClose={() => setWorkspaceSelectorOpen(false)}
                onOpenChange={setWorkspaceSelectorOpen}
              />
            )}
          </div>

          {isGlobal && globalView !== "inbox" && (
            <div className="hidden w-full max-w-md flex-1 lg:block">
              <GlobalSearch />
            </div>
          )}

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => setRightPanelOpen((v) => !v)}
              aria-label="Alternar calendario y utilidades"
              title="Calendario y utilidades"
              aria-pressed={rightPanelOpen}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pritio-blue/40"
            >
              <span className="relative grid h-6 w-6 place-items-center">
                <AppIcon glyph={CalendarBlank} size="xl" />
                <span className="absolute right-0 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-pritio-purple px-1 text-[9px] font-bold text-white">
                  {new Date().getDate()}
                </span>
              </span>
            </button>
            <PendingInvitationsPopover />
            <NotificationBell />
            <MemberPresenceStack
              workspaceId={currentWorkspace?.id ?? null}
              profileId={profile?.id ?? null}
            />
            {profile && (
              <UserMenu profile={profile} onSignOut={signOut}>
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt=""
                    className="h-7 w-7 cursor-pointer rounded-full object-cover ring-1 ring-line/70 transition group-hover:ring-2 group-hover:ring-pritio-purple/40"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      target.style.display = "none";
                      const fallback = target.nextElementSibling;
                      if (fallback) (fallback as HTMLElement).classList.remove("hidden");
                    }}
                  />
                ) : null}
                <div className={`flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-pritio-purple to-pritio-blue text-[11px] font-bold text-white shadow-sm transition group-hover:ring-2 group-hover:ring-pritio-purple/40 ${
                  profile.avatarUrl ? "hidden" : ""
                }`}>
                  {profile.fullName?.charAt(0)?.toUpperCase() ?? profile.email.charAt(0).toUpperCase()}
                </div>
              </UserMenu>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-x-hidden overflow-y-auto pb-24 lg:pb-0" data-pritio-scroll-root>
          {renderMain()}
        </main>

        {!mobileSidebarOpen && <MobileBottomNav />}
        {!mobileSidebarOpen && globalView !== "inbox" && <GlobalFAB globalView={globalView} />}
      </div>

      <RightWidgetPanel
        open={rightPanelOpen}
        onClose={() => setRightPanelOpen(false)}
        space={activeSpace ?? null}
        onNavigateToCalendar={handleNavigateToCalendar}
      />
    </div>
  );
}
