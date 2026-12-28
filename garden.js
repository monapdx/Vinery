(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const cfg = window.GARDEN || {};
  const title = cfg.title || "Digital Garden";
  const slugOK = s => typeof s === "string" && /^[a-zA-Z0-9_-]+$/.test(s);
  const selected = new URLSearchParams(location.search).get("note");
  const noteURL = slug => "garden.html?note=" + encodeURIComponent(slug);
  const cache = new Map();
  const notesBase = new URL("notes/", location.href);

  let notes = [];
  let parsingNote = null;

  // FILE PATHS

  function validatePath(path) {
    if (
      typeof path !== "string" ||
      !/\.md$/i.test(path) ||
      path.split("/").some(part =>
        !part ||
        part === "." ||
        part === ".." ||
        /[\\\x00-\x1f\x7f]/.test(part)
      )
    ) {
      throw new Error("Invalid note path: " + path);
    }

    return path;
  }

  function sourceURL(note) {
    return "notes/" + note.path
      .split("/")
      .map(encodeURIComponent)
      .join("/");
  }

  function sourceBase(note) {
    return note
      ? new URL(sourceURL(note), location.href)
      : notesBase;
  }

  function noteAtURL(url) {
    return notes.find(n => {
      const source = sourceBase(n);

      return url.origin === source.origin &&
        url.pathname === source.pathname;
    });
  }

  // ELEMENT HELPERS

  const el = (tag, text, cls) => {
    const node = document.createElement(tag);

    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;

    return node;
  };

  const link = (text, href) => {
    const a = el("a", text);
    a.href = href;
    return a;
  };

  // LOAD NOTES

  const fetchText = async url => {
    const res = await fetch(url, { cache: "no-cache" });

    if (!res.ok) {
      throw new Error("Could not load " + url);
    }

    return res.text();
  };

  function getNote(slug) {
    const note = notes.find(n => n.slug === slug);

    if (!note) {
      return Promise.reject(new Error("Unknown note: " + slug));
    }

    if (!cache.has(slug)) {
      cache.set(slug, fetchText(sourceURL(note)));
    }

    return cache.get(slug);
  }

  // LIGHT AND DARK MODE

  function setTheme() {
    let stored;

    try {
      stored = localStorage.getItem("garden-theme");
    } catch {}

    if (stored === "dark" || stored === "light") {
      document.documentElement.dataset.theme = stored;
    }

    $("theme").addEventListener("click", () => {
      const active =
        document.documentElement.dataset.theme ||
        (matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light");

      const next = active === "dark" ? "light" : "dark";

      document.documentElement.dataset.theme = next;

      try {
        localStorage.setItem("garden-theme", next);
      } catch {}
    });
  }

  // CATEGORIES

  function categories() {
    const groups = new Map();

    for (const n of notes) {
      const c = n.category || "Uncategorized";

      if (!groups.has(c)) {
        groups.set(c, []);
      }

      groups.get(c).push(n);
    }

    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b));
  }

  // HIERARCHICAL SIDEBAR
  // All folders are closed by default.

  function setupNav() {
    const navigation = $("navigation");

    navigation.replaceChildren();

    const collator = new Intl.Collator(undefined, {
      numeric: true,
      sensitivity: "base"
    });

    const tree = {
      folders: new Map(),
      notes: []
    };

    for (const note of notes) {
      const parts = note.path.split("/");

      parts.pop();

      let current = tree;

      for (const folder of parts) {
        if (!current.folders.has(folder)) {
          current.folders.set(folder, {
            folders: new Map(),
            notes: []
          });
        }

        current = current.folders.get(folder);
      }

      current.notes.push(note);
    }

    // Remember folders explicitly expanded by the user.

    let expanded = new Set();

    const folderKey = "garden-expanded-folders";

    try {
      const saved = JSON.parse(
        localStorage.getItem(folderKey) || "[]"
      );

      if (Array.isArray(saved)) {
        expanded = new Set(saved);
      }
    } catch {}

    const activePath =
      notes.find(n => n.slug === selected)?.path || "";

    function renderTree(branch, parent, prefix = "") {
      const folders = [...branch.folders.entries()]
        .sort(([a], [b]) => collator.compare(a, b));

      const sortedNotes = [...branch.notes]
        .sort((a, b) => collator.compare(a.title, b.title));

      for (const note of sortedNotes) {
        const a = link(note.title, noteURL(note.slug));

        if (selected === note.slug) {
          a.setAttribute("aria-current", "page");
        }

        parent.append(a);
      }

      for (const [name, folder] of folders) {
        const details = el("details", undefined, "nav-folder");
        const folderPath = prefix + name + "/";

        // Open only previously expanded folders or
        // folders containing the currently selected note.

        details.open =
          activePath.startsWith(folderPath) ||
          expanded.has(folderPath);

        details.addEventListener("toggle", () => {
          if (details.open) {
            expanded.add(folderPath);
          } else {
            expanded.delete(folderPath);
          }

          try {
            localStorage.setItem(
              folderKey,
              JSON.stringify([...expanded])
            );
          } catch {}
        });

        const summary = el(
          "summary",
          name.replace(/[-_]+/g, " ")
        );

        const children = el(
          "div",
          undefined,
          "nav-children"
        );

        renderTree(folder, children, folderPath);

        details.append(summary, children);
        parent.append(details);
      }
    }

    const root = el("div", undefined, "nav-group nav-tree");

    renderTree(tree, root);
    navigation.append(root);

    $("note-count").textContent =
      notes.length +
      (notes.length === 1 ? " note" : " notes");
  }

  // NOTE METADATA

  function meta(note, parent) {
    parent.append(
      el("span", note.category || "Uncategorized")
    );

    if (cfg.showStatus !== false && note.status) {
      parent.append(el("span", note.status, "status"));
    }
  }

  // NOTE CARDS

  function cards(list, pending = false) {
    const target = $("notes-list");

    target.replaceChildren();

    $("results-count").textContent = pending
      ? "Searching…"
      : list.length + (list.length === 1 ? " note" : " notes");

    if (!list.length) {
      target.append(
        el(
          "p",
          pending
            ? "Searching note content…"
            : "No matching notes."
        )
      );
    }

    const collator = new Intl.Collator(undefined, {
      numeric: true,
      sensitivity: "base"
    });

    const ordered = [...list].sort((a, b) =>
      collator.compare(a.category, b.category) ||
      collator.compare(a.title, b.title)
    );

    for (const n of ordered) {
      const a = link("", noteURL(n.slug));

      a.className = "note-card";

      const head = el("div", undefined, "card-top");

      meta(n, head);

      a.append(head);
      a.append(el("h3", n.title));

      if (n.description) {
        a.append(el("p", n.description));
      }

      if (n.tags.length) {
        const tags = el("div", undefined, "tag-list");

        n.tags.forEach(t => {
          tags.append(el("span", "#" + t));
        });

        a.append(tags);
      }

      target.append(a);
    }
  }

  // HOMEPAGE AND SEARCH

  function index() {
    $("home-title").textContent = title;
    $("garden-description").textContent = cfg.description || "";

    for (const [c] of categories()) {
      const option = el("option", c);

      option.value = c;

      $("category").append(option);
    }

    let revision = 0;

    async function search() {
      const rev = ++revision;
      const q = $("search").value.trim().toLowerCase();
      const category = $("category").value;

      const list = notes.filter(
        n => !category || n.category === category
      );

      if (!q) return cards(list);

      const matches = n =>
        [n.title, n.description, n.category, ...n.tags]
          .join(" ")
          .toLowerCase()
          .includes(q);

      cards(list.filter(matches), true);

      const full = await Promise.all(
        list.map(async n => {
          if (matches(n)) return n;

          try {
            return (await getNote(n.slug))
              .toLowerCase()
              .includes(q)
              ? n
              : null;
          } catch {
            return null;
          }
        })
      );

      if (rev === revision) {
        cards(full.filter(Boolean));
      }
    }

    $("search").addEventListener("input", search);
    $("category").addEventListener("change", search);

    cards(notes);
  }

  // HEADING ANCHORS

  function headingSlug(text) {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, "")
      .replace(/\s/g, "-");
  }

  // NOTE LOOKUP

  function findNote(value) {
    const name = value.trim();

    const normalized = name
      .replace(/\.md$/i, "")
      .toLowerCase();

    const bySlug = notes.find(
      n => n.slug.toLowerCase() === normalized
    );

    if (bySlug) return bySlug;

    if (name.includes("/")) {
      const path = /\.md$/i.test(name)
        ? name
        : name + ".md";

      try {
        const encoded = path
          .split("/")
          .map(encodeURIComponent)
          .join("/");

        const bases = /^\.\.?\//.test(path)
          ? [sourceBase(parsingNote)]
          : [notesBase, sourceBase(parsingNote)];

        for (const base of bases) {
          const n = noteAtURL(new URL(encoded, base));

          if (n) return n;
        }
      } catch {}

      return undefined;
    }

    const byTitle = notes.filter(
      n =>
        n.title.toLowerCase() === normalized ||
        headingSlug(n.title) === normalized
    );

    if (byTitle.length === 1) {
      return byTitle[0];
    }

    const byFilename = notes.filter(
      n =>
        n.path
          .split("/")
          .pop()
          .replace(/\.md$/i, "")
          .toLowerCase() === normalized
    );

    return byFilename.length === 1
      ? byFilename[0]
      : undefined;
  }

  // WIKILINKS

  function wikiTarget(raw) {
    const [target, ...label] = raw.split("|");
    const hash = target.indexOf("#");

    const name = hash === -1
      ? target
      : target.slice(0, hash);

    const fragment = hash === -1
      ? ""
      : target.slice(hash + 1);

    const n = findNote(name);

    return {
      note: n,
      label: label.join("|").trim() || target.trim(),

      href: n
        ? noteURL(n.slug) +
          (fragment
            ? "#" + encodeURIComponent(headingSlug(fragment))
            : "")
        : ""
    };
  }

  const esc = s => s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  // MARKED CONFIGURATION

  window.marked.use({
    gfm: true,

    renderer: {
      html(token) {
        return token.raw;
      }
    },

    extensions: [
      {
        name: "wikilink",
        level: "inline",

        start(src) {
          return src.indexOf("[[");
        },

        tokenizer(src) {
          const m = /^\[\[([^\]\n]+)\]\]/.exec(src);

          if (m) {
            return {
              type: "wikilink",
              raw: m[0],
              text: m[1]
            };
          }
        },

        renderer(token) {
          const t = wikiTarget(token.text);

          return t.href
            ? '<a href="' + esc(t.href) + '">' +
                esc(t.label) + '</a>'
            : '<span class="missing">' +
                esc(t.label) + '</span>';
        }
      }
    ]
  });

  // ALLOWED HTML ELEMENTS

  const allowed = new Set(
    "p h1 h2 h3 h4 h5 h6 ul ol li strong em b i del s blockquote pre code hr br a img table thead tbody tr th td input span".split(" ")
  );

  // RESOLVE LINKS AND IMAGES

  function resolveURL(raw, kind, note) {
    if (!raw) return null;

    raw = raw.trim();

    if (kind === "a" && raw.startsWith("#")) {
      return raw;
    }

    try {
      const absolute =
        /^[a-z][a-z\d+.-]*:/i.test(raw) ||
        raw.startsWith("//");

      if (
        !absolute &&
        kind === "a" &&
        /^garden\.html\?/.test(raw)
      ) {
        const u = new URL(raw, location.href);
        const n = findNote(u.searchParams.get("note") || "");

        return n
          ? noteURL(n.slug) + u.hash
          : null;
      }

      const u = new URL(raw, sourceBase(note));

      if (kind === "a" && /\.md$/i.test(u.pathname)) {
        const n = noteAtURL(u);

        if (n) {
          return noteURL(n.slug) + u.hash;
        }

        if (
          !absolute &&
          /^[^/\\?#]+\.md(?:[?#]|$)/i.test(raw)
        ) {
          const basename = decodeURIComponent(
            u.pathname.split("/").pop()
          ).replace(/\.md$/i, "");

          const moved = notes.find(
            n => n.slug === basename
          );

          if (moved) {
            return noteURL(moved.slug) + u.hash;
          }
        }
      }

      if (
        kind === "img" &&
        !["http:", "https:"].includes(u.protocol)
      ) {
        return null;
      }

      if (
        kind === "a" &&
        !["http:", "https:", "mailto:"].includes(u.protocol)
      ) {
        return null;
      }

      return u.href;

    } catch {
      return null;
    }
  }

  // MARKDOWN AND HTML RENDERER

  function cleanMarkdown(md, note) {
    const template = document.createElement("template");

    const previousNote = parsingNote;
    parsingNote = note;

    try {
      template.innerHTML = window.marked.parse(md);
    } finally {
      parsingNote = previousNote;
    }

    const fragment = document.createDocumentFragment();

    function clone(node, parent) {
      if (node.nodeType === Node.TEXT_NODE) {
        parent.append(
          document.createTextNode(node.textContent)
        );

        return;
      }

      if (node.nodeType !== Node.ELEMENT_NODE) {
        return;
      }

      const tag = node.localName;

      if (
        node.namespaceURI !== "http://www.w3.org/1999/xhtml" ||
        !allowed.has(tag)
      ) {
        return;
      }

      const dst = el(tag);

      // Links

      if (tag === "a") {
        const url = resolveURL(
          node.getAttribute("href"),
          "a",
          note
        );

        if (url) dst.href = url;
      }

      // Images and image dimensions

      if (tag === "img") {
        const url = resolveURL(
          node.getAttribute("src"),
          "img",
          note
        );

        if (!url) return;

        dst.src = url;
        dst.alt = node.getAttribute("alt") || "";
        dst.loading = "lazy";

        const width = node.getAttribute("width");
        const height = node.getAttribute("height");

        if (
          width &&
          /^\d+$/.test(width) &&
          Number(width) > 0 &&
          Number(width) <= 8192
        ) {
          dst.width = Number(width);
        }

        if (
          height &&
          /^\d+$/.test(height) &&
          Number(height) > 0 &&
          Number(height) <= 8192
        ) {
          dst.height = Number(height);
        }
      }

      // Task lists

      if (tag === "input") {
        if (node.getAttribute("type") !== "checkbox") {
          return;
        }

        dst.type = "checkbox";
        dst.checked = node.hasAttribute("checked");
        dst.disabled = true;
      }

      // Ordered lists

      if (
        tag === "ol" &&
        /^\d+$/.test(node.getAttribute("start") || "")
      ) {
        dst.start = Number(node.getAttribute("start"));
      }

      // Unresolved wikilinks

      if (tag === "span" && node.className === "missing") {
        dst.className = "missing";
      }

      // Code blocks

      if (
        tag === "code" &&
        /^language-[\w+-]+$/.test(node.className)
      ) {
        dst.className = node.className;
      }

      // Table alignment

      if (
        ["th", "td"].includes(tag) &&
        ["left", "center", "right"].includes(
          node.getAttribute("align")
        )
      ) {
        dst.style.textAlign = node.getAttribute("align");
      }

      // Link and image titles

      if (
        ["a", "img"].includes(tag) &&
        node.hasAttribute("title")
      ) {
        dst.title = node.getAttribute("title");
      }

      // Process nested elements

      for (const child of node.childNodes) {
        clone(child, dst);
      }

      if (tag === "table") {
        const wrap = el("div", undefined, "table-wrap");

        wrap.append(dst);
        parent.append(wrap);
      } else {
        parent.append(dst);
      }
    }

    for (const child of template.content.childNodes) {
      clone(child, fragment);
    }

    return fragment;
  }

  // TABLE OF CONTENTS

  function makeOutline() {
    const used = new Set();
    const toc = $("toc");

    for (
      const h of $("content")
        .querySelectorAll("h1,h2,h3,h4,h5,h6")
    ) {
      const base = headingSlug(h.textContent) || "section";

      let id = base;
      let i = 1;

      while (used.has(id)) {
        id = base + "-" + i++;
      }

      used.add(id);

      h.id = id;

      if (["H2", "H3", "H4"].includes(h.tagName)) {
        const a = link(
          h.textContent,
          "#" + encodeURIComponent(id)
        );

        a.dataset.level = h.tagName.slice(1);

        toc.append(a);
      }
    }

    $("outline").hidden = !toc.children.length;

    function scrollHash() {
      try {
        document.getElementById(
          decodeURIComponent(location.hash.slice(1))
        )?.scrollIntoView();
      } catch {}
    }

    if (location.hash) {
      requestAnimationFrame(scrollHash);
    }
  }

  // BACKLINKS

  async function backlinks(current) {
    const hits = await Promise.all(
      notes
        .filter(n => n.slug !== current.slug)
        .map(async n => {
          try {
            const dom = cleanMarkdown(
              await getNote(n.slug),
              n
            );

            return [...dom.querySelectorAll("a[href]")]
              .some(a => {
                const u = new URL(a.href, location.href);

                return (
                  u.origin === location.origin &&
                  u.pathname ===
                    new URL("garden.html", location.href).pathname &&
                  u.searchParams.get("note") === current.slug
                );
              })
              ? n
              : null;

          } catch {
            return null;
          }
        })
    );

    const incoming = hits.filter(Boolean);

    if (incoming.length) {
      for (const n of incoming) {
        const li = el("li");

        li.append(
          link(n.title, noteURL(n.slug))
        );

        $("backlink-list").append(li);
      }

      $("backlinks").hidden = false;
    }
  }

  // INDIVIDUAL NOTE PAGE

  async function renderNote() {
    const n = slugOK(selected) &&
      notes.find(n => n.slug === selected);

    if (!n) {
      throw new Error("This note is not listed in the garden.");
    }

    $("crumb").textContent = n.title;

    document.title = n.title + " · " + title;

    meta(n, $("note-meta"));

    const content = $("content");

    content.replaceChildren(
      cleanMarkdown(await getNote(n.slug), n)
    );

    if (!content.querySelector("h1")) {
      content.prepend(el("h1", n.title));
    }

    makeOutline();

    $("raw-link").href = sourceURL(n) + "?raw=1";
    $("raw-link").hidden = false;

    backlinks(n);
  }

  // INITIALIZATION

  async function init() {
    $("garden-name").textContent = title;
    $("footer-name").textContent = title;
    document.title = title;

    setTheme();

    try {
      const manifest = JSON.parse(
        await fetchText("notes.json")
      );

      if (!Array.isArray(manifest)) {
        throw new Error("notes.json must contain an array.");
      }

      const seen = new Set();
      const seenPaths = new Set();

      notes = manifest.map(n => {
        if (
          !n ||
          !slugOK(n.slug) ||
          typeof n.title !== "string" ||
          !n.title.trim() ||
          seen.has(n.slug)
        ) {
          throw new Error(
            "Invalid or duplicate note entry in notes.json."
          );
        }

        seen.add(n.slug);

        const path = validatePath(
          n.path === undefined
            ? n.slug + ".md"
            : n.path
        );

        if (seenPaths.has(path)) {
          throw new Error("Duplicate note path: " + path);
        }

        seenPaths.add(path);

        return {
          slug: n.slug,
          path: path,
          title: n.title,

          category:
            typeof n.category === "string" && n.category
              ? n.category
              : "Uncategorized",

          description:
            typeof n.description === "string"
              ? n.description
              : "",

          status:
            typeof n.status === "string"
              ? n.status
              : "",

          tags:
            Array.isArray(n.tags)
              ? n.tags.filter(t => typeof t === "string")
              : []
        };
      });

      setupNav();

      if (document.body.dataset.page === "index") {
        index();
      } else {
        await renderNote();
      }

    } catch (error) {
      const target = $("content") || $("notes-list");

      target.replaceChildren(
        el(
          "div",
          "Unable to open the garden: " +
            error.message +
            (
              location.protocol === "file:"
                ? " Open this site through a local server."
                : ""
            ),
          "error"
        )
      );
    }
  }

  init();
})();