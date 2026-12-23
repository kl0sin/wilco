---
title: Answer a customer
summary: Work a customer's request like any issue, write an internal note or a reply to the customer, see who gets the email, and keep requests in sight with the company mark, the time, From customers and the Customer requests queue.
for: Project Members and Admins write notes and replies. Viewers read. Anyone who can read the project sees the marks and the queue.
also: customer, request, reply, reply to customer, internal note, support, portal, email, waiting, due, late, SLA, queue, From customers, company, answer, respond
---

# Answer a customer

A customer's request is an ordinary issue in the project. The customer raised it in the portal, and the team works it as any other. What the customer sees of it is only the conversation: your replies, never your notes. To set Customer Service up, see [Run Customer Service](../admin/run-customer-service.md).

## Read a request

Open it from any list, or the **Customer requests** page. The issue page says where it came from:

- Beside the key: "Request 14 of Northwind Logistics". The customer knows the request by that number, never by the issue's key.
- Under the title: "Raised by Lena P., Northwind Logistics, through support", and the request's time (see below).
- In **Details**: **Reporter** with their company, **Request** with its state and the kind the customer chose, **Visible to**, and **View as customer**.
- For a request raised from an earlier one: "Follows request 10, DSP-54", with its title and the day it was solved; the earlier one says "Followed by request 12".

The title and the description are what the customer wrote, and the portal shows them. Nobody in the team can change them: the description says "The customer wrote this. Link a new issue for the team's own work." The files they sent are under the description, below the team's, headed "From the customer". Everything else on the issue is the team's: status, fields, links, comments and your own files.

## Write a note or a reply

Under **Activity** a request's comment box has two modes:

- **Internal note** is the default. It reads "Only the team sees this".
- **Reply to customer** is shown to the customer in the portal and emailed to them.

Pick **Reply to customer**. Under the choice wilco says who gets it, such as "Lena P. gets it by email: they opened the request or wrote on it. Everyone at Northwind Logistics sees it in the portal." The button names the person: **Send to Lena P.**.

![Reply to customer chosen on Lena P.'s request: the line says who gets the email, above the text, Cancel and Send to Lena P.](../images/request-reply.png)

A reply looks different on purpose, so nobody sends a note by mistake:

- ⌘Enter (Ctrl+Enter on Windows and Linux) sends an internal note only. A reply needs its button.
- Each mode keeps its own draft.
- Mentions work in notes only.
- A comment keeps what it was. To say something else to the customer, write a new reply.

In the activity, a reply says "replied to the customer" with **Customer sees this**. A customer's message says "Lena P. · Northwind wrote in the portal", with the company's short name and **Customer sees this**.

## Who gets the email

- A reply is emailed to the person who raised the request and to everyone at the company who has written on it. The email carries your name and the reply's text, and a link to the request in the portal.
- When the request is solved, the same people get one email that names nobody and quotes nothing. By default it goes when its fix ships: see [Tell a customer it is solved](tell-a-customer-it-is-solved.md).
- No email carries an internal note or a team member's address.


## The company mark and the time

Every request carries its company's short name as a small quiet mark, such as "Northwind", on board cards, backlog and list rows, the issue page and **For you**. A request also shows one time, so it cannot be lost among your own work (on **For you** it is the time itself, such as "Reply by 13:00" or "Reply late"):

- Without response targets, how long it has waited: "Waiting 2 days". It counts from the oldest customer message you have not replied to, and goes away while the team spoke last. Internal notes and status moves do not stop it, and the customer's next message starts it again.
- With targets, the one that is due: "Reply due in 3 h", then "Solve by Thu 16:00". In its last quarter it turns orange. Once past it reads "Reply 2 h late" or "Solve 5 h late".
- After the team's reply, the queue shows the wait; the issue page adds whose message: "Waiting 1 h, since Lena P.’s message at 07:50".
- A met target shows nothing on cards. The issue page says "Replied in 2 h, target 4 h", and once Done "Solved in 2 days, target 2 days", with nothing due or late.

On a board card the mark is on the key line and the time is a chip. On a full line the labels give way first, then the time takes its short form, such as "By Thu 16:00". The mark and the time never go.

## Find the requests

- **From customers** is a filter at the end of the filter bar on **Issues**, **Backlog** and **Board**. It finds every request of the project, solved ones too.
- **Customer requests**, in the project's sidebar, is the page to open in the morning. It shows only while the project has Customer Service on.

The queue has up to three groups:

- **Waiting for the team**: late ones first, then by when they are due, or for a request without a time by how long it has waited.
- **Fixed, not out yet**: Done, their fix not shipped yet. **Goes out** says when.
- **The team replied**: the newest activity first.

Each row has the key, the title, the company, who raised it, who has it and the time. The **Company** filter narrows the list to one company. Solved requests leave the queue, unless the customer writes again within a week: see [Tell a customer it is solved](tell-a-customer-it-is-solved.md#when-the-customer-writes-after-solved). **Notify me about requests** is in its header.

![Dispatch's Customer requests: the pace line beside the title, the Company filter and Notify me about requests, then Waiting for the team and The team replied, each row with the key, title, company, who raised it, who has it, its wait and due time.](../images/request-queue.png)

Under the page's title one line says how fast the team usually is: "Last 30 days: first reply in 3 h · solved in 2 days · 9 in 10 on time". The last part shows only when the project has targets. It says "Not enough requests yet to show the pace." until there are five requests.

## Late requests in For you

When a request passes a target, the people on the project's **Who hears about requests** list and the request's assignee each get one entry in **For you**, such as "DSP-231, Northwind's request, is late for its first reply". One entry comes for each target, and none for a request that is only due soon. A new request and each message from the customer reach the people on that list in the same place. See [See what needs you](../start/see-what-needs-you.md).

## Limits

- A request moved to a project without Customer Service, or whose company lost access, leaves the queue, and its time stops showing. The customer no longer sees it.
- A customer cannot change a request's status, priority or fields. You move it.

## Related

- [Run Customer Service](../admin/run-customer-service.md)
- [Tell a customer it is solved](tell-a-customer-it-is-solved.md)
- [Comment and mention people](comment-and-mention-people.md)
- [Work on the board](../views/work-on-the-board.md)
