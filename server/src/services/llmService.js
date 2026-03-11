const axios = require('axios');
const env = require('../config/env');

async function runGuardianAnalysis(prompt) {
  if (!env.ollamaApiKey) {
    const error = new Error('Cloud LLM API key is not configured');
    error.kind = 'upstream_config';
    throw error;
  }

  const url = `${env.ollamaBaseUrl}/chat/completions`;

  try {
    const response = await axios.post(
      url,
      {
        model: env.ollamaModel,
        messages: [
          {
            role: 'system',
            content:
              'You are a medical support assistant for dementia caregivers. Provide clear, non-diagnostic, guardian-friendly explanations.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
      },
      {
        headers: {
          Authorization: `Bearer ${env.ollamaApiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 30000,
      }
    );

    return response.data?.choices?.[0]?.message?.content || 'No response from model.';
  } catch (axiosError) {
    const status = axiosError.response?.status;
    const error = new Error(
      status === 401
        ? 'Cloud LLM authentication failed. Falling back to local summary.'
        : 'Cloud LLM request failed. Falling back to local summary.'
    );
    error.kind = status === 401 ? 'upstream_auth' : 'upstream_service';
    error.upstreamStatus = status;
    error.upstreamData = axiosError.response?.data;
    throw error;
  }
}

module.exports = {
  runGuardianAnalysis,
};
