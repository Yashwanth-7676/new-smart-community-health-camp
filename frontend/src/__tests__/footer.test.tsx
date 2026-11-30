import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Footer } from "@/components/layout/Footer";

describe("Footer", () => {
  it("shows the project and developer details with working contact and legal links", () => {
    render(<Footer />);

    expect(
      screen.getByText("Smart Community Health Camp Management System")
    ).toBeInTheDocument();
    expect(screen.getAllByText("Yashwanth N.")).toHaveLength(2);
    expect(
      screen.getByText("Thandavapura Village, Mysuru District, Karnataka, India.")
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /yash991611@gmail\.com/ })).toHaveAttribute(
      "href",
      "mailto:yash991611@gmail.com"
    );

    const quickLinks = within(screen.getByRole("navigation", { name: "Quick links" }));
    expect(quickLinks.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(quickLinks.getByRole("link", { name: "About Our Mission" })).toHaveAttribute(
      "href",
      "/#about"
    );
    expect(
      quickLinks.getByRole("link", { name: "Health Camp Directory" })
    ).toHaveAttribute("href", "/camps");
    expect(quickLinks.getByRole("link", { name: "Member Login" })).toHaveAttribute(
      "href",
      "/auth/login"
    );
    expect(quickLinks.getByRole("link", { name: "Create Account" })).toHaveAttribute(
      "href",
      "/auth/register"
    );
    expect(
      quickLinks.getByRole("link", { name: "3D Visualization Engine" })
    ).toHaveAttribute("href", "/3d-showcase");

    const legalLinks = within(screen.getByRole("navigation", { name: "Legal links" }));
    expect(legalLinks.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/legal/privacy"
    );
    expect(legalLinks.getByRole("link", { name: "Terms & Conditions" })).toHaveAttribute(
      "href",
      "/legal/terms"
    );
  });
});
