---
title: Find anything with ⌘K
summary: The command menu finds issues, projects, views and pages by typing, and acts on the issue you are looking at.
for: Everyone who signs in to wilco. Acts that change an issue need the Member or Admin role in its project.
also: search, command palette, quick switcher, jump to, go to issue, find issue, spotlight, Ctrl+K, keyboard
---

# Find anything with ⌘K

The command menu finds any issue, project, saved view or page by typing, and does the common acts on the issue you are looking at. It searches every project you can see.

Press ⌘K (Ctrl+K on Windows and Linux) on any page, or click **Search or jump to** at the top of the sidebar. On a phone, tap the search button at the top right.

## Before you type

![The command menu on DSP-14: the field "Search Dispatch, or jump anywhere", then DSP-14's acts, Move DSP-14 to… first, Assign, Add to a sprint, Add to a release, Parent, Copy the line for your assistant, Edit the description, Comment, Link and Follow.](../images/find-menu.png)

The menu shows what you are most likely to want, in this order. The picture shows the first group; scroll the menu for the rest.

1. The issue you are looking at, with its acts: **Move DSP-14 to…**, **Assign DSP-14 to…**, **Add DSP-14 to a sprint…**, **Add DSP-14 to a release…** and more. A key cap such as E says the same act has a key on this page.
2. The project you are in: **New issue** and its pages, as the sidebar shows them, **Releases** and **Customer requests** among them when the project has them.
3. **Recent**: the issues you opened lately, on this browser.
4. **Other projects**.
5. **General**: switch between the light and the dark theme, and **Connect your assistant**.

↑ and ↓ move, Enter chooses. So on an issue, ⌘K then Enter opens **Move DSP-14 to…**.

## Type to find

![The command menu with "map" typed: issues of Dispatch whose titles hold "map", such as DSP-14 Filter the map by vehicle type, each with its status and assignee; under them Help, with Search help for “map”.](../images/find-typed.png)

- A key, such as `DSP-14`: the issue itself, **Open DSP-14**. If it does not exist or you cannot see it, the menu says "No DSP-14" and "It does not exist, or you cannot see it."
- Words, at least 2 characters: issues whose title or key holds them, from every project you can see, the project you are in first. The menu says this at its foot: "Issues in every project, Dispatch first".
- A page or a project: "board", "backlog", "releases", "requests", "ideas", "people", or a project's name or key. Another project's pages show with its name, such as **Releases** in Depot floor. From Issues, Backlog, Board, Members or Settings a project opens on the same page, so from Dispatch's Board you land on Depot floor's Board. From anywhere else, it opens on the page you used last in it.
- A saved view by its name, such as Map work, shown with "Board view in Dispatch".
- An act by its name or a common word: "assign", "status", "sprint", "new", "dark", "sign out". "terminal", "CLI" or "command line" finds **Use wilco from the terminal**, which opens **Connect your assistant** with the **wilco CLI** chosen.
- Words also find the pages of this guide, under **Help**. **Search help for “…”** opens the help with your words.

When there are more matching issues than the menu shows, **All matches in Dispatch** opens the issue list filtered by your words. When nothing matches, and you may create issues in the project you are in, the menu offers **New issue “…”** with your words as the title.

## Act on an issue

Acts that change something open a second step instead of acting at once. For example, **Move DSP-14 to…** lists the statuses the workflow allows from where the issue is now. Pick one and press Enter.

- Escape goes back one step; Backspace in an empty field does too.
- With text typed, Escape clears it. With nothing typed, Escape closes the menu.
- After a change, the page shows it at once, with **Undo** where the page offers it.

Acts you may not do are not offered. A Viewer sees no acts that change an issue.

## Choose what a click on an issue does

In lists, a click on an issue shows it in a preview beside the list. If you prefer to go to the issue's page, type "click" and choose **A click on an issue opens its page**. Space and Alt-click still show the preview. The choice is kept on this browser. See [Preview an issue without leaving the list](../issues/preview-an-issue.md).

## Limits

- The menu does not open over another dialog or menu: close it first.
- Inside a description being edited, ⌘K adds a link instead.
- **Recent** is kept on this browser only.
- Search looks at issue titles and keys, not descriptions or comments. To filter by more, use the issue list's filters. See [Filter the issue list](../views/filter-the-issue-list.md).

## Related

- [Keyboard shortcuts](keyboard-shortcuts.md)
- [Sign in and find your way](sign-in-and-find-your-way.md)
- [Filter the issue list](../views/filter-the-issue-list.md)
