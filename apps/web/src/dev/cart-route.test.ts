// Pure parts of the dev cart route (task 3.7, R4.6, R5.3 to R5.7): error text, the loop controller,
// and source scans. No DOM: the loop runs against a fake host and a fake scheduler.
import { readFileSync } from "node:fs";
import { createFramebuffer, type Framebuffer } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import { describeCartProblem } from "./cart-error-screen";
import { type CartLoopHost, createCartLoop } from "./cart-loop";

const KNOWN = ["hello-ghost", "maze-runner"];

function readSource(relativeToDev: string): string {
  return readFileSync(new URL(relativeToDev, import.meta.url), "utf8");
}

describe("describeCartProblem", () => {
  it("names the slug, the missing folder, and every known slug for an unknown slug", () => {
    const text = describeCartProblem({ kind: "unknown_slug" }, "nope", KNOWN);
    expect(text).toContain("nope");
    expect(text).toContain("no folder cartridges/nope");
    for (const known of KNOWN) expect(text).toContain(known);
  });

  it("names the slug and the problem for a module without cartridge, a bad initial, and an import error", () => {
    const cases = [
      { problem: { kind: "missing_cartridge" } as const, phrase: 'export "cartridge" is missing' },
      { problem: { kind: "bad_initial" } as const, phrase: "initial is not a function" },
      {
        problem: { kind: "import_error", message: "Unexpected token '}'" } as const,
        phrase: "Unexpected token '}'",
      },
    ];
    for (const { problem, phrase } of cases) {
      const text = describeCartProblem(problem, "hello-ghost", KNOWN);
      expect(text).toContain("hello-ghost");
      expect(text).toContain(phrase);
      expect(text).toContain("maze-runner");
    }
  });

  it("still gives readable text when no cartridge is known", () => {
    const text = describeCartProblem({ kind: "unknown_slug" }, "nope", []);
    expect(text).toContain("nope");
    expect(text.length).toBeGreaterThan(0);
  });
});

interface FakeHostLog {
  readonly elapsed: number[];
  renders: number;
}

function makeHost(opts: { throwStepAt?: number; throwRenderAt?: number }): {
  host: CartLoopHost;
  log: FakeHostLog;
  frame: Framebuffer;
} {
  const frame = createFramebuffer();
  const log: FakeHostLog = { elapsed: [], renders: 0 };
  const host: CartLoopHost = {
    framebuffer: frame,
    advance(elapsedMs) {
      log.elapsed.push(elapsedMs);
      if (opts.throwStepAt === log.elapsed.length) throw new Error("step boom");
      return 1;
    },
    render() {
      log.renders += 1;
      if (opts.throwRenderAt === log.renders) throw new Error("render boom");
      return frame;
    },
  };
  return { host, log, frame };
}

function makeScheduler() {
  let next = 1;
  const pending = new Map<number, (now: number) => void>();
  const cancelled: number[] = [];
  return {
    schedule(cb: (now: number) => void): number {
      const id = next++;
      pending.set(id, cb);
      return id;
    },
    cancel(id: number): void {
      cancelled.push(id);
      pending.delete(id);
    },
    pendingCount: () => pending.size,
    cancelled,
    // Runs the oldest pending callback at the given fake time.
    fire(now: number): void {
      const first = pending.entries().next();
      if (first.done) throw new Error("nothing scheduled");
      const [id, cb] = first.value;
      pending.delete(id);
      cb(now);
    },
  };
}

describe("createCartLoop", () => {
  it("advances with the elapsed time, draws each frame, and keeps scheduling", () => {
    const { host, log, frame } = makeHost({});
    const sched = makeScheduler();
    const drawn: Framebuffer[] = [];
    const loop = createCartLoop({
      slug: "hello-ghost",
      host,
      sampleInput: () => 0,
      schedule: sched.schedule,
      cancel: sched.cancel,
      draw: (fb) => drawn.push(fb),
    });
    loop.start();
    expect(sched.pendingCount()).toBe(1);
    sched.fire(1000);
    sched.fire(1017);
    sched.fire(1033);
    // The first tick has no earlier timestamp, so it adds no time.
    expect(log.elapsed).toEqual([0, 17, 16]);
    expect(drawn).toEqual([frame, frame, frame]);
    expect(sched.pendingCount()).toBe(1);
    expect(loop.error()).toBeNull();
  });

  it("stops on the first thrown step, keeps the last frame, and exposes the error text", () => {
    const { host, log } = makeHost({ throwStepAt: 3 });
    const sched = makeScheduler();
    const drawn: Framebuffer[] = [];
    const errors: string[] = [];
    const loop = createCartLoop({
      slug: "hello-ghost",
      host,
      sampleInput: () => 0,
      schedule: sched.schedule,
      cancel: sched.cancel,
      draw: (fb) => drawn.push(fb),
      onError: (text) => errors.push(text),
    });
    loop.start();
    sched.fire(0);
    sched.fire(16);
    sched.fire(33);
    expect(drawn).toHaveLength(2);
    expect(sched.pendingCount()).toBe(0);
    expect(log.renders).toBe(2);
    const text = loop.error();
    expect(text).toContain("hello-ghost");
    expect(text).toContain("step");
    expect(text).toContain("step boom");
    expect(errors).toEqual([text]);
    // A stopped loop ignores a late start-less tick: nothing more is scheduled.
    expect(loop.running()).toBe(false);
  });

  it("stops on the first thrown render and does not draw that frame", () => {
    const { host } = makeHost({ throwRenderAt: 2 });
    const sched = makeScheduler();
    const drawn: Framebuffer[] = [];
    const loop = createCartLoop({
      slug: "hello-ghost",
      host,
      sampleInput: () => 0,
      schedule: sched.schedule,
      cancel: sched.cancel,
      draw: (fb) => drawn.push(fb),
    });
    loop.start();
    sched.fire(0);
    sched.fire(16);
    expect(drawn).toHaveLength(1);
    expect(sched.pendingCount()).toBe(0);
    const text = loop.error();
    expect(text).toContain("hello-ghost");
    expect(text).toContain("render");
    expect(text).toContain("render boom");
  });

  it("stop() cancels the pending tick and nothing runs afterwards", () => {
    const { host, log } = makeHost({});
    const sched = makeScheduler();
    const loop = createCartLoop({
      slug: "hello-ghost",
      host,
      sampleInput: () => 0,
      schedule: sched.schedule,
      cancel: sched.cancel,
      draw: () => {},
    });
    loop.start();
    sched.fire(0);
    loop.stop();
    expect(sched.cancelled).toHaveLength(1);
    expect(sched.pendingCount()).toBe(0);
    expect(loop.running()).toBe(false);
    expect(log.elapsed).toHaveLength(1);
  });
});

describe("cart route sources", () => {
  it("render error text with textContent and never as HTML", () => {
    const screen = readSource("./cart-error-screen.tsx");
    expect(screen).toContain("textContent");
    for (const file of ["./cart-error-screen.tsx", "./cart-route.tsx", "./cart-loop.ts"]) {
      const source = readSource(file);
      expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML/);
    }
  });
});

describe("main.tsx dev branch", () => {
  const main = readSource("../main.tsx");

  it("guards the cart route with import.meta.env.DEV and loads it only by dynamic import", () => {
    expect(main).toContain("import.meta.env.DEV");
    expect(main).not.toMatch(/^\s*import\b[^;]*from\s*["']\.\/dev\//m);
    expect(main).not.toMatch(/^\s*import\s*["']\.\/dev\//m);
    expect(main).toMatch(/import\(\s*["']\.\/dev\/cart-route["']\s*\)/);
    expect(main.indexOf("import.meta.env.DEV")).toBeLessThan(main.indexOf("./dev/cart-route"));
  });

  it("leaves the phone mount path unchanged outside the guarded branch", () => {
    const start = main.indexOf("if (import.meta.env.DEV");
    expect(start).toBeGreaterThanOrEqual(0);
    const open = main.indexOf("{", start);
    let depth = 0;
    let end = open;
    for (let i = open; i < main.length; i++) {
      if (main[i] === "{") depth++;
      if (main[i] === "}") depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
    const rest = (main.slice(0, start) + main.slice(end)).replace(/\s+/g, " ");
    expect(rest).not.toMatch(/cart/i);
    expect(rest).not.toContain("./dev");
    expect(rest).toContain('import { App } from "./app";');
    expect(rest).toContain('import "./styles.css";');
    expect(rest).toContain(
      'if (import.meta.env.PROD && "serviceWorker" in navigator) { window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); }); }',
    );
    expect(rest).toContain("createRoot(root).render( <StrictMode> <App /> </StrictMode>, );");
  });
});
describe("cart route console shell", () => {
  const source = readSource("./cart-route.tsx");
  it("wraps the screen in the phone app's handheld shell, lens, and LCD grid", () => {
    for (const name of ["handheld", "lens", "screen-frame", "lcd-grid", "cart-title"]) {
      expect(source, `class ${name}`).toContain(name);
    }
    expect(source).not.toContain("SCALE");
  });
  it("lets the developer switch the console skin and shares the app's saved choice", () => {
    expect(source).toContain("retrogenie_skin");
    expect(source).toContain("data-theme");
    for (const skin of ["navy", "dmg", "stealth", "purple"]) {
      expect(source, `skin ${skin}`).toContain(`"${skin}"`);
    }
  });
  it("shows icon-only pause and restart buttons with accessible names, and no slug text in the toolbar", () => {
    expect(source).toContain("dev-toolbar");
    expect(source).toContain('aria-label={paused ? "Resume" : "Pause"}');
    expect(source).toContain('aria-label="Restart"');
    expect(source).toContain("<svg");
    expect(source).not.toContain("<strong");
  });
  it("shows the key guide as keycaps, one per button, with no sentence of help text", () => {
    expect(source).toContain("<kbd");
    for (const cap of ["Enter", "Shift", "X", "Z", "WASD"]) {
      expect(source, `keycap ${cap}`).toContain(cap);
    }
    expect(source).not.toContain("Move: arrows or WASD");
  });
  it("draws each skin dot from that skin's own body and button colours in styles.css", () => {
    const css = readSource("../styles.css");
    const variable = (skin: string, name: string): string => {
      const block = new RegExp(`\\[data-theme="${skin}"\\]\\s*\\{([^}]*)\\}`).exec(css);
      const value = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block?.[1] ?? "");
      return (value?.[1] ?? "").toLowerCase();
    };
    for (const skin of ["navy", "dmg", "stealth", "purple"]) {
      const body = variable(skin, "--plastic-hi");
      const button = variable(skin, "--btn-ab");
      expect(body, `${skin} body colour`).not.toBe("");
      expect(source.toLowerCase(), `${skin} body`).toContain(body);
      expect(source.toLowerCase(), `${skin} button`).toContain(button);
    }
  });
  it("scales the whole console with fitScale and centres the pause, sound and restart icons", () => {
    expect(source).toContain("fitScale");
    expect(source).toContain("transform");
  });
  it("puts the skin dots in a vertical column beside the console, not in the toolbar", () => {
    expect(source.indexOf("SKINS.map(")).toBeGreaterThan(source.indexOf('aria-label="Restart"'));
    expect(source).toContain("skin-column");
  });
  it("has a sound toggle next to pause and restart that calls the synth's setMuted", () => {
    expect(source).toContain("setMuted");
    expect(source).toContain('aria-label={muted ? "Sound off" : "Sound on"}');
    expect(source.indexOf("aria-label={muted ?")).toBeLessThan(
      source.indexOf('aria-label="Restart"'),
    );
  });
  it("centres the buttons in the space below the screen instead of pushing them up", () => {
    expect(source).toMatch(
      /\.cart-fit \.controls\s*\{[^}]*flex:\s*1[^}]*justify-content:\s*center/,
    );
  });
  it("makes the D-pad and A/B cluster bigger than the phone app's, like the reference console", () => {
    expect(source).toMatch(/\.cart-fit \.pad-row\s*\{[^}]*zoom:\s*1\.[3-9]/);
  });
});
