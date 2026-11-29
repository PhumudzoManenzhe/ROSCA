"use client";

/**
 * Light and dark are one attribute on <html>; everything else is CSS.
 *
 * This button deliberately keeps no React state. The theme was settled by an
 * inline script in the layout before the first paint, so a component that read
 * it during render would either mismatch the server's markup or show the wrong
 * icon for a frame. Letting CSS choose the icon makes both impossible, and the
 * only thing this file owns is the click.
 */
const STORAGE_KEY = "imali-theme";

/** The browser chrome colour each mode asks for, kept in step with globals.css. */
const CHROME: Record<"dark" | "light", string> = {
  dark: "#070a08",
  light: "#f7f4ec",
};

export function ThemeToggle() {
  function toggle() {
    const root = document.documentElement;
    const next: "dark" | "light" = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = next;

    // A stored choice is what the next page load reads. If storage is blocked
    // the switch still works for this visit rather than throwing mid-click.
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* private browsing, or storage disabled */
    }

    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", CHROME[next]);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="theme-toggle rounded border border-line p-1.5 text-muted transition hover:border-line-2 hover:text-sand"
      aria-label="Switch between dark and light"
      title="Switch between dark and light"
    >
      <svg
        className="icon-sun"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4.2" />
        <path d="M12 2.6v2.1M12 19.3v2.1M2.6 12h2.1M19.3 12h2.1M5.4 5.4l1.5 1.5M17.1 17.1l1.5 1.5M18.6 5.4l-1.5 1.5M6.9 17.1l-1.5 1.5" />
      </svg>
      <svg
        className="icon-moon"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20.4 14.7A8.6 8.6 0 0 1 9.3 3.6 8.7 8.7 0 1 0 20.4 14.7Z" />
      </svg>
    </button>
  );
}