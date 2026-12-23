import { existsSync } from "node:fs";
import { join } from "node:path";
export const dynamic = "force-dynamic";
export function GET() {
  const has = (file: string) => existsSync(join(process.cwd(), "public", file));
  const stems = Object.fromEntries(
    ["vocals", "drums", "bass", "other"].map((name) => [
      name,
      ["wav", "mp3"].map((ext) => "/demo-tracks/" + name + "." + ext).find(has),
    ]),
  );
  return Response.json({
    stems,
    metadata: has("demo-tracks/metadata.json"),
    model: has("models/gesture_model.onnx"),
  });
}
