import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PopoverPanel } from "./PopoverPanel";

function renderPanel() {
  return render(
    <PopoverPanel
      ariaLabel="Test Panel"
      trigger={({ triggerProps, triggerRef }) => (
        <button ref={triggerRef} {...triggerProps}>
          Open
        </button>
      )}
    >
      <div>Panel content</div>
    </PopoverPanel>,
  );
}

describe("PopoverPanel", () => {
  it("uses the shared app shadow and a dark-mode boundary", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole("button", { name: "Test Panel" }));
    const panel = screen.getByRole("dialog");
    expect(panel.classList.contains("shadow-card")).toBe(true);
    expect(panel.classList.contains("dark:border-border-strong")).toBe(true);
  });

  it("renders the trigger and hides the panel initially", () => {
    renderPanel();

    expect(screen.getByRole("button", { name: "Test Panel" })).not.toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not steal focus on initial mount", () => {
    const previousActive = document.activeElement;
    renderPanel();

    expect(document.activeElement).toBe(previousActive);
  });

  it("opens the panel with a focusable dialog on trigger click", async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(screen.getByRole("button", { name: "Test Panel" }));

    const dialog = screen.getByRole("dialog", { name: "Test Panel" });
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute("tabindex")).toBe("-1");
  });

  it("closes on Escape and restores focus to the trigger", async () => {
    const user = userEvent.setup();
    renderPanel();

    const trigger = screen.getByRole("button", { name: "Test Panel" });
    await user.click(trigger);
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on outside click without stealing focus", async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(screen.getByRole("button", { name: "Test Panel" }));
    expect(screen.getByRole("dialog")).not.toBeNull();

    await user.click(document.body);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("closes via the close callback and restores focus to the trigger", async () => {
    const user = userEvent.setup();

    render(
      <PopoverPanel
        ariaLabel="Test Panel"
        trigger={({ triggerProps, triggerRef, close }) => (
          <>
            <button ref={triggerRef} {...triggerProps}>
              Open
            </button>
            <button onClick={close}>Close from outside</button>
          </>
        )}
      >
        <div>Panel content</div>
      </PopoverPanel>,
    );

    const trigger = screen.getByRole("button", { name: "Test Panel" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).not.toBeNull();

    await user.click(
      screen.getByRole("button", { name: "Close from outside" }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("shifts an overflowing panel back inside the viewport", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole("button", { name: "Test Panel" }));
    const dialog = screen.getByRole("dialog");
    vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue({
      left: -72,
      right: 250,
      top: 40,
      bottom: 200,
      width: 322,
      height: 160,
      x: -72,
      y: 40,
      toJSON() {
        return {};
      },
    });
    const width = window.innerWidth;
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 390,
    });
    window.dispatchEvent(new Event("resize"));
    expect(dialog.style.transform).toBe("translateX(88px)");
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: width,
    });
  });

  it("toggles the panel on repeated trigger clicks", async () => {
    const user = userEvent.setup();
    renderPanel();

    const trigger = screen.getByRole("button", { name: "Test Panel" });

    await user.click(trigger);
    expect(screen.getByRole("dialog")).not.toBeNull();

    await user.click(trigger);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

it("keeps a conversation receipt inside its scroll boundary in both axes", async () => {
  const user = userEvent.setup();
  const boundary = document.createElement("div");
  vi.spyOn(boundary, "getBoundingClientRect").mockReturnValue({
    left: 100,
    right: 400,
    top: 100,
    bottom: 300,
    width: 300,
    height: 200,
    x: 100,
    y: 100,
    toJSON() {
      return {};
    },
  });
  render(
    <PopoverPanel
      ariaLabel="Bounded receipt"
      boundaryRef={{ current: boundary }}
      trigger={({ triggerProps, triggerRef }) => (
        <button {...triggerProps} ref={triggerRef}>
          Receipt
        </button>
      )}
    >
      Full historical attribution
    </PopoverPanel>,
  );
  await user.click(screen.getByRole("button", { name: "Bounded receipt" }));
  const panel = screen.getByRole("dialog");
  vi.spyOn(panel, "getBoundingClientRect").mockReturnValue({
    left: 280,
    right: 480,
    top: 250,
    bottom: 330,
    width: 200,
    height: 80,
    x: 280,
    y: 250,
    toJSON() {
      return {};
    },
  });
  window.dispatchEvent(new Event("resize"));
  expect(panel.style.transform).toBe("translate(-80px, -30px)");
});
