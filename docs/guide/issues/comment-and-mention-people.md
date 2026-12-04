---
title: Comment and mention people
summary: Write, edit and delete comments on an issue, mention someone with @, and answer when you are mentioned.
for: Project Members and Admins comment. Viewers read comments. Anyone who can read the project can be mentioned.
also: comment, reply, discussion, mention, at, tag someone, notify, ping, thread, notes
---

# Comment and mention people

Comments are how people talk about an issue. They are in the issue's **Activity**, newest first, together with every change.

## Write a comment

1. On the issue page, under **Activity**, click **Write a comment**.
2. Write. The toolbar formats as in a description. See [Write a description](write-a-description.md).
3. Click **Comment**, or press ⌘Enter (Ctrl+Enter on Windows and Linux).

wilco says "Comment added." **Comment** stays unavailable until there is text.

**Cancel** throws your text away. Escape closes the box and keeps your draft: **Write a comment** brings it back. A draft also survives a reload.

To see only the comments, choose **Comments** above the list. wilco remembers your choice in this browser.

## Mention someone

1. In a comment or a description, type @ and a few letters of a name.
2. Pick the person from **People who can read Dispatch**.

![Writing a comment on DSP-13: "The tablets at Riverside are back. @ma", and under it People who can read Dispatch with Maja W. Cancel and Comment below.](../images/comment-mention.png)

The mention shows as the person's name, and the issue goes to their **For you** with "Mentioned you". Someone who cannot open the project is not offered, and wilco says so when you type their name.

## Answer a mention

A mention in a comment waits until you answer. It goes away when you comment on the issue, or when you click **Nothing to answer** beside the comment (or press X). **Nothing to answer** has Undo. See [See what needs you](../start/see-what-needs-you.md).

## Edit, link or delete a comment

Point at a comment and click its **⋯**:

- **Edit**, for the person who wrote it. **Save** keeps the change, and the comment then says **Edited** with the time.
- **Copy link** copies the comment's address. The comment's time is the same link.
- **Delete…**, for the person who wrote it and the project's Admins. wilco asks "Delete this comment?" first.

A deleted comment cannot be brought back. A line stays in its place, saying who deleted it and when.

## Files in a comment

Paste or drop a picture into the comment, or click **Attach a file** in its toolbar. A picture shows in the text; any other file shows as a line under it. See [Attach files](attach-files.md).

## Limits

- A comment has at most 50,000 characters.
- A Viewer sees "You can read Dispatch. Members can comment." instead of the box.
- In an archived project, comments can be read, not written.
- A comment does not count as a change to the issue: it does not move the issue on the board or change its last update.

## With an assistant

An assistant connected with **Read and change issues** comments with `add_comment`, and edits and deletes its own comments with `edit_comment` and `delete_comment`. It reads them with `list_comments` and `get_comment`. Its comments say "over MCP" and the assistant's name. Ask, for example: "Summarise the comments on DSP-13."

## Related

- [See what needs you](../start/see-what-needs-you.md)
- [See who changed what](see-who-changed-what.md)
- [Attach files](attach-files.md)
