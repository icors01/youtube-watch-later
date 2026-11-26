(() => {
  const cards = 'yt-lockup-view-model, ytd-rich-grid-media, ytd-video-renderer, ' +
    'ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-playlist-video-renderer, ' +
    'ytd-playlist-panel-video-renderer, ytd-reel-item-renderer';
  const playlistRows = 'ytd-playlist-video-renderer, ytd-playlist-panel-video-renderer';
  const menus = 'ytd-menu-renderer button, yt-lockup-metadata-view-model button, ' +
    '#menu button, #menu [role="button"], #menu yt-icon-button, ' +
    'button[aria-label="More actions"], button[aria-label="Action menu"]';
  const items = 'ytd-menu-popup-renderer ytd-menu-service-item-renderer, ' +
    'ytd-menu-popup-renderer ytd-menu-navigation-item-renderer, ' +
    'ytd-menu-popup-renderer [role="menuitem"], ' +
    'ytd-popup-container yt-list-item-view-model, ytd-popup-container [role="menuitem"], ' +
    'yt-sheet-view-model yt-list-item-view-model, [role="menu"] [role="menuitem"]';
  const controls = new WeakMap();
  const knownMembership = new Map();
  let saving = false;

  function videoLink(card) {
    return [...card.querySelectorAll('a[href^="/watch?"], a[href^="/shorts/"]')]
      .find((link) => link.closest(cards) === card);
  }

  function visible(element) {
    return element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible';
  }

  function menuActions(isWatchLaterRow) {
    const actions = [];
    for (const item of document.querySelectorAll(items)) {
      if (!visible(item)) continue;

      const targets = [...item.querySelectorAll('button, a, [role="menuitem"], tp-yt-paper-item')];
      const target = targets.find(visible) ?? item;
      const labels = [
        target.getAttribute('aria-label'),
        item.getAttribute('aria-label'),
        ...[...item.querySelectorAll('yt-formatted-string, .yt-list-item-view-model__title')]
          .map((node) => node.textContent),
        item.textContent
      ].map((label) => label?.replace(/\s+/g, ' ').trim());

      if (labels.some((label) => /^remove from (?:watch later|.+ watch later playlist)$/i.test(label) ||
          (isWatchLaterRow && /^remove from (?:this |the )?playlist$/i.test(label)))) {
        actions.push({ item, target, type: 'remove' });
      } else if (labels.some((label) => /^save to (?:a )?playlist$/i.test(label))) {
        actions.push({ item, target, type: 'picker' });
      } else if (labels.some((label) => /^(?:add|save) to watch later$/i.test(label))) {
        actions.push({ item, target, type: 'add' });
      }
    }
    return actions;
  }


  async function waitFor(card, href, find) {
    const deadline = performance.now() + 2000;
    while (card.isConnected && videoLink(card)?.href === href && performance.now() < deadline) {
      const result = find();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  function watchLaterCheckbox() {
    for (const dialog of document.querySelectorAll('ytd-add-to-playlist-renderer, [role="dialog"]')) {
      if (!visible(dialog)) continue;
      for (const checkbox of dialog.querySelectorAll('[role="checkbox"], input[type="checkbox"]')) {
        if (!visible(checkbox) || checkbox.matches(':disabled, [aria-disabled="true"]')) continue;

        const row = checkbox.closest('ytd-playlist-add-to-option-renderer, label');
        const labels = [
          checkbox.getAttribute('aria-label'),
          checkbox.textContent,
          row?.querySelector('#label, yt-formatted-string')?.textContent,
          ...[...(checkbox.labels ?? [])].map((label) => label.textContent),
          ...(checkbox.getAttribute('aria-labelledby') ?? '').split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent)
        ];
        if (labels.some((label) => /^watch later$/i.test(label?.trim() ?? ''))) {
          return { dialog, checkbox };
        }
      }
    }
  }

  function checkedState(checkbox) {
    return checkbox.getAttribute('aria-checked') ??
      (checkbox.matches('input[type="checkbox"]') ? String(checkbox.checked) : null);
  }

  async function toggleCard(card, href, isWatchLaterRow, removeRequested) {
    const menu = [...card.querySelectorAll(menus)]
      .map((control) => control.querySelector('button') ?? control)
      .find((button) =>
        button.closest(cards) === card && visible(button) && !button.matches(':disabled, [aria-disabled="true"]')
    );
    if (!menu) return { error: 'Could not find the video menu' };

    const previouslyVisible = new Set(menuActions(isWatchLaterRow).map(({ item }) => item));
    menu.click();
    const actions = await waitFor(card, href, () => {
      const available = menuActions(isWatchLaterRow).filter(({ item }) => !previouslyVisible.has(item));
      return available.some(({ type }) => type !== 'add' || !removeRequested) ? available : null;
    });
    if (!actions || !card.isConnected || videoLink(card)?.href !== href) {
      return { error: 'Could not find Watch Later in the video menu' };
    }

    const directAction = actions.find(({ type }) => type === (removeRequested ? 'remove' : 'add'));
    if (directAction) {
      directAction.target.click();
      return { saved: !removeRequested };
    }

    const openPlaylist = actions.find(({ type }) => type === 'picker');
    if (!openPlaylist) {
      // A removal action is evidence the video is already saved.
      menu.click();
      return { saved: true };
    }


    openPlaylist.target.click();
    const option = await waitFor(card, href, watchLaterCheckbox);
    if (!option || !card.isConnected || videoLink(card)?.href !== href) {
      return { error: 'Could not find the Watch Later checkbox' };
    }

    const { dialog, checkbox } = option;
    const state = checkedState(checkbox);
    if (state !== 'true' && state !== 'false') return { error: 'Could not read the Watch Later checkbox' };

    const shouldBeChecked = String(!removeRequested);

    if (state !== shouldBeChecked) checkbox.click();
    const confirmed = await waitFor(card, href, () => checkedState(checkbox) === shouldBeChecked);
    if (!confirmed) return { error: 'YouTube did not confirm the Watch Later change' };

    [...dialog.querySelectorAll('button, [role="button"]')].find((button) =>
      visible(button) && /^(?:done|close)$/i.test((button.getAttribute('aria-label') || button.textContent).trim())
    )?.click();
    return { saved: !removeRequested };
  }

  let hoverControl;

  function clearHoverControl() {
    if (!hoverControl) return;
    const { button } = hoverControl;
    hoverControl = null;
    if (button.matches(':popover-open')) button.hidePopover();
    button.removeAttribute('popover');
    button.style.removeProperty('top');
    button.style.removeProperty('left');
  }

  function positionHoverControl(event) {
    if (!hoverControl) return;
    const { card, button } = hoverControl;
    if (event?.type === 'pointermove') {
      hoverControl.x = event.clientX;
      hoverControl.y = event.clientY;
    }

    const { x, y } = hoverControl;
    const bounds = card.getBoundingClientRect();
    if (!card.isConnected || x < bounds.left || x >= bounds.right ||
        y < bounds.top || y >= bounds.bottom) {
      clearHoverControl();
      return;
    }

    button.style.top = Math.max(0, bounds.top + 6) + 'px';
    button.style.left = Math.max(0, bounds.left + 6) + 'px';
  }

  function floatOverPreview(card, button, event) {
    if (event.type !== 'pointerover' || event.pointerType === 'touch' ||
        card.matches(playlistRows) || typeof button.showPopover !== 'function') return;
    if (hoverControl?.button === button) return;

    clearHoverControl();
    hoverControl = { card, button, x: event.clientX, y: event.clientY };
    positionHoverControl();
    if (!hoverControl) return;
    button.setAttribute('popover', 'manual');
    button.showPopover();
  }


  function showControl(event) {
    const card = event.target.closest(cards);
    const href = card && videoLink(card)?.href;
    if (!href) return;

    const url = new URL(href);
    const videoId = url.searchParams.get('v') ?? url.pathname.split('/')[2];
    if (!videoId) return;

    const isWatchLaterRow = card.matches(playlistRows) &&
      (url.searchParams.get('list') ?? new URLSearchParams(location.search).get('list')) === 'WL';
    const isSaved = () => knownMembership.get(videoId) ?? isWatchLaterRow;
    const previous = controls.get(card);
    if (previous?.href === href && previous.button.parentElement === card) {
      previous.refresh();
      floatOverPreview(card, previous.button, event);
      return;
    }
    previous?.button.remove();

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wl-card-button';

    function update(icon, label) {
      button.textContent = icon;
      button.title = label;
      button.setAttribute('aria-label', label);
    }

    let shownMembership;
    function refresh() {
      const saved = isSaved();
      if (saved === shownMembership || button.hasAttribute('aria-busy')) return;
      shownMembership = saved;
      update(saved ? 'X' : '\u23F1', saved ? 'Remove from Watch Later' : 'Add to Watch Later');
    }

    refresh();
    button.addEventListener('click', async (click) => {
      click.preventDefault();
      click.stopPropagation();
      if (saving || videoLink(card)?.href !== href) return;

      saving = true;
      button.setAttribute('aria-busy', 'true');
      try {
        const result = await toggleCard(card, href, isWatchLaterRow, isSaved());
        if (result.error) {
          update('!', result.error);
          return;
        }
        knownMembership.set(videoId, result.saved);
        shownMembership = undefined;
      } catch (error) {
        console.warn('Watch Later:', error);
        update('!', 'Could not update Watch Later');
      } finally {
        saving = false;
        button.removeAttribute('aria-busy');
        refresh();
      }
    });

    controls.set(card, { href, button, refresh });
    card.classList.add('wl-video-card');
    card.append(button);
    floatOverPreview(card, button, event);
  }

  document.addEventListener('pointerover', showControl, true);
  document.addEventListener('focusin', showControl, true);
  document.addEventListener('pointermove', positionHoverControl, { capture: true, passive: true });
  document.addEventListener('pointerout', (event) => {
    if (!event.relatedTarget) clearHoverControl();
  }, true);
  window.addEventListener('scroll', positionHoverControl, { capture: true, passive: true });
  window.addEventListener('resize', positionHoverControl);
  window.addEventListener('blur', clearHoverControl);
  document.addEventListener('yt-navigate-start', clearHoverControl);
})();
