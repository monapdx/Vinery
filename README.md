# 𝐃𝐈𝐆𝐈𝐓𝐀𝐋 𝐆𝐀𝐑𝐃𝐄𝐍

<img src="assets/banner.svg">

<img align="left" src="https://raw.githubusercontent.com/monapdx/Vinery/refs/heads/main/assets/basil.gif" height="100">A lightweight, static Markdown-powered garden. No package installation, framework, API token, build process or backend needed. Marked 17.0.5 is included locally under its MIT license. The source notes remain editable Markdown.
<br clear="left">
## 𝐏𝐑𝐄𝐕𝐈𝐄𝐖 𝐎𝐍 𝐖𝐈𝐍𝐃𝐎𝐖𝐒

Extract the ZIP. Open a terminal from the extracted `digital-garden` folder and run:

    py -m http.server 8000

<img align="right" src="https://raw.githubusercontent.com/monapdx/Vinery/refs/heads/main/assets/pink-rose-stem.gif" height="140">If your Python installation uses `python` instead of `py`, use that.

Open http://localhost:8000 in your browser. Press Ctrl+C to stop the server.

Opening the HTML directly with File Explorer is not supported: browsers block local fetch requests.

## 𝐏𝐔𝐁𝐋𝐈𝐒𝐇 𝐓𝐎 𝐆𝐈𝐓𝐇𝐔𝐁 𝐏𝐀𝐆𝐄𝐒

1. Create a GitHub repository and copy the **contents** of this folder (including
   `.nojekyll`, `vendor/`, and `notes/`) into its root.
2. Commit and push using GitHub Desktop or the GitHub website.
3. In the repository's Settings → Pages, choose Deploy from a branch, then your
   branch (usually main) and / (root). Save.
4. Visit the Pages URL GitHub provides after deployment.

## 𝐀𝐃𝐃 𝐍𝐄𝐖 𝐍𝐎𝐓𝐄𝐒

Create a file such as `notes/my-new-note.md`:

    # My new note

    An idea I'm developing.

Then add an entry to the JSON array in `notes.json` (include a comma between entries):

    {
      "slug": "my-new-note",
      "title": "My new note",
      "category": "Ideas",
      "description": "An idea I'm developing.",
      "status": "seedling",
      "tags": ["ideas"]
    }

- The slug must match the Markdown filename without .md; use letters, numbers,
hyphens and underscores. Keep it unique.
- Only slug and title are required.
- Categories, sidebar, and search are generated from the manifest.
- Search includes note text; it is fetched on demand.
- Status is optional; suggested values are seedling, budding, and evergreen.
- No HTML changes are needed when adding notes. The JSON manifest is intentionally manual so you control which notes are listed.
- Do not publish private Markdown to a public repository, even if absent from
the manifest.

## 𝐋𝐈𝐍𝐊 𝐓𝐎 𝐎𝐓𝐇𝐄𝐑 𝐍𝐎𝐓𝐄𝐒

- Wikilink: `[[my-new-note]]`
- Aliased wikilink: `[[my-new-note|My idea]]`
- Heading link: `[[my-new-note#A heading]]`
- Standard Markdown: `[My idea](my-new-note.md)`
- Heading link in same note: `[A heading](#a-heading)`
- External links: regular Markdown syntax.

<img align="left" src="https://raw.githubusercontent.com/monapdx/Vinery/refs/heads/main/assets/tulips.gif" height="100">Wikilinks resolve to notes in the manifest; unresolved ones appear underlined without a clickable destination. Incoming links appear in a note's Linked from section. Relative image and non-note links resolve from the notes/ directory. For example, put a photo in assets/ and link with `![Photo](../assets/photo.jpg)`.
<br clear="left">

Markdown headings get generated anchor IDs. Standard GitHub-flavored syntax such as tables, fenced code, strikethrough and task lists is supported. Raw HTML is displayed literally for safety; YAML frontmatter, Obsidian embeds and callouts are not supported. The renderer is designed for trusted personal Markdown, not as a general-purpose HTML sanitizer.
<br clear="left">

## 𝐂𝐔𝐒𝐓𝐎𝐌𝐈𝐙𝐄

- `config.js`: garden name, description, status visibility.
- `style.css`: colors, typography, dimensions, and responsive layouts.
- `index.html`: homepage structure.
- `garden.html`: single reusable note page.
- `garden.js`: shared rendering, search, navigation, internal links and backlinks.
- `notes.json`: published note index.
- `notes/`: your actual content.
- `vendor/`: bundled Markdown parser and license; keep these files together.

The included GitHub resource list is the supplied document with the filename normalized and a dangling Contents entry for "Link Check Notes" removed; no resource links or descriptions were changed. Start here is an editable sample.

## 𝐓𝐑𝐀𝐃𝐄 𝐎𝐅𝐅𝐒

<img align="left" src="https://raw.githubusercontent.com/monapdx/Vinery/refs/heads/main/assets/hibiscus.gif" height="100">All content is rendered with JavaScript, so search-engine indexing and social previews may be less reliable than a pre-generated static HTML site. The index is loaded from JSON rather than enumerating the directory. Backlinks check the other listed notes; for a very large garden a generated link index would be more efficient.
