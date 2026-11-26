# YouTube Watch Later

A Chrome and Edge extension that saves the current YouTube video to your account’s Watch Later playlist from video cards and the YouTube player.

## Install

1. Download or clone this repository and extract it if needed.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
3. Turn on **Developer mode**, select **Load unpacked**, and choose the `extension` folder.

## Use

Sign in to YouTube and set the YouTube interface language to English. Hover over a video card and click the clock button in its upper-left corner to add it directly from the card. On the Watch Later playlist and its sidebar, hover over a video row and click the X to remove it. The button also switches to an X for videos you add from a card.

For a video you already have open at `https://www.youtube.com/watch?v=…`. Hover over the player's Autoplay toggle, then click the small Watch Later button above it. A check mark confirms the video is in Watch Later. Hover over the button for details, including why a save could not be confirmed. YouTube’s save dialog may remain open when it has no close button.

The extension uses the current tab’s YouTube controls under your existing sign-in. It requires no API key, runs on demand, and stores no browsing or account data. Video cards need a Watch Later action in their YouTube menu.
