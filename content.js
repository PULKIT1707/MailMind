/**
 * Content script for Gmail integration
 * Injects UI elements and handles email thread extraction
 */

// Import Gemini utility (will be bundled or loaded separately)
// For now, we'll load it dynamically or use inline fetch

let summarizeButton = null;
let isProcessing = false;
let activeNotification = null;
let mutationObserver = null;
let buttonInjectionTimeout = null;

// Constants
const MIN_EMAIL_LENGTH = 20;
const MAX_EMAIL_LENGTH = 50000; // Max characters to send to API
const TRUNCATION_LENGTH = 150;
const COMPOSE_WAIT_TIMEOUT = 2000;
const MAX_RETRY_ATTEMPTS = 3;
const API_REQUEST_TIMEOUT = 30000; // 30 seconds
const RETRY_DELAY_BASE = 1000; // Base delay for exponential backoff

// Inject modal and notification styles
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  /* Notification system */
  .mailmind-notification {
    position: fixed;
    top: 18px;
    right: 18px;
    background: white;
    border-radius: 6px;
    padding: 14px 18px;
    box-shadow: 0 3px 10px rgba(0, 0, 0, 0.2);
    z-index: 10001;
    max-width: 380px;
    animation: slideInRight 0.25s;
    border-left: 3px solid #4285f4;
  }

  .mailmind-notification.error {
    border-left-color: #d93025;
    background: #ffebee;
  }

  .mailmind-notification.warning {
    border-left-color: #f57c00;
    background: #fff3e0;
  }

  .mailmind-notification.success {
    border-left-color: #0f9d58;
    background: #e8f5e9;
  }

  .mailmind-notification-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
  }

  .mailmind-notification-title {
    font-weight: 600;
    font-size: 13px;
    color: #1a1a1a;
    margin: 0;
  }

  .mailmind-notification-close {
    background: none;
    border: none;
    font-size: 18px;
    cursor: pointer;
    padding: 0;
    width: 22px;
    height: 22px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #666;
    border-radius: 3px;
    transition: all 0.15s;
  }

  .mailmind-notification-close:hover {
    background-color: #f0f0f0;
    color: #333;
  }

  .mailmind-notification-message {
    font-size: 12px;
    color: #555;
    line-height: 1.5;
    margin: 0;
  }

  .mailmind-notification-action {
    margin-top: 10px;
    padding: 7px 14px;
    background: #4285f4;
    color: white;
    border: none;
    border-radius: 5px;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s;
  }

  .mailmind-notification-action:hover {
    background: #3367d6;
  }

  @keyframes slideInRight {
    from {
      transform: translateX(100%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }

  @keyframes slideOutRight {
    from {
      transform: translateX(0);
      opacity: 1;
    }
    to {
      transform: translateX(100%);
      opacity: 0;
    }
  }

  .mailmind-notification.hiding {
    animation: slideOutRight 0.25s forwards;
  }
  .mailmind-modal-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(3px);
    z-index: 10000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 18px;
  }

  @keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .mailmind-modal-content {
    background: white;
    border-radius: 8px;
    padding: 20px 22px;
    max-width: 580px;
    max-height: 85vh;
    overflow-y: auto;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
    animation: slideUp 0.25s;
    position: relative;
  }

  @keyframes slideUp {
    from {
      transform: translateY(15px);
      opacity: 0;
    }
    to {
      transform: translateY(0);
      opacity: 1;
    }
  }

  .mailmind-modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 18px;
    padding-bottom: 14px;
    border-bottom: 1px solid #ddd;
  }

  .mailmind-modal-title {
    margin: 0;
    font-size: 19px;
    font-weight: 600;
    color: #1a1a1a;
    letter-spacing: -0.2px;
  }

  .mailmind-modal-close {
    background: none;
    border: none;
    font-size: 24px;
    cursor: pointer;
    padding: 0;
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    color: #666;
    transition: all 0.15s;
    line-height: 1;
  }

  .mailmind-modal-close:hover {
    background-color: #f0f0f0;
    color: #333;
  }

  .mailmind-modal-close:active {
    background-color: #e0e0e0;
  }

  .mailmind-modal-section {
    margin-bottom: 20px;
  }

  .mailmind-modal-section-title {
    margin: 0 0 10px 0;
    font-size: 15px;
    font-weight: 600;
    color: #2a2a2a;
  }

  .mailmind-modal-section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 6px;
  }

  .mailmind-modal-summary {
    margin: 0;
    color: #555;
    line-height: 1.6;
    font-size: 13px;
  }

  .mailmind-reply-buttons {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .mailmind-reply-card {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  .mailmind-reply-btn {
    flex: 1;
    padding: 14px 16px;
    background: #f9f9f9;
    border: 1.5px solid #ddd;
    border-radius: 6px;
    cursor: pointer;
    text-align: left;
    font-size: 13px;
    transition: all 0.15s;
    position: relative;
  }

  .mailmind-reply-btn:hover {
    background: #f0f0f0;
    border-color: #4285f4;
    transform: translateY(-1px);
    box-shadow: 0 2px 6px rgba(66, 133, 244, 0.2);
  }

  .mailmind-reply-btn:active {
    transform: translateY(0);
  }

  .mailmind-reply-copy,
  .mailmind-copy-btn {
    background: #f0f0f0;
    border: 1px solid #ddd;
    border-radius: 5px;
    cursor: pointer;
    padding: 5px 11px;
    font-size: 11px;
    color: #666;
    transition: all 0.15s;
    white-space: nowrap;
    font-weight: 500;
  }

  .mailmind-reply-copy {
    padding: 7px;
    font-size: 12px;
    align-self: flex-start;
    margin-top: 14px;
  }

  .mailmind-reply-copy:hover,
  .mailmind-copy-btn:hover {
    background: #e0e0e0;
    border-color: #4285f4;
    color: #4285f4;
  }

  .mailmind-reply-label {
    display: block;
    margin-bottom: 6px;
    color: #4285f4;
    font-weight: 600;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }

  .mailmind-reply-text {
    color: #2a2a2a;
    line-height: 1.6;
  }

  .mailmind-modal-scrollbar::-webkit-scrollbar {
    width: 6px;
  }

  .mailmind-modal-scrollbar::-webkit-scrollbar-track {
    background: #eee;
    border-radius: 3px;
  }

  .mailmind-modal-scrollbar::-webkit-scrollbar-thumb {
    background: #bbb;
    border-radius: 3px;
  }

  .mailmind-modal-scrollbar::-webkit-scrollbar-thumb:hover {
    background: #999;
  }

  /* Animation classes */
  .mailmind-modal-animating {
    opacity: 0;
    transition: opacity 0.2s;
  }

  .mailmind-modal-visible {
    opacity: 1;
  }

  .mailmind-toast-animating {
    opacity: 0;
    transition: opacity 0.2s;
  }

  .mailmind-toast-visible {
    opacity: 1;
  }

  .mailmind-button-processing {
    opacity: 0.6;
    cursor: wait !important;
  }

  .mailmind-button-ready {
    opacity: 1;
    cursor: pointer;
  }

  .mailmind-button-hover {
    background-color: #3367d6 !important;
    transform: translateY(-1px);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15);
  }

  .clipboard-fallback {
    position: fixed;
    opacity: 0;
    pointer-events: none;
  }
`;
document.head.appendChild(styleSheet);

/**
 * Shows a notification (replaces alert)
 */
function showNotification(type, title, message, actionText = null, actionHandler = null, duration = 5000) {
  // Remove existing notification
  const existing = document.querySelector('.mailmind-notification');
  if (existing) {
    existing.remove();
  }

  const notification = document.createElement('div');
  notification.className = `mailmind-notification ${type}`;
  
  notification.innerHTML = `
    <div class="mailmind-notification-header">
      <h4 class="mailmind-notification-title">${escapeHtml(title)}</h4>
      <button class="mailmind-notification-close" aria-label="Close">×</button>
    </div>
    <p class="mailmind-notification-message">${escapeHtml(message)}</p>
    ${actionText ? `<button class="mailmind-notification-action">${escapeHtml(actionText)}</button>` : ''}
  `;

  document.body.appendChild(notification);
  activeNotification = notification;

  // Close button
  notification.querySelector('.mailmind-notification-close').addEventListener('click', () => {
    hideNotification(notification);
  });

  // Action button
  const actionBtn = notification.querySelector('.mailmind-notification-action');
  if (actionBtn && actionHandler) {
    actionBtn.addEventListener('click', () => {
      hideNotification(notification);
      actionHandler();
    });
  }

  // Auto-hide
  if (duration > 0) {
    setTimeout(() => {
      if (notification.parentNode) {
        hideNotification(notification);
      }
    }, duration);
  }

  return notification;
}

/**
 * Hides notification with animation
 */
function hideNotification(notification) {
  if (!notification || !notification.parentNode) return;
  notification.classList.add('hiding');
  setTimeout(() => {
    if (notification.parentNode) {
      notification.remove();
    }
    if (activeNotification === notification) {
      activeNotification = null;
    }
  }, 300);
}

/**
 * Sanitizes and truncates email text for API
 */
function sanitizeEmailText(text) {
  if (!text) return '';
  
  // Remove excessive whitespace
  text = text.replace(/\s+/g, ' ').trim();
  
  // Truncate if too long
  if (text.length > MAX_EMAIL_LENGTH) {
    text = text.substring(0, MAX_EMAIL_LENGTH) + '\n\n[Email truncated due to length]';
  }
  
  return text;
}

/**
 * Extracts the entire email thread text from Gmail DOM
 * Uses multiple strategies for robustness
 * @returns {string} The extracted email thread text
 */
function extractEmailThread() {
  const threadText = [];
  
  // Strategy 1: Use data attributes (most reliable)
  const messageElements = document.querySelectorAll('[data-message-id]');
  const seenIds = new Set();

  messageElements.forEach((element) => {
    const messageId = element.getAttribute('data-message-id');
    if (seenIds.has(messageId)) return;
    seenIds.add(messageId);

    // Try to find the actual message content within this element
    const contentSelectors = [
      '.a3s', // Gmail's message content wrapper
      '[role="textbox"]',
      '.ii.gt',
      '.a3s.aiL',
    ];

    let content = null;
    for (const selector of contentSelectors) {
      content = element.querySelector(selector);
      if (content) break;
    }

    // Fallback to element itself if no content found
    const text = (content || element).innerText || (content || element).textContent;
    if (text && text.trim().length > 10) {
      threadText.push(text.trim());
    }
  });

  // Strategy 2: Fallback to role-based selection
  if (threadText.length === 0) {
    const listItems = document.querySelectorAll('[role="listitem"]');
    listItems.forEach((item) => {
      const text = item.innerText || item.textContent;
      if (text && text.trim().length > 20) {
        threadText.push(text.trim());
      }
    });
  }

  // Strategy 3: Try common Gmail class selectors (less reliable but fallback)
  if (threadText.length === 0) {
    const fallbackSelectors = [
      'div.ii.gt',
      'div.a3s.aiL',
      'div[role="textbox"]',
    ];

    fallbackSelectors.forEach((selector) => {
      try {
        const elements = document.querySelectorAll(selector);
        elements.forEach((el) => {
          const text = el.innerText || el.textContent;
          if (text && text.trim().length > 20) {
            threadText.push(text.trim());
          }
        });
      } catch (e) {
        // Selector might not exist, continue
      }
    });
  }

  // Get subject
  const subjectSelectors = [
    'h2.hP',
    'h2[data-thread-perm-id]',
    '[data-thread-perm-id] h2',
  ];
  
  let subject = '';
  for (const selector of subjectSelectors) {
    const subjectEl = document.querySelector(selector);
    if (subjectEl) {
      subject = subjectEl.textContent.trim();
      break;
    }
  }

  // Combine all text
  let fullText = '';
  if (subject) {
    fullText += `Subject: ${subject}\n\n`;
  }
  
  // Remove duplicates and combine
  const uniqueTexts = [...new Set(threadText)];
  fullText += uniqueTexts.join('\n\n---\n\n');

  return fullText || 'No email content found.';
}

/**
 * Injects the summarize button into Gmail's UI
 */
function injectSummarizeButton() {
  // Remove existing button if present
  if (summarizeButton) {
    summarizeButton.remove();
  }

  // Find Gmail's action buttons area (reply, forward, etc.)
  const actionBar = document.querySelector('div[role="toolbar"]') ||
                   document.querySelector('div.T-I.J-J5-Ji.T-I-KE.L3')?.parentElement ||
                   document.querySelector('div.ams.bkH');

  if (!actionBar) {
    // Retry after a short delay if Gmail hasn't loaded yet
    setTimeout(injectSummarizeButton, 500);
    return;
  }

  // Check if button already exists
  if (actionBar.querySelector('.smart-summarizer-btn')) {
    return;
  }

  // Create button
  summarizeButton = document.createElement('div');
  summarizeButton.className = 'smart-summarizer-btn T-I J-J5-Ji T-I-KE L3';
  summarizeButton.setAttribute('role', 'button');
  summarizeButton.setAttribute('tabindex', '0');
  summarizeButton.setAttribute('aria-label', 'Summarize with Gemini');
    summarizeButton.style.cssText = `
    display: inline-flex;
    align-items: center;
    padding: 7px 15px;
    margin-left: 6px;
    background-color: #4285f4;
    color: white;
    border-radius: 5px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
    user-select: none;
    transition: all 0.15s;
    border: none;
  `;
  summarizeButton.innerHTML = 'Summarize with MailMind';

  // Hover effect - using CSS classes
  summarizeButton.addEventListener('mouseenter', () => {
    if (!isProcessing) {
      summarizeButton.classList.add('mailmind-button-hover');
    }
  });
  summarizeButton.addEventListener('mouseleave', () => {
    if (!isProcessing) {
      summarizeButton.classList.remove('mailmind-button-hover');
    }
  });

  // Click handler
  summarizeButton.addEventListener('click', handleSummarizeClick);

  // Insert button
  actionBar.appendChild(summarizeButton);
}

/**
 * Handles the summarize button click
 */
async function handleSummarizeClick() {
  if (isProcessing) return;

  // Check offline status
  if (!navigator.onLine) {
    showNotification(
      'error',
      'Offline',
      'You are currently offline. Please check your internet connection and try again.',
      'Retry',
      handleSummarizeClick,
      6000
    );
    return;
  }

  try {
    isProcessing = true;
    summarizeButton.classList.add('mailmind-button-processing');
    summarizeButton.classList.remove('mailmind-button-ready');
    summarizeButton.innerHTML = 'Processing...';

    // Get API key
    const { apiKey } = await chrome.runtime.sendMessage({
      action: 'getApiKey',
    });

    if (!apiKey) {
      showNotification(
        'error',
        'API Key Required',
        'Please set your Gemini API key in the extension popup first.',
        'Open Settings',
        () => {
          chrome.runtime.sendMessage({ action: 'openPopup' });
        },
        8000
      );
      resetButton();
      return;
    }

    // Extract email thread
    const emailText = extractEmailThread();
    if (!emailText || emailText.length < MIN_EMAIL_LENGTH) {
      showNotification(
        'warning',
        'No Email Content Found',
        'Please make sure you are viewing an email thread in Gmail. Try opening a specific email conversation.',
        null,
        null,
        6000
      );
      resetButton();
      return;
    }

    // Show character count in button
    const charCount = emailText.length;
    if (charCount > 1000) {
      summarizeButton.innerHTML = `Processing... (${Math.round(charCount / 1000)}k chars)`;
    }

    // Call Gemini API with fallback models
    const prompt = `You are an email assistant. Analyze the following email thread and provide:

1. A brief summary (2-3 sentences) of the conversation
2. Three reply options in different tones:
   - Formal: Professional and courteous
   - Friendly: Warm and conversational
   - Concise: Brief and to the point

Format your response exactly as follows:

SUMMARY:
[Your summary here]

REPLIES:
FORMAL: [Formal reply here]
FRIENDLY: [Friendly reply here]
CONCISE: [Concise reply here]

Email thread:
${emailText}`;

    // Try multiple models in order - using models that are actually available
    const models = [
      'v1/models/gemini-2.5-flash',
      'v1/models/gemini-2.5-pro',
      'v1/models/gemini-2.0-flash',
      'v1/models/gemini-2.0-flash-001',
      'v1/models/gemini-2.0-flash-lite-001',
      'v1beta/models/gemini-2.5-flash',
      'v1beta/models/gemini-2.5-pro',
      'v1beta/models/gemini-2.0-flash',
    ];

    // Helper function for API call with timeout and retry
    const makeApiCall = async (modelPath) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT);
      
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/${modelPath}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
            }),
            signal: controller.signal,
          }
        );
        
        clearTimeout(timeoutId);
        return response;
      } catch (error) {
        clearTimeout(timeoutId);
        if (error.name === 'AbortError') {
          throw new Error('Request timeout - please try again');
        }
        throw error;
      }
    };

    let lastError = null;
    for (const modelPath of models) {
      try {
        let response;
        let attempts = 0;
        
        // Retry logic with exponential backoff
        while (attempts < MAX_RETRY_ATTEMPTS) {
          try {
            response = await makeApiCall(modelPath);
            break; // Success, exit retry loop
          } catch (error) {
            attempts++;
            // Don't retry on certain errors
            if (error.message.includes('API key') || 
                error.message.includes('401') ||
                error.message.includes('403') ||
                error.message.includes('400')) {
              throw error;
            }
            // Exponential backoff
            if (attempts < MAX_RETRY_ATTEMPTS) {
              await new Promise(resolve => 
                setTimeout(resolve, RETRY_DELAY_BASE * Math.pow(2, attempts - 1))
              );
            } else {
              throw error;
            }
          }
        }

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          lastError = new Error(
            errorData.error?.message || `API request failed: ${response.status}`
          );
          // Try next model
          continue;
        }

        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

        // Validate response
        if (!text || text.trim().length === 0) {
          lastError = new Error('API returned empty response');
          continue;
        }
        
        // Success - parse and return
        const parsed = parseGeminiResponse(text);
        showResultsModal(parsed);
        return;
      } catch (error) {
        lastError = error;
        // Don't try next model on certain errors
        if (error.message.includes('timeout') || 
            error.message.includes('API key') ||
            error.message.includes('401') ||
            error.message.includes('403')) {
          throw error;
        }
        // Try next model
        continue;
      }
    }

    // If all models failed, throw the last error
    throw lastError || new Error('All model attempts failed');
  } catch (error) {
    console.error('Summarization error:', error);
    
    // Determine error type and show appropriate notification
    const errorMessage = error.message || 'An unknown error occurred';
    let errorType = 'error';
    let errorTitle = 'Error';
    let actionText = 'Retry';
    let actionHandler = handleSummarizeClick;

    if (errorMessage.includes('API key') || errorMessage.includes('apiKey')) {
      errorTitle = 'API Key Issue';
      actionText = 'Open Settings';
      actionHandler = () => {
        chrome.runtime.sendMessage({ action: 'openPopup' });
      };
    } else if (errorMessage.includes('network') || errorMessage.includes('fetch')) {
      errorTitle = 'Network Error';
      errorType = 'warning';
    } else if (errorMessage.includes('429') || errorMessage.includes('rate limit')) {
      errorTitle = 'Rate Limit Exceeded';
      errorType = 'warning';
    }

    showNotification(
      errorType,
      errorTitle,
      errorMessage,
      actionText,
      actionHandler,
      8000
    );
  } finally {
    resetButton();
  }
}

/**
 * Parses Gemini API response
 */
function parseGeminiResponse(text) {
  const result = {
    summary: '',
    replies: {
      formal: '',
      friendly: '',
      concise: '',
    },
  };

  const summaryMatch = text.match(/SUMMARY:\s*(.*?)(?=REPLIES:|$)/is);
  if (summaryMatch) {
    result.summary = summaryMatch[1].trim();
  }

  const formalMatch = text.match(/FORMAL:\s*(.*?)(?=FRIENDLY:|$)/is);
  if (formalMatch) {
    result.replies.formal = formalMatch[1].trim();
  }

  const friendlyMatch = text.match(/FRIENDLY:\s*(.*?)(?=CONCISE:|$)/is);
  if (friendlyMatch) {
    result.replies.friendly = friendlyMatch[1].trim();
  }

  const conciseMatch = text.match(/CONCISE:\s*(.*?)$/is);
  if (conciseMatch) {
    result.replies.concise = conciseMatch[1].trim();
  }

  if (!result.summary && !result.replies.formal) {
    result.summary = text;
  }

  return result;
}

/**
 * Shows results in a modal overlay
 */
function showResultsModal(results) {
  // Remove existing modal if present
  const existingModal = document.getElementById('mailmind-modal');
  if (existingModal) {
    existingModal.remove();
  }

  // Create modal overlay
  const modal = document.createElement('div');
  modal.id = 'mailmind-modal';
  modal.className = 'mailmind-modal-overlay mailmind-modal-animating';

  // Create modal content
  const modalContent = document.createElement('div');
  modalContent.className = 'mailmind-modal-content mailmind-modal-scrollbar';
  
  // Animate modal appearance
  setTimeout(() => {
    modal.classList.remove('mailmind-modal-animating');
    modal.classList.add('mailmind-modal-visible');
  }, 10);

  modalContent.innerHTML = `
    <div class="mailmind-modal-header">
      <h2 class="mailmind-modal-title">Email Summary</h2>
      <button class="mailmind-modal-close" id="mailmind-close-modal" aria-label="Close modal">×</button>
    </div>
    <div class="mailmind-modal-section">
      <div class="mailmind-modal-section-header">
        <h3 class="mailmind-modal-section-title">Summary</h3>
        <button class="mailmind-copy-btn" data-text="${escapeHtml(results.summary || '')}" title="Copy summary">Copy</button>
      </div>
      <p class="mailmind-modal-summary">${escapeHtml(results.summary || 'No summary available')}</p>
    </div>
    <div class="mailmind-modal-section">
      <h3 class="mailmind-modal-section-title">Suggested Replies</h3>
      <div class="mailmind-reply-buttons">
        ${results.replies.formal ? `
          <div class="mailmind-reply-card">
            <button class="mailmind-reply-btn" data-reply="${escapeHtml(results.replies.formal)}" data-tone="formal">
              <span class="mailmind-reply-label">Formal</span>
              <div class="mailmind-reply-text">${escapeHtml(results.replies.formal)}</div>
            </button>
            <button class="mailmind-reply-copy" data-text="${escapeHtml(results.replies.formal)}" title="Copy reply">Copy</button>
          </div>
        ` : ''}
        ${results.replies.friendly ? `
          <div class="mailmind-reply-card">
            <button class="mailmind-reply-btn" data-reply="${escapeHtml(results.replies.friendly)}" data-tone="friendly">
              <span class="mailmind-reply-label">Friendly</span>
              <div class="mailmind-reply-text">${escapeHtml(results.replies.friendly)}</div>
            </button>
            <button class="mailmind-reply-copy" data-text="${escapeHtml(results.replies.friendly)}" title="Copy reply">Copy</button>
          </div>
        ` : ''}
        ${results.replies.concise ? `
          <div class="mailmind-reply-card">
            <button class="mailmind-reply-btn" data-reply="${escapeHtml(results.replies.concise)}" data-tone="concise">
              <span class="mailmind-reply-label">Concise</span>
              <div class="mailmind-reply-text">${escapeHtml(results.replies.concise)}</div>
            </button>
            <button class="mailmind-reply-copy" data-text="${escapeHtml(results.replies.concise)}" title="Copy reply">Copy</button>
          </div>
        ` : ''}
      </div>
    </div>
  `;

  modal.appendChild(modalContent);
  document.body.appendChild(modal);

  // Close button handler
  const closeBtn = modalContent.querySelector('#mailmind-close-modal');
  closeBtn.addEventListener('click', () => {
    closeModal();
  });

  // Click outside to close
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      closeModal();
    }
  });

  // Copy button handlers
  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      // Fallback
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
        document.body.removeChild(textArea);
        return true;
      } catch (err) {
        document.body.removeChild(textArea);
        return false;
      }
    }
  };

  const showToast = (message) => {
    const toast = document.createElement('div');
    toast.style.cssText = `
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      background: #202124;
      color: white;
      padding: 12px 20px;
      border-radius: 8px;
      font-size: 13px;
      z-index: 10002;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
    `;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s';
      setTimeout(() => document.body.removeChild(toast), 300);
    }, 2000);
  };

  // Summary copy button
  const summaryCopyBtn = modalContent.querySelector('.mailmind-copy-btn');
  if (summaryCopyBtn) {
    summaryCopyBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const text = summaryCopyBtn.getAttribute('data-text');
      const success = await copyToClipboard(text);
      if (success) {
        showToast('Summary copied to clipboard!');
        summaryCopyBtn.textContent = 'Copied';
        summaryCopyBtn.classList.add('copied');
        setTimeout(() => {
          summaryCopyBtn.textContent = 'Copy';
          summaryCopyBtn.classList.remove('copied');
        }, 2000);
      }
    });
  }

  // Reply copy buttons
  modalContent.querySelectorAll('.mailmind-reply-copy').forEach((copyBtn) => {
    copyBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const text = copyBtn.getAttribute('data-text');
      const success = await copyToClipboard(text);
      if (success) {
        showToast('Reply copied to clipboard!');
        copyBtn.textContent = 'Copied';
        copyBtn.classList.add('copied');
        setTimeout(() => {
          copyBtn.textContent = 'Copy';
          copyBtn.classList.remove('copied');
        }, 2000);
      }
    });
  });

  // Reply button handlers
  modalContent.querySelectorAll('.mailmind-reply-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      if (!e.target.closest('.mailmind-reply-copy')) {
        const replyText = btn.getAttribute('data-reply');
        insertReplyIntoGmail(replyText);
        closeModal();
      }
    });
  });
}

/**
 * Closes modal with animation and restores focus
 */
function closeModal() {
  const modal = document.getElementById('mailmind-modal');
  if (!modal) return;
  
  // Remove event listener
  if (modal._handleKeydown) {
    modal.removeEventListener('keydown', modal._handleKeydown);
  }
  
  modal.classList.remove('mailmind-modal-visible');
  modal.classList.add('mailmind-modal-animating');
  setTimeout(() => {
    if (modal.parentNode) {
      modal.remove();
    }
    // Restore focus to button
    summarizeButton?.focus();
  }, 300);
}

// Add fadeOut animation
if (!document.getElementById('mailmind-fadeout-style')) {
  const fadeOutStyle = document.createElement('style');
  fadeOutStyle.id = 'mailmind-fadeout-style';
  fadeOutStyle.textContent = `
    @keyframes fadeOut {
      from {
        opacity: 1;
      }
      to {
        opacity: 0;
      }
    }
  `;
  document.head.appendChild(fadeOutStyle);
}

/**
 * Inserts reply text into Gmail's compose/reply textarea
 */
function insertReplyIntoGmail(replyText) {
  const textarea = findComposeTextarea();
  
  if (textarea) {
    insertTextIntoTextarea(textarea, replyText);
    showNotification('success', 'Reply Inserted', 'Reply has been inserted into Gmail compose area.', null, null, 3000);
    return;
  }

  // Try to click reply button first
  const replyButtonSelectors = [
    'div[role="button"][aria-label*="Reply"]',
    'div[role="button"][aria-label*="reply"]',
    'div[data-tooltip*="Reply"]',
    'div[title*="Reply"]',
  ];

  let replyButton = null;
  for (const selector of replyButtonSelectors) {
    replyButton = document.querySelector(selector);
    if (replyButton) break;
  }

  if (replyButton) {
    replyButton.click();
    // Wait for textarea to appear with retry logic
    let attempts = 0;
    const checkForTextarea = setInterval(() => {
      attempts++;
      const newTextarea = findComposeTextarea();
      if (newTextarea) {
        clearInterval(checkForTextarea);
        insertTextIntoTextarea(newTextarea, replyText);
        showNotification('success', 'Reply Inserted', 'Reply has been inserted into Gmail compose area.', null, null, 3000);
      } else if (attempts >= MAX_RETRY_ATTEMPTS) {
        clearInterval(checkForTextarea);
        showNotification(
          'warning',
          'Compose Window Not Ready',
          'Please wait for the reply window to fully load, then try inserting the reply again.',
          'Retry',
          () => insertReplyIntoGmail(replyText),
          6000
        );
      }
    }, 500);
    return;
  }
  
  showNotification(
    'warning',
    'Compose Area Not Found',
    'Please open a reply or compose window in Gmail first, then try inserting the reply again.',
    'Retry',
    () => insertReplyIntoGmail(replyText),
    6000
  );
}

/**
 * Finds Gmail compose textarea using multiple strategies
 */
function findComposeTextarea() {
  const textareaSelectors = [
    'div[aria-label*="Message Body"]',
    'div[contenteditable="true"][aria-label*="Message"]',
    'div[contenteditable="true"].Am.Al.editable',
    'div[g_editable="true"]',
    'div[contenteditable="true"][role="textbox"]',
    'div[aria-label*="message"]',
  ];

  for (const selector of textareaSelectors) {
    try {
      const textarea = document.querySelector(selector);
      if (textarea && textarea.offsetParent !== null) { // Check if visible
        return textarea;
      }
    } catch (e) {
      // Continue to next selector
    }
  }
  return null;
}

/**
 * Inserts text into textarea with proper event handling
 */
function insertTextIntoTextarea(textarea, text) {
  if (!textarea) return;

  textarea.focus();
  
  // Clear existing content
  textarea.innerText = '';
  textarea.textContent = '';
  
  // Insert new text
  textarea.innerText = text;
  
  // Trigger multiple events to ensure Gmail recognizes the change
  const events = ['input', 'change', 'keyup', 'paste'];
  events.forEach((eventType) => {
    const event = new Event(eventType, { bubbles: true, cancelable: true });
    textarea.dispatchEvent(event);
  });

  // Also try setting value if it's an input element
  if (textarea.value !== undefined) {
    textarea.value = text;
  }
}

/**
 * Resets the summarize button to its original state
 */
function resetButton() {
  isProcessing = false;
  if (summarizeButton) {
    summarizeButton.classList.remove('mailmind-button-processing');
    summarizeButton.classList.add('mailmind-button-ready');
    summarizeButton.innerHTML = 'Summarize with MailMind';
  }
}

/**
 * Escapes HTML to prevent XSS
 */
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Cleans up observers and timeouts
 */
function cleanup() {
  if (mutationObserver) {
    mutationObserver.disconnect();
    mutationObserver = null;
  }
  if (buttonInjectionTimeout) {
    clearTimeout(buttonInjectionTimeout);
    buttonInjectionTimeout = null;
  }
  if (summarizeButton && summarizeButton.parentNode) {
    summarizeButton.remove();
    summarizeButton = null;
  }
}

/**
 * Debounced button injection to prevent excessive calls
 */
let injectionDebounceTimeout = null;
function debouncedInjectButton() {
  if (injectionDebounceTimeout) {
    clearTimeout(injectionDebounceTimeout);
  }
  injectionDebounceTimeout = setTimeout(() => {
    if (!document.querySelector('.smart-summarizer-btn')) {
      injectSummarizeButton();
    }
  }, 300);
}

// Initialize when page loads
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  initialize();
}

function initialize() {
  // Inject button immediately
  injectSummarizeButton();

  // Watch for Gmail's dynamic DOM changes with proper cleanup
  mutationObserver = new MutationObserver((mutations) => {
    // Only react to significant changes
    let shouldReinject = false;
    for (const mutation of mutations) {
      if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
        // Check if toolbar or action buttons were added
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1) { // Element node
            if (node.querySelector && (
              node.querySelector('div[role="toolbar"]') ||
              node.querySelector('div[role="button"][aria-label*="Reply"]') ||
              node.matches('div[role="toolbar"]')
            )) {
              shouldReinject = true;
              break;
            }
          }
        }
      }
      if (shouldReinject) break;
    }

    if (shouldReinject && !document.querySelector('.smart-summarizer-btn')) {
      debouncedInjectButton();
    }
  });

  mutationObserver.observe(document.body, {
    childList: true,
    subtree: true,
  });

  // Listen for Gmail navigation (SPA) with cleanup
  let lastUrl = location.href;
  const urlCheckInterval = setInterval(() => {
    const currentUrl = location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
      cleanup(); // Clean up on navigation
      setTimeout(() => {
        injectSummarizeButton();
      }, 1000);
    }
  }, 1000);

  // Cleanup on page unload
  window.addEventListener('beforeunload', cleanup);
  
  // Store interval for cleanup if needed
  window.mailmindUrlCheckInterval = urlCheckInterval;
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'summarizeFromPopup') {
    handleSummarizeClick();
    sendResponse({ success: true });
  }
});

