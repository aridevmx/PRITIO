// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LogoLoader } from "@/components/LogoLoader";
import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";
import { WorkspaceProvider, useWorkspace } from "@/features/workspaces/WorkspaceProvider";

const mocks = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  unsubscribe: vi.fn(),
  fetchProfile: vi.fn(),
  upsertProfile: vi.fn(),
  listWorkspaces: vi.fn(),
  listMembers: vi.fn(),
  rpc: vi.fn(),
  removeChannel: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { onAuthStateChange: mocks.onAuthStateChange },
    rpc: mocks.rpc,
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: mocks.removeChannel,
  },
}));
vi.mock("@/features/auth/api", () => ({
  fetchProfile: mocks.fetchProfile,
  upsertProfile: mocks.upsertProfile,
}));
vi.mock("@/features/workspaces/api", () => ({
  listWorkspaces: mocks.listWorkspaces,
  listMembers: mocks.listMembers,
  deleteWorkspace: vi.fn(),
  leaveWorkspace: vi.fn(),
}));
vi.mock("@/lib/desktop", () => ({ isDesktop: () => false }));
vi.mock("@/lib/native", () => ({ isNative: () => false }));

function WorkspaceScreen() {
  const { currentWorkspace, loading } = useWorkspace();
  return <span>{loading ? "Cargando espacio" : currentWorkspace?.name}</span>;
}

function StartupScreen() {
  const { loading, user } = useAuth();
  if (loading) return <span>Cargando sesion</span>;
  if (!user) return <span>Iniciar sesion</span>;
  return <WorkspaceProvider key={user.id}><WorkspaceScreen /></WorkspaceProvider>;
}

describe("app startup", () => {
  let host: HTMLDivElement;
  let root: Root;
  let deliverAuthEvent: (event: AuthChangeEvent, session: Session | null) => unknown;
  let dispatchingAuth: boolean;
  const profile = { id: "user-1" };
  const workspace = { id: "workspace-1", name: "Personal" };
  const session: Session = {
    access_token: "initial",
    refresh_token: "refresh",
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id: profile.id,
      aud: "authenticated",
      email: "qa@example.test",
      app_metadata: {},
      user_metadata: { full_name: "QA" },
      created_at: "2026-01-01",
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    localStorage.clear();
    dispatchingAuth = false;
    mocks.onAuthStateChange.mockImplementation((callback) => {
      deliverAuthEvent = callback;
      return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
    });
    mocks.fetchProfile.mockImplementation(async () => {
      expect(dispatchingAuth).toBe(false);
      return profile;
    });
    mocks.listWorkspaces.mockImplementation(async () => {
      expect(dispatchingAuth).toBe(false);
      return [workspace];
    });
    mocks.listMembers.mockResolvedValue([{ userId: profile.id, role: "owner" }]);
    mocks.removeChannel.mockResolvedValue("ok");
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root.render(<MemoryRouter><AuthProvider><StartupScreen /></AuthProvider></MemoryRouter>);
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function emit(event: AuthChangeEvent, nextSession: Session | null) {
    await act(async () => {
      dispatchingAuth = true;
      try {
        // A Promise here can hold the Auth lock while a Supabase query waits on it.
        expect(deliverAuthEvent(event, nextSession)).toBeUndefined();
      } finally {
        dispatchingAuth = false;
      }
    });
  }

  it("loads a saved session and workspace without doing I/O in the auth callback", async () => {
    expect(host.textContent).toBe("Cargando sesion");
    await emit("INITIAL_SESSION", session);
    expect(host.textContent).toBe("Personal");
    expect(mocks.fetchProfile).toHaveBeenCalledTimes(1);
    expect(mocks.listWorkspaces).toHaveBeenCalledTimes(1);

    await emit("TOKEN_REFRESHED", { ...session, access_token: "updated" });
    expect(host.textContent).toBe("Personal");
    expect(mocks.listWorkspaces).toHaveBeenCalledTimes(1);

    await emit("SIGNED_OUT", null);
    expect(host.textContent).toBe("Iniciar sesion");
  });

  it("creates a profile and personal workspace when signing in for the first time", async () => {
    mocks.fetchProfile.mockResolvedValueOnce(null);
    mocks.upsertProfile.mockResolvedValueOnce(profile);
    mocks.listWorkspaces.mockResolvedValueOnce([]);
    mocks.rpc.mockResolvedValueOnce({ error: null });

    await emit("INITIAL_SESSION", null);
    expect(host.textContent).toBe("Iniciar sesion");
    expect(mocks.fetchProfile).not.toHaveBeenCalled();

    await emit("SIGNED_IN", session);
    expect(mocks.upsertProfile).toHaveBeenCalledWith(profile.id, {
      email: "qa@example.test",
      full_name: "QA",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("create_workspace", {
      p_name: "Personal",
      p_type: "personal",
      p_user_id: profile.id,
    });
    expect(host.textContent).toBe("Personal");
  });
  it("shows real progress after 1.5 seconds and offers a retry after 12 seconds", () => {
    vi.useFakeTimers();
    const startedAt = Date.now();
    act(() => root.render(<LogoLoader stage="session" startedAt={startedAt} />));
    expect(host.querySelector('[role="progressbar"]')).toBeNull();

    act(() => vi.advanceTimersByTime(1_500));
    expect(host.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("0");

    act(() => vi.advanceTimersByTime(5_000));
    expect(host.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("0");

    act(() => root.render(<LogoLoader stage="members" startedAt={startedAt} />));
    expect(host.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("75");
    expect(host.querySelector("button")).toBeNull();

    act(() => vi.advanceTimersByTime(5_500));
    expect(host.querySelector("button")?.textContent).toBe("Reintentar");
  });
});
