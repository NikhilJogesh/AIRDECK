import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  for (const path of process.argv.slice(2)) {
    const page = await browser.newPage();
    page.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 250));
    });
    await page.route("**/api/assets", (r) =>
      r.fulfill({ json: { model: true, stems: {} } }),
    );
    await page.route("**/models/gesture_model.onnx", (r) =>
      r.fulfill({ path, contentType: "application/octet-stream" }),
    );
    await page.goto("http://localhost:3000");
    await page.getByText(/START AIRDECK/).click();
    await page.getByText("● LIVE", { exact: true }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(800);
    const text = await page.locator("body").innerText();
    console.log(path, text.match(/● (ONNX|HEURISTIC)/)?.[1]);
    assert.match(text, /● ONNX/);
    await page.close();
  }
} finally {
  await browser.close();
}
