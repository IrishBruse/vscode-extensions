# Changelog

Entries use **Add** / **Fix** / **Remove** / **Change** (bold label, colon, short sentence).
Update any bullet that does not follow this form.

## Unreleased

- **Remove**: Skill front matter no longer shows the spec error sentence beside the field.
- **Fix**: A wrapped front matter line keeps its indent when the text contains a colon.

## 0.9.2

- **Fix**: Closing an inline markdown editor no longer throws after the webview is disposed.

## 0.9.1

- **Fix**: A normal markdown editor stays free of diff colors while a diff of that file is open in another tab.
- **Fix**: The Text Editor title button shows only while the inline markdown editor is the active editor.

## 0.9.0

- **Add**: Tables show a 1px border between rows.

## 0.8.27

- **Fix**: YAML list dashes in front matter stay plain source instead of markdown bullets and list spacing.
- **Fix**: A click on a visible line in a long file keeps the caret there instead of jumping to the end of the file.

## 0.8.26

- **Fix**: Tables that start below the fold keep their column widths when they scroll into view.

## 0.8.25

- **Fix**: Opening a markdown file no longer shows a native webview scrollbar before Monaco finishes its first layout.

## 0.8.24

- **Fix**: Formatted tables reflow to the correct column widths on the first open instead of staying mis-sized until the next edit or resize.

## 0.8.23

- **Fix**: Opening a markdown file no longer flashes a full-width Monaco layout before the centered column settles.
- **Fix**: Stale green diff highlights clear after the git diff tab closes or diff pairing stops.
- **Fix**: Wrapped YAML front matter value lines indent with the start of the value after `key:`.

## 0.8.22

- **Fix**: YAML front matter keys, values, and booleans are syntax-highlighted again in normal markdown and skill documents.
- **Fix**: Skill front matter validation no longer paints inline errors on opening or closing `---` fence lines.

## 0.8.21

- **Fix**: Inline markdown opens again when a retained webview left a stale stylesheet link, and normal file opens no longer attach git diff paint because a `git:` document stayed in memory.

## 0.8.20

- **Fix**: The editor title bar shows **Text Editor** (`$(code)`) while the inline custom editor is active, using `activeCustomEditorId` like other custom editors in the repo.

## 0.8.19

- **Fix**: The editor title **Text Editor** button switches back to the raw editor from inline custom and git/working-tree diff views.

## 0.8.18

- **Change**: Markdown diff highlights use the workbench diff editor background colors again instead of hardcoded test tints.

## 0.8.17

- **Fix**: Git/working-tree diff peers when VS Code does not list custom tabs yet, using open inline editors and paired `git:`/`file:` workspace documents.

## 0.8.16

- **Fix**: Git/working-tree diff pairing when tab inputs are plain objects, when the standalone-tab check hid peers, and when the second diff tab opens after the first editor resolves.

## 0.8.15

- **Fix**: Git and workspace markdown diffs paint when both sides use the inline custom editor in one tab group.

## 0.8.14

- **Add**: Diff troubleshooting logs prefixed with `[inline-md-diff]` in the Extension Host and webview consoles.

## 0.8.13

- **Change**: The editor column uses full width when the pane is narrower than 720px instead of staying at 75%.

## 0.8.12

- **Fix**: Markdown diff line and character highlights paint through Monaco overlay decorations, including a single-character added line.

## 0.8.11

- **Fix**: Fenced code block body text uses the editor foreground instead of inherited syntax blue.

## 0.8.10

- **Change**: The editor column is centered at 75% width.

## 0.8.9

- **Fix**: The Monaco scrollbar thumb stays visible and keeps a theme color.

## 0.8.8

- **Change**: The editor uses the Monaco scrollbar for every markdown file, not a custom track.

## 0.8.7

- **Fix**: A markdown diff line that only deletes characters still gets a green background on the modified side.
- **Fix**: Side-by-side markdown diffs refresh paint when the other side opens or the webview becomes ready.
- **Change**: Large markdown files use the Monaco scrollbar instead of a custom scroll track.

## 0.8.6

- **Fix**: Markdown diff add and remove backgrounds stay visible when the workbench theme leaves those colors transparent.

## 0.8.5

- **Fix**: Side-by-side and inline markdown diffs show green and red background tints again.

## 0.8.4

- **Fix**: Opening a markdown file no longer flashes the unstyled Monaco editor before styles load.

## 0.8.3

- **Fix**: The editor shell shows before the full Monaco stylesheet finishes loading.

## 0.8.2

- **Fix**: The title bar shows Open Text Editor while the inline markdown editor is open, including a markdown diff.

## 0.8.1

- **Fix**: A markdown file shows the editor before inline formatting finishes painting.
- **Fix**: After a fast open, growing the document to the full file no longer rebuilds the whole Monaco model.
- **Fix**: A large markdown file keeps parse windows bounded, including an unclosed fence near the start.

## 0.8.0

- **Change**: A Markdown file opens in the inline editor, including a diff and a git history view.
- **Fix**: The list bullet sits in the vertical center of its line.
- **Fix**: The space between list items is smaller, and a text selection stays steady across that space.
- **Fix**: The line under a table header sits in the middle of its row.
- **Fix**: Opening a markdown file shows the editor without waiting for Mermaid to load.
- **Fix**: A long markdown file shows its start before the rest of the file loads.
- **Add**: A setting turns the space after a list item off, and that space stays on by default.
- **Fix**: A wide table wraps the extra columns so the last column stays inside the editor.
- **Fix**: List item spacing stays after the editor wraps a line again.
- **Fix**: The space after a list item shows before the editor is focused, and a wrapped line keeps the normal height.
- **Fix**: A wrapped list line lines up with the text after the marker.

## 0.7.0

- **Fix**: Opening a markdown file no longer flashes raw source or an empty pane while Monaco starts.
- **Add**: Markdown links with a `#heading` fragment scroll the editor to that heading.

## 0.6.0

- **Add**: A GitHub alert quote shows that alert's color and an icon in place of the `[!…]` marker.
- **Fix**: Inline marks stay previewed until the caret is inside their source.
- **Add**: Markdown diffs open in the inline editor for the inline view and the side-by-side view.
- **Change**: README feature tour and `npm run screenshots` for marketplace images.

## 0.5.0

- **Add**: A normal markdown file paints leading YAML front matter like a skill document.

## 0.4.0

- **Fix**: A triple-click selects the full line.
- **Fix**: On macOS, Command+arrow matches the Linux Ctrl+arrow word and scroll keys.
- **Change**: Lazy-load Mermaid in the webview so the main editor script is smaller on open.

## 0.3.0

- **Fix**: Mermaid preview shows a line number in the gutter for every fence line.
- **Fix**: Mermaid preview fits the source fence height instead of growing past those lines.
- **Fix**: Open Markdown with the inline editor unless a real diff tab shows content changes.
- **Add**: Inline Markdown Editor extracted from `ib-utilities`.
- **Change**: Single extension package (editor deps and playground scripts live on `inline-markdown-editor` instead of a nested workspace).
- **Change**: Extension display name is Inline Markdown Editor.
- **Change**: Package id and command prefix are `inline-markdown-editor`.
- **Change**: Extension icon uses a Markdown M↓ mark.
- **Change**: Documented `markdownInlineEditor.colors.*` settings in the extension manifest.
