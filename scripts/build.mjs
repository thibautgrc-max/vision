import { mkdir, copyFile, rm } from "node:fs/promises";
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
for (const file of ["index.html","qr-live.css","qr-live.js","qr-config.js","assets/logo-mobile.webp","assets/tiktok.png","assets/whatnot.png"])
 await copyFile(file,"dist/"+file);
