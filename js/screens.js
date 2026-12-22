// What each screen says aloud, and when its buttons start working.

/** A screen the player didn't ask for ignores presses for this long. */
export const LOCK_SEC = 0.8;

/** True while a tap was more likely meant for the screen before. */
export const locked = (screen, sec) =>
  ["show", "miss", "end"].includes(screen) && sec < LOCK_SEC;

/** The words for a screen reader, since the canvas can't be read. */
export function spoken(screen, night) {
  switch (screen) {
    case "lot":
      return "The lot is open. Cooking needs a touch screen or a mouse.";
    case "show":
      return "You made doors! Tonight's show is on.";
    case "miss":
      return `$${night.shortBy} short. Doors closed without you.`;
    case "end":
      return "1 show down. Keep the tour going.";
    default:
      return "";
  }
}
