---
title: Run Customer Service
summary: Let customer companies ask for help in a portal. Add their companies and people, switch Customer Service on for a project, set response targets, choose who hears about requests, and see the portal as a customer.
for: Organisation Owners and Admins add companies and people. Project Admins run a project's Customer Service. Anyone who can read the project may turn on notifying for themselves and view the portal as a customer.
also: customers, customer portal, support, service desk, helpdesk, companies, clients, tickets, requests, SLA, response time, working hours, magic link, SMTP, email, view as customer, preview, notify
---

# Run Customer Service

Customer Service lets your customers ask for help without joining your team. A customer belongs to a **company**. They sign in to the **portal** at `/support` on your wilco, choose a product, raise a request and follow it. The team works each request as an ordinary issue in the project.

Customers are not people of your organisation: never in **People**, **Members**, a mention or **Assignee**. Customer Service is off in every project until a project Admin turns it on.

## What your wilco needs first

Customer Service sends email: the sign-in link, "the team replied" and "your request is solved". Whoever runs your wilco sets `SMTP_URL` and `MAIL_FROM` in the install's `.env`. The mail comes from `MAIL_FROM`, never from a team member's address.

Without them a project cannot switch Customer Service on, and the page says "This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM." **Customers** says the same, and tells Owners and Admins "Some emails could not be sent." when one failed.

## Add a company and its people

Owners and Admins do this under **Organisation › Customers**, apart from **People**.

1. Click **Add a company**. Type its **Name**, as people say it. An **Email domain**, such as `northwind.example`, is optional: it tells companies apart and warns you when you add an address from elsewhere.
2. Click **Add the company**. Its page opens.
3. Under **People**, type a **Name** and an **Email** and click **Add**.
4. wilco says the person "is added and can sign in". Click **Copy the portal address** to send it yourself, or **Email them the portal address** to have wilco send it with a link to sign in.

A team member's address or an open invitation's cannot be a customer's, and a customer belongs to one company only.

**Short name** on the company's page is the mark the team sees on its requests ("Northwind"), and its name when empty.

Click **⋯** on a person for **Disable Lena P.…**, **Enable Lena P.** or **Remove from Northwind Logistics…**. A disabled or removed person cannot sign in, and what they wrote keeps their name. **Archive** takes away a whole company: its people cannot sign in and its requests stay with the team. Each asks first and says what the customers lose.

Everyone in a company sees every request of that company, and never another company's.

## Switch Customer Service on for a project

Project Admins do this under the project's **Settings › Customer Service**. Only delivery projects have it, not an Ideas board. Others who can read the project see it and change nothing.

1. Turn on **Customer Service for Dispatch**.
2. wilco asks "Turn on Customer Service for Dispatch?" and, when the project has no kinds yet, offers three to start from: "Something is broken", "I have a question" and "I'd like something new". Click **Turn on**.
3. Under **Companies with access**, choose a company in **Give a company access** and click **Give access**. A company's page does the same under **Projects**.
4. Click **Save** in the bar at the foot after any change below.

![Dispatch's Settings › Customer Service, on: the switch and View as customer, then the sections below in two columns.](../images/service-settings.png)

Giving or taking access applies at once.

**What customers see** is the product's card in the portal: **Name customers see** (the project's name when empty), **Short description**, **Support hours**, **Contact line** and **Link**. Customers never see the project's key.

**Kinds of request** is what a customer picks when they ask. Each has a **Label**, a type it **Becomes** (never an epic) and **One line under it**. At least one stays while Customer Service is on.

Turning Customer Service off asks first. The issues stay in the project, and turning it on again brings the requests back.

## Set response targets

Under **Response targets**, both are optional and empty at first:

- **First reply within**, in hours or days.
- **Solved within**, in hours or days.

**Count** them as **Working hours** or **Around the clock**. Working hours take the **Days**, **From** and **To** you choose and a **Time zone**. They start as Monday to Friday, 09:00 to 17:00, in the organisation's time zone. Holidays count as working days. In working hours a target of 3 days is three working days.

- A request's due times are fixed when it arrives. A change applies to requests that arrive after it.
- Neither clock pauses. The first reply's clock stops at the team's first reply, or when the request is solved.
- Customers never see targets. **Support hours** tells them when to expect an answer.

Above the targets, a line says how the team is doing: the middle times of the last 30 days' requests. [Answer a customer](../issues/answer-a-customer.md) shows it.

## Tell the customer it is solved

See [Tell a customer it is solved](../issues/tell-a-customer-it-is-solved.md).

## Choose who hears about requests

Under **Who hears about requests**, the people listed follow every new request when it arrives, and hear of each message from the customer in **For you**. They and the request's assignee also get one entry when a request is late for a target.

- Project Admins add a person of the team with **Add a person of the team**, and take them off with **Remove**.
- Anyone who can read the project turns **Notify me about requests** on for themselves, here or on the project's **Customer requests** page.

Switching Customer Service on puts you on the list. While nobody is on it, this page and the queue say so. Turning **Notify me about requests** off does not unfollow requests you already follow.

## View as customer

**View as customer** shows the portal as a company's people see it, from your own account.

1. In **Settings › Customer Service**, click **View as customer** and choose a company. On a company's page, or on a request's issue page, it is a button as well.
2. The portal opens in a new tab with a bar: "You are seeing the support of Northwind Logistics as Lena P. sees it. Nothing can be sent from here." It names the company's first person. From a request's issue page it opens that request, as the person who raised it.
3. Click **Back to wilco** when you are done.

![The portal in View as customer: the bar names Northwind Logistics and Lena P., with Back to wilco.](../images/service-preview.png)

Products you cannot read yourself are left out, and the bar says so.

## How customers sign in

1. They open `/support` on your wilco, type their address and click **Send me a link**.
2. The page answers the same whatever the address, so it never tells a stranger who is a customer.
3. The link works once, for 15 minutes. It opens a page with a **Sign in** button, and the session starts only when they click it.

A session lasts 30 days. A team member's address never gets a link: team members keep Google.

## Limits

- A customer cannot close their own request, change its status or priority, or see any internal note.
- There is no public form without an account, and no reply by answering the email.

## Related

- [Answer a customer](../issues/answer-a-customer.md)
- [Manage people and organisation roles](manage-people.md)
- [Who sees what](who-sees-what.md)
