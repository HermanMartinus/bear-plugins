# Bear Blog plugins

The following scripts are extentions for the Bear Blog platform. These are not official extensions to Bear and may need a bit of tweaking here and there. [Consider contributing!](/CONTRIBUTIONS.md)

They are separated into **Blog** and **Dashboard** tools to distinguish if they are used on the rendering of the blog, or if they are an extension to the Bear editor and dashboard. 

These extensions can be used by copying and pasting the JS into a `<script></script>` tag in the footer directive of your blog. 

**Copying the code is preferred over linking via the GitHub CDN** 

- It gives you more control over the script which can be modified as you see fit
- It loads instantly without additional network requests
- It prevents plugin updates from negatively affecting your blog

## Blog

### Pagination on blog

Add pagination to blog page and post embeds instead of displaying all posts at once. 

[Code](/plugins/pagination.js)

### Reading time on post

Display the estimated reading time for a post.

[Code](/plugins/reading-time.js)

### Search posts

Search post titles on the blog page with a search input. 

[Code](/plugins/search-posts.js)

### Blog archive

Groups blog posts by month with year filtering, search, and pagination.

[Code](/plugins/blog-archive.js)

### Editor shortcut

Easily open the post or homepage editor using `Ctrl + E`

[Code](/plugins/editor-link.js)

### Copy code button

Adds a button to code blocks to easily copy the content.

[Code](/plugins/copy-code.js)

### Password protect blog

Add a password to a blog in order to view the content.

*Note: This is circumventable by anyone with a decent understanding of JavaScript and so should only be used to protect non-sensitive information.*

[Code](/plugins/password-protect.js)

### Table of contents

Generate a table of contents at the top of a post based on the titles in the post. Configuration at top of script.

[Code](/plugins/table-of-contents.js)

### Post tag links

Display clickable tag links next to each post on the blog page, linking to filtered views.

[Code](/plugins/post-tags.js)

### Redirect www to root

Redirect a custom domain blog with a `www` subdomain to the root domain.

[Code](/plugins/redirect-domain.js)

*Note: This is best added to the `<head>` section instead of the `<footer>` section since it needs to execute immediately.

### Inline currency converter

Converts inline currency amounts to a selected currency using live exchange rates. Add `<span class="currency" data-amount="100 USD">$100</span>` to your posts and a global dropdown will appear allowing readers to convert all amounts at once.

[Code](/plugins/currency-converter.js)

### Translate snippets

Translates Bear Blog UI snippets (footer "Powered by" text, subscribe page, and upvote button labels) into another language. Defaults to Portuguese (pt-BR) — modify the replacement strings for your language.

[Code](/plugins/translate-snippets.js)

### Link previews

Transforms standalone links into rich preview cards showing the page title, description, and meta image. Links must be the sole content of a paragraph (e.g. a bare URL on its own line in Markdown).

[Code](/plugins/link-previews.js)

### Aria current

Sets the `aria-current` tag on links in the nav bar if they match the current page. Note that this checks the canonical URL in the link tag in the header. This has two benefits:

1. It's more accessible.
2. It allows you to style the link using CSS by querying `a[aria-current]`.

[Code](/plugins/aria-current.js)

### Hide current post from embeds

Removes the current post from an embedded post lists, so readers aren't shown a link to the page they're already on.

[Code](/plugins/hide-current-post.js)

### Multi-language post

Write one post in several languages and let readers switch between them. Put a marker line before each language, and `{/lang}` after the last one if shared content (like a post embed) follows:

```
Shared text, always visible.

{lang: en}
Hello, this is my article.

{lang: vi}
Xin chào, đây là bài viết của tôi.

{/lang}
```

Leave a blank line before each marker. A language can appear more than once; all its blocks show together. Use standard codes (`ja`, not `jp`) so browser language matching works.

The plugin shows one language and adds a switcher above it. It picks the start language from `?lang=xx` in the URL, then the reader's last choice, then the browser language. Set button labels in `LABELS` at the top of the script.

*Note: RSS feeds, email newsletters and readers without JavaScript see all languages and the markers.*

[Code](/plugins/multi-language-post.js)

## Dashboard
These scripts can be added to [the footer of your dashboard](https://bearblog.dev/dashboard/customise/) in a `<script></script>` element.  

### Version history

Store a version history in browser for easy recovery of older versions of posts

[Code](/plugins/version-history.js)

### Full height editor

Expands the post and homepage content editor to the bottom of the screen. 

[Code](/plugins/full-height-editor.js)

### Post counter

Count and display total posts and pages in the dashboard.

[Code](/plugins/dashboard-post-counter.js)

### Rich text editor

Format posts, pages and your homepage with a toolbar and live Markdown styling. Navigation gets a smaller set of tools for links and inline formatting. The editor uses Bear's own textareas, draft recovery, media picker and preview. It loads no external scripts.

Select text or place the cursor where you want to write. Use **Cmd** (Mac) or **Ctrl** with **B** for bold, **I** for italics, **K** for a link or **/** for the shortcut guide. Press **Enter** to continue a list and **Enter** again on an empty item to finish it.

Use **Code** (**Cmd/Ctrl + E**) on part of a line for inline code. Select a full line or several lines to create a fenced code block. **Code block** (**Cmd/Ctrl + Shift + E**) always works on whole lines.

The toolbar replaces the links below the editor. **Insert media** opens Bear's file picker directly. The folder opens the media manager, the eye previews a post or page, and the book opens the Markdown cheatsheet.

Toggle styling with **Aa**. Markdown stays editable when styling switches off automatically above 50,000 characters or 3,000 lines.

[Code](/plugins/rich-text-editor.js)

### Skip navigation

Adds a "Skip to main content" link as the first focusable element on the dashboard, allowing keyboard users and screen readers to bypass navigation and jump directly to the main content area.

[Code](/plugins/dashboard-skip-nav.js)

### Word Counter

Displays the number of words in the content of your blog post, updates as you type. By [ReedyBear](https://reedybear.bearblog.dev/bearblog/). 

*Customization: use `span.counter-display {}` in your theme's CSS. Also, the code has a short configurations section at the top.*

[Code](/plugins/dashboard-word-counter.js)

### Tag Autocomplete

Adds autocomplete when you're typing tags on your edit post page. To select a tag, click on it OR use Tab to select & Enter/Space to accept. To close the suggestion list, press *Escape* or click anywhere on your screen (*outside of the tag list*).

*Configure: Several options at the top of the script can be changed, and are documented there.*

[Code](/plugins/dashboard-tag-autocomplete.js)
