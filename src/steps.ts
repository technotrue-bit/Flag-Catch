/**
 * Long work in short steps.
 *
 * Opening the game builds an island, every animal and every shader: seconds of work on a phone. Done in one go, the
 * browser can do nothing else meanwhile, and on TrueAIGaming.com that isn't only the game: phones and Safari may run the
 * game's frame and the page round it in one process, so the whole page froze until the game was up.
 *
 * Work written as a generator stops at each `yield`. `finish` runs it straight through, for when a loading screen covers
 * a match being built; `breathing` lets the browser draw and answer taps at every stop.
 */
export type Steps<T> = Generator<void, T, void>;

/** Runs the work straight through. */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** Runs the work, giving the browser a turn at every step. */
export async function breathing<T>(steps: Steps<T>, turn: () => Promise<void> = browserTurn): Promise<T> {
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
    await turn();
  }
}

/** One turn of the event loop. A message rather than a timer: browsers hold a timer back 4 ms or more, and far longer in a frame out of view. */
export function browserTurn(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });
}

/**
 * A turn that also waits for the graphics chip to finish what it has been handed. Shaders handed over faster than it
 * builds them pile up, and the first thing that has to wait for it then holds the whole page until the pile is gone.
 */
export async function graphicsTurn(gl: WebGL2RenderingContext, longest = 1000): Promise<void> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const until = performance.now() + longest;
  await browserTurn();
  // (No fence: the 3D view is gone, and the game deals with that once it's up.)
  while (fence && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() < until) await new Promise((r) => setTimeout(r, 4));
  gl.deleteSync(fence);
}

/** Keeps key presses from the game until the returned function is called: between steps it is only half set up. */
export function holdKeys(target: EventTarget = window): () => void {
  const stop = (e: Event) => e.stopImmediatePropagation();
  target.addEventListener("keydown", stop, true);
  return () => target.removeEventListener("keydown", stop, true);
}
