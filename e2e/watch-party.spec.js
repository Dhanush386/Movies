import { test, expect } from '@playwright/test';

/**
 * Automated browser E2E test simulating:
 * - Host on Windows/Desktop viewport (1280x800)
 * - Guest on Mobile Phone viewport (390x844)
 *
 * NOTE: Cross-network NAT traversal, iOS Safari hardware decoding, and Android Chrome
 * mobile-data <-> home-Wi-Fi WebRTC media streaming require physical device verification
 * across separate internet connections (see README.md).
 */
test('Host creates room on desktop and Guest joins on mobile viewport with real-time chat', async ({
  browser,
}) => {
  const hostContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const guestContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  const hostPage = await hostContext.newPage();
  const guestPage = await guestContext.newPage();

  // 1. Host opens landing page and creates room
  await hostPage.goto('/');
  await expect(
    hostPage.getByRole('heading', { name: 'Watch Together, Anywhere.' })
  ).toBeVisible();
  await hostPage.getByRole('link', { name: 'Create Room' }).first().click();

  await hostPage.getByLabel('Your Display Name').fill('HostAlex');
  await hostPage.getByRole('button', { name: /Generate Private Room/i }).click();

  const codeEl = hostPage.getByTestId('generated-room-code');
  await expect(codeEl).toBeVisible();
  const roomCode = (await codeEl.textContent()).trim();
  expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);

  await hostPage.getByRole('button', { name: /Enter Watch Room/i }).click();
  await expect(hostPage).toHaveURL(new RegExp(`/room/${roomCode}`));

  // 2. Guest opens invitation link on mobile viewport
  await guestPage.goto(`/join/${roomCode}`);
  await guestPage.getByLabel('Your Display Name').fill('MobileSam');
  await guestPage.getByRole('button', { name: /Join Watch Party/i }).click();
  await expect(guestPage).toHaveURL(new RegExp(`/room/${roomCode}`));

  // Verify no horizontal overflow on mobile screen
  const hasOverflow = await guestPage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(hasOverflow).toBe(false);

  // 3. Guest sends chat message and Host receives it in real time
  await guestPage.getByLabel('Chat message').fill('Hey from mobile!');
  await guestPage.getByLabel('Send message').click();

  await expect(hostPage.getByText('Hey from mobile!')).toBeVisible();

  // 4. Host replies and Guest sees it
  await hostPage.getByLabel('Chat message').fill('Welcome to CineSync!');
  await hostPage.getByLabel('Send message').click();
  await expect(guestPage.getByText('Welcome to CineSync!')).toBeVisible();

  // 5. Mobile bottom navigation switches to Voice & Participants tabs
  await guestPage.getByRole('button', { name: /Voice/i }).click();
  await expect(guestPage.getByRole('button', { name: /Start Voice Call/i })).toBeVisible();

  await guestPage.getByRole('button', { name: /Participants/i }).click();
  await expect(guestPage.getByText(/Watchers \(2\/6\)/i).first()).toBeVisible();

  await hostContext.close();
  await guestContext.close();
});
