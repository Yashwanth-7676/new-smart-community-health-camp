import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Dialog } from "@/components/feedback/Dialog";
import { Tabs } from "@/components/layout/Tabs";

describe("Step 20 Accessibility & UI Security Controls", () => {
  it("supports WAI-ARIA roving tabindex and keyboard arrow navigation on Tabs", () => {
    const onChange = vi.fn();
    render(
      <Tabs
        ariaLabel="Audit Sections"
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "camps", label: "Health Camps" },
          { id: "reports", label: "Reports" },
        ]}
        activeId="overview"
        onChange={onChange}
      />
    );

    const overviewTab = screen.getByRole("tab", { name: "Overview" });
    const campsTab = screen.getByRole("tab", { name: "Health Camps" });
    const reportsTab = screen.getByRole("tab", { name: "Reports" });

    expect(overviewTab).toHaveAttribute("tabindex", "0");
    expect(campsTab).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(overviewTab, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("camps");

    fireEvent.keyDown(overviewTab, { key: "End" });
    expect(onChange).toHaveBeenCalledWith("reports");

    fireEvent.keyDown(reportsTab, { key: "Home" });
    expect(onChange).toHaveBeenCalledWith("overview");
  });

  it("renders Dialog with unique accessible labelling, modal semantics, and Escape close", () => {
    const onClose = vi.fn();
    render(
      <Dialog
        open
        onClose={onClose}
        title="Confirm Audit Policy"
        description="Verify security controls before continuing."
      >
        <button type="button">Action</button>
      </Dialog>
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const labelledBy = dialog.getAttribute("aria-labelledby");
    const describedBy = dialog.getAttribute("aria-describedby");
    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).toHaveTextContent(
      "Confirm Audit Policy"
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("communicates medical status via explicit text rather than color alone", () => {
    render(<StatusBadge label="Urgent Triage" tone="amber" />);
    expect(screen.getByText("Urgent Triage")).toBeInTheDocument();
  });
});
