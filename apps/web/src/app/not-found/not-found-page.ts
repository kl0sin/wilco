import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink],
  templateUrl: './not-found-page.html',
  styles: `
    a {
      align-self: flex-start;
      color: var(--text);
      font-weight: 600;
      text-underline-offset: 3px;
    }
    a:focus-visible {
      border-radius: 2px;
    }
  `,
})
export class NotFoundPage {}
