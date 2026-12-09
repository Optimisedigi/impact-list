import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIDEBAR_STORAGE_KEY, SidebarProvider, useSidebar } from "../sidebar-context";

function Probe() {
  const { collapsed, setCollapsed } = useSidebar();
  return (
    <button type="button" onClick={() => setCollapsed(!collapsed)}>
      {collapsed ? "collapsed" : "expanded"}
    </button>
  );
}

describe("SidebarProvider", () => {
  // Node's own localStorage global can shadow jsdom's, so use an in-memory one.
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("remembers the collapsed state across visits", () => {
    const first = render(
      <SidebarProvider>
        <Probe />
      </SidebarProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "expanded" }));
    expect(screen.getByRole("button", { name: "collapsed" })).toBeInTheDocument();
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("1");
    first.unmount();

    render(
      <SidebarProvider>
        <Probe />
      </SidebarProvider>,
    );
    expect(screen.getByRole("button", { name: "collapsed" })).toBeInTheDocument();
  });

  it("starts expanded with nothing stored", () => {
    render(
      <SidebarProvider>
        <Probe />
      </SidebarProvider>,
    );
    expect(screen.getByRole("button", { name: "expanded" })).toBeInTheDocument();
  });
});
