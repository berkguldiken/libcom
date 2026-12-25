import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("./theme.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022 } });
const theme = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputText).toString("base64")}`);

test("Atelier (classic) and Studio (modern) are selectable themes", () => {
  assert.deepEqual(theme.LIBCOM_THEMES, ["classic", "modern"]);
  for (const name of theme.LIBCOM_THEMES) {
    assert.equal(theme.resolveLibcomTheme(name), name);
    assert.equal(theme.isLibcomTheme(name), true);
  }
});

test("Invalid or unavailable saved preferences retain the default fallback", () => {
  for (const value of [null, undefined, "", "modern2", "obsolete", {}, 2]) {
    assert.equal(theme.resolveLibcomTheme(value), "classic");
    assert.equal(theme.isLibcomTheme(value), false);
  }
  assert.equal(theme.THEME_STORAGE_KEY, "libcom-theme-v1");
});

test("Each theme points to existing responsive hero assets", async () => {
  for (const name of theme.LIBCOM_THEMES) {
    for (const asset of Object.values(theme.THEME_HERO_ASSETS[name])) {
      assert.match(asset, /^\/themes\/[a-z0-9]+\/hero-(desktop|mobile)\.webp$/);
      const file = new URL(`../../public${asset}`, import.meta.url);
      assert.ok((await stat(file)).size > 0, `${name}: ${asset}`);
    }
  }
});
