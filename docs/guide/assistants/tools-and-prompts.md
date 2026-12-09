---
title: Tools and prompts
summary: Every tool, prompt and resource wilco offers an assistant, what each one does, and the wilco plugin for Claude Code.
for: Everyone who connects an assistant, and people who write scripts against wilco.
also: MCP, tools, API, prompts, resources, brief, plugin, Claude Code, skill, token, read only, scope, custom fields, delete issue, rate limit, file size
---

# Tools and prompts

An assistant connected to wilco works through tools: small commands it calls by itself, such as `search_issues` or `add_comment`. This page lists them so you know what an assistant can do. To connect one, see [Connect Claude or another assistant](connect-an-assistant.md).

Which tools an assistant gets depends on its connection:

- **Read issues**: the 16 tools that read.
- **Read and change issues**: all 39.

Every tool works as you, in the projects you can see and the connection allows, and never does more than you can in the app. No tool changes settings, roles, people or projects.

## Tools that read

| Tool                 | What it does                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `list_projects`      | The projects you can see, with their keys. Archived projects are left out.                                                    |
| `get_project_schema` | A project's issue types, statuses, open sprints, allowed moves, priorities, sizes and fields.                                 |
| `find_users`         | People by part of their name, or by their whole email address. Answers names, never email addresses.                         |
| `search_issues`      | Issues by project, status, assignee, type, priority, label, epic, sprint, release, dates and text. 25 a page, newest change first. |
| `get_board`          | A project's board: each open status with its issues in the team's order, then the done ones.                                  |
| `get_issue`          | One issue: its fields, where it can move, its links, its description and its files. On an idea, also its health and delivery. |
| `get_attachment`     | One file of an issue: a picture, a PDF's first page and the text of its first 3 pages, a video's first frame, or the start of a text file. Also a download link that works for 10 minutes. |
| `get_issue_history`  | What changed on an issue: who, how, when and what. 50 a page.                                                                 |
| `get_for_you`        | What needs you and what moved on what you follow, as **For you** says it. Reading it marks nothing as read.                   |
| `list_comments`      | The comments on an issue, newest first, 10 a page.                                                                            |
| `get_comment`        | One comment, whole.                                                                                                          |
| `list_ideas`         | The ideas of the organisation's Ideas or of a project's own, grouped and sorted as your view, with filters.                  |
| `list_releases`      | A project's releases: the next one with its target and share done, the later ones, then the shipped ones.                    |
| `get_release`        | One release, or the next one: its issues grouped Not started, In progress and Done, how each came in, and its notes.         |
| `search_help`        | This guide's pages that answer a question.                                                                                   |
| `get_help_page`      | One page of this guide.                                                                                                      |

## Tools that change

These come only with **Read and change issues**.

| Tool                        | What it does                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `create_issue`              | Creates an issue, with a type, an assignee, an epic, a sprint and custom fields by their names.                               |
| `update_issue`              | Changes an issue's fields, custom ones too, by name; a blank value clears one. Nothing is saved if it changed since it was read.                  |
| `delete_issue`              | Deletes an issue as **Delete issue…** does. Only a project's Admins can; they restore it in the project's Settings › Deleted issues. No tool restores it.                |
| `transition_issue`          | Moves an issue to another status, with a resolution where the status needs one.                               |
| `start_issue`               | Takes an issue: assigns it to you, moves it to in progress and answers its brief.                              |
| `move_issues_to_sprint`     | Puts issues in a sprint or the backlog, at the top, the bottom or next to another issue.                       |
| `set_parent`                | Puts issues into an epic, or takes them out.                                                                   |
| `link_issues`               | Links two issues: blocked by, blocks, duplicates, duplicated by, relates, delivers or delivered by.            |
| `unlink_issues`             | Removes the link between two issues.                                                                           |
| `add_comment`               | Adds a comment, as Markdown.                                                                                   |
| `edit_comment`              | Changes one of your own comments.                                                                              |
| `delete_comment`            | Deletes one of your own comments, for good.                                                                    |
| `post_status_update`        | Posts a status update on an idea: On track, At risk or Off track, and a sentence or two.                       |
| `add_attachment`            | Puts a small file on an issue, a comment or the description.                                                  |
| `request_upload`            | Gives a link to upload a larger file with a shell command. It works for 10 minutes, for one file.              |
| `delete_attachment`         | Deletes a file you added. It can be brought back for 10 minutes.                                            |
| `restore_attachment`        | Brings back a file deleted in the last 10 minutes.                                                                  |
| `create_release`            | Plans a later release.                                                                                         |
| `update_release`            | Renames a planned release or changes its target.                                                               |
| `set_release`               | Puts issues in a release, or takes them out.                                                                   |
| `ship_release`              | Ships the next release, or cuts it when the project releases by environments.                                  |
| `set_release_notes`         | Saves a release's notes.                                                                                       |
| `answer_release_suggestion` | Answers a suggestion from the code: move the issue, or keep it where it is planned.                            |

## Prompts

A prompt is a ready request your assistant can start from. Some assistants list them as commands; in Claude Code they are slash commands such as `/mcp__wilco__brief`.

| Prompt       | What it does                                                                                       | Connection                 |
| ------------ | -------------------------------------------------------------------------------------------------- | -------------------------- |
| `brief`      | An issue with its links, recent changes and comments, to understand it or plan from.              | Any                        |
| `start`      | The brief and the one step to take the issue.                                                      | **Read and change issues** |
| `my_day`     | What needs you, from For you, to put in order and act on. Changes nothing until you say so.        | **Read and change issues** |
| `file_issue` | A guided bug report in a project, shown as a draft and created only when you agree.               | **Read and change issues** |

## Resource

`wilco://issues/{key}/brief`, such as `wilco://issues/DSP-14/brief`, is the brief of an issue as a document. Assistants that let you attach a server's resources can attach it to a conversation. Any connection can read it.

## The Claude Code plugin

wilco has a plugin for Claude Code. It connects Claude Code to wilco by signing in with your browser, as the one line on **Connect your assistant** does, and adds the skill `/wilco:wilco`, which tells Claude how to find an issue, read its brief, start it, comment on it and move it.

The plugin is in wilco's source, so you need a copy of it on your computer. Ask whoever runs your wilco where to find it.

1. On **Connect your assistant**, choose **Claude Code**. Under the steps it shows the plugin's line with your wilco's sign-in address, which ends in `/mcp/oauth`.
2. In a terminal, run it with the folder of your copy of wilco:

   ```text
   claude plugin install wilco --marketplace /path/to/wilco --config mcp_url=https://wilco.example.com/mcp/oauth
   ```

3. In Claude Code, run `/mcp` and choose wilco. Your browser opens wilco: click **Allow**.

To change the address later, run `/plugin`, open wilco and configure it. When the connection is revoked or expires, run `/mcp`, choose wilco and sign in again.

Where sign-in with the browser is off (a plain `http://` address that is not on your own computer), the plugin `wilco-token` connects with a token instead and keeps it in your system keychain. Create a token, open **Keep it out of shell history and files** under it, and follow the two lines there. Its skill is `/wilco-token:wilco`.

## Limits

- A change is refused when someone changed the issue after the assistant read it. The assistant reads it again and retries.
- The download and upload links work for 10 minutes without signing in: anyone who has a link in that time can use it.
- `add_attachment` takes a file of up to 256 KB. `request_upload` takes one as large as the app takes, 25 MB unless whoever runs your wilco changed it.
- A connection makes at most 300 requests a minute. Past that, wilco answers "too many requests" until the minute is over.
- An assistant deletes only your own comments and the files you added, even where you are an Admin.

## Related

- [Connect Claude or another assistant](connect-an-assistant.md)
- [What to ask your assistant](what-to-ask.md)
- [Who sees what](../admin/who-sees-what.md)
