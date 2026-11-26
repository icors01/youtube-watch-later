const savingTabs = new Set();
const defaultTitle = 'Save to YouTube Watch Later';

chrome.action.onClicked.addListener(async (tab) => {
  const tabId = tab.id;
  if (tabId === undefined || savingTabs.has(tabId)) return;

  savingTabs.add(tabId);
  try {
    const videoId = getVideoId(tab.url);
    if (!videoId) {
      await showStatus(tabId, '!', 'Open a YouTube video first.', '#a23d18');
      return;
    }
    await showStatus(tabId, '…', 'Saving to Watch Later…', '#444444');
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: saveToWatchLater,
      args: [videoId]
    });
    const success = result === 'Saved to Watch Later' ||
      result === 'Already in Watch Later';
    await showStatus(tabId, success ? '✓' : '!', result, success ? '#16774d' : '#a23d18');
  } catch (error) {
    console.warn('Watch Later:', error);
    await showStatus(tabId, '!', 'Could not save. Reload the YouTube video and try again.', '#a23d18')
      .catch(() => {});
  } finally {
    savingTabs.delete(tabId);
  }
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url) {
    Promise.all([
      chrome.action.setBadgeText({ tabId, text: '' }),
      chrome.action.setTitle({ tabId, title: defaultTitle })
    ]).catch(() => {});
  }
});

function getVideoId(url) {
  if (!url) return null;
  const page = new URL(url);
  if (page.origin !== 'https://www.youtube.com' || page.pathname !== '/watch') return null;
  const id = page.searchParams.get('v');
  return /^[\w-]{11}$/.test(id ?? '') ? id : null;
}

async function showStatus(tabId, text, title, color) {
  await Promise.all([
    chrome.action.setBadgeText({ tabId, text }),
    chrome.action.setBadgeBackgroundColor({ tabId, color }),
    chrome.action.setTitle({ tabId, title })
  ]);
}

async function saveToWatchLater(videoId) {
  const dialogSelector = 'ytd-add-to-playlist-renderer, [role="dialog"]';
  const menuSelector = 'ytd-menu-popup-renderer, tp-yt-paper-listbox, [role="menu"]';
  const buttonSelector = 'button, [role="button"], [role="menuitem"], ytd-menu-service-item-renderer';
  function currentVideo() {
    return location.pathname === '/watch' && new URLSearchParams(location.search).get('v') === videoId;
  }

  function visible(element) {
    return element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible';
  }

  function findButton(root, label) {
    return [...root.querySelectorAll(buttonSelector)].find((button) =>
      visible(button) && !button.matches(':disabled, [aria-disabled="true"]') &&
      label.test((button.getAttribute('aria-label') || button.textContent).trim())
    );
  }

  async function waitFor(find, failure) {
    const deadline = performance.now() + 4000;
    while (currentVideo() && performance.now() < deadline) {
      const result = find();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    throw new Error(currentVideo() ? failure : 'The video changed. Click again to save the current video.');
  }

  function watchLaterCheckbox(dialog) {
    return [...dialog.querySelectorAll('[role="checkbox"], input[type="checkbox"]')].find((checkbox) => {
      const row = checkbox.closest('ytd-playlist-add-to-option-renderer, label');
      const labels = [
        checkbox.getAttribute('aria-label'),
        checkbox.textContent,
        row?.querySelector('#label, yt-formatted-string')?.textContent,
        ...[...(checkbox.labels ?? [])].map((label) => label.textContent),
        ...(checkbox.getAttribute('aria-labelledby') ?? '').split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent)
      ];
      return visible(checkbox) && labels.some((label) => label?.trim() === 'Watch later' ||
        label?.trim() === 'Watch Later');
    });
  }

  try {
    const control = await waitFor(() => {
      const actions = document.querySelector('ytd-watch-metadata #actions');
      if (!actions) return null;
      const save = findButton(actions, /^Save(?: to playlist)?$/i);
      const more = findButton(actions, /^(?:More actions|More|Action menu)$/i);
      return save ? { save } : more ? { more } : null;
    }, 'Could not find YouTube’s Save controls. Open an English-language video page and try again.');
    if (control.more) {
      control.more.click();
      control.save = await waitFor(() => {
        for (const menu of document.querySelectorAll(menuSelector)) {
          const save = visible(menu) && findButton(menu, /^Save(?: to playlist)?$/i);
          if (save) return save;
        }
      }, 'Could not find Save in the video menu. Check that you’re signed in to YouTube.');
    }

    control.save.click();
    const { dialog, checkbox } = await waitFor(() => {
      for (const dialog of document.querySelectorAll(dialogSelector)) {
        const checkbox = visible(dialog) && watchLaterCheckbox(dialog);
        if (checkbox) return { dialog, checkbox };
      }
    }, 'Could not find Watch Later. Check that you’re signed in and YouTube is set to English.');

    const checked = () => checkbox.getAttribute('aria-checked') ??
      (checkbox.matches('input[type="checkbox"]') ? String(checkbox.checked) : null);
    const state = checked();
    if (state === 'true') return 'Already in Watch Later';
    if (state !== 'false' || checkbox.matches(':disabled, [aria-disabled="true"]')) {
      return 'Could not safely check Watch Later.';
    }
    checkbox.click();
    await waitFor(() => checked() === 'true', 'YouTube did not confirm the change. Check your Watch Later playlist.');
    findButton(dialog, /^(?:Done|Close)$/i)?.click();
    return 'Saved to Watch Later';
  } catch (error) {
    return error.message;
  }
}
