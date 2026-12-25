import { config } from "./qr-config.js";

const platformHosts = { tiktok: ["tiktok.com", "www.tiktok.com"], whatnot: ["whatnot.com", "www.whatnot.com"] };
const platformKind = item => item?.platform === "TikTok" ? "tiktok" : item?.platform === "Whatnot" ? "whatnot" : null;
const text = (value, limit = 180) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= limit;
const instant = value => typeof value === "string" && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : NaN;
export function destination(value, kind) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (kind === "shop") return url.href;
    return platformHosts[kind]?.includes(url.hostname) ? url.href : null;
  } catch { return null; }
}

export function upcomingLives(items, now = Date.now()) {
  return (Array.isArray(items) ? items : []).filter(item => item && text(item.title) &&
    platformKind(item) && item.confirmed !== false &&
    Number.isFinite(instant(item.startsAt)) && instant(item.startsAt) > now)
    .sort((a,b) => instant(a.startsAt)-instant(b.startsAt));
}

// The operator must manually confirm the official broadcast. Never infer live
// status from a scheduled start time. A stale confirmation expires after 15 min.
export function confirmedBroadcast(item, now = Date.now()) {
  if (!item || !text(item.title) || !platformKind(item) || !destination(item.url, platformKind(item))) return null;
  const confirmed = instant(item.confirmedAt), expires = instant(item.expiresAt);
  if (!Number.isFinite(confirmed) || !Number.isFinite(expires) || confirmed > now ||
      expires <= now || expires <= confirmed || expires-confirmed > 15*60*1000) return null;
  return item;
}

export function countdownParts(startsAt, now = Date.now()) {
  const start = instant(startsAt);
  let seconds = Number.isFinite(start) ? Math.max(0, Math.ceil((start-now)/1000)) : 0;
  const days = Math.floor(seconds/86400); seconds %= 86400;
  const hours = Math.floor(seconds/3600); seconds %= 3600;
  const minutes = Math.floor(seconds/60); seconds %= 60;
  return { days, hours, minutes, seconds };
}

const formatter = new Intl.DateTimeFormat("fr-FR", { dateStyle:"full", timeStyle:"short", timeZone:"Europe/Paris" });
const formatDate = value => formatter.format(new Date(value)) + " (heure de Paris)";
const eventUrl = (item, settings = config) => {
  const kind = platformKind(item);
  return kind ? destination(item.url, kind) ?? destination(settings[kind], kind) : null;
};
const icsEscape = value => String(value).replace(/\\/g,"\\\\").replace(/\r\n|\n|\r/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
const icsDate = value => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g,"");
export function calendarFile(item, now = Date.now()) {
  if (!upcomingLives([item], now).length) return null;
  const start = instant(item.startsAt), end = instant(item.endsAt);
  const title = "Vision House — " + item.title;
  const url = eventUrl(item);
  const uid = Array.from(title + item.platform + item.startsAt).reduce((h,c) => (Math.imul(h,31)+c.codePointAt(0))>>>0,2166136261).toString(16);
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Vision House//Club//FR","CALSCALE:GREGORIAN","BEGIN:VEVENT",
    "UID:"+uid+"@visionhouse-club","DTSTAMP:"+icsDate(now),"DTSTART:"+icsDate(start),
    ...(Number.isFinite(end) && end > start ? ["DTEND:"+icsDate(end)] : []),
    "SUMMARY:"+icsEscape(title),"DESCRIPTION:"+icsEscape(item.platform),...(url ? ["URL:"+url] : []),
    "END:VEVENT","END:VCALENDAR"];
  // iCalendar line folding: count UTF-8 bytes and do not split code points.
  const encoder = new TextEncoder();
  return lines.map(line => {
    let chunks = [], part = "", length = 0;
    for (const char of line) {
      const size = encoder.encode(char).length;
      if (length+size>75) { chunks.push(part); part=" "; length=1; }
      part+=char; length+=size;
    }
    chunks.push(part); return chunks.join("\r\n");
  }).join("\r\n")+"\r\n";
}

function measure(event) {
  if (!config.ready || !config.analytics || location.origin !== config.canonicalOrigin ||
    navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || navigator.doNotTrack === "yes" || window.doNotTrack === "1") return;
  void fetch("/api/qr-analytics", {
    method: "POST", credentials: "omit", cache: "no-store", keepalive: true,
    referrerPolicy: "no-referrer", headers: { "Content-Type": "text/plain" }, body: event
  }).catch(() => {});
}

function make(tag, label, cls) {
  const element = document.createElement(tag);
  if (label !== undefined) element.textContent = label;
  if (cls) element.className = cls;
  return element;
}
function externalLink(href, label) {
  const a = make("a",label,"event-link"); a.href = href; a.rel = "noreferrer"; return a;
}
function calendarButton(item) {
  const b = make("button","Ajouter au calendrier","calendar-button"); b.type = "button";
  b.addEventListener("click", () => {
    const content = calendarFile(item);
    if (!content) return;
    const url = URL.createObjectURL(new Blob([content],{type:"text/calendar;charset=utf-8"}));
    const a = document.createElement("a"); a.href=url; a.download="vision-house-live.ics";
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url),2000);
  });
  return b;
}

function renderProgramming(now) {
  const lives = upcomingLives(config.upcoming,now);
  const broadcast = confirmedBroadcast(config.broadcast,now);
  const list = document.getElementById("schedule-list");
  const next = document.getElementById("next-live");
  const onAir = document.getElementById("broadcast");
  const empty = document.getElementById("schedule-empty");
  const first = lives[0];
  const signature = JSON.stringify([broadcast,lives]);
  if (list.dataset.signature !== signature) {
    list.dataset.signature = signature;
    list.replaceChildren(); onAir.replaceChildren();
    onAir.hidden = !broadcast; next.hidden = !first; list.hidden = !first;
    empty.hidden = Boolean(first || broadcast);
    if (broadcast) {
      onAir.append(make("span","En direct · "+broadcast.platform,"live-label"),make("h3",broadcast.title),externalLink(eventUrl(broadcast),"Regarder le direct ↗"));
    }
    if (first) {
      document.getElementById("next-title").textContent=first.title+" · "+first.platform;
      const date=document.getElementById("next-date"); date.dateTime=first.startsAt; date.textContent=formatDate(first.startsAt);
      for (const live of lives) {
        const li = make("li"); const title=make("strong",live.title+" · "+live.platform);
        const time=make("time",formatDate(live.startsAt)); time.dateTime=live.startsAt;
        const actions=make("div",undefined,"event-actions"); const link=eventUrl(live);
        if (link) actions.append(externalLink(link,"Voir sur "+live.platform+" ↗"));
        actions.append(calendarButton(live)); li.append(title,time,actions); list.append(li);
      }
    }
  }
  if (first) {
    const values=countdownParts(first.startsAt,now);
    for (const [part,value] of Object.entries(values)) {
      const el=document.getElementById("cd-"+part), label=String(value).padStart(2,"0");
      if (el.textContent!==label) el.textContent=label;
    }
  }
}

export function editorialItems(input) {
  return (Array.isArray(input)?input:[]).filter(item=>item&&text(item.title)&&text(item.description,800))
    .map(item=>({title:item.title.trim(),description:item.description.trim(),
      // Only verified platform hostnames are permitted.
      platform:platformKind(item)?item.platform:null,
      url:platformKind(item)?destination(item.url,platformKind(item)):null}));
}
function renderEditorial(items, sectionId, listId) {
  const valid=editorialItems(items);
  if (!valid.length) return;
  const container=document.getElementById(listId);
  for (const item of valid) {
    const article=make("article"); article.append(make("h3",item.title),make("p",item.description));
    if(item.url) article.append(externalLink(item.url,"Découvrir sur "+item.platform+" ↗"));
    container.append(article);
  }
  document.getElementById(sectionId).hidden=false;
}

function setupShare() {
  const button=document.getElementById("share-club"), status=document.getElementById("share-status");
  const url=config.canonicalOrigin+"/";
  if (typeof navigator.share!=="function" && typeof navigator.clipboard?.writeText!=="function") return;
  button.hidden=false;
  document.getElementById("club-invite").hidden=false;
  button.addEventListener("click",async()=>{
    status.hidden=true;
    try {
      if (typeof navigator.share==="function") {
        await navigator.share({title:"Vision House Club",text:"Rejoignez le futur du Média shopping.",url});
      } else {
        await navigator.clipboard.writeText(url);
        status.textContent="Lien du Club copié."; status.hidden=false;
      }
    } catch (error) {
      if (error?.name==="AbortError") return;
      try {
        await navigator.clipboard.writeText(url);
        status.textContent="Lien du Club copié."; status.hidden=false;
      } catch {
        status.textContent="Partagez ce lien : "+url; status.hidden=false;
      }
    }
  });
}
function setupMotion() {
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  const hero=document.querySelector(".hero");
  hero.addEventListener("pointermove",e=>{
    if(reduce.matches||e.pointerType!=="mouse") return;
    const bounds=hero.getBoundingClientRect();
    const relative=(e.clientX-bounds.left)/bounds.width;
    hero.classList.toggle("tilt-left",relative<.35);
    hero.classList.toggle("tilt-right",relative>.65);
  },{passive:true});
  hero.addEventListener("pointerleave",()=>hero.classList.remove("tilt-left","tilt-right"));
  for (const node of [hero,...document.querySelectorAll(".destination")]) {
    const clear=()=>node.classList.remove("is-lit");
    node.addEventListener("pointerdown",()=>{if(!reduce.matches) node.classList.add("is-lit")},{passive:true});
    node.addEventListener("pointerup",clear,{passive:true}); node.addEventListener("pointercancel",clear); node.addEventListener("pointerleave",clear);
  }
}
function init() {
  for (const kind of ["shop","tiktok","whatnot"]) {
    const link=document.getElementById(kind);
    const href=config.ready?destination(config[kind],kind):null;
    if (kind==="shop") link.hidden=!href;
    if (href) {
      link.href=href; link.removeAttribute("aria-disabled"); link.rel="noreferrer";
      link.addEventListener("click",()=>measure("click_"+kind));
    } else {
      link.removeAttribute("href"); link.setAttribute("aria-disabled","true");
      link.querySelector("small").textContent="Lien bientôt disponible";
    }
  }
  if(config.ready) {
    renderProgramming(Date.now());
    if (config.upcoming?.length || config.broadcast) {
      // No timer on an empty programme, and no background work in hidden tabs.
      let timer=null;
      const refresh=()=>{
        clearInterval(timer);timer=null;
        if(!document.hidden){renderProgramming(Date.now());timer=setInterval(()=>renderProgramming(Date.now()),1000)}
      };
      document.addEventListener("visibilitychange",refresh); refresh();
    }
    renderEditorial(config.collections,"collections","collection-list");
    renderEditorial(config.news,"news","news-list");
    setupShare();
  }
  setupMotion();
  measure("view");
}
if (typeof document !== "undefined") init();
