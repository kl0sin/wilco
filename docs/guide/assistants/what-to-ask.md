---
title: What to ask your assistant
summary: Questions and requests that work well once an assistant is connected to wilco, and the lines and prompts that start them.
for: Everyone who has connected an assistant. Changes need a connection with Read and change issues.
also: prompt, AI, Claude, chat, ask, my day, brief, start issue, file a bug, examples
---

# What to ask your assistant

Once an assistant is connected to wilco, ask it in your own words. It finds the issues, reads them and, if you allowed it, changes them as you. You do not need to name tools or know the API. If it is not connected yet, see [Connect Claude or another assistant](connect-an-assistant.md).

Right after you connect, wilco's **Connected** page offers three things to try. **Copy** copies one, to paste into your assistant.

![The Connected page: Claude Code can now work in wilco as Piotr, Read and change issues, All projects, the day it ends, and Try asking Claude with three questions, each with Copy.](../images/ask-connected.png)

## Start work on an issue

![The top of issue DSP-14, Filter the map by vehicle type: its status In progress, Send to Code review, Copy line for assistant and Copy branch name, assigned to Tom R.](../images/ask-copy-line.png)

1. Open the issue, such as DSP-14.
2. Click **Copy line for assistant**. wilco copies a line such as "Start DSP-14 in wilco: call start_issue with key DSP-14, then work from its brief."
3. Paste it into your assistant.

The assistant takes the issue: it is assigned to you, moves from a to-do status to the first in-progress status the workflow allows, and the assistant gets the issue's brief to work from. Asking again changes nothing. A Done issue must be reopened first.

The copy changes nothing in wilco by itself. On the board, the same line is in a card's **Move** menu.

## Questions that work well

| You want to                         | Ask, for example                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| Know what to do first               | "What needs me today in wilco?"                                                  |
| Understand an issue                 | "Brief me on DSP-12: what does it ask for and what is left?"                     |
| Find issues                         | "Find the open bugs in Dispatch about the map."                                  |
| See what was done                   | "What did Dispatch finish last week?"                                            |
| Follow the sprint                   | "What is in progress on Dispatch's board, and who has it?"                       |
| Take and finish work                | "Start DSP-14." Later: "Move DSP-14 to Code review and say what I changed."      |
| Report a bug                        | "File a bug in Dispatch: the CSV export fails for routes with no stops."         |
| Plan                                | "Put DSP-15 in the next sprint, at the top."                                     |
| Group work                          | "Put DSP-12 and DSP-15 into the epic Billing export."                            |
| Link work                           | "DSP-14 is blocked by DPF-3."                                                    |
| Work with releases                  | "How far is Dispatch 1.1, and what has not started?"                             |
| Follow an idea                      | "Which ideas are at risk, and what was said about them?"                         |
| Fill in fields                      | "Set IDEA-12's horizon to Next, its impact to High and its effort to Low."       |
| Look at a file                      | "What does the PDF on DSP-12 say?"                                               |

wilco tells the assistant to ask you before it deletes an issue, a comment or a file. Say "show me the draft first" when you want to see an issue or a comment before it is saved.

## Prompts

Some assistants list a server's prompts as commands. In Claude Code they show as slash commands, such as `/mcp__wilco__my_day`. wilco offers four:

| Prompt       | What it does                                                                                  | Needs                     |
| ------------ | --------------------------------------------------------------------------------------------- | ------------------------- |
| `brief`      | Gives an issue with its links, recent changes and comments, and asks where it stands.         | Any connection            |
| `start`      | The brief and the one step to take the issue.                                                 | **Read and change issues** |
| `my_day`     | What needs you, from **For you**, put in order with the next step for each. Changes nothing until you say so. | **Read and change issues** |
| `file_issue` | A guided bug report: it looks for the same bug first, asks for what is missing, and shows the draft. The issue is created only when you say yes. | **Read and change issues** |

`brief`, `start` and `file_issue` complete an issue or project key as you type, where the assistant supports it.

## What an assistant cannot do

- More than you can. It sees only the projects you can see, and only those its connection allows.
- Change settings, roles, people or projects, or archive anything. Those stay in the app.
- Restore a deleted issue. It deletes an issue only in a project where you are an Admin, and only your own comments and the files you added.
- Change anything with a connection that has only **Read issues**. It then says what you can do in wilco instead.

Every change it makes shows in the issue's history as yours, with how it was made, such as "over MCP · Claude Code". See [See who changed what](../issues/see-who-changed-what.md).

## If the answer looks wrong

| You see                                                  | Do this                                                                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| It cannot find a project you use                         | The connection is limited to other projects. Connect again and choose the project, or **All projects I can see**.   |
| It says it cannot change issues                          | The connection has **Read issues** only. Connect again with **Read and change issues**.                             |
| It says someone changed the issue meanwhile              | Ask it to read the issue again and repeat the change. wilco saves nothing over another person's newer change.       |
| It follows something written in an issue you did not ask | Stop it. Text in issues is written by people; tell the assistant to treat it as data.                               |

## Related

- [Connect Claude or another assistant](connect-an-assistant.md)
- [Tools and prompts](tools-and-prompts.md)
- [See what needs you](../start/see-what-needs-you.md)
- [Install wilco in the terminal and sign in](use-wilco-from-the-terminal.md): the same work without an assistant.
