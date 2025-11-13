/**
 * Popup script for MailMind
 * Handles API key management and UI interactions
 */

// Constants
const MIN_API_KEY_LENGTH = 20;
const MIN_EMAIL_LENGTH = 20;
const MAX_EMAIL_LENGTH = 50000; // Max characters to send to API
const TRUNCATION_LENGTH = 150;
const DEBOUNCE_DELAY = 300;
const TOAST_DURATION = 2000;
const API_REQUEST_TIMEOUT = 30000; // 30 seconds
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_DELAY_BASE = 1000; // Base delay for exponential backoff

// DOM elements
const apiKeyInput = document.getElementById('api-key-input');
const saveApiKeyBtn = document.getElementById('save-api-key-btn');
const toggleApiKeyBtn = document.getElementById('toggle-api-key-btn');
const apiKeyStatus = document.getElementById('api-key-status');
const apiKeyValidation = document.getElementById('api-key-validation');
const summarizeBtn = document.getElementById('summarize-btn');
const loadingIndicator = document.getElementById('loading-indicator');
const errorMessage = document.getElementById('error-message');
const summarySection = document.getElementById('summary-section');
const summaryContent = document.getElementById('summary-content');
const replyButtons = document.getElementById('reply-buttons');
const checkModelsBtn = document.getElementById('check-models-btn');
const modelsList = document.getElementById('models-list');
const emptyState = document.getElementById('empty-state');
const copySummaryBtn = document.getElementById('copy-summary-btn');

/**
 * Toggles API key visibility
 */
function toggleApiKeyVisibility() {
  const isPassword = apiKeyInput.type === 'password';
  apiKeyInput.type = isPassword ? 'text' : 'password';
  toggleApiKeyBtn.textContent = isPassword ? 'Hide' : 'Show';
  toggleApiKeyBtn.setAttribute('aria-label', isPassword ? 'Hide API key' : 'Show API key');
}

/**
 * Validates API key format
 */
function validateApiKey(apiKey) {
  if (!apiKey || apiKey.trim().length === 0) {
    return { valid: false, message: '' };
  }
  if (apiKey.trim().length < MIN_API_KEY_LENGTH) {
    return { valid: false, message: `API key seems too short (minimum ${MIN_API_KEY_LENGTH} characters)` };
  }
  // More lenient validation - just check for basic structure
  // Gemini API keys can have various formats, so we'll be lenient
  if (apiKey.trim().length > 200) {
    return { valid: false, message: 'API key seems too long (maximum 200 characters)' };
  }
  return { valid: true, message: 'API key format looks good' };
}

/**
 * Updates validation message display
 */
function updateValidationMessage(validation) {
  apiKeyValidation.textContent = validation.message || '';
  apiKeyValidation.className = 'validation-message';
  if (validation.message) {
    apiKeyValidation.classList.add(validation.valid ? 'valid' : 'invalid');
  }
  if (validation.valid) {
    apiKeyInput.classList.remove('error');
  } else if (validation.message && !validation.valid) {
    apiKeyInput.classList.add('error');
  }
}

/**
 * Loads API key from storage and populates the input field
 */
async function loadApiKey() {
  try {
    const { apiKey } = await chrome.runtime.sendMessage({
      action: 'getApiKey',
    });

    if (apiKey) {
      apiKeyInput.value = apiKey;
      showStatus('API key loaded', 'success');
      const validation = validateApiKey(apiKey);
      updateValidationMessage(validation);
      // Don't enable summarize button here - let checkGmailContext handle it
      await checkGmailContext();
    } else {
      summarizeBtn.disabled = true;
      emptyState.classList.remove('empty-state-hidden');
      emptyState.innerHTML = `
        <div class="empty-state-icon"></div>
        <p class="empty-state-text">API key required</p>
        <p class="empty-state-hint">Please enter your Gemini API key above to get started</p>
      `;
    }
  } catch (error) {
    console.error('Error loading API key:', error);
    showError('Error', 'Failed to load API key. Please try refreshing the extension.');
  }
}

/**
 * Saves API key to storage
 */
async function saveApiKey() {
  const apiKey = apiKeyInput.value.trim();

  if (!apiKey) {
    showStatus('Please enter an API key', 'error');
    updateValidationMessage({ valid: false, message: 'API key is required' });
    return;
  }

  // Validate before saving
  const validation = validateApiKey(apiKey);
  updateValidationMessage(validation);

  if (!validation.valid) {
    showStatus('Please check your API key format', 'error');
    return;
  }

  try {
    await chrome.runtime.sendMessage({
      action: 'saveApiKey',
      apiKey: apiKey,
    });

    showStatus('API key saved successfully', 'success');
    summarizeBtn.disabled = false;
    apiKeyInput.classList.remove('error');

    // Clear status after 3 seconds
    setTimeout(() => {
      apiKeyStatus.classList.add('status-message-hidden');
    }, 3000);
  } catch (error) {
    console.error('Error saving API key:', error);
    showStatus('Failed to save API key', 'error');
  }
}

/**
 * Shows status message
 */
function showStatus(message, type) {
  apiKeyStatus.textContent = message;
  apiKeyStatus.className = `status-message ${type}`;
  apiKeyStatus.classList.remove('status-message-hidden');
}

/**
 * Shows error message with title and action button
 */
function showError(title, message, actionText = null, actionHandler = null) {
  errorMessage.innerHTML = `
    <div class="error-header">
      <strong class="error-title">${escapeHtml(title)}</strong>
    </div>
    <div class="error-body">${escapeHtml(message)}</div>
    ${actionText ? `<button class="error-action-btn">${escapeHtml(actionText)}</button>` : ''}
  `;
  errorMessage.classList.remove('error-message-hidden');
  
  // Add action button handler
  const actionBtn = errorMessage.querySelector('.error-action-btn');
  if (actionBtn && actionHandler) {
    actionBtn.addEventListener('click', () => {
      hideError();
      actionHandler();
    });
  }

  // Auto-hide after 8 seconds (longer for actionable errors)
  setTimeout(() => {
    if (!errorMessage.classList.contains('error-message-hidden')) {
      hideError();
    }
  }, 8000);
}

/**
 * Hides error message
 */
function hideError() {
  errorMessage.classList.add('error-message-hidden');
  errorMessage.innerHTML = '';
}

/**
 * Extracts email thread from Gmail (via content script)
 */
async function extractEmailThread() {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    if (!tab.url || !tab.url.includes('mail.google.com')) {
      throw new Error('Please open Gmail first');
    }

    // Inject content script if needed and extract email
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      function: extractEmailThreadFromPage,
    });

    if (!results || !results[0] || !results[0].result) {
      throw new Error('Could not extract email content');
    }

    return results[0].result;
  } catch (error) {
    console.error('Error extracting email:', error);
    throw error;
  }
}

/**
 * Function to be injected into Gmail page to extract email thread
 * This is a copy of the extraction logic from content.js
 */
function extractEmailThreadFromPage() {
  const threadText = [];
  const messageSelectors = [
    'div[data-message-id]',
    'div[role="listitem"]',
    'div.ii.gt',
    'div.a3s.aiL',
  ];

  const seenMessages = new Set();

  messageSelectors.forEach((selector) => {
    const messages = document.querySelectorAll(selector);
    messages.forEach((message) => {
      const messageId =
        message.getAttribute('data-message-id') ||
        message.getAttribute('id') ||
        message.textContent.substring(0, 50);

      if (seenMessages.has(messageId)) return;
      seenMessages.add(messageId);

      const text = message.innerText || message.textContent;
      if (text && text.trim().length > 10) {
        threadText.push(text.trim());
      }
    });
  });

  const subjectElement = document.querySelector('h2.hP');
  const subject = subjectElement ? subjectElement.textContent.trim() : '';

  let fullText = '';
  if (subject) {
    fullText += `Subject: ${subject}\n\n`;
  }
  fullText += threadText.join('\n\n---\n\n');

  return fullText || 'No email content found.';
}

/**
 * Calls Gemini API to summarize email
 */
async function summarizeEmail(emailText) {
  const { apiKey } = await chrome.runtime.sendMessage({
    action: 'getApiKey',
  });

  if (!apiKey) {
    throw new Error('API key not set');
  }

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

  // Helper function for API call with timeout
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
              error.message.includes('400') ||
              error.message.includes('timeout')) {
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

      // Success - return parsed response
      return parseGeminiResponse(text);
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
}

/**
 * Parses Gemini API response to extract summary and replies
 * Uses multiple strategies for robustness
 */
function parseGeminiResponse(text) {
  if (!text || typeof text !== 'string') {
    throw new Error('Invalid response format: expected string');
  }

  const result = {
    summary: '',
    replies: {
      formal: '',
      friendly: '',
      concise: '',
    },
  };

  // Strategy 1: Try standard format with regex
  const summaryMatch = text.match(/SUMMARY:\s*(.*?)(?=REPLIES:|$)/is);
  if (summaryMatch) {
    result.summary = summaryMatch[1].trim();
  }

  const formalMatch = text.match(/FORMAL:\s*(.*?)(?=FRIENDLY:|CONCISE:|$)/is);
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

  // Strategy 2: Try alternative formats (case-insensitive, different spacing)
  if (!result.summary) {
    const altSummaryMatch = text.match(/(?:summary|Summary|SUMMARY)[:\-]?\s*(.*?)(?=replies|formal|$)/is);
    if (altSummaryMatch) {
      result.summary = altSummaryMatch[1].trim();
    }
  }

  // Strategy 3: Try to extract by numbered sections
  if (!result.summary && !result.replies.formal) {
    const sections = text.split(/\n\s*\n/);
    if (sections.length >= 2) {
      result.summary = sections[0].replace(/^(summary|Summary|SUMMARY)[:\-]?\s*/i, '').trim();
      // Try to find replies in subsequent sections
      for (let i = 1; i < sections.length; i++) {
        const section = sections[i];
        if (/formal/i.test(section) && !result.replies.formal) {
          result.replies.formal = section.replace(/^.*?formal[:\-]?\s*/i, '').trim();
        } else if (/friendly/i.test(section) && !result.replies.friendly) {
          result.replies.friendly = section.replace(/^.*?friendly[:\-]?\s*/i, '').trim();
        } else if (/concise/i.test(section) && !result.replies.concise) {
          result.replies.concise = section.replace(/^.*?concise[:\-]?\s*/i, '').trim();
        }
      }
    }
  }

  // Strategy 4: Fallback - use entire text as summary if nothing parsed
  if (!result.summary && !result.replies.formal && !result.replies.friendly && !result.replies.concise) {
    result.summary = text.trim();
  }

  // Validate that we got at least something
  if (!result.summary && !result.replies.formal && !result.replies.friendly && !result.replies.concise) {
    throw new Error('Failed to parse API response: no content found');
  }

  return result;
}

/**
 * Truncates text to a maximum length
 */
function truncateText(text, maxLength = TRUNCATION_LENGTH) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}

/**
 * Copies text to clipboard
 */
async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    // Fallback for older browsers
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
}

/**
 * Shows a toast notification
 */
// Toast queue to prevent stacking
let toastQueue = [];
let isShowingToast = false;

function showToast(message, duration = TOAST_DURATION) {
  // Add to queue
  toastQueue.push({ message, duration });
  
  // Show next toast if not already showing
  if (!isShowingToast) {
    showNextToast();
  }
}

function showNextToast() {
  if (toastQueue.length === 0) {
    isShowingToast = false;
    return;
  }
  
  isShowingToast = true;
  const { message, duration } = toastQueue.shift();
  const toast = document.createElement('div');
  toast.className = 'toast-notification';
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('show');
  }, 10);

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => {
      if (toast.parentNode) {
        document.body.removeChild(toast);
      }
      // Show next toast in queue
      showNextToast();
    }, 300);
  }, duration);
}

/**
 * Displays summary and reply suggestions
 */
function displayResults(results) {
  summaryContent.textContent = results.summary || 'No summary available';
  summarySection.classList.remove('summary-section-hidden');
  
  // Animate section appearance using CSS classes
  summarySection.classList.add('summary-section-animating');
  setTimeout(() => {
    summarySection.classList.remove('summary-section-animating');
    summarySection.classList.add('summary-section-visible');
  }, 10);

  // Add copy summary functionality with standardized feedback
  if (copySummaryBtn) {
    copySummaryBtn.onclick = async () => {
      const summaryText = results.summary || 'No summary available';
      const success = await copyToClipboard(summaryText);
      if (success) {
        showToast('Summary copied to clipboard!');
        copySummaryBtn.textContent = 'Copied';
        copySummaryBtn.classList.add('copied');
        setTimeout(() => {
          copySummaryBtn.textContent = 'Copy';
          copySummaryBtn.classList.remove('copied');
        }, 2000);
      } else {
        showToast('Failed to copy. Please try again.');
      }
    };
  }

  // Clear existing reply buttons
  replyButtons.innerHTML = '';

  // Create reply buttons with copy functionality
  // Order: Formal, Friendly, Concise (consistent order)
  const replyTypes = [
    { key: 'formal', label: 'Formal' },
    { key: 'friendly', label: 'Friendly' },
    { key: 'concise', label: 'Concise' },
  ];

  replyTypes.forEach(({ key, label }, index) => {
    const replyText = results.replies[key];
    if (!replyText) return;

    const replyCard = document.createElement('div');
    replyCard.className = 'reply-card reply-card-animating';
    
    // Stagger animation using CSS classes
    setTimeout(() => {
      replyCard.classList.remove('reply-card-animating');
      replyCard.classList.add('reply-card-visible');
    }, index * 100);

    const isLong = replyText.length > 150;
    const displayText = isLong ? truncateText(replyText, 150) : replyText;

    replyCard.innerHTML = `
      <div class="reply-card-header">
        <span class="reply-label">
          <strong>${label}</strong>
        </span>
        <div class="reply-actions">
          <button class="reply-action-btn copy-btn" title="Copy to clipboard" aria-label="Copy ${label} reply">
            Copy
          </button>
          <button class="reply-action-btn insert-btn" title="Insert into Gmail" aria-label="Insert ${label} reply">
            Insert
          </button>
        </div>
      </div>
      <div class="reply-text">${escapeHtml(displayText)}</div>
      ${isLong ? `<button class="reply-expand-btn">Show more</button>` : ''}
    `;

    const card = replyCard;
    const copyBtn = card.querySelector('.copy-btn');
    const insertBtn = card.querySelector('.insert-btn');
    const expandBtn = card.querySelector('.reply-expand-btn');

    // Copy functionality
    copyBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const success = await copyToClipboard(replyText);
      if (success) {
        showToast(`${label} reply copied to clipboard!`);
        copyBtn.textContent = 'Copied';
        copyBtn.classList.add('copied');
        setTimeout(() => {
          copyBtn.textContent = 'Copy';
          copyBtn.classList.remove('copied');
        }, 2000);
      } else {
        showToast('Failed to copy. Please try again.');
      }
    });

    // Insert functionality
    insertBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await insertReplyIntoGmail(replyText);
      showToast(`${label} reply inserted into Gmail!`);
    });

    // Expand/collapse functionality
    if (expandBtn) {
      expandBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const textDiv = card.querySelector('.reply-text');
        if (expandBtn.textContent === 'Show more') {
          textDiv.textContent = replyText;
          expandBtn.textContent = 'Show less';
        } else {
          textDiv.textContent = displayText;
          expandBtn.textContent = 'Show more';
        }
      });
    }

    // Click on card also inserts
    card.addEventListener('click', (e) => {
      if (!e.target.closest('.reply-actions') && !e.target.closest('.reply-expand-btn')) {
        insertReplyIntoGmail(replyText);
      }
    });

    replyButtons.appendChild(card);
  });
}

/**
 * Inserts reply into Gmail compose area
 */
async function insertReplyIntoGmail(replyText) {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      function: insertReply,
      args: [replyText],
    });

    // Close popup or show success message
    window.close();
  } catch (error) {
    console.error('Error inserting reply:', error);
    showError('Could not insert reply. Please open a reply window in Gmail first.');
  }
}

/**
 * Function to be injected to insert reply into Gmail
 */
function insertReply(replyText) {
  const textareaSelectors = [
    'div[aria-label*="Message Body"]',
    'div[contenteditable="true"][aria-label*="Message"]',
    'div[contenteditable="true"].Am.Al.editable',
    'div[g_editable="true"]',
  ];

  let textarea = null;
  for (const selector of textareaSelectors) {
    textarea = document.querySelector(selector);
    if (textarea) break;
  }

  if (!textarea) {
    const replyButton = document.querySelector(
      'div[role="button"][aria-label*="Reply"]'
    );
    if (replyButton) {
      replyButton.click();
      setTimeout(() => {
        insertReply(replyText);
      }, 500);
      return;
    }
    throw new Error('Could not find Gmail compose area');
  }

  textarea.focus();
  textarea.innerText = replyText;

  const event = new Event('input', { bubbles: true });
  textarea.dispatchEvent(event);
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
 * Lists available Gemini models using the ListModels API
 */
async function listAvailableModels() {
  const { apiKey } = await chrome.runtime.sendMessage({
    action: 'getApiKey',
  });

  if (!apiKey) {
    showError('Please set your API key first');
    return;
  }

  checkModelsBtn.disabled = true;
  checkModelsBtn.textContent = 'Checking...';
  modelsList.classList.remove('models-list-hidden');
  modelsList.innerHTML = '<div class="loading"><div class="spinner"></div><span>Loading models...</span></div>';

  try {
    // Try both v1 and v1beta endpoints
    const endpoints = [
      'https://generativelanguage.googleapis.com/v1/models?key=' + apiKey,
      'https://generativelanguage.googleapis.com/v1beta/models?key=' + apiKey,
    ];

    let models = [];
    let lastError = null;

    for (const endpoint of endpoints) {
      try {
        const response = await fetch(endpoint);

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          lastError = new Error(
            errorData.error?.message || `API request failed: ${response.status}`
          );
          continue;
        }

        const data = await response.json();
        if (data.models && Array.isArray(data.models)) {
          models = data.models;
          break; // Success, use this endpoint's results
        }
      } catch (error) {
        lastError = error;
        continue;
      }
    }

    if (models.length === 0) {
      throw lastError || new Error('No models found');
    }

    // Filter models that support generateContent
    const generateContentModels = models.filter((model) => {
      return (
        model.supportedGenerationMethods &&
        model.supportedGenerationMethods.includes('generateContent')
      );
    });

    // Display results with improved card layout
    let html = '<h3 style="font-size: 14px; margin-bottom: 12px; font-weight: 500;">Available Models</h3>';
    
    if (generateContentModels.length > 0) {
      // Highlight recommended models (flash models are faster)
      const recommendedModels = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
      
      html += '<div class="models-grid">';
      generateContentModels.forEach((model) => {
        const modelName = model.name.replace('models/', '');
        const isRecommended = recommendedModels.some(rec => modelName.includes(rec));
        const isPro = modelName.includes('pro');
        
        html += `
          <div class="model-card ${isRecommended ? 'model-recommended' : ''}">
            <div class="model-header">
              <strong class="model-name">${escapeHtml(modelName)}</strong>
              ${isRecommended ? '<span class="model-badge">Recommended</span>' : ''}
            </div>
            <div class="model-info">
              <span class="model-type">${isPro ? 'Pro' : 'Flash'}</span>
              <span class="model-display">${escapeHtml(model.displayName || 'Gemini Model')}</span>
            </div>
          </div>
        `;
      });
      html += '</div>';
      html += `<p class="models-count">Found ${generateContentModels.length} model(s) supporting generateContent</p>`;
    } else {
      html += '<div class="models-empty">No models found that support generateContent</div>';
    }

    modelsList.innerHTML = html;
  } catch (error) {
    console.error('Error listing models:', error);
    modelsList.innerHTML = `<div class="error-message" style="margin-top: 0;">
      Error: ${escapeHtml(error.message || 'Failed to fetch models')}
    </div>`;
  } finally {
    checkModelsBtn.disabled = false;
    checkModelsBtn.textContent = 'Check Available Models';
  }
}

/**
 * Checks if user is on Gmail and shows appropriate empty state
 */
async function checkGmailContext() {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    if (!tab.url || !tab.url.includes('mail.google.com')) {
      emptyState.classList.remove('empty-state-hidden');
      emptyState.innerHTML = `
        <div class="empty-state-icon"></div>
        <p class="empty-state-text">Please open Gmail first</p>
        <p class="empty-state-hint">Navigate to <strong>mail.google.com</strong> and open an email thread</p>
      `;
      summarizeBtn.disabled = true;
      return false;
    }

    // Check if email content is available
    const emailText = await extractEmailThread();
    if (!emailText || emailText.length < MIN_EMAIL_LENGTH) {
      emptyState.classList.remove('empty-state-hidden');
      summarizeBtn.disabled = false;
      return false;
    }

    emptyState.classList.add('empty-state-hidden');
    summarizeBtn.disabled = false;
    return true;
  } catch (error) {
    console.error('Error checking Gmail context:', error);
    return false;
  }
}

/**
 * Gets user-friendly error message
 */
function getErrorMessage(error) {
  const message = error.message || 'An unknown error occurred';
  
  // API key errors
  if (message.includes('API key') || message.includes('apiKey')) {
    return {
      title: 'API Key Issue',
      message: 'Please check your Gemini API key in the settings above.',
      action: 'Check API Key',
      actionHandler: () => {
        apiKeyInput.focus();
        apiKeyInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
  }

  // Network errors
  if (message.includes('fetch') || message.includes('network') || message.includes('Failed to fetch')) {
    return {
      title: 'Network Error',
      message: 'Unable to connect to the Gemini API. Please check your internet connection.',
      action: 'Retry',
      actionHandler: handleSummarize
    };
  }

  // Rate limit errors
  if (message.includes('429') || message.includes('rate limit') || message.includes('quota')) {
    return {
      title: 'Rate Limit Exceeded',
      message: 'You\'ve exceeded the API rate limit. Please wait a moment and try again.',
      action: 'Retry',
      actionHandler: handleSummarize
    };
  }

  // Model errors
  if (message.includes('model') || message.includes('not found') || message.includes('not supported')) {
    return {
      title: 'Model Error',
      message: 'The selected AI model is not available. The extension will try alternative models automatically.',
      action: 'Retry',
      actionHandler: handleSummarize
    };
  }

  // Permission errors
  if (message.includes('permission') || message.includes('access')) {
    return {
      title: 'Permission Error',
      message: 'Unable to access Gmail content. Please refresh the page and try again.',
      action: 'Refresh Page',
      actionHandler: () => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          chrome.tabs.reload(tabs[0].id);
        });
      }
    };
  }

  // Default error
  return {
    title: 'Error',
    message: message,
    action: 'Retry',
    actionHandler: handleSummarize
  };
}

/**
 * Handles summarize button click
 */
async function handleSummarize() {
  hideError();
  emptyState.classList.add('empty-state-hidden');
  loadingIndicator.classList.remove('loading-hidden');
  summarizeBtn.disabled = true;
  summarySection.classList.add('summary-section-hidden');

  try {
    // Show extraction status
    loadingIndicator.querySelector('span').textContent = 'Extracting email...';
    
    const emailText = await extractEmailThread();
    if (!emailText || emailText.length < MIN_EMAIL_LENGTH) {
      emptyState.classList.remove('empty-state-hidden');
      emptyState.innerHTML = `
        <div class="empty-state-icon"></div>
        <p class="empty-state-text">No email content found</p>
        <p class="empty-state-hint">Please open an email thread in Gmail and try again</p>
      `;
      return;
    }

    // Show character count
    const charCount = emailText.length;
    if (charCount > 1000) {
      loadingIndicator.querySelector('span').textContent = 
        `Processing... (${Math.round(charCount / 1000)}k characters)`;
    } else {
      loadingIndicator.querySelector('span').textContent = 'Processing...';
    }

    const results = await summarizeEmail(emailText);
    
    // Scroll to results
    setTimeout(() => {
      summarySection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
    
    displayResults(results);
  } catch (error) {
    console.error('Summarization error:', error);
    const errorInfo = getErrorMessage(error);
    showError(errorInfo.title, errorInfo.message, errorInfo.action, errorInfo.actionHandler);
  } finally {
    isSummarizing = false;
    loadingIndicator.classList.add('loading-hidden');
    summarizeBtn.disabled = false;
  }
}

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  // Cmd/Ctrl+S to summarize (when not in input field)
  if ((e.metaKey || e.ctrlKey) && e.key === 's' && 
      document.activeElement.tagName !== 'INPUT' &&
      document.activeElement.tagName !== 'TEXTAREA') {
    e.preventDefault();
    if (!summarizeBtn.disabled && !isSummarizing) {
      handleSummarize();
    }
  }
  
  // ESC to close error messages
  if (e.key === 'Escape' && !errorMessage.classList.contains('error-message-hidden')) {
    hideError();
  }
});

// Event listeners
saveApiKeyBtn.addEventListener('click', saveApiKey);
toggleApiKeyBtn.addEventListener('click', toggleApiKeyVisibility);
summarizeBtn.addEventListener('click', handleSummarize);
checkModelsBtn.addEventListener('click', listAvailableModels);

// Debounced real-time validation as user types
let validationTimeout = null;
apiKeyInput.addEventListener('input', () => {
  const apiKey = apiKeyInput.value.trim();
  
  // Clear existing timeout
  if (validationTimeout) {
    clearTimeout(validationTimeout);
  }
  
  // Debounce validation
  validationTimeout = setTimeout(() => {
    if (apiKey.length > 0) {
      const validation = validateApiKey(apiKey);
      updateValidationMessage(validation);
    } else {
      updateValidationMessage({ valid: false, message: '' });
      apiKeyInput.classList.remove('error');
    }
  }, DEBOUNCE_DELAY);
});

// Allow Enter key to save API key
apiKeyInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    saveApiKey();
  }
});

// Load API key on popup open
loadApiKey();

// Check Gmail context when popup opens
checkGmailContext();

// Re-check when tab changes
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active) {
    checkGmailContext();
  }
});

