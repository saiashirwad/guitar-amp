import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const directory = process.argv[2] ?? "dist";
const processor = readdirSync(directory).find((name) =>
  /^processor-.*\.js$/.test(name),
);
if (!processor) throw Error("Missing worklet");
const html = readFileSync(directory + "/index.html", "utf8");
if (!html.includes(processor)) throw Error("Missing worklet URL");
const url =
  "data:text/javascript;base64," +
  readFileSync(directory + "/" + processor).toString("base64");
writeFileSync(directory + "/index.html", html.replaceAll(processor, url));
