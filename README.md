# YouTube Watch Later

A Chrome and Edge extension that saves the current YouTube video to your account’s Watch Later playlist from the browser toolbar. Clicking again leaves a saved video in the playlist.

## Install

1. Download or clone this repository and extract it if needed.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
3. Turn on **Developer mode**, select **Load unpacked**, and choose the `extension` folder.
4. Pin **YouTube Watch Later** from the browser’s Extensions menu.

## Use

Sign in to YouTube, set the YouTube interface language to English, and open a standard desktop video at `https://www.youtube.com/watch?v=…`. Click the toolbar button once and wait for the check mark. Hover over the button for details, including why a save could not be confirmed. YouTube’s save dialog may remain open when it has no close button.

The extension uses the current tab’s YouTube controls under your existing sign-in. It requires no API key, runs on demand, and stores no browsing or account data. Shorts and other page types are outside this version’s scope.
