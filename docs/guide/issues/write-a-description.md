---
title: Write a description
summary: Write and format an issue's description with the toolbar or Markdown, add pictures and links, and keep a draft.
for: Project Members and Admins. Viewers read descriptions.
also: description, body, text, editor, Markdown, formatting, rich text, wysiwyg, draft, screenshot, code block, checklist
---

# Write a description

The description says what the issue is about: the steps, what you expected, a screenshot or a log line. You write it in an editor that formats as you type, and wilco keeps it as Markdown.

## Edit the description

1. On the issue page, find **Description** and click **Edit** (or press E).
2. Write. Format with the toolbar above the text or with the keys below.
3. Click **Save**, or press ⌘Enter (Ctrl+Enter on Windows and Linux).

**Cancel** throws away what you wrote. Escape closes the editor and keeps your draft: **Draft kept** shows beside **Edit**, and **Edit** brings it back.

![The description of DSP-12 open for editing: the toolbar with Bold, Italic, lists, Quote, Code block, Attach a file and Markdown source, the text, and Cancel and Save.](../images/description-editor.png)

You write the description of a new issue the same way, in the **New issue** dialog. See [Create an issue](create-an-issue.md).

## The toolbar and its keys

| Button            | Key on a Mac | Key on Windows and Linux |
| ----------------- | ------------ | ------------------------ |
| **Bold**          | ⌘B           | Ctrl+B                   |
| **Italic**        | ⌘I           | Ctrl+I                   |
| **Strikethrough** | ⌘⇧S          | Ctrl+Shift+S             |
| **Code**          | ⌘E           | Ctrl+E                   |
| **Link**          | ⌘K           | Ctrl+K                   |
| **Heading**       | ⌘⌥2          | Ctrl+Alt+2               |
| **Subheading**    | ⌘⌥3          | Ctrl+Alt+3               |
| **Bulleted list** | ⌘⇧8          | Ctrl+Shift+8             |
| **Numbered list** | ⌘⇧7          | Ctrl+Shift+7             |
| **Task list**     | ⌘⇧9          | Ctrl+Shift+9             |
| **Quote**         | ⌘⇧B          | Ctrl+Shift+B             |
| **Code block**    | ⌘⌥C          | Ctrl+Alt+C               |
| **Undo**          | ⌘Z           | Ctrl+Z                   |
| **Redo**          | ⌘⇧Z          | Ctrl+Shift+Z             |

Inside the editor, ⌘K makes a link, not the command menu. Type the address and press Enter. Only web, mail and same-site addresses can be links.

To reach the toolbar from the keyboard, press Alt+F10 in the text. Escape goes back to the text.

## Type Markdown

Markdown you type is formatted as you go: `## ` starts a heading, `- ` a bulleted list, `1. ` a numbered list, `> ` a quote, and three backticks a code block. Markdown you paste arrives formatted too.

**Markdown source**, at the end of the toolbar, shows the description as plain Markdown to edit by hand. Click it again to go back.

A part the editor cannot show as you would see it, such as raw HTML or a footnote, stays as its Markdown under **Kept as Markdown**. wilco saves it exactly as it was.

## Add a picture or a file

- Paste a picture into the text, or drag it there. It lands where the caret or the pointer is.
- Click **Attach a file** in the toolbar to pick one. A picture shows in the text.

A picture in the text is also one of the issue's files. Any other file, dropped, pasted or picked, does not go into the text: it joins the issue's files under the description, and stays there if you cancel the edit. When the files are out of sight, wilco says "Added" with the file's name. See [Attach files](attach-files.md).

## Mention someone

Type @ and a few letters of a name, and pick the person. See [Comment and mention people](comment-and-mention-people.md).

## If you lose your place

- A draft survives a reload and a sign-in. When you open the editor again, wilco says "Restored what you were writing."
- If someone else changes the description while you write, a note under it says so, such as "Piotr changed the description while you were writing. Save puts yours in its place; Cancel shows theirs." Your text stays as you typed it.
- If their change came without a note, such as after a reload, wilco does not save over it. It says "This issue changed while you were editing. Your change was not saved." What you typed stays in the editor to copy.

## Limits

- A description has at most 50,000 characters. Near the limit a count shows, and past it **Save** is unavailable.
- Tables show and keep their content, but the toolbar has no button to make one: type them in **Markdown source**.

## With an assistant

An assistant connected with **Read and change issues** changes a description with `update_issue`, which replaces the whole text. Ask, for example: "Add the steps to reproduce to DSP-12's description."

## Related

- [Create an issue](create-an-issue.md)
- [Attach files](attach-files.md)
- [Comment and mention people](comment-and-mention-people.md)
- [Keyboard shortcuts](../start/keyboard-shortcuts.md)
