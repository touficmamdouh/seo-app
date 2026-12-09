export const AI_TIMEOUT_MS = 90000;

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error(`انتهت مهلة طلب الذكاء الاصطناعي بعد ${Math.round(timeoutMs / 1000)} ثانية`);
      timeoutErr.code = 'TIMEOUT';
      timeoutErr.status = 0;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function apiError(status, detail) {
  const err = new Error(`API Error: ${status} - ${detail}`);
  err.status = status;
  return err;
}

const isLocalNoKey = (cfg) => cfg.provider === 'openai' && /localhost|127\.0\.0\.1/.test(cfg.baseUrl || '');

export async function fetchGemini(promptText, systemText, schema, config, fetchImpl = (...a) => fetch(...a), timeoutMs = AI_TIMEOUT_MS) {
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${config.modelName}:generateContent?key=${config.apiKey}`;
  const payload = {
    contents: [{ parts: [{ text: promptText }] }],
    systemInstruction: { parts: [{ text: systemText }] },
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  };
  const response = await fetchWithTimeout(fetchImpl, apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, timeoutMs);
  if (!response.ok) {
    const errText = await response.text();
    throw apiError(response.status, errText);
  }
  const result = await response.json();
  if (result.candidates && result.candidates.length > 0 && result.candidates[0].content.parts.length > 0) {
    return JSON.parse(result.candidates[0].content.parts[0].text);
  }
  throw new Error('Invalid response format from Gemini');
}

export async function fetchOpenAICompatible(promptText, systemText, schema, config, fetchImpl = (...a) => fetch(...a), timeoutMs = AI_TIMEOUT_MS) {
  let baseUrl = config.baseUrl || 'https://api.openai.com/v1';
  if (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
  if (!baseUrl.endsWith('/chat/completions')) baseUrl += '/chat/completions';

  const jsonInstruction = `\n\nIMPORTANT: You MUST respond ONLY with a raw JSON object/array. Do not add markdown like \`\`\`json. The JSON must exactly match this structure:\n${JSON.stringify(schema)}`;

  const payload = {
    model: config.modelName,
    messages: [
      { role: 'system', content: systemText + jsonInstruction },
      { role: 'user', content: promptText },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.7,
  };

  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  const response = await fetchWithTimeout(fetchImpl, baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  }, timeoutMs);
  if (!response.ok) {
    const errText = await response.text();
    throw apiError(response.status, errText);
  }
  const result = await response.json();
  if (result.choices && result.choices.length > 0 && result.choices[0].message.content) {
    let jsonString = result.choices[0].message.content.trim();
    if (jsonString.startsWith('```json')) jsonString = jsonString.slice(7);
    if (jsonString.startsWith('```')) jsonString = jsonString.slice(3);
    if (jsonString.endsWith('```')) jsonString = jsonString.slice(0, -3);
    return JSON.parse(jsonString.trim());
  }
  throw new Error('Invalid response format from OpenAI API');
}

export async function fetchAI(promptText, systemText, schema, config, fetchImpl, timeoutMs = AI_TIMEOUT_MS) {
  if (!config.apiKey && !isLocalNoKey(config)) {
    const err = new Error('Missing API Key');
    err.code = 'MISSING_API_KEY';
    err.status = 0;
    throw err;
  }
  if (config.provider === 'gemini') return fetchGemini(promptText, systemText, schema, config, fetchImpl, timeoutMs);
  return fetchOpenAICompatible(promptText, systemText, schema, config, fetchImpl, timeoutMs);
}

export async function testConnection(config, fetchImpl, timeoutMs = AI_TIMEOUT_MS) {
  if (!config.apiKey && !isLocalNoKey(config)) {
    return { ok: false, message: 'أدخل مفتاح API أولًا من الإعدادات' };
  }
  const schema = { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN', description: 'true عند نجاح الاتصال' } } };
  try {
    await fetchAI('رد فقط بالشكل {"ok": true}', 'أنت نموذج اختبار اتصال.', schema, config, fetchImpl, timeoutMs);
    return { ok: true, message: `الاتصال ناجح بالنموذج ${config.modelName || 'المحدد'}` };
  } catch (err) {
    if (err.code === 'MISSING_API_KEY') return { ok: false, message: 'أدخل مفتاح API أولًا من الإعدادات' };
    if (err.code === 'TIMEOUT') return { ok: false, message: `${err.message} — جرّب مجددًا أو اختر نموذجًا أسرع من الإعدادات` };
    const provider = config.provider === 'gemini' ? 'Gemini' : 'الـ API';
    const status = err.status ? ` (HTTP ${err.status})` : '';
    return { ok: false, message: `تعذّر الاتصال بـ ${provider}${status}: تحقق من المفتاح واسم النموذج والرابط` };
  }
}
