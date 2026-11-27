import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReorderCard } from './reorder-card';

@Component({
  imports: [ReorderCard],
  template: `<section appReorderCard><h2 i18n>Deleted issues</h2></section>
    <div appReorderCard></div>`,
})
class Host {}

const links = () =>
  document.head.querySelectorAll('link[rel="stylesheet"][href="reorder-card.css"]');

describe('ReorderCard', () => {
  // Spec files share the document (the builder's isolate is false), and a part that used the rules earlier in this worker left its link, as the product does.
  beforeEach(() => links().forEach((link) => link.remove()));
  afterEach(() => links().forEach((link) => link.remove()));

  it('links the card’s reorder rules (reorder-card.css) once, with the first part that uses them, and keeps them', async () => {
    expect(links()).toHaveLength(0);
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    expect(links()).toHaveLength(1);
    fixture.destroy();
    expect(links()).toHaveLength(1);
    TestBed.createComponent(Host);
    expect(links()).toHaveLength(1);
  });
});
