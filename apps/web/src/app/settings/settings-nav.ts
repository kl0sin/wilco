import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink, isActive } from '@angular/router';

/** The settings' sections (docs/design/design-system.md 5.5 Settings nav; shell redesign: inside the page as d-beacon-signal settings.html draws it): a nav named by its label, one link per section in a row of tabs under the page header, the current one marked with `aria-current="page"` and a bar under it. Feature-local, not in `ui/`: it needs the router. */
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
    /* A row of tabs under the page header (d-beacon-signal settings.html): the current one in --text with a bar under it, the row on a hairline; it wraps on a narrow window, every section one tap away. */
    :host {
      --tab-bar: 2px;
      display: block;
      min-inline-size: 0;
    }
    .links {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4) var(--space-20);
      margin: 0;
      padding: 0;
      list-style: none;
      box-shadow: var(--divider-below);
    }
    a {
      display: flex;
      align-items: center;
      min-block-size: var(--control-xl);
      padding: 0 var(--space-2);
      font-weight: var(--fw-medium);
      color: var(--text2);
      text-decoration: none;
      overflow-wrap: anywhere;
      transition: var(--transition-colors);
    }
    a:hover:not(.current) {
      color: var(--text);
    }
    .current {
      font-weight: var(--fw-strong);
      color: var(--text);
      box-shadow: inset 0 calc(var(--tab-bar) * -1) 0 var(--text);
    }
    @media (width < 640px) {
      a {
        min-block-size: var(--control-xxl);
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
