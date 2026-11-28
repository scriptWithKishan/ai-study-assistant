import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CitationPill } from "../src/components/CitationPill";

afterEach(() => {
  cleanup();
});

describe("CitationPill", () => {
  it("renders source filename and tabular page number as static pill when no onClick is passed", () => {
    render(
      <CitationPill
        sourceName="Thermodynamics_Notes.pdf"
        pageNumber={14}
        sectionHeading="2.3 Carnot Cycle"
      />
    );

    expect(screen.getByText("Thermodynamics_Notes.pdf")).toBeTruthy();
    const pageEl = screen.getByText("p.14");
    expect(pageEl.className).toContain("tabular-nums");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders accessible button and invokes onClick when interactive", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <CitationPill
        sourceName="Course_Syllabus.pdf"
        pageNumber={2}
        chunkId="chunk-42"
        onClick={onClick}
      />
    );

    const button = screen.getByRole("button", {
      name: /Source: Course_Syllabus\.pdf, page 2/i,
    });
    expect(button.getAttribute("data-chunk-id")).toBe("chunk-42");

    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
