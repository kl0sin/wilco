---
title: Tell a customer it is solved
summary: When a customer hears their request is solved, at Done or when its fix ships, and how the team sees a request that waits for its fix in the queue, on the request, in the Move panel and on the release page.
for: Project Members and Admins move requests and ship releases. Project Admins choose the setting. Anyone who can read the project sees the queue and the request.
also: solved, fixed, on its way, fix ships, release, ship, held, Done, email, customer, request, Fixed not out yet, Goes out, tell the customer, nothing to answer, reopen, week, write after solved, customers waiting, customers it reached
---

# Tell a customer it is solved

A request is solved for the team when it is Done. The customer hears it when the fix reaches them. Its fix is the request's own issue and every issue that blocks it. To answer a customer, see [Answer a customer](answer-a-customer.md).

## When the email goes

- While the request or an issue that blocks it is in a release not shipped yet, a move to Done holds the email. The portal says "Fixed, on its way" and "It reaches you with the next update." The email goes once, when that release ships. With releases by environments, it goes when the fix reaches the last one.
- With nothing of its fix in a release, the email goes at Done.
- A request closed with a resolution such as Won't do is told at once that it is closed.

Taking the issue out of its release, removing the link or deleting the issue that blocks it lets the email go 10 minutes later, when nothing else holds it. Put it back within those 10 minutes, or undo, and nothing is sent. Undoing a reopen, or restoring a deleted request, sends nothing again. A request reopened and moved to Done again is a new Done: its customer hears again.

The customer may still write while the fix is on its way. Their message brings the request back to **Waiting for the team**, and it stays there through the ship until you answer.

A release or issue in a project you cannot read is never named: wilco says "work in another project".

## Choose when for the project

Project Admins choose it in the project's **Settings › Customer Service**, under **Tell the customer it is solved**:

- **When its fix ships**, the default, as above.
- **When it is Done**. The email goes when the request is Done, whatever its fix.

Choose **When it is Done** if the project does not ship releases in wilco. After switching to **When it is Done**, requests fixed and not out yet hear it is solved within 10 minutes of saving.

## What the team sees

On the request's issue page, under its time, one line with the mail glyph says when the customer hears:

- Open: "Lena P. hears it is solved when its fix ships. DSP-55 is in 1.1, target Thu 24 Dec."
- Done, its fix on its way: "Lena P. hears it is solved when 1.1 ships, Thu 24 Dec. Until then the portal says “Fixed, on its way”."
- Told: "Lena P. heard it is solved Thu 16:00, when 1.1 shipped."

The names are those the email goes to. When nobody is left to email, it says "No one at Northwind gets the email."

The **Move** panel to Done says it of that move before you press **Move**: "Lena P. hears request 14 is solved when 1.1 ships, the release with its fix DSP-55 (target Thu 24 Dec).", with a link to the project's setting. When nothing would hold it: "Lena P. gets an email now that request 14 is solved."

**Activity** keeps a row for the email: "Anna K. shipped 1.1. Lena P. got the email that it is solved."

## In the Customer requests queue

Between **Waiting for the team** and **The team replied**, the group **Fixed, not out yet** lists the requests that wait for their fix, the oldest Done first: "Done, with a fix not shipped yet. The customer hears it is solved when the fix ships." It is absent when nothing waits.

- Under the title: "Fixed by DSP-55, Done Tue".
- Its last column, **Goes out**: "Goes out with 1.1, Thu 24 Dec", "Goes out with 1.1 and 1.2", "Goes out with Depot floor 2.0", or "Its fix is on dev" when only an environment has it.

A Done request whose customer wrote after it stays under **Waiting for the team**, with how long they have waited and the start of their message: "Wrote while its fix is on its way: “…”", or "Wrote after it was solved: “…”".

## When the customer writes after "solved"

For 7 days after being told a request is solved or closed, the customer can still write on it. The portal says until when: "Still something wrong? Tell us here until Thu 31 Dec. The team gets it back." The solved email ends with the same day. After the week the portal offers **Raise a new request** instead.

Their message brings the request back to **Waiting for the team**, as above, and its status stays Done. On the request's page, the mail line says "Lena P. wrote after it was solved and can write until Thu 31 Dec.", with three buttons under it:

- **Reply to Lena P.** opens the comment box on **Reply to customer**.
- **Reopen** opens the status menu, to move the request out of Done.
- **Nothing to answer**, for a plain "Thank you", ends the wait without an email: the row leaves the queue and the activity says "marked it: nothing to answer". **Undo** puts it back until someone replies or moves the request. Moving it out of Done puts it back too, unless someone replied.

The queue's row has **Nothing to answer** too. Only people who can change the project's issues see these buttons.

## On the release page

A release whose issues fix customers' requests lists them under **Customers waiting for it**, between **Description** and **Issues**: the company, the request's key and title, "Request 14 · fixed by DSP-55", and what the customer waits for.

| The row says                                 | It means                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| Lena P. hears it is solved at the ship       | Shipping this release emails Lena P.                                   |
| Also waits for 1.2                           | Part of its fix is in 1.2 too. Lena P. hears it when 1.2 ships.        |
| Its fix is in progress                       | An issue of its fix in this release is not Done yet.                   |
| Its fix is Done; the request is not Done yet | Lena P. hears it when the request is Done and this release has shipped. |
| Lena P. hears it when DSP-42 is Done         | The project tells customers at Done.                                   |
| No one at Northwind Logistics gets the email | Nobody at the company is left to email.                                |

Once shipped, the list is **Customers it reached**, with when each customer heard it. A request in a project you cannot read is never named: a last line says that customers of requests you cannot see wait too.

**Ship 1.1** names who hears, under **They hear their request is solved**: one email each, with a link to their request. A customer whose fix is also in a later release hears it when that one ships. Choose **Take out of any release** for the issues that are not Done, and the list also names the customers those issues alone held back: they hear it too, some about 10 minutes after the ship.

On a request in no release, the **Release** row in **Details** says where its fix is: "None · its fix, DSP-55, is in 1.1".

## Limits

- A release nobody ships keeps its customers on "Fixed, on its way". **Fixed, not out yet** keeps them in sight. Ship it, take the issue out of it, or choose **When it is Done**.
- An issue that blocks the request but is in no release holds nothing.

## Related

- [Answer a customer](answer-a-customer.md)
- [Run Customer Service](../admin/run-customer-service.md)
- [Link issues](link-issues.md)
