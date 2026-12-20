import { readFile } from "node:fs/promises";
import { scoreRubric } from "./rubric.ts";
if (!process.argv[2]) throw Error("Provide an offline 2026.1 rubric file.");
console.log(
  JSON.stringify(
    scoreRubric(JSON.parse(await readFile(process.argv[2], "utf8"))),
    null,
    2,
  ),
);
