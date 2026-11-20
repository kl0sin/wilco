import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LinkDirective } from '../ui/atoms/link';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, LinkDirective],
  templateUrl: './not-found-page.html',
  styles: `
    a {
      align-self: flex-start;
    }
  `,
})
export class NotFoundPage {}
