import { build } from "esbuild";
import { join } from "node:path";
import { copyFileSync, existsSync, readdirSync, mkdirSync } from "node:fs";
const out = process.argv[2];
await build({
  entryPoints: ["server/index.ts"], bundle: true, format: "esm", platform: "node",
  outfile: join(out,"server/main.mjs"),
  banner: { js: 'import {createRequire} from "node:module";const require=createRequire(import.meta.url);' },
});
for (const name of readdirSync("node_modules")) {
  if (name.startsWith(".")) continue;
  const packages = name.startsWith("@") ? readdirSync(join("node_modules",name)).map(n => name+"/"+n) : [name];
  for (const pkg of packages) {
    const dir = join("node_modules",pkg);
    if (!existsSync(join(dir,"package.json"))) continue;
    for (const file of readdirSync(dir).filter(f => /^(licen[sc]e|notice)(\..*)?$/i.test(f))) {
      const target = join(out,"licenses",pkg);
      mkdirSync(target,{recursive:true});
      copyFileSync(join(dir,file),join(target,file));
    }
  }
}
