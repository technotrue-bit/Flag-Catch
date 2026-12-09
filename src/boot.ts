/**
 * Starts the game. On TrueAIGaming's play page the page's copy of the save is put back first (see mirror.ts), so
 * everything the game reads at start up is already there. The loading screen from index.html stays up meanwhile.
 */
import { bootText, loading } from "./loading";
import { startMirror } from "./mirror";

startMirror("flag-catch")
  .catch(() => {
    // Without the page's copy the game still starts, with what this browser kept.
  })
  .then(() => {
    // The page's copy may have brought back a kept match.
    let kept = false;
    try {
      kept = (localStorage.getItem("flagcatch.match") ?? "").startsWith("FC2:");
    } catch {
      // Storage refused: nothing kept.
    }
    loading.show(bootText(kept));
    return import("./main");
  });
