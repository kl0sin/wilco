import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('creates the app', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });
});
