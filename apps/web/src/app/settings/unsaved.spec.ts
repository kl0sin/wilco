import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ConfirmDialog, ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { askToLeave, warnBeforeUnload } from './unsaved';

function guard(page: { dirty: () => boolean; saving?: () => boolean }, answer: boolean) {
  const asked: ConfirmRequest[] = [];
  const dialog = {
    confirm: (request: ConfirmRequest) => {
      asked.push(request);
      return Promise.resolve(answer);
    },
  } as ConfirmDialog;
  return { result: askToLeave(dialog, page.dirty(), page.saving?.() ?? false), asked };
}

@Component({ template: '' })
class Draft {
  readonly dirty = signal(false);
  constructor() {
    warnBeforeUnload(this.dirty);
  }
}

describe('askToLeave', () => {
  it('lets a clean page go', async () => {
    const { result, asked } = guard({ dirty: () => false }, false);
    expect([await result, asked]).toEqual([true, []]);
  });

  it('lets a dirty page go without asking while its Save is on its way', async () => {
    const { result, asked } = guard({ dirty: () => true, saving: () => true }, false);
    expect([await result, asked]).toEqual([true, []]);
  });

  it('asks before leaving a dirty page and stays on No', async () => {
    const stays = guard({ dirty: () => true }, false);
    expect(await stays.result).toBe(false);
    expect(stays.asked).toEqual([
      {
        heading: 'Leave without saving?',
        body: 'Your changes to these settings are not saved.',
        action: 'Leave',
        tone: 'danger',
        cancel: 'Stay',
      },
    ]);
    expect(await guard({ dirty: () => true }, true).result).toBe(true);
  });

  it('warns the browser before unload while dirty', async () => {
    const fixture = TestBed.createComponent(Draft);
    await fixture.whenStable();
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    fixture.componentInstance.dirty.set(true);
    expect(unload()).toBe(true);
    // Gone with the page: no warning afterwards.
    fixture.destroy();
    expect(unload()).toBe(false);
  });
});
