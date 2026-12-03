// Puts focus back on an element. A refresh may have removed or disabled it: a
// moved card is mounted again in its new column. Then the control with the same
// data-focus-key gets focus, or else the first usable data-focus-fallback
// element.
export function restoreFocus(element: HTMLElement) {
  const usable = (e: Element) => e.isConnected && !e.matches(":disabled");
  const key = element.dataset.focusKey;
  const target = usable(element)
    ? element
    : ([...document.querySelectorAll<HTMLElement>("[data-focus-key]")].find(
        (e) => key !== undefined && e.dataset.focusKey === key,
      ) ??
      [...document.querySelectorAll<HTMLElement>("[data-focus-fallback]")].find(
        usable,
      ));
  target?.focus();
}
