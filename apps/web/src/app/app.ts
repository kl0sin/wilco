import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TopBar } from './shell/top-bar';

@Component({
  imports: [RouterOutlet, TopBar],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {}
