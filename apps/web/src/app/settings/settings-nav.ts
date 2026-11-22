import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink, isActive } from '@angular/router';

/** The settings' sections (docs/design/design-system.md 5.5 Settings nav, settings-controls frame 05, settings-general frames 01 and 22): a nav named by its label, one link per section, the current one ink with `aria-current="page"`, as the top bar's nav marks its page. A column beside the content; below 640 px the same list wraps into rows of pills above it (chosen over a select: every section stays one tap away and in sight). Feature-local, not in `ui/`: it needs the router. */
@Component({
  selector: 'app-settings-nav',
  imports: [RouterLink],
  template: `
    <nav [attr.aria-label]="label()">
      <ul class="links">
        @for (item of links(); track item.label) {
          <li>
            <a
              [routerLink]="item.link"
              [class.current]="item.current()"
              [attr.aria-current]="item.current() ? 'page' : null"
              >{{ item.label }}</a
            >
          </li>
        }
      </ul>
    </nav>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .links {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    a {
      display: flex;
      align-items: center;
      min-block-size: var(--control-md);
      padding: 0 var(--space-14);
      border-radius: var(--radius-pill);
      font-weight: var(--fw-medium);
      color: var(--text2);
      text-decoration: none;
      overflow-wrap: anywhere;
      transition: var(--transition-colors);
    }
    a:hover:not(.current) {
      background: var(--hover-veil);
      color: var(--text);
    }
    .current {
      background: var(--ink);
      font-weight: var(--fw-semibold);
      color: var(--on-ink);
    }
    @media (width < 640px) {
      .links {
        flex-direction: row;
        flex-wrap: wrap;
        gap: var(--space-6);
      }
      /* settings-general frame 22: the other pills on a hairline ring, the current one ink without one. */
      a {
        min-block-size: var(--control-lg);
        box-shadow: var(--ring-hairline);
      }
      .current {
        box-shadow: none;
      }
    }
    /* Windows contrast themes drop the ink fill: the current pill keeps an edge. */
    @media (forced-colors: active) {
      .current:not(:focus-visible) {
        --forced-edge: 1px;
        outline: var(--forced-edge) solid;
        outline-offset: calc(-1 * var(--forced-edge));
      }
    }
  `,
})
export class SettingsNav {
  readonly items = input.required<readonly { label: string; link: readonly string[] }[]>();
  readonly label = input.required<string>();

  private readonly router = inject(Router);
  /** Each link with whether its address is the one shown, exactly: General is the parent address of every section. The router's `isActive` signal rather than `RouterLinkActive`, which would bring its module into the initial bundle. */
  protected readonly links = computed(() =>
    this.items().map((item) => ({
      ...item,
      current: isActive(this.router.createUrlTree([...item.link]), this.router, {
        paths: 'exact',
        queryParams: 'ignored',
        fragment: 'ignored',
        matrixParams: 'ignored',
      }),
    })),
  );
}
