import type { Frame, Page, Response } from '@playwright/test';

/** Goes to `url` and answers the first response to a request of `method` whose path matches that the new document made. A waiter set before `goto` alone would also take the page it leaves: that page's live read (the stream's catch-up 400 ms after a load, or a nudge) can answer between the waiter and the navigation, and its body is gone once the page navigated. */
export async function gotoAnswered(
  page: Page,
  url: string,
  method: string,
  path: RegExp,
): Promise<Response> {
  // Set on the commit of the new document: every answer before it belongs to the page left.
  let left = false;
  const committed = (frame: Frame) => {
    if (frame === page.mainFrame()) left = true;
  };
  page.on('framenavigated', committed);
  try {
    const [answer] = await Promise.all([
      page.waitForResponse(
        (response) =>
          left &&
          response.request().method() === method &&
          path.test(new URL(response.url()).pathname),
      ),
      page.goto(url),
    ]);
    return answer;
  } finally {
    page.off('framenavigated', committed);
  }
}
