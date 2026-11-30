import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { facilities, statusOf, isReported } from "@/data/mock";
import { districtSummary, pct } from "@/lib/metrics";
import { AppStateProvider } from "@/lib/app-state";
import { DailyReporting } from "@/components/dcms/overview/daily-reporting";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

describe("Understandable daily reporting", () => {
  beforeEach(() => {
    window.localStorage.clear();
    HTMLElement.prototype.scrollTo = vi.fn();
  });
  afterEach(cleanup);
  it("distinguishes received, accepted, rejected and outstanding facilities without changing totals", () => {
    render(
      <AppStateProvider>
        <DailyReporting facilities={facilities} />
      </AppStateProvider>,
    );
    // The figures are read from the register itself, so the test keeps checking the
    // split between outcomes rather than a snapshot of one day's counts.
    const summary = districtSummary(facilities, statusOf);
    const accepted = summary.reported - summary.rejected;
    const outstanding = summary.total - summary.reported;
    expect(summary.reported).toBe(facilities.filter((f) => isReported(statusOf(f.id))).length);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(
      `${summary.reported} of ${summary.total} facilities have reported`,
    );
    expect(
      screen.getByRole("img", {
        name: `${pct(summary.reported, summary.total, 0)}% of expected facilities have reported`,
      }),
    ).toBeInTheDocument();
    const acceptedLink = screen.getByRole("link", { name: /Accepted by the server/ });
    expect(within(acceptedLink).getByText(String(accepted))).toBeInTheDocument();
    expect(
      within(acceptedLink).getByText(
        new RegExp(`${summary.pending} of these still need officer verification`),
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("link", { name: /Need correction/ })).getByText(
        String(summary.rejected),
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("link", { name: /Not received yet/ })).getByText(String(outstanding)),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(
          `${facilities.length - summary.total} closed or non-functional schools excluded`,
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Each square is one facility/)).not.toBeInTheDocument();
  });
  it("handles an empty role/filter scope without invalid percentages or negative counts", () => {
    render(
      <AppStateProvider>
        <DailyReporting facilities={[]} />
      </AppStateProvider>,
    );
    expect(screen.getByText("No reports expected for this selection")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });
});
