import { mkdir, copyFile, rm, readFile, writeFile } from "node:fs/promises";
import { config } from "../qr-config.js";
import { destination } from "../qr-live.js";
await rm("dist",{recursive:true,force:true});
if (process.env.VERCEL && !config.ready) throw new Error("Publication bloquée : liens officiels en attente.");
if (config.ready) {
  const origin=new URL(config.canonicalOrigin);
  if (origin.protocol !== "https:" || origin.origin !== config.canonicalOrigin ||
      !destination(config.tiktok,"tiktok") || !destination(config.whatnot,"whatnot") ||
      (config.shop && (!destination(config.shop,"shop") || new URL(config.shop).origin===origin.origin)))
    throw new Error("Configuration invalide.");
}
await mkdir("dist/assets",{recursive:true});
for (const file of ["qr-live.css","qr-live.js","qr-config.js","assets/logo-mobile.webp","assets/tiktok.png","assets/whatnot.png"])
 await copyFile(file,"dist/"+file);
// Embed approved destinations at build time so the links also work without JavaScript.
const attr = value => value.replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
let html = await readFile("index.html","utf8");
for (const kind of ["tiktok","whatnot","shop"]) {
 const href = destination(config[kind], kind);
 if (!config.ready || !href) continue;
 const marker = `id="${kind}" aria-disabled="true"${kind==="shop"?" hidden":""}`;
 if (!html.includes(marker)) throw new Error("Missing destination marker: "+kind);
 html=html.replace(marker,`id="${kind}" href="${attr(href)}" rel="noreferrer"`);
}
await writeFile("dist/index.html",html,"utf8");
