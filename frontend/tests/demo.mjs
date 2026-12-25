import { chromium } from "playwright";
import assert from "node:assert/strict";
const url = process.argv[2] || "http://127.0.0.1:4173/airdeck-demo/";
const b = await chromium.launch({
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
  ],
});
try {
  for (const width of [1440, 390, 768, 1024, 1280]) {
    const p = await b.newPage({
      viewport: {
        width,
        height: width === 1440 ? 900 : width === 390 ? 844 : 768,
      },
    });
    p.setDefaultTimeout(20000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) console.log(r.status(), r.url());
    });
    p.on("request", (r) => {
      if (r.url().includes("/api/") || r.url().includes(":8000"))
        errors.push(r.url());
    });
    await p.goto(url);
    await p.getByText("▶ Play without camera").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "/tmp/welcome" + width + ".png" });
    await p
      .getByText(
        width === 1440 ? "Start with hand tracking ↗" : "▶ Play without camera",
      )
      .click();
    await p.getByText("Ⅱ PAUSE").waitFor();
    if (width === 1440) await p.getByText("● LIVE", { exact: true }).waitFor();
    await p.waitForTimeout(450);
    await p.screenshot({ path: "/tmp/demo" + width + ".png" });
    console.log(
      width,
      await p
        .locator(".performance")
        .evaluate((e) => [
          e.scrollWidth,
          e.clientWidth,
          e.scrollHeight,
          e.clientHeight,
        ]),
    );
    await p.getByLabel("Next song").click();
    await p.getByText(/Crossfade .*Slow Orbit/).waitFor();
    await p.getByText("Library", { exact: true }).click();
    assert.equal(await p.locator("article").count(), 3);
    assert.equal(await p.locator("input[type=file]").count(), 0);
    assert.deepEqual(errors, []);
    await p.close();
  }
} finally {
  await b.close();
}
