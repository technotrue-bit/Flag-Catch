/**
 * Run before every test file (see vite.config.ts).
 *
 * The full-match tests are long stretches of plain computing, and Vitest runs
 * a file's tests one after another without the worker's event loop ever
 * turning in between. Vitest's progress messages to its main process then go
 * unanswered until the whole file is done, and past 60 seconds it reports
 * "Timeout calling onTaskUpdate" even though every test passed: sim.test.ts
 * takes about that long on a slow CI runner. One turn of the event loop after
 * each test lets the answers through, so only a single test running past 60
 * seconds could trip it.
 */
import { afterEach } from "vitest";

afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
