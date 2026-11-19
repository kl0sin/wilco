import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink],
  templateUrl: './not-found-page.html',
  styles: `
    h1 {
      margin: 0;
      font-family: var(--font-display);
      font-size: 34px;
      line-height: 34px;
      font-weight: 800;
    }
    p {
      margin: 0;
      font-size: 16px;
      line-height: 22px;
      color: var(--text2);
    }
    a {
      align-self: flex-start;
      color: var(--text);
      font-weight: 600;
      text-underline-offset: 3px;
    }
    a:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
      border-radius: 2px;
    }
  `,
})
export class NotFoundPage {}
