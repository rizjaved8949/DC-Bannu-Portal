import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SecureLogin } from "@/live/components";
import { LiveAuthContext } from "@/live/auth-context";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useRouterState: () => ({}),
}));

function showLogin(configured = true) {
  return render(
    <LiveAuthContext.Provider value={{ configured, principal: null, error: null }}>
      <SecureLogin />
    </LiveAuthContext.Provider>,
  );
}
afterEach(cleanup);

describe("password sign-in categories", () => {
  it.each(["Deputy Commissioner", "Male Office", "Female Office", "School", "Hospital"])(
    "requires credentials for %s",
    (name) => {
      showLogin();
      const tab = screen.getByRole("tab", { name });
      fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
      expect(tab).toHaveAttribute("aria-selected", "true");
      expect(screen.getByLabelText("Username")).toBeRequired();
      const password = screen.getByLabelText("Password");
      expect(password).toHaveAttribute("type", "password");
      expect(password).toBeRequired();
      expect(password.closest("form")!.checkValidity()).toBe(false);
      expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    },
  );

  it("keeps credentials while changing tabs and never submits a chosen role or tenant", () => {
    showLogin();
    const username = screen.getByLabelText("Username");
    const password = screen.getByLabelText("Password");
    fireEvent.change(username, { target: { value: "test-operator" } });
    fireEvent.change(password, { target: { value: "test-only-password" } });
    fireEvent.mouseDown(screen.getByRole("tab", { name: "School" }), {
      button: 0,
      ctrlKey: false,
    });
    expect(username).toHaveValue("test-operator");
    expect(password).toHaveValue("test-only-password");
    const form = password.closest("form")!;
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/api/auth/login");
    expect([...new FormData(form).keys()]).toEqual(["username", "password"]);
  });

  it("does not enable sign-in through a tab when server configuration is unavailable", () => {
    showLogin(false);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Hospital" }), {
      button: 0,
      ctrlKey: false,
    });
    expect(screen.getByRole("button", { name: "Sign in to my workspace" })).toBeDisabled();
    expect(screen.getByLabelText("Password")).toBeDisabled();
  });
});
