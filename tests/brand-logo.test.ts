import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Brand Logo & Consistency", () => {
  const rootDir = resolve(__dirname, "..");
  const faviconPath = resolve(rootDir, "public/favicon.svg");
  const uiIconsPath = resolve(rootDir, "src/ui/icons/UiIcons.tsx");
  const connectionChromePath = resolve(
    rootDir,
    "src/ui/ConnectionChrome.tsx",
  );
  const globalsCssPath = resolve(rootDir, "app/globals.css");

  it("favicon.svg contains canonical brand mark elements", () => {
    const faviconContent = readFileSync(faviconPath, "utf8");
    expect(faviconContent).toContain('viewBox="0 0 64 64"');
    expect(faviconContent).toContain('fill="#10130f"');
    expect(faviconContent).toContain('fill="#c8f85a"');
    expect(faviconContent).toContain('stroke="#c8f85a"');
    expect(faviconContent).toContain(
      'x="17" y="5" width="30" height="54" rx="6"',
    );
    expect(faviconContent).toContain(
      'x="22" y="12" width="20" height="34" rx="2"',
    );
  });

  it("UiIcons exports a smartphone icon for the Android Screen Mirror brand", () => {
    const uiIconsContent = readFileSync(uiIconsPath, "utf8");
    expect(uiIconsContent).toContain("export function IconSmartphone");
    expect(uiIconsContent).toContain(
      '<rect x="5" y="2" width="14" height="20" rx="2" ry="2" />',
    );
  });

  it("ConnectionChrome renders IconSmartphone in .brand-mark", () => {
    const connectionChromeContent = readFileSync(
      connectionChromePath,
      "utf8",
    );
    expect(connectionChromeContent).toContain("IconSmartphone");
    expect(connectionChromeContent).toContain(
      '<span className="brand-mark" aria-hidden="true">\n            <IconSmartphone size={34} />\n          </span>',
    );
    expect(connectionChromeContent).not.toMatch(
      /<span className="brand-mark"[^>]*>\s*OD\s*<\/span>/,
    );
  });

  it("globals.css removes legacy fake antenna pseudo-elements and text styling on .brand-mark", () => {
    const cssContent = readFileSync(globalsCssPath, "utf8");
    expect(cssContent).not.toContain(".brand-mark::before");
    expect(cssContent).not.toContain(".brand-mark::after");
    expect(cssContent).toContain(".brand-mark {");
    expect(cssContent).toContain(".brand-mark svg {");

    const brandMarkBlock = cssContent.match(/\.brand-mark\s*\{([^}]+)\}/)?.[1] ?? "";
    expect(brandMarkBlock).not.toContain("color:");
    expect(brandMarkBlock).not.toContain("font-size:");
    expect(brandMarkBlock).not.toContain("letter-spacing:");
    expect(brandMarkBlock).not.toContain("linear-gradient");
  });
});
