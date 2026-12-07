# Third-party notices

wilco's image ships the packages below, with the web app built from some of them. Each is used under its own licence, named here as its package declares it; the API's are in the image with their licence texts, in each package's directory under `apps/api/node_modules`; the web app's are bundled into its files, and their licence texts are at each package's home page. The lists were made from `pnpm licenses list --prod` for the API, the web app and the contracts, the platform packages pnpm's list leaves out (read from their `package.json`), and the lockfile of the Claude Desktop add-on's bridge (`apps/api/mcpb/package-lock.json`). `<platform>` is the platform the image was built for, such as `linux-x64` or `linux-arm64`.

The image's base, `node:24-slim`, carries Node.js (MIT) and Debian packages under their own licences, listed in `/usr/share/doc` in the image.

## libvips (LGPL-3.0-or-later)

sharp, which re-encodes pictures, loads libvips as a shared library from `@img/sharp-libvips-<platform>` (`lib/` in that package's directory in the image). libvips and several of the libraries built into it (glib, fribidi, libexif, libheif, librsvg, pango, proxy-libintl) are used under the GNU Lesser General Public License, version 3 or later; the others under the licences that package's README lists (BSD, MIT, MPL-1.1 for cairo, zlib and others), and its `versions.json` names each library's version.

- libvips source: https://github.com/libvips/libvips
- How the shared library is built, with every library and version: https://github.com/lovell/sharp-libvips
- LGPL-3.0 text: https://www.gnu.org/licenses/lgpl-3.0.txt

wilco does not change libvips. It stays a separate file in that directory, so it can be replaced by a build of your own of a compatible version.

## The API and the web app

### MIT

- @angular/cdk 22.3.0
- @angular/common 22.3.0
- @angular/compiler 22.3.0
- @angular/core 22.3.0
- @angular/forms 22.3.0
- @angular/platform-browser 22.3.0
- @angular/router 22.3.0
- @better-auth/core 1.7.26
- @better-auth/drizzle-adapter 1.7.26
- @better-auth/kysely-adapter 1.7.26
- @better-auth/memory-adapter 1.7.26
- @better-auth/mongo-adapter 1.7.26
- @better-auth/prisma-adapter 1.7.26
- @better-auth/telemetry 1.7.26
- @better-auth/utils 0.5.1
- @better-fetch/fetch 1.3.3
- @borewit/text-codec 0.2.3
- @casl/ability 7.1.3
- @floating-ui/core 1.8.0
- @floating-ui/dom 1.8.0
- @floating-ui/utils 0.2.12
- @hono/node-server 2.1.9
- @img/colour 1.1.0
- @lukeed/csprng 1.1.0
- @napi-rs/canvas 1.2.1 (pdf.js's canvas)
- @napi-rs/canvas-<platform> 1.2.1 (its native module, with Skia under BSD-3-Clause)
- @nestjs/common 12.5.1
- @nestjs/core 12.5.1
- @nestjs/platform-express 12.5.1
- @nestjs/serve-static 12.1.1
- @noble/ciphers 2.4.0
- @noble/hashes 2.4.0
- @standard-schema/spec 1.1.0
- @tiptap/core 3.35.0
- @tiptap/extension-blockquote 3.35.0
- @tiptap/extension-bold 3.35.0
- @tiptap/extension-bullet-list 3.35.0
- @tiptap/extension-code 3.35.0
- @tiptap/extension-code-block 3.35.0
- @tiptap/extension-document 3.35.0
- @tiptap/extension-dropcursor 3.35.0
- @tiptap/extension-gapcursor 3.35.0
- @tiptap/extension-hard-break 3.35.0
- @tiptap/extension-heading 3.35.0
- @tiptap/extension-horizontal-rule 3.35.0
- @tiptap/extension-image 3.35.0
- @tiptap/extension-italic 3.35.0
- @tiptap/extension-link 3.35.0
- @tiptap/extension-list 3.35.0
- @tiptap/extension-list-item 3.35.0
- @tiptap/extension-list-keymap 3.35.0
- @tiptap/extension-ordered-list 3.35.0
- @tiptap/extension-paragraph 3.35.0
- @tiptap/extension-strike 3.35.0
- @tiptap/extension-table 3.35.0
- @tiptap/extension-text 3.35.0
- @tiptap/extension-underline 3.35.0
- @tiptap/extensions 3.35.0
- @tiptap/markdown 3.35.0
- @tiptap/pm 3.35.0
- @tiptap/starter-kit 3.35.0
- @tiptap/suggestion 3.35.0
- @tokenizer/inflate 0.6.1
- @tokenizer/token 0.3.0
- accepts 2.0.0
- append-field 1.0.0
- better-auth 1.7.26
- better-call 1.4.6
- body-parser 2.4.0
- busboy 1.6.0
- bytes 3.1.2
- call-bind-apply-helpers 1.0.2
- call-bound 1.0.4
- content-disposition 2.0.1
- content-type 2.1.0
- cookie 0.7.2
- cookie-signature 1.2.2
- cors 2.8.6
- debug 4.4.3
- defu 6.1.7
- depd 2.0.0
- dunder-proto 1.0.1
- ee-first 1.1.1
- encodeurl 2.0.3
- es-define-property 1.0.1
- es-errors 1.3.0
- es-object-atoms 1.1.2
- escape-html 1.0.3
- etag 1.8.1
- express 5.3.0
- fast-safe-stringify 2.1.1
- file-type 22.3.0
- finalhandler 2.1.1
- forwarded 0.2.0
- fresh 2.0.0
- function-bind 1.1.2
- get-intrinsic 1.3.0
- get-proto 1.0.1
- gopd 1.2.0
- has-symbols 1.1.0
- hasown 2.0.4
- hono 4.13.19
- http-errors 2.0.1
- iconv-lite 0.7.3
- ipaddr.js 1.9.1
- is-promise 4.0.0
- jose 6.2.18
- kysely 0.29.9
- linkifyjs 4.4.0
- load-esm 1.0.3
- marked 18.2.1
- math-intrinsics 1.1.0
- media-typer 0.3.0
- media-typer 1.1.1
- merge-descriptors 2.0.0
- mime-db 1.52.0
- mime-db 1.54.0
- mime-types 2.1.35
- mime-types 3.0.2
- ms 2.1.3
- multer 2.5.0
- nanostores 1.5.5
- negotiator 1.1.0
- object-assign 4.1.1
- object-inspect 1.14.0
- on-finished 2.4.2
- orderedmap 2.1.1
- parse5 8.1.1
- parseurl 1.3.3
- path-to-regexp 8.4.2
- pg 8.23.1
- pg-connection-string 2.14.1
- pg-pool 3.14.0
- pg-protocol 1.16.1
- pg-types 2.2.0
- pgpass 1.0.5
- postgres-array 2.0.0
- postgres-bytea 1.0.1
- postgres-date 1.0.7
- postgres-interval 1.2.0
- prosemirror-changeset 2.4.6
- prosemirror-commands 1.7.2
- prosemirror-dropcursor 1.8.4
- prosemirror-gapcursor 1.4.1
- prosemirror-history 1.5.2
- prosemirror-inputrules 1.7.0
- prosemirror-keymap 1.2.3
- prosemirror-model 1.25.13
- prosemirror-schema-list 1.6.1
- prosemirror-state 1.4.4
- prosemirror-tables 1.8.5
- prosemirror-transform 1.12.7
- prosemirror-view 1.43.0
- proxy-addr 2.0.8
- range-parser 1.3.0
- raw-body 3.0.2
- rope-sequence 1.3.4
- rou3 0.9.2
- router 2.3.0
- safer-buffer 2.1.2
- send 1.2.1
- serve-static 2.2.1
- set-cookie-parser 3.2.3
- side-channel 1.1.1
- side-channel-list 1.0.1
- side-channel-map 1.0.1
- side-channel-weakmap 1.0.2
- statuses 2.0.2
- streamsearch 1.1.0
- strtok3 10.8.0
- toidentifier 1.0.1
- token-types 6.2.0
- type-is 1.6.18
- type-is 2.1.0
- uid 2.0.2
- uint8array-extras 1.6.0
- unpipe 1.0.0
- vary 1.1.2
- w3c-keyname 2.2.8
- xtend 4.0.2
- zod 4.6.7

### Apache-2.0

- @img/sharp-<platform> 0.35.5 (sharp's native module)
- @modelcontextprotocol/core 2.4.0
- @modelcontextprotocol/node 2.1.2
- @modelcontextprotocol/server 2.4.0
- @ucast/core 2.0.0
- @ucast/js 4.0.1
- @ucast/mongo 3.0.0
- @ucast/mongo2js 2.0.0
- detect-libc 2.1.2
- pdfjs-dist 6.5.438
- reflect-metadata 0.2.2
- rxjs 7.8.2
- sharp 0.35.5

### ISC

- inherits 2.0.4
- iterare 1.2.1
- once 1.4.0
- pg-int8 1.0.1
- semver 7.8.6
- setprototypeof 1.2.0
- split2 4.2.0
- wrappy 1.0.2

### OFL-1.1

- @fontsource-variable/big-shoulders 5.3.0
- @fontsource-variable/instrument-sans 5.3.0
- @fontsource-variable/martian-mono 5.3.0

### BSD-3-Clause

- ieee754 1.2.1
- qs 6.17.1

### 0BSD

- tslib 2.9.1

### BSD-2-Clause

- entities 9.0.0

### CC0-1.0

- fractional-indexing 4.0.0

### LGPL-3.0-or-later

- @img/sharp-libvips-<platform> 1.3.4 (libvips and the libraries it is built with, see below)

## The Claude Desktop add-on's bridge

`mcp-remote` and its dependencies, zipped into the add-on (`apps/api/mcpb/`).

### MIT

- accepts 1.3.8
- array-flatten 1.1.1
- body-parser 1.20.9
- bundle-name 4.1.1
- bytes 3.1.2
- call-bind-apply-helpers 1.0.2
- call-bound 1.0.4
- content-disposition 0.5.4
- content-type 1.0.5
- cookie 0.7.2
- cookie-signature 1.0.7
- debug 2.6.9
- default-browser 5.5.1
- default-browser-id 5.0.1
- define-lazy-prop 3.0.0
- depd 2.0.0
- destroy 1.2.0
- dunder-proto 1.0.1
- ee-first 1.1.1
- encodeurl 2.0.3
- es-define-property 1.0.1
- es-errors 1.3.0
- es-object-atoms 1.1.2
- escape-html 1.0.3
- etag 1.8.1
- express 4.22.3
- finalhandler 1.3.2
- forwarded 0.2.0
- fresh 0.5.2
- function-bind 1.1.2
- get-intrinsic 1.3.0
- get-proto 1.0.1
- gopd 1.2.0
- has-symbols 1.1.0
- hasown 2.0.4
- http-errors 2.0.1
- iconv-lite 0.4.24
- ipaddr.js 1.9.1
- is-docker 3.0.0
- is-inside-container 1.0.0
- is-wsl 3.1.1
- math-intrinsics 1.1.0
- mcp-remote 0.16.7
- media-typer 0.3.0
- merge-descriptors 1.0.3
- methods 1.1.2
- mime 1.6.0
- mime-db 1.52.0
- mime-types 2.1.35
- ms 2.0.0
- ms 2.1.3
- negotiator 0.6.3
- object-inspect 1.14.0
- on-finished 2.4.2
- open 10.2.0
- parseurl 1.3.3
- path-to-regexp 0.1.13
- proxy-addr 2.0.8
- range-parser 1.2.1
- raw-body 2.5.3
- run-applescript 7.1.0
- safe-buffer 5.2.1
- safer-buffer 2.1.2
- send 0.19.2
- serve-static 1.16.3
- side-channel 1.1.1
- side-channel-list 1.0.1
- side-channel-map 1.0.1
- side-channel-weakmap 1.0.2
- statuses 2.0.2
- strict-url-sanitise 0.0.1
- toidentifier 1.0.1
- type-is 1.6.18
- undici 7.30.3
- unpipe 1.0.0
- utils-merge 1.0.1
- vary 1.1.2
- wsl-utils 0.1.0

### ISC

- inherits 2.0.4
- setprototypeof 1.2.0

### BSD-3-Clause

- qs 6.16.2
