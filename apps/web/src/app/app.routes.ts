import { Injector, inject } from '@angular/core';
import {
  Router,
  type CanDeactivateFn,
  type CanMatchFn,
  type RedirectFunction,
  type ResolveFn,
  type Routes,
} from '@angular/router';
import { DEV_ROUTES } from './dev-routes';
import { customerToPortal, signedIn, signedOut } from './session/session.guards';
import { SessionStore } from './session/session.store';

/** A page of the support portal: drawn without the team's shell (App's `bare`). */
const PORTAL = { bare: 'portal' };

/** The page's key in the title: `FLT – wilco`. */
const keyTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: – wilco`;

/** The epic's branch's title: `DSP-180 · The epic’s branch – wilco`. */
const epicBranchTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: · The epic’s branch – wilco`;

/** The settings' title: `FLT settings – wilco`. */
const settingsTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: settings – wilco`;

/** A section with a draft (settings General, Workflow and Code and environments' repositories, the organisation's General) decides itself whether it may be left: it asks through its own dialog, so this file, which is in the initial bundle, imports nothing of the settings. No section is there while the page is loading, failed or missing: nothing to keep. */
const leaveDraft: CanDeactivateFn<{ canLeave(): boolean | Promise<boolean> } | null> = (section) =>
  section?.canLeave() ?? true;

/** The backlog's title: `FLT backlog – wilco`. */
const backlogTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: backlog – wilco`;

/** The board's title: `FLT board – wilco`. */
const boardTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: board – wilco`;

/** A project's own Ideas' title: `DSP ideas – wilco`; the organisation's list under its own key is titled as at `/ideas` (Ideas per project design, "Workspace › Ideas"). */
const ideasTitle: ResolveFn<string> = (route) => {
  const key = route.paramMap.get('key') ?? '';
  return key === inject(SessionStore).ideasBoard()?.key
    ? $localize`Ideas – wilco`
    : $localize`${key}:key: ideas – wilco`;
};

/** The queue's title, `DSP customer requests – wilco`. */
const requestsTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: customer requests – wilco`;

/** Releases' title, `DSP releases – wilco`, and a release's, `DSP 2.4 – wilco`. */
const releasesTitle: ResolveFn<string> = (route) => {
  const key = route.paramMap.get('key') ?? '';
  const name = route.paramMap.get('name');
  return name ? `${key} ${name} – wilco` : $localize`${key}:key: releases – wilco`;
};

/** The members page's title: `SEC members – wilco`. */
const membersTitle: ResolveFn<string> = (route) =>
  $localize`${route.paramMap.get('key') ?? ''}:key: members – wilco`;

/** Workspace › Ideas as places (Ideas per project design, "Workspace › Ideas"): decided from the session by the Ideas chunk's `placesFirst`, so nothing of it is in the initial bundle. */
const ideasPlacesFirst: CanMatchFn = () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  return import('./session/ideas-places').then((m) => m.placesFirst(session, router));
};

/** A project as a whole opens on the view this person used last in it, else Issues (design 2026-12-10-wilco-project-last-view): decided by the switcher's chunk, so the project list's code stays out of the initial bundle. */
const projectHome: RedirectFunction = (route) => {
  const injector = inject(Injector);
  return import('./shell/recent-projects').then((m) =>
    m.projectHome(injector, route.paramMap.get('key') ?? '', route.queryParams, route.fragment),
  );
};

export const routes: Routes = [
  {
    path: '',
    data: { help: 'start/sign-in-and-find-your-way' },
    loadComponent: () => import('./projects/project-list-page').then((m) => m.ProjectListPage),
    canActivate: [signedIn],
    title: $localize`Projects – wilco`,
  },
  {
    path: 'projects/new',
    data: { help: 'admin/create-a-project' },
    loadComponent: () => import('./projects/new-project-page').then((m) => m.NewProjectPage),
    canActivate: [signedIn],
    title: $localize`New project – wilco`,
  },
  { path: 'projects/:key', pathMatch: 'full', redirectTo: projectHome },
  {
    path: 'projects/:key/issues',
    data: { help: 'views/filter-the-issue-list' },
    loadComponent: () => import('./issues/issue-list-page').then((m) => m.IssueListPage),
    canActivate: [signedIn],
    title: keyTitle,
  },
  {
    path: 'projects/:key/backlog',
    data: { help: 'plan/order-the-backlog' },
    loadComponent: () => import('./issues/backlog-page').then((m) => m.BacklogPage),
    canActivate: [signedIn],
    title: backlogTitle,
  },
  {
    path: 'projects/:key/board',
    data: { help: 'views/work-on-the-board' },
    loadComponent: () => import('./issues/board-page').then((m) => m.BoardPage),
    canActivate: [signedIn],
    title: boardTitle,
  },
  {
    // The Customer requests queue (Customer Service design, "The Customer requests queue").
    path: 'projects/:key/requests',
    data: { help: 'issues/answer-a-customer' },
    loadComponent: () => import('./issues/requests-page').then((m) => m.RequestsPage),
    canActivate: [signedIn],
    title: requestsTitle,
  },
  {
    path: 'projects/:key/releases',
    // The screen's help (help prototype, recommendation 8): the guide page the header's help button and ? open.
    data: { help: 'plan/plan-and-ship-a-release' },
    loadComponent: () => import('./code/releases-page').then((m) => m.ReleasesPage),
    canActivate: [signedIn],
    title: releasesTitle,
  },
  {
    path: 'projects/:key/releases/:name',
    // The screen's help (help prototype, recommendation 8): the guide page the header's help button and ? open.
    data: { help: 'plan/plan-and-ship-a-release' },
    loadComponent: () => import('./code/release-page').then((m) => m.ReleasePage),
    canActivate: [signedIn],
    title: releasesTitle,
  },
  {
    // A project's own Ideas (Ideas per project design, "The page"): the organisation's Ideas page, keyed by the project.
    path: 'projects/:key/ideas',
    data: { help: 'ideas/put-in-an-idea' },
    loadComponent: () => import('./ideas/ideas-page').then((m) => m.IdeasPage),
    canActivate: [signedIn],
    title: ideasTitle,
  },
  {
    path: 'projects/:key/members',
    data: { help: 'admin/give-people-a-role' },
    loadComponent: () => import('./people/members-page').then((m) => m.MembersPage),
    canActivate: [signedIn],
    title: membersTitle,
  },
  {
    path: 'projects/:key/settings',
    loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
    // The sections inline, each its own chunk: `loadChildren` would bring the router's module loading into the initial bundle (about 6 kB, measured).
    children: [
      {
        path: '',
        data: { help: 'admin/who-sees-what' },
        loadComponent: () => import('./settings/general-section').then((m) => m.GeneralSection),
        canDeactivate: [leaveDraft],
      },
      {
        path: 'types',
        data: { help: 'admin/change-statuses-types-and-workflow' },
        loadComponent: () => import('./settings/types-section').then((m) => m.TypesSection),
      },
      {
        path: 'statuses',
        data: { help: 'admin/change-statuses-types-and-workflow' },
        loadComponent: () => import('./settings/statuses-section').then((m) => m.StatusesSection),
      },
      {
        path: 'workflow',
        data: { help: 'admin/change-statuses-types-and-workflow' },
        loadComponent: () => import('./settings/workflow-section').then((m) => m.WorkflowSection),
        canDeactivate: [leaveDraft],
      },
      {
        path: 'fields',
        data: { help: 'admin/add-custom-fields' },
        loadComponent: () => import('./settings/fields-section').then((m) => m.FieldsSection),
      },
      {
        path: 'code',
        data: { help: 'admin/connect-github-and-environments' },
        loadComponent: () => import('./settings/code-section').then((m) => m.CodeSettingsSection),
        canDeactivate: [leaveDraft],
      },
      {
        // Customer Service (Customer Service design, "Project › Settings › Customer Service").
        path: 'service',
        data: { help: 'admin/run-customer-service' },
        loadComponent: () => import('./settings/service-section').then((m) => m.ServiceSection),
        canDeactivate: [leaveDraft],
      },
      {
        path: 'changes',
        data: { help: 'admin/change-statuses-types-and-workflow' },
        loadComponent: () => import('./settings/changes-section').then((m) => m.ChangesSection),
      },
      {
        path: 'deleted',
        data: { help: 'issues/delete-and-restore-an-issue' },
        loadComponent: () => import('./settings/deleted-section').then((m) => m.DeletedSection),
      },
    ],
    canActivate: [signedIn],
    title: settingsTitle,
  },
  {
    // The epic's branch (epic branch design, "The page"): a page of its own, so a link can be sent and Back works.
    path: 'issues/:key/branch',
    data: { help: 'plan/follow-an-epics-branch' },
    loadComponent: () => import('./code/epic-branch-page').then((m) => m.EpicBranchPage),
    canActivate: [signedIn],
    title: epicBranchTitle,
  },
  {
    path: 'issues/:key',
    data: { help: 'issues/change-an-issues-details' },
    loadComponent: () => import('./issues/issue-page').then((m) => m.IssuePage),
    canActivate: [signedIn],
    title: keyTitle,
  },
  {
    // MCP sign-in's consent page (design 2026-12-03-wilco-mcp-oauth, decision 7): an assistant opens it with its request in the address.
    path: 'connect/authorize',
    data: { help: 'assistants/connect-an-assistant' },
    loadComponent: () => import('./connect/authorize-page').then((m) => m.AuthorizePage),
    canActivate: [signedIn],
    title: $localize`Connect an assistant – wilco`,
  },
  {
    // Where Claude Desktop's add-on sends the browser after Allow, and after Deny with `?result=denied` (connect-done prototype, take A): a full screen of its own, as sign-in, without the shell.
    path: 'connect/done',
    loadComponent: () => import('./connect/connected-page').then((m) => m.ConnectedPage),
    canActivate: [signedIn],
    data: { bare: true },
    title: (route) =>
      route.queryParamMap.get('result') === 'denied'
        ? $localize`Not connected – wilco`
        : $localize`Connected – wilco`,
  },
  {
    path: 'connect',
    data: { help: 'assistants/connect-an-assistant' },
    loadComponent: () => import('./connect/connect-page').then((m) => m.ConnectPage),
    canActivate: [signedIn],
    title: $localize`Connect your assistant – wilco`,
  },
  {
    // Two places or more: the places; else the list below, as before.
    path: 'ideas',
    data: { help: 'ideas/put-in-an-idea' },
    canMatch: [ideasPlacesFirst],
    loadComponent: () => import('./ideas/ideas-places-page').then((m) => m.IdeasPlacesPage),
    canActivate: [signedIn],
    title: $localize`Ideas – wilco`,
  },
  {
    path: 'ideas',
    data: { help: 'ideas/put-in-an-idea' },
    loadComponent: () => import('./ideas/ideas-page').then((m) => m.IdeasPage),
    canActivate: [signedIn],
    title: $localize`Ideas – wilco`,
  },
  {
    // For you (For you design, "The page"): its own route chunk; the shell holds only its row, mark and probe.
    path: 'for-you',
    data: { help: 'start/see-what-needs-you' },
    loadComponent: () => import('./for-you/for-you-page').then((m) => m.ForYouPage),
    canActivate: [signedIn],
    title: $localize`For you – wilco`,
  },
  {
    path: 'people',
    data: { help: 'admin/manage-people' },
    loadComponent: () => import('./people/people-page').then((m) => m.PeoplePage),
    canActivate: [signedIn],
    title: $localize`People – wilco`,
  },
  {
    // A customer company (Customer Service prototype, screen 6): its own page with its own header, under Organisation › Customers.
    path: 'settings/customers/:id',
    data: { help: 'admin/run-customer-service' },
    loadComponent: () =>
      import('./settings/customer-company-page').then((m) => m.CustomerCompanyPage),
    canActivate: [signedIn],
    title: $localize`Customers – wilco`,
  },
  {
    // The organisation's settings (org-settings prototype, variant B): General, Custom fields and GitHub as sections, each its own chunk, as a project's settings.
    path: 'settings',
    loadComponent: () => import('./settings/org-settings-page').then((m) => m.OrgSettingsPage),
    children: [
      {
        path: '',
        data: { help: 'admin/set-the-organisation-name-and-time-zone' },
        loadComponent: () =>
          import('./settings/org-general-section').then((m) => m.OrgGeneralSection),
        canDeactivate: [leaveDraft],
      },
      {
        path: 'fields',
        data: { help: 'admin/add-custom-fields' },
        loadComponent: () =>
          import('./settings/org-fields-section').then((m) => m.OrgFieldsSection),
        title: $localize`Custom fields – wilco`,
      },
      {
        // GitHub is connected once for the organisation (code rules design, "GitHub moves to the organisation"); the connect and install returns land here.
        path: 'github',
        data: { help: 'admin/connect-github-and-environments' },
        loadComponent: () =>
          import('./settings/org-github-section').then((m) => m.OrgGithubSection),
        title: $localize`GitHub – wilco`,
      },
      {
        // Organisation › Customers (Customer Service design, "Who manages what"): customer companies, apart from People.
        path: 'customers',
        data: { help: 'admin/run-customer-service' },
        loadComponent: () =>
          import('./settings/org-customers-section').then((m) => m.OrgCustomersSection),
        title: $localize`Customers – wilco`,
      },
    ],
    canActivate: [signedIn],
    title: $localize`Organisation settings – wilco`,
  },
  {
    // Help (help prototype): the home with its search, and a page of the guide by its category and name.
    path: 'help',
    loadComponent: () => import('./help/help-home').then((m) => m.HelpHome),
    canActivate: [signedIn],
    title: $localize`Help – wilco`,
  },
  {
    path: 'help/:category/:page',
    loadComponent: () => import('./help/help-page').then((m) => m.HelpPage),
    canActivate: [signedIn],
    title: $localize`Help – wilco`,
  },
  {
    path: 'status',
    loadComponent: () => import('./status/status-page').then((m) => m.StatusPage),
    canActivate: [signedIn],
    title: $localize`Status – wilco`,
  },
  {
    path: 'sign-in',
    loadComponent: () => import('./sign-in/sign-in-page').then((m) => m.SignInPage),
    canActivate: [signedOut],
    title: $localize`Sign in – wilco`,
  },
  {
    // The page a team member's emailed link opens (email sign-in design, "The link"). No guard: it may be another person's link than who is signed in here; without the shell, as sign-in.
    path: 'sign-in/link',
    loadComponent: () => import('./sign-in/link-page').then((m) => m.LinkPage),
    data: { bare: true },
    title: $localize`Sign in – wilco`,
  },
  {
    // The support portal's sign-in (Customer Service design, "Sign-in for customers"): a page of its own, without the portal's header, and the page a sign-in link opens.
    path: 'support/sign-in',
    loadComponent: () => import('./support/sign-in-page').then((m) => m.PortalSignInPage),
    data: PORTAL,
    title: $localize`Sign in – Support`,
  },
  {
    path: 'support/sign-in/link',
    loadComponent: () => import('./support/link-page').then((m) => m.PortalLinkPage),
    data: PORTAL,
    title: $localize`Sign in – Support`,
  },
  {
    // The support portal (Customer Service design, "The look"): a customer's pages under its own header, never the team's shell or session (`bare: 'portal'`, App). Its sections inline, each its own chunk, as settings' are. No help: the guide is the team's.
    path: 'support',
    loadComponent: () => import('./support/support-shell').then((m) => m.SupportShell),
    data: PORTAL,
    children: [
      {
        path: '',
        loadComponent: () => import('./support/dashboard-page').then((m) => m.PortalDashboardPage),
        data: PORTAL,
      },
      {
        path: 'new',
        loadComponent: () =>
          import('./support/new-request-page').then((m) => m.PortalNewRequestPage),
        data: PORTAL,
        title: $localize`New request – Support`,
      },
      {
        path: 'requests/:number',
        loadComponent: () => import('./support/request-page').then((m) => m.PortalRequestPage),
        data: PORTAL,
        title: (route) =>
          $localize`Request ${route.paramMap.get('number') ?? ''}:number: – Support`,
      },
      // Any other portal address (an old link, a typo) opens the portal's start, never the team's Page not found.
      { path: '**', redirectTo: '' },
    ],
    title: $localize`Support`,
  },
  ...DEV_ROUTES,
  // Lazy too: its page header and page parts are the only ones the first load would carry (the initial bundle budget).
  {
    path: '**',
    loadComponent: () => import('./not-found/not-found-page').then((m) => m.NotFoundPage),
    // A customer's old bookmark of a team page lands in the portal.
    canActivate: [customerToPortal],
    title: $localize`Page not found – wilco`,
  },
];
