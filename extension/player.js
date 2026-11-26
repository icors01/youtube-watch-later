(() => {
  let mounted;
  let updateQueued = false;

  function currentVideoId() {
    return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
  }

  function mountButton() {
    const videoId = currentVideoId();
    const toggle = videoId && document.querySelector(
      '#movie_player .ytp-right-controls .ytp-autonav-toggle-button-container'
    );
    const anchor = toggle && (toggle.closest('button') || toggle);
    if (mounted && mounted.anchor === anchor && mounted.videoId === videoId &&
        mounted.wrapper.isConnected && mounted.wrapper.contains(anchor)) return;

    if (mounted) {
      const { wrapper, anchor: previousAnchor } = mounted;
      if (wrapper.contains(previousAnchor)) wrapper.replaceWith(previousAnchor);
      else wrapper.remove();
      mounted = null;
    }
    if (!anchor) return;

    const wrapper = document.createElement('span');
    wrapper.className = 'wl-autoplay-anchor';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wl-player-button';

    const status = document.createElement('span');
    status.className = 'wl-player-status';
    status.setAttribute('role', 'status');

    function updateButton(icon, label) {
      button.textContent = icon;
      button.title = label;
      button.setAttribute('aria-label', label);
    }

    updateButton('⏱', 'Save to Watch Later');
    button.addEventListener('keydown', (event) => event.stopPropagation());
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      if (button.getAttribute('aria-disabled') === 'true' || currentVideoId() !== videoId) return;

      button.setAttribute('aria-disabled', 'true');
      updateButton('…', 'Saving to Watch Later');
      let result;
      try {
        result = await chrome.runtime.sendMessage({ type: 'save-current-video', videoId });
      } catch {
        result = 'Could not save. Reload the YouTube video and try again.';
      }

      if (!button.isConnected || currentVideoId() !== videoId) return;
      const success = result === 'Saved to Watch Later' || result === 'Already in Watch Later';
      updateButton(success ? '✓' : '!', result || 'Could not confirm the save.');
      status.textContent = button.title;
      button.removeAttribute('aria-disabled');
    });

    anchor.replaceWith(wrapper);
    wrapper.append(anchor, button, status);
    mounted = { anchor, wrapper, videoId };
  }

  function scheduleUpdate() {
    if (updateQueued) return;
    updateQueued = true;
    requestAnimationFrame(() => {
      updateQueued = false;
      mountButton();
    });
  }

  new MutationObserver(scheduleUpdate).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('yt-navigate-finish', scheduleUpdate);
  scheduleUpdate();
})();
