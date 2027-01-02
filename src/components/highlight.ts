"use client";

const FLASH_MS = 2500;

/**
 * Scrolls to a section, below any sticky bar, outlines it for a moment and puts the cursor on what needs doing:
 * the first control marked data-step-focus, or else the first empty field.
 */
export function highlightSection(section: Element, options: { offset?: number } = {}): void {
  const top = section.getBoundingClientRect().top + window.scrollY - (options.offset ?? 0) - 12;
  window.scrollTo({ top, behavior: "smooth" });
  section.classList.add("step-highlight");
  window.setTimeout(() => section.classList.remove("step-highlight"), FLASH_MS);

  const marked = section.querySelector<HTMLElement>("[data-step-focus]");
  const empty = [...section.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=checkbox]):not([readonly]), textarea:not([readonly])")].find(
    (field) => field.value.trim() === "" && !field.disabled
  );
  const target = marked ?? empty;
  if (target) {
    target.classList.add("step-focus");
    window.setTimeout(() => target.classList.remove("step-focus"), FLASH_MS);
    target.focus({ preventScroll: true });
  }
}
