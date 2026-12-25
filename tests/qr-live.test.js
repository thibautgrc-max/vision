import test from "node:test";
import assert from "node:assert/strict";
import { destination, upcomingLives } from "../qr-live.js";
import { allowedOrigin, validEvent, tokenMatches } from "../lib/qr-analytics.js";
test("validated link destinations", () => {
  assert.equal(destination("https://www.tiktok.com/@vision", "tiktok"),"https://www.tiktok.com/@vision");
  assert.equal(destination("https://www.whatnot.com/user/vision","whatnot"),"https://www.whatnot.com/user/vision");
  for (const url of [null,"javascript:alert(1)","https://tiktok.com.evil.test/x","https://tiktok.com@evil.test","http://tiktok.com/x"]) assert.equal(destination(url,"tiktok"),null);
  assert.equal(destination("/","shop"),null);
  assert.equal(destination("https://checkout.example.com/","shop"),"https://checkout.example.com/");
});
test("only future dated lives with an explicit timezone, sorted", () => {
  const x = [{ title:"B",platform:"TikTok",startsAt:"2027-02-01T20:00:00+01:00" },{ title:"A",platform:"Whatnot",startsAt:"2027-01-01T20:00:00+01:00" },{ title:"Old",platform:"TikTok",startsAt:"2026-01-01T20:00:00+01:00" },{title:"Invalid",platform:"TikTok",startsAt:"2027-01-01T10:00:00"}];
  assert.deepEqual(upcomingLives(x,Date.parse("2026-12-25T00:00:00Z")).map(v=>v.title),["A","B"]);
});
test("analytics allowlist, origin and private stats authentication", () => {
  assert.equal(validEvent("view"),true); assert.equal(validEvent("view:123"),false);
  assert.equal(allowedOrigin("https://example.com","https://example.com"),true);
  assert.equal(allowedOrigin("https://evil.com","https://example.com"),false);
  const token="x".repeat(32);
  assert.equal(tokenMatches("Bearer "+token,token),true);
  assert.equal(tokenMatches("Bearer wrong",token),false);
  assert.equal(tokenMatches("Bearer x","x"),false);
});

import { confirmedBroadcast, countdownParts, calendarFile, editorialItems } from "../qr-live.js";
import { config } from "../qr-config.js";
import { readFileSync } from "node:fs";
const now = Date.parse("2026-12-25T18:00:00Z");
test("a broadcast requires an official URL and recent explicit confirmation", () => {
  const b={title:"Collection confirmée",platform:"TikTok",url:"https://www.tiktok.com/@visionhouse.fr/live",confirmedAt:"2026-12-25T17:56:00Z",expiresAt:"2026-12-25T18:06:00Z"};
  assert.equal(confirmedBroadcast(b,now),b);
  assert.equal(confirmedBroadcast(b,Date.parse(b.expiresAt)),null);
  assert.equal(confirmedBroadcast({...b,url:"https://example.com"},now),null);
  assert.equal(confirmedBroadcast({...b,expiresAt:"2026-12-25T19:00:00Z"},now),null);
  assert.equal(confirmedBroadcast({...b,confirmedAt:"2026-12-25T18:01:00Z"},now),null);
  assert.equal(confirmedBroadcast({title:"Planned",platform:"TikTok",startsAt:"2026-12-25T17:59:00Z"},now),null);
});
test("countdown rounds to seconds, handles multiple days and clamps expired events", () => {
  assert.deepEqual(countdownParts("2026-12-27T20:03:04+00:00",now),{days:2,hours:2,minutes:3,seconds:4});
  assert.deepEqual(countdownParts("2026-12-25T18:00:00Z",now),{days:0,hours:0,minutes:0,seconds:0});
  assert.deepEqual(countdownParts("bad",now),{days:0,hours:0,minutes:0,seconds:0});
  assert.deepEqual(upcomingLives([{title:"Old",platform:"TikTok",startsAt:"2026-12-25T18:00:00Z"}],now),[]);
});
test("calendar export uses UTC, escapes text and excludes unsafe URLs", () => {
  const live={title:"Collection, été; spéciale\nBEGIN:VEVENT",platform:"Whatnot",startsAt:"2026-12-26T20:00:00+01:00",endsAt:"2026-12-26T21:00:00+01:00",url:"https://evil.example"};
  const ics=calendarFile(live,now);
  assert.match(ics,/DTSTART:20261226T190000Z/);assert.match(ics,/DTEND:20261226T200000Z/);
  assert.ok(ics.includes("Collection\\, été\\; spéciale\\nBEGIN:VEVENT"));
  assert.equal((ics.match(/\r\nBEGIN:VEVENT\r\n/g)||[]).length,1);
  assert.ok(!ics.includes("evil.example"));
  assert.ok(ics.split("\r\n").every(x=>Buffer.byteLength(x,"utf8")<=75));
  assert.equal(calendarFile({...live,startsAt:"2026-12-24T00:00:00Z"},now),null);
});
test("editorial publication hides incomplete content and sanitizes destinations",()=>{
  assert.deepEqual(editorialItems([null,{title:"No description"}]),[]);
  const valid=editorialItems([{title:"Vraie collection",description:"Description",platform:"TikTok",url:"javascript:alert(1)"}]);
  assert.equal(valid.length,1);assert.equal(valid[0].url,null);
});
test("official destinations and the QR origin are unchanged; no invented content",()=>{
  assert.equal(config.canonicalOrigin,"https://vision-three-sepia.vercel.app");
  assert.equal(config.tiktok,"https://www.tiktok.com/@visionhouse.fr");
  assert.equal(config.whatnot,"https://www.whatnot.com/s/d2ly9Qel");
  assert.deepEqual(config.upcoming,[]);assert.equal(config.broadcast,null);
  assert.deepEqual(config.collections,[]);assert.deepEqual(config.news,[]);
  assert.equal(config.analytics,false);
});
test("static source keeps accessible navigation, responsive rules, and hidden empty panels",()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const css=readFileSync(new URL("../qr-live.css",import.meta.url),"utf8");
  for(const id of ["tiktok","whatnot","shop","schedule-list","countdown","broadcast","collections","news","club-invite"]) assert.equal((html.match(new RegExp('id="'+id+'"',"g"))||[]).length,1);
  assert.match(html,/id="collections"[^>]+hidden/);assert.match(html,/id="news"[^>]+hidden/);
  assert.match(css,/@media\(max-width:350px\)/);assert.match(css,/@media\(min-width:720px\)/);assert.match(css,/prefers-reduced-motion:reduce/);
  assert.ok(!html.includes("<style>"));assert.ok(!html.includes(" style="));
});
