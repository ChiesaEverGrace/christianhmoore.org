# christianhmoore.org — Being in The Way

Static site served by GitHub Pages. Each post lives at `blog/YYYY/MM/slug/index.html`.

## When adding a post

So search engines and AI assistants can read it correctly, each post's `<head>` carries:

- `<meta name="description">` and `og:description`: the first sentence or two of the post itself,
  under 155 characters, skipping an opening Bible quotation. Not a cut-off excerpt ending in "…".
- `<link rel="canonical">` with the post's full URL.
- One `BlogPosting` block just before `</head>`:

```html
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BlogPosting",
"headline":"POST TITLE","description":"SAME AS META DESCRIPTION","datePublished":"YYYY-MM-DD",
"url":"https://christianhmoore.org/blog/YYYY/MM/slug/","mainEntityOfPage":"https://christianhmoore.org/blog/YYYY/MM/slug/",
"inLanguage":"en","author":{"@type":"Person","@id":"https://christianhmoore.org/#person","name":"Christian H. Moore","url":"https://christianhmoore.org/about/"},
"isPartOf":{"@type":"Blog","@id":"https://christianhmoore.org/blog/#blog","name":"Being in The Way"},
"workTranslation":{"@type":"BlogPosting","headline":"TITOLO ITALIANO","url":"https://evergrace.it/manna/manna-YYYY-MM-DD/","inLanguage":"it"}}</script>
```

Leave out `workTranslation` when the post has no Manna per Oggi version on evergrace.it.
Also add the post to `sitemap.xml`, `feed.xml`, the blog index and, if it is among the newest, `llms.txt`.
