import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, LinkDirective, Icon, Page, PageHeader],
  templateUrl: './not-found-page.html',
})
export class NotFoundPage {}
