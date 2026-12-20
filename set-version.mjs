import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-dev)?$/.test(version))
  throw Error("Expected X.Y.Z or X.Y.Z-dev");

const changes = [
  ["package.json", /(^  "version": ")[^"]+/m],
  [
    "package-lock.json",
    /(^  "version": ")[^"]+/m,
    /("": \{[^}]*?"version": ")[^"]+/,
  ],
  ["src-tauri/tauri.conf.json", /(^  "version": ")[^"]+/m],
  ["src-tauri/Cargo.toml", /(^version\s*=\s*")[^"]+/m],
  ["src-tauri/Cargo.lock", /(^name = "clip-veil"\r?\nversion = ")[^"]+/m],
].map(([file, ...patterns]) => {
  let data = readFileSync(file, "utf8");
  for (const pattern of patterns) {
    if (!pattern.test(data)) throw Error("Missing version in " + file);
    data = data.replace(pattern, (_, prefix) => prefix + version);
  }
  return [file, data];
});
for (const [file, data] of changes) writeFileSync(file, data);
console.log(version.endsWith("-dev") ? version : "Release tag: v" + version);
