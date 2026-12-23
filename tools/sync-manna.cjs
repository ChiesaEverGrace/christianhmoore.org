// Sync "Manna per Oggi" from evergrace.it to this blog (christianhmoore.org).
// Every devotional on https://evergrace.it/manna/ that isn't here yet becomes a blog post:
// the English text, with the Italian in a "Leggi in italiano" box, like the earlier Manna posts.
// It also adds the post to the blog list, the home page cards, feed.xml and sitemap.xml,
// and links it into the Older/Newer navigation.
//
// Usage (from the repo root):
//   node tools/sync-manna.cjs                 # reads https://evergrace.it/manna/
//   node tools/sync-manna.cjs path/to/manna/index.html
// Runs by itself every day through .github/workflows/sync-manna.yml.
// Posts already here are never changed; a post is "here" if a page carries its manna id
// or a page with the same title slug exists.
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const SITE = "https://christianhmoore.org";
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const wr = (f, s) => { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), s); };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (s) => esc(s).replace(/"/g, "&quot;");
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const longDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
// "17 November 2026" → "2026-11-17"; "June 2017" or "2017" → a date inside that period (approximate, for ordering only).
const isoOf = (t) => {
  const parts = String(t).trim().split(/\s+/);
  if (parts.length === 3) return `${parts[2]}-${String(MONTHS.indexOf(parts[1]) + 1).padStart(2, "0")}-${String(parts[0]).padStart(2, "0")}`;
  if (parts.length === 2) return `${parts[1]}-${String(MONTHS.indexOf(parts[0]) + 1).padStart(2, "0")}-00`;
  return `${parts[0]}-00-00`;
};
const rfcDate = (iso) => new Date(iso + "T09:00:00Z").toUTCString().replace("GMT", "+0000");
const slugify = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// --- the same small Markdown the Manna page uses ---
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[\s(«"])_(.+?)_(?=$|[\s).,;:!?»"])/g, "$1<em>$2</em>");
function render(md) {
  const out = [];
  for (const block of md.trim().split(/\n\s*\n/)) {
    const lines = block.split("\n");
    if (lines[0].startsWith("REF:")) continue; // earlier blog posts leave the reference line out
    if (lines[0].startsWith("### ")) { out.push("<h4>" + inline(lines[0].slice(4)) + "</h4>"); lines.shift(); if (!lines.length) continue; }
    if (lines[0].startsWith("## ")) { out.push("<h3>" + inline(lines[0].slice(3)) + "</h3>"); lines.shift(); if (!lines.length) continue; }
    if (lines.every((l) => l.startsWith(">"))) {
      const html = lines.map((l) => l.replace(/^>\s?/, "")).join("\n").split(/\n\n+/).map((p) => p.trim()).filter(Boolean)
        .map((p) => "<p>" + p.split("\n").map(inline).join("<br />\n") + "</p>").join("");
      out.push("<blockquote>" + html + "</blockquote>"); continue;
    }
    const firstList = lines.findIndex((l) => /^(- |\d+\. )/.test(l));
    if (firstList > 0) out.push("<p>" + lines.slice(0, firstList).map(inline).join("<br />\n") + "</p>");
    if (firstList >= 0) {
      const items = lines.slice(firstList);
      if (/^\d+\. /.test(items[0])) {
        let html = "<ol>", open = false;
        for (const l of items) {
          if (/^\s+- /.test(l)) { if (!open) { html += "<ul>"; open = true; } html += "<li>" + inline(l.replace(/^\s+- /, "")) + "</li>"; }
          else { if (open) { html += "</ul>"; open = false; } html += (html.endsWith("<ol>") ? "" : "</li>") + "<li>" + inline(l.replace(/^\d+\. /, "")); }
        }
        if (open) html += "</ul>";
        out.push(html + "</li></ol>");
      } else out.push("<ul>" + items.map((l) => "<li>" + inline(l.replace(/^- /, "")) + "</li>").join("") + "</ul>");
      continue;
    }
    out.push("<p>" + lines.map(inline).join("<br />\n") + "</p>");
  }
  return out.join("");
}
const plain = (md) => md.replace(/^REF:.*$/m, "").replace(/^#+ /gm, "").replace(/^> ?/gm, "").replace(/\*\*|_/g, "").replace(/^(- |\s+- |\d+\. )/gm, "").replace(/\s+/g, " ").trim();
const excerpt = (md) => { const p = plain(md); if (p.length <= 180) return p; const cut = p.slice(0, 180); return cut.slice(0, cut.lastIndexOf(" ")) + "…"; };

async function loadPosts() {
  const src = process.argv[2];
  const html = src ? fs.readFileSync(src, "utf8") : await (await fetch("https://evergrace.it/manna/")).text();
  const a = html.indexOf("const POSTS = ["), b = html.indexOf("\n];", a);
  if (a < 0 || b < 0) throw new Error("POSTS list not found on the Manna page");
  return vm.runInNewContext(html.slice(a + "const POSTS = ".length, b + 2), {}, { timeout: 2000 });
}

// Blog posts already listed: href → {date, title, li}
function listed() {
  const s = rd("blog/index.html"), out = [];
  const re = /<li data-t="[^"]*"><span class="d">([^<]+)<\/span><span><a href="\.\.\/(blog\/[^"]+\/)">([^<]+)<\/a>/g;
  let m; while ((m = re.exec(s))) {
    out.push({ iso: isoOf(m[1]), href: m[2], title: m[3] });
  }
  return out;
}

function page(p, dir, older, newer) {
  const up = "../../../../", url = `${SITE}/${dir}`, title = p.en.title, desc = excerpt(p.en.body);
  const nav = (older ? `<a class="prev" href="${up}${older.href}"><span>← Older</span>${older.title}</a>` : "") + (newer ? `<a class="next" href="${up}${newer.href}"><span>Newer →</span>${newer.title}</a>` : "");
  const place = p.place && p.place.en ? `<p class="place">${esc(p.place.en)}</p>` : "";
  const it = p.it && p.it.body ? `<details class="it"><summary>Leggi in italiano — ${esc(p.it.title)}</summary>${render(p.it.body)}</details>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Christian H. Moore</title><meta name="description" content="${attr(desc)}"><link rel="canonical" href="${url}">
<meta property="og:type" content="article"><meta property="og:title" content="${attr(title)} · Christian H. Moore"><meta property="og:description" content="${attr(desc)}"><meta property="og:url" content="${url}"><meta property="og:site_name" content="Christian H. Moore">
<meta name="manna-id" content="${p.id}">
<link rel="alternate" type="application/rss+xml" title="Being in The Way" href="${up}feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;1,400&family=Marcellus&family=IBM+Plex+Sans:wght@400;500&display=swap">
<link rel="stylesheet" href="${up}style.css">
</head><body><header class="bar"><div class="bar-in"><a class="brand" href="${up}"><b>Christian H. Moore</b><small>Being in The Way</small></a>
<nav><a href="${up}">Home</a><a href="${up}blog/" aria-current="page">Blog</a><a href="${up}about/">About</a></nav></div></header><main><div class="wrap"><div class="page-head"><p class="eyebrow">Manna for Today</p><h1>${esc(title)}</h1><p class="meta">${longDate(p.date)} · <a href="${up}blog/#y${p.date.slice(0, 4)}">${p.date.slice(0, 4)} archive</a></p></div>
<article class="post">${place}${render(p.en.body)}${it}</article>
<nav class="pn" aria-label="More posts">${nav}</nav></div></main>
<footer><div class="foot"><span>© Christian H. Moore · <a href="${up}feed.xml">RSS</a></span><span>Writings 2005–${new Date().getFullYear()} · Messina, Sicily</span><p class="ai-note">All content on this site is our own, written and designed by Christian Moore. We use AI tools to help check grammar, smooth the flow of the text and improve the quality of our graphics.</p></div></footer>
</body></html>
`;
}

function addNewerLink(olderHref, newer) {
  const f = olderHref + "index.html"; if (!fs.existsSync(path.join(ROOT, f))) return;
  let s = rd(f);
  const link = `<a class="next" href="../../../../${newer.href}"><span>Newer →</span>${newer.title}</a>`;
  if (/<a class="next"[^>]*>.*?<\/a>/.test(s)) s = s.replace(/<a class="next"[^>]*>.*?<\/a>/, link);
  else s = s.replace(/(<nav class="pn"[^>]*>[\s\S]*?)(<\/nav>)/, `$1${link}$2`);
  wr(f, s);
}

(async () => {
  const posts = (await loadPosts()).filter((p) => p.en && p.en.title && p.en.body && /^\d{4}-\d{2}-\d{2}$/.test(p.date));
  const have = new Set();
  for (const y of fs.readdirSync(path.join(ROOT, "blog")).filter((d) => /^\d{4}$/.test(d)))
    for (const m of fs.readdirSync(path.join(ROOT, "blog", y)).filter((d) => /^\d{2}$/.test(d)))
      for (const s of fs.readdirSync(path.join(ROOT, "blog", y, m))) {
        have.add(s);
        const f = path.join(ROOT, "blog", y, m, s, "index.html");
        if (fs.existsSync(f)) { const id = (fs.readFileSync(f, "utf8").match(/<meta name="manna-id" content="([^"]+)"/) || [])[1]; if (id) have.add(id); }
      }
  const todo = posts.filter((p) => !have.has(p.id) && !have.has(slugify(p.en.title))).sort((a, b) => a.date.localeCompare(b.date));
  if (!todo.length) { console.log("Nothing new to sync."); return; }

  for (const p of todo) {
    const slug = slugify(p.en.title), dir = `blog/${p.date.slice(0, 4)}/${p.date.slice(5, 7)}/${slug}/`;
    const all = listed();
    const older = all.filter((x) => x.iso <= p.date).sort((a, b) => b.iso.localeCompare(a.iso))[0];
    const newer = all.filter((x) => x.iso > p.date).sort((a, b) => a.iso.localeCompare(b.iso))[0];
    const me = { href: dir, title: esc(p.en.title), iso: p.date };
    wr(dir + "index.html", page(p, dir, older, newer));
    if (older) addNewerLink(older.href, me);
    if (newer) { // point the newer post's "Older" link at this one
      const f = newer.href + "index.html"; let s = rd(f);
      s = s.replace(/<a class="prev"[^>]*>.*?<\/a>/, `<a class="prev" href="../../../../${dir}"><span>← Older</span>${me.title}</a>`); wr(f, s);
    }

    // blog list
    let b = rd("blog/index.html");
    const y = p.date.slice(0, 4), dataT = attr((p.en.title + " " + plain(p.en.body)).toLowerCase().slice(0, 400));
    const li = `<li data-t="${dataT}"><span class="d">${longDate(p.date)}</span><span><a href="../${dir}">${esc(p.en.title)}</a><span class="tag">Manna</span></span></li>`;
    if (!b.includes(`<div class="year" id="y${y}">`)) {
      b = b.replace(/<div class="year" id="y\d{4}">/, (m0) => `<div class="year" id="y${y}"><h2>${y} <small>0 posts</small></h2><ul class="list"></ul></div>` + m0);
      b = b.replace('<div class="years">', `<div class="years"><a href="#y${y}">${y}</a>`);
    }
    const yearStart = b.indexOf(`<div class="year" id="y${y}">`), listStart = b.indexOf('<ul class="list">', yearStart) + '<ul class="list">'.length;
    const listEnd = b.indexOf("</ul>", listStart);
    let insertAt = listEnd;
    const liRe = /<li data-t="[^"]*"><span class="d">([^<]+)<\/span>/g; liRe.lastIndex = listStart; let m;
    while ((m = liRe.exec(b)) && m.index < listEnd) {
      if (isoOf(m[1]) <= p.date) { insertAt = m.index; break; }
    }
    b = b.slice(0, insertAt) + li + b.slice(insertAt);
    b = b.replace(new RegExp(`(<div class="year" id="y${y}"><h2>${y} <small>)(\\d+)( posts?)`), (_, a1, n, a3) => `${a1}${+n + 1} posts`);
    b = b.replace(/· (\d+) posts, 2005–\d{4}/, (_, n) => `· ${+n + 1} posts, 2005–${Math.max(+y, new Date().getFullYear())}`);
    wr("blog/index.html", b);

    // home page cards: newest first, keep the same number
    let h = rd("index.html");
    const cardsM = h.match(/<ul class="cards">([\s\S]*?)<\/ul>/);
    if (cardsM) {
      const cards = cardsM[1].match(/<li>[\s\S]*?<\/li>/g) || [];
      const card = `<li><a href="./${dir}"><b>${esc(p.en.title)}</b><small>${longDate(p.date)}</small><span>${esc(excerpt(p.en.body))}</span></a></li>`;
      const dated = cards.map((c) => { return { c, iso: isoOf((c.match(/<small>([^<]+)<\/small>/) || [])[1] || "0") }; });
      dated.push({ c: card, iso: p.date });
      dated.sort((a, b2) => b2.iso.localeCompare(a.iso));
      h = h.replace(cardsM[0], `<ul class="cards">${dated.slice(0, cards.length || 6).map((x) => x.c).join("")}</ul>`);
      wr("index.html", h);
    }

    // feed and sitemap
    let feed = rd("feed.xml");
    const item = `<item><title>${esc(p.en.title)}</title><link>${SITE}/${dir}</link><guid>${SITE}/${dir}</guid><pubDate>${rfcDate(p.date)}</pubDate><description>${esc(excerpt(p.en.body))}</description></item>`;
    feed = feed.replace("<item>", item + "<item>");
    const items = feed.match(/<item>[\s\S]*?<\/item>/g) || [];
    if (items.length > 20) for (const extra of items.slice(20)) feed = feed.replace(extra, "");
    wr("feed.xml", feed);
    let sm = rd("sitemap.xml");
    if (!sm.includes(`${SITE}/${dir}`)) sm = sm.replace(`<url><loc>${SITE}/about/</loc></url>`, `<url><loc>${SITE}/about/</loc></url><url><loc>${SITE}/${dir}</loc></url>`);
    wr("sitemap.xml", sm);
    console.log("Added", dir);
  }
})().catch((e) => { console.error(e); process.exit(1); });
