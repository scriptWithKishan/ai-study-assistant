import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RagStageExplainerModal } from "../src/components/RagStageExplainerModal";

afterEach(() => {
  cleanup();
});

describe("RagStageExplainerModal", () => {
  it("does not render dialog when open is false", () => {
    render(<RagStageExplainerModal open={false} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders Stage A and Stage B RAG separation details when open", () => {
    render(<RagStageExplainerModal open={true} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText(/How Stage A & Stage B RAG Separation Works/i)).toBeTruthy();
    expect(screen.getByText(/rag\/retrieval\.py/i)).toBeTruthy();
    expect(screen.getByText(/rag\/generation\.py/i)).toBeTruthy();
    expect(screen.getByText(/insufficient_material = true/i)).toBeTruthy();
  });

  it("calls onClose on close button click and Escape key", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<RagStageExplainerModal open={true} onClose={onClose} />);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Close modal" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("restores trigger focus on close, traps Tab navigation, and ignores parent onClose identity changes", async () => {
    const user = userEvent.setup();
    const trigger = document.createElement("button");
    trigger.textContent = "Open";
    document.body.appendChild(trigger);
    trigger.focus();

    const { rerender } = render(<RagStageExplainerModal open={true} onClose={() => {}} />);

    const closeBtn = screen.getByRole("button", { name: "Close modal" });
    const gotItBtn = screen.getByRole("button", { name: "Got it" });
    expect(document.activeElement).toBe(closeBtn);

    await user.tab();
    expect(document.activeElement).toBe(gotItBtn);

    // Re-render with a fresh onClose callback identity: focus must stay on "Got it"
    rerender(<RagStageExplainerModal open={true} onClose={() => {}} />);
    expect(document.activeElement).toBe(gotItBtn);

    // Tab wraps from last focusable button back to first
    await user.tab();
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab wraps from first back to last
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(gotItBtn);

    // Closing restores focus to the trigger button
    rerender(<RagStageExplainerModal open={false} onClose={() => {}} />);
    expect(document.activeElement).toBe(trigger);

    trigger.remove();
  });
});
