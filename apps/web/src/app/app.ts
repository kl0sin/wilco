import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Toasts } from './parts/toasts';
import { TopBar } from './shell/top-bar';

@Component({
  imports: [RouterOutlet, TopBar, Toasts],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {}
