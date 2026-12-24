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
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e);
    console.error(e);
  });
  const buf = Buffer.alloc(44 + 16000 * 12);
  buf.write("RIFF");
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(8000, 24);
  buf.writeUInt32LE(16000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(buf.length - 44, 40);
  const fixture = {
    id: "test",
    title: "Fixture",
    artist: "Test",
    duration: 12,
    bpm: 120,
    status: "ready",
    beats: [0, 0.5, 1, 1.5, 2],
    stems: Object.fromEntries(
      ["vocals", "drums", "bass", "other"].map((s) => [
        s,
        "/tracks/test/" + s + ".wav",
      ]),
    ),
  };
  await page.route("**/api/tracks", (r) =>
    r.request().method() === "POST"
      ? r.fulfill({ status: 422, json: { detail: "Invalid file" } })
      : r.fulfill({ json: [fixture] }),
  );
  await page.route("**/api/storage", (r) =>
    r.fulfill({ json: { bytes: 100 } }),
  );
  await page.route("**/api/tracks/test/waveform", (r) =>
    r.fulfill({ json: [0, 1] }),
  );
  await page.route("**/tracks/test/*.wav", (r) =>
    r.fulfill({ contentType: "audio/wav", body: buf }),
  );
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
  await page.getByLabel("1 bar loop", { exact: true }).click();
  await page.getByText("Library", { exact: true }).click();
  await page
    .locator("article")
    .filter({ hasText: "Fixture" })
    .getByText("+ Queue", { exact: true })
    .click();
  await page.getByText("Close ×").click();
  await page.getByLabel("Next song").click();
  await page.getByText(/Crossfade · .*Fixture/).waitFor();
  await page.keyboard.press("Shift+ArrowLeft");
  await page.getByText(/Crossfade · .*Demo/).waitFor();
  await page.getByText("Engineering", { exact: true }).click();
  await page.getByText("Start benchmark").click();
  await page.getByText("Close ×").click();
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
  await page.getByText("Library", { exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "test.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("bad"),
  });
  await page.getByText(/Invalid file/).waitFor();
  await page.getByText(/Invalid file/).click();
  await page.getByText("Close ×").click();
  if (errors.length) throw errors[0];
  await page.getByText("PAUSE", { exact: false }).click();
  console.log("Denied camera and failed upload OK");
} finally {
  await browser.close();
}
