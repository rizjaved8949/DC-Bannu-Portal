import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isRedirect } from "@tanstack/react-router";
import { AppStateProvider, useApp } from "@/lib/app-state";
import { Route as LoginRoute } from "@/routes/login";

const destination = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/login-destination", () => ({ getSecureLoginDestination: destination }));
const Login = LoginRoute.options.component as ComponentType;
function RoleProbe() {
  return <output data-testid="current-role">{useApp().role.id}</output>;
}

describe("Preview login cannot bypass authentication", () => {
  beforeEach(() => {
    window.localStorage.clear();
    destination.mockReset();
  });
  afterEach(cleanup);
  it("redirects to the password sign-in service", async () => {
    destination.mockResolvedValue("https://accounts.example/login");
    const beforeLoad = LoginRoute.options.beforeLoad as () => Promise<void>;
    try {
      await beforeLoad();
      throw new Error("Expected a secure-login redirect");
    } catch (error) {
      expect(isRedirect(error)).toBe(true);
      if (isRedirect(error)) expect(error.options.href).toBe("https://accounts.example/login");
    }
  });
  it("offers no officer-role entry when secure sign-in is unavailable", () => {
    render(
      <AppStateProvider>
        <Login />
        <RoleProbe />
      </AppStateProvider>,
    );
    expect(screen.getByText("Sign-in is awaiting activation")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
    expect(screen.getByTestId("current-role")).toHaveTextContent("dc");
  });
});
