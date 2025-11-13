/**
 * Gemini API integration utility
 * Handles email summarization and reply generation
 * 
 * NOTE: This file is provided for reference. Chrome extensions don't support
 * ES6 modules directly. The actual API calls are implemented inline in
 * content.js and popup.js. If you want to use this file, you'll need a bundler
 * like webpack or rollup.
 */

/**
 * Summarizes an email thread and generates reply suggestions
 * @param {string} emailText - The email thread text to summarize
 * @param {string} apiKey - The Gemini API key
 * @returns {Promise<{summary: string, replies: {formal: string, friendly: string, concise: string}}>}
 */
// eslint-disable-next-line no-unused-vars
async function summarizeEmail(emailText, apiKey) {
  if (!apiKey) {
    throw new Error('API key is required');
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

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1/models/gemini-1.5-pro-002:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
        }),
      }
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(
        errorData.error?.message || `API request failed: ${response.status}`
      );
    }

    const data = await response.json();
    const text =
      data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response.';

    // Parse the response
    return parseGeminiResponse(text);
  } catch (error) {
    console.error('Gemini API error:', error);
    throw error;
  }
}

/**
 * Parses Gemini API response to extract summary and replies
 * @param {string} text - The raw response text from Gemini
 * @returns {{summary: string, replies: {formal: string, friendly: string, concise: string}}}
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

  // Extract summary
  const summaryMatch = text.match(/SUMMARY:\s*(.*?)(?=REPLIES:|$)/is);
  if (summaryMatch) {
    result.summary = summaryMatch[1].trim();
  }

  // Extract replies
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

  // Fallback: if parsing fails, return the raw text as summary
  if (!result.summary && !result.replies.formal) {
    result.summary = text;
  }

  return result;
}

