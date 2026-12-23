import { chromium } from "playwright";
const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.on("pageerror", console.error);
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 200));
  });
  await page.goto("http://localhost:3000");
  await page.waitForTimeout(900);
  await page.screenshot({ path: "/tmp/deck.png" });
  await page.getByText("START AIRDECK", { exact: false }).click();
  await page.waitForTimeout(4000);
  await page.getByText("● LIVE", { exact: true }).waitFor();
  console.log(await page.locator("body").innerText());
  await page.getByText("1 BAR", { exact: true }).click();
  await page.getByText("PAUSE", { exact: false }).click();
  await page.goto("http://localhost:3000/collect");
  await page.getByText("ENABLE CAMERA").click();
  await page.waitForTimeout(1800);
  console.log((await page.locator("body").innerText()).slice(0, 100));
  await page.getByText("● LIVE", { exact: true }).waitFor();
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw Error("denied");
    };
  });
  await page.goto("http://localhost:3000");
  await page.getByText("START AIRDECK", { exact: false }).click();
  await page.getByText("CAMERA UNAVAILABLE", { exact: false }).waitFor();
  await page.route("**/api/process-track", (r) => r.abort());
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "test.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from("bad"),
    });
  await page.getByText("UPLOAD FAILED", { exact: false }).waitFor();
  await page.getByText("PAUSE", { exact: false }).click();
  console.log("Denied camera and failed upload OK");
} finally {
  await browser.close();
}
