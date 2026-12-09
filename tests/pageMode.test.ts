/**
 * @jest-environment jsdom
 *
 * Page-mode class ownership. `easyeyes-gray-bg` pins body/html to #eee
 * !important so HTML pages (title, compatibility, consent/debrief forms) get
 * a light-gray page. Five modules add it; before this only forms ever
 * removed it, so a table with no consent form carried the title page's latch
 * into trials and the experiment's screenColorRGBA was overridden on the body
 * for the whole session. The rule: whoever enters page mode exits it.
 */
import fs from "fs";
import path from "path";

const read = (f: string) =>
  fs.readFileSync(path.join(__dirname, "..", "components", f), "utf8");

describe("page mode (easyeyes-gray-bg) is entered and exited by every owner", () => {
  const OWNERS = ["titlePage.js", "compatibilityUI.js", "forms.js"];

  test.each(OWNERS)(
    "%s: does not add the class directly — goes through pageMode",
    (f) => {
      const src = read(f);
      expect(src).toMatch(/from "\.\/pageMode/);
      expect(src).not.toMatch(
        /classList\.add\(\s*["']easyeyes-gray-bg["']\s*\)/,
      );
      expect(src).not.toMatch(
        /classList\.remove\(\s*["']easyeyes-gray-bg["']\s*\)/,
      );
    },
  );

  test("pageMode owns the class: the literal appears once, as a constant", () => {
    const src = read("pageMode.js");
    // One definition (the constant); enter/exit use it for body and html.
    expect(
      src.match(/^const PAGE_MODE_CLASS = "easyeyes-gray-bg";/gm)?.length,
    ).toBe(1);
    expect(src.match(/classList\.add\(PAGE_MODE_CLASS\)/g)?.length).toBe(2);
    expect(src.match(/classList\.remove\(PAGE_MODE_CLASS\)/g)?.length).toBe(2);
  });

  test("no one-way latch: adds and removes balance, and the literal is never aliased", () => {
    // Call syntax alone is not enough: a module can latch via an alias
    // (`const cls = "easyeyes-gray-bg"; add(cls)`), which a literal-only grep
    // misses. Two rules, both checked across every component:
    //   (a) the literal is never assigned to a variable outside pageMode.js;
    //   (b) any add(...) with the literal is matched by a remove(...)
    //       (balanced save/restore, as displayPrecisionTest does).
    const files = fs
      .readdirSync(path.join(__dirname, "..", "components"))
      .filter(
        (f) => (f.endsWith(".js") || f.endsWith(".ts")) && f !== "pageMode.js",
      );
    const offenders: string[] = [];
    for (const f of files) {
      const src = read(f);
      if (/=\s*["']easyeyes-gray-bg["']/.test(src))
        offenders.push(`${f}: aliases the class name`);
      const adds = (
        src.match(/classList\.add\(\s*["']easyeyes-gray-bg["']\s*\)/g) ?? []
      ).length;
      const removes = (
        src.match(/classList\.remove\(\s*["']easyeyes-gray-bg["']\s*\)/g) ?? []
      ).length;
      if (adds !== removes)
        offenders.push(
          `${f}: unbalanced latch (add=${adds}, remove=${removes})`,
        );
    }
    expect(offenders).toEqual([]);
  });
});

describe("pageMode behavior", () => {
  beforeEach(() => {
    document.body.classList.remove("easyeyes-gray-bg");
    document.documentElement.classList.remove("easyeyes-gray-bg");
    document.body.style.backgroundColor = "";
  });

  test("enter adds the class to body and html; exit removes it from both", async () => {
    const pm = (await import("../components/pageMode")) as any;
    pm.enterPageMode();
    expect(document.body.classList.contains("easyeyes-gray-bg")).toBe(true);
    expect(
      document.documentElement.classList.contains("easyeyes-gray-bg"),
    ).toBe(true);
    pm.exitPageMode();
    expect(document.body.classList.contains("easyeyes-gray-bg")).toBe(false);
    expect(
      document.documentElement.classList.contains("easyeyes-gray-bg"),
    ).toBe(false);
  });

  test("does NOT touch the inline body background — each owner restores its own", async () => {
    const pm = (await import("../components/pageMode")) as any;
    document.body.style.backgroundColor = "rgb(74, 74, 74)";
    pm.enterPageMode();
    expect(document.body.style.backgroundColor).toBe("rgb(74, 74, 74)");
    pm.exitPageMode();
    expect(document.body.style.backgroundColor).toBe("rgb(74, 74, 74)");
  });
});
