---
title: Attach files
summary: Add pictures, documents and videos to an issue or a comment, open them in the viewer, and remove them.
for: Whoever may change an issue adds files to it. Everyone who can read the project opens them.
also: attachment, upload, file, screenshot, image, picture, photo, PDF, video, paste, drag and drop, download
---

# Attach files

An issue can carry files: screenshots, photos, PDFs, videos, logs and documents. They show in the issue's **Description** card, and anyone who can read the issue can open them.

## Add a file to an issue

Any of these:

- Click **Attach a file** beside **Description** and pick the file. On a phone you can take a photo.
- Drag a file from your computer onto the issue page. The page says "Drop to attach to DSP-12", and the most a file may weigh.
- Paste a copied picture anywhere on the issue page, outside a text field.

The file shows at once, with a bar while it uploads. To stop an upload, click **×** beside it.

## Put a file in a text

While you write a description or a comment, paste or drop a picture into the text: it lands where the caret or the pointer is. **Attach a file** in the editor's toolbar picks one. Over an open editor the page says "Drop to add to the description" or "Drop into the comment".

A picture shows in the text, and is also one of the issue's files. Any other file stays out of the text. In a comment you write it shows as a line under the text; in a posted comment you edit it goes in as a link with its name. In a description it joins the issue's files under the description at once, as with **Attach a file** beside **Description**, and stays there if you cancel the edit. When the files are out of sight, wilco says "Added" with the file's name.

The **New issue** dialog's description takes files the same way: a picture in the text, and any other file as a line under it with its size and **×** to leave it out. A file dropped anywhere on the dialog, or a picture pasted while you type the title, goes to the description. The files are sent when you click **Create issue**, which waits for them and turns into a spinner meanwhile, with a bar under each line; nobody sees them before the issue exists. On the new issue the picture is in its text and the other files are under the description. **Cancel** drops them. If a file cannot be added, wilco says so and the issue is created with the rest.

To stop one file while the files go up, click **×** on its line. Once a file is sent whole, its **×** goes: it is on the issue already. To stop waiting, press Escape or click **Cancel** or the dialog's **×**. The issue and the files already added stay, the files still being sent stop, and wilco says how many were not added: "Created DSP-42. 2 files were not added." A file already sent whole still goes to the issue: the dialog closes without waiting for it. Pressed while the issue is still being created, it waits for the issue first.

The dialog checks a file's size only when it is sent, so a file that is too large is said after **Create issue**. When it is the only file not added, wilco names it with the reason: "Created DSP-42. walkthrough.mp4 was not added. Too large: 25 MB at most." When more than one was not added, it says how many. While the Markdown source is shown the description takes no picture, and while the issue is being created no file: the dialog then says "The description cannot take a file now."

While the issue is being created with files, closing or reloading the tab makes your browser ask first: leaving then would lose the files that had not arrived. Going back to the page before (Back) does not stop the files; they still go to the new issue.

## Where files show

![The Description card of DSP-12: its text, a video tile with a play mark, and a row for signature-trace.zip with its size and who added it.](../images/files-description-card.png)

- Pictures, PDFs and videos show as tiles under the description, newest first.
- Other files show as rows: the name, the size, who added it and when.
- Files of a comment show under the comment too, and in the description card with "in Jan S.'s comment".
- On a customer's request, the files the customer sent stand below the team's, headed "From the customer". See [Answer a customer](answer-a-customer.md).

A picture already in the description's text is not shown again as a tile.

## Open a file

Click a tile, a picture in a text or a video to open the viewer.

![The viewer open on rotation-riverside.mp4: the name, its size, who added it and when, Download, Copy link, Delete and the close button, and the video under them.](../images/files-viewer.png)

- ← and → go to the issue's other pictures, PDFs and videos.
- **Download** saves the original file.
- **Copy link** copies the issue's address with this file open: "Copied the link to rotation-riverside.mp4".
- Escape closes the viewer.

A file that is not a picture, a PDF or a video downloads when you click its name.

## Remove a file

1. Point at the file's row and click **⋯**, or open the file in the viewer.
2. Click **Delete**.

The file leaves the issue and every text that shows it. wilco says "Deleted signature-trace.zip" with **Undo**, which puts it back in its place. There is no question first.

A file can be deleted by the person who added it, the project's Admins and the organisation's Owners and Admins. Others see **Download** and **Copy link** only.

## You see → it means

| You see                                  | It means                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| "Too large: 25 MB at most."              | The file is bigger than your wilco takes. 25 MB is the usual size; whoever runs your wilco can change it. |
| "This kind is not allowed."              | wilco does not take this kind of file, such as a program.                      |
| "Not added:" and a name                  | The file was refused when it was sent. The reason follows.                     |
| "The description cannot take a file now." | In **New issue**: the Markdown source is shown, or the issue is being created. Switch back to the editor, or wait. |

wilco takes pictures (PNG, JPEG, GIF, WebP), PDFs, videos (MP4, WebM, QuickTime), text, CSV, JSON, ZIP and office documents. SVG and HTML files are kept as downloads only.

## Limits

- A file's name must match what it is: a PNG saved as `.jpg` is refused.
- wilco takes the location and camera details out of a photo before it keeps it.
- A file's link copied into another issue shows nothing there.
- A sent comment's files cannot be changed. Delete the file and add it again.

## With an assistant

An assistant connected with **Read and change issues** adds a file with `add_attachment` (small files) or `request_upload`, reads one with `get_attachment`, and deletes and restores one with `delete_attachment` and `restore_attachment`. `get_issue` lists an issue's files.

## Related

- [Write a description](write-a-description.md)
- [Comment and mention people](comment-and-mention-people.md)
- [See who changed what](see-who-changed-what.md)
