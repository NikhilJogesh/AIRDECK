import { symlinkSync, cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const cwd = ".demo-build";
rmSync(cwd, { recursive: true, force: true });
mkdirSync(cwd);
mkdirSync(cwd + "/preview");
for (const f of [
  "src",
  "package.json",
  "tsconfig.json",
  "next.config.mjs",
  "postcss.config.mjs",
  "public/models/hand.task",
]) {
  cpSync(f, cwd + "/" + f, { recursive: true });
}
// Exclude ONNX Runtime entirely from the geometry-only public build.
writeFileSync(
  cwd + "/src/lib/loadModel.ts",
  "export async function classifier(): Promise<((x:number[])=>Promise<{label:string,confidence:number}>)|null>{return null}",
);
rmSync(cwd + "/src/app/api", { recursive: true });
rmSync(cwd + "/src/app/collect", { recursive: true });
cpSync("public/vision", cwd + "/public/vision", {
  recursive: true,
  filter: (f) => !f.includes("ort-wasm"),
});
for (const file of ["LICENSE", "NOTICE"])
  cpSync(
    "node_modules/@mediapipe/tasks-vision/" + file,
    cwd + "/public/vision/" + file + ".txt",
  );
writeFileSync(cwd + "/public/.nojekyll", "");
execFileSync(
  process.execPath,
  ["../node_modules/next/dist/bin/next", "build", "--webpack"],
  {
    cwd,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_DEMO: "true",
      NEXT_PUBLIC_BASE_PATH: process.env.DEMO_PATH ?? "/airdeck-demo",
      NEXT_PUBLIC_API_URL: "",
    },
  },
);

symlinkSync("../out", cwd + "/preview/airdeck-demo");
