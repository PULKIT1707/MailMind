# MailMind Chrome Extension

A Chrome extension that uses Google's Gemini API to summarize Gmail email threads and generate smart reply suggestions in three tones: Formal, Friendly, and Concise.

## Features

- 🧠 **Smart Summarization**: Get concise summaries of email conversations
- 💬 **Reply Suggestions**: Generate three reply options in different tones
- 🔐 **Secure API Key Storage**: API keys stored locally in browser storage
- 🎯 **Dual Access**: Use via injected Gmail button or extension popup
- ⚡ **Manifest V3**: Built with the latest Chrome extension standards

## Installation

### Step 1: Get Your Gemini API Key

1. Visit [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Sign in with your Google account
3. Click "Create API Key"
4. Copy your API key

### Step 2: Load the Extension

**Detailed Step-by-Step Instructions:**

1. **Open Chrome Extensions Page**
   - Open Google Chrome browser
   - In the address bar, type: `chrome://extensions/`
   - Press Enter
   - You'll see the Extensions management page

2. **Enable Developer Mode**
   - Look at the top-right corner of the Extensions page
   - Find the toggle switch labeled "Developer mode"
   - Click it to turn it ON (it should turn blue/highlighted)
   - You'll see additional options appear below

3. **Click "Load unpacked"**
   - After enabling Developer mode, you'll see three new buttons:
     - "Load unpacked" (this is what you need)
     - "Pack extension"
     - "Update"
   - Click the **"Load unpacked"** button

4. **Select the Extension Folder**
   - A file browser window will open
   - Navigate to the MailMind folder (the one containing `manifest.json`)
   - **Important**: Select the `MailMind` folder itself
   - Click "Select" or "Open" (button name varies by OS)

5. **Verify Installation**
   - The extension should now appear in your extensions list
   - You should see "MailMind" with version 1.0.0
   - The extension icon will appear in Chrome's toolbar (top-right, near the address bar)
   - If you see any errors (red text), check the console for details

**Troubleshooting:**
- If you get an error about missing manifest.json, make sure you selected the correct folder
- If the extension doesn't appear, refresh the Extensions page (click the refresh icon)
- If you see permission warnings, that's normal - click "Details" to review what permissions are requested

### Step 3: Configure API Key

1. Click the extension icon in Chrome's toolbar
2. Enter your Gemini API key in the input field
3. Click "Save API Key"
4. You're ready to use the extension!

## Usage

### Method 1: Gmail Injected Button

1. Open Gmail and navigate to any email thread
2. Look for the "Summarize with MailMind" button in the email action bar
3. Click the button to summarize the thread
4. A modal will appear with the summary and reply suggestions
5. Click any reply suggestion to insert it into Gmail's compose area

### Method 2: Extension Popup

1. Open Gmail and navigate to any email thread
2. Click the extension icon in Chrome's toolbar
3. Click "Summarize Current Email"
4. View the summary and reply suggestions in the popup
5. Click any reply button to insert it into Gmail

## File Structure

```
MailMind/
├── manifest.json          # Extension manifest (Manifest V3)
├── background.js          # Service worker for API key storage
├── content.js             # Content script for Gmail integration
├── popup/
│   ├── popup.html         # Popup UI
│   ├── popup.js           # Popup logic
│   └── popup.css          # Popup styling
├── utils/
│   └── gemini.js          # Gemini API utility (for reference)
└── README.md              # This file
```

## Technical Details

- **Manifest Version**: 3
- **Permissions**: `storage`, `activeTab`, `scripting`
- **Host Permissions**: Gmail and Gemini API domains
- **API Models**: Supports multiple Gemini models with fallback (gemini-2.5-flash, gemini-2.5-pro, etc.)

## Notes

- The extension requires an active internet connection to call the Gemini API
- API keys are stored locally in Chrome's storage and never sent to third parties
- The extension works best with Gmail's standard web interface
- Icon files (`icon16.png`, `icon48.png`, `icon128.png`) are referenced in the manifest but optional - Chrome will use default icons if they're missing

## Troubleshooting

**"Please set your Gemini API key" error:**
- Make sure you've saved your API key in the extension popup

**"Could not extract email content" error:**
- Ensure you're viewing an email thread (not just the inbox)
- Try refreshing the Gmail page

**"API request failed" error:**
- Verify your API key is correct
- Check your internet connection
- Ensure you haven't exceeded API rate limits

**Button not appearing in Gmail:**
- Refresh the Gmail page
- Make sure you're on `mail.google.com`
- Check that the extension is enabled in `chrome://extensions/`

## Privacy & Security

- All API calls are made directly from your browser to Google's Gemini API
- Your API key is stored locally using Chrome's `chrome.storage.local` API
- Email content is only sent to Gemini API when you explicitly request summarization
- No data is stored or transmitted to third-party servers

## License

This project is provided as-is for educational and personal use.
