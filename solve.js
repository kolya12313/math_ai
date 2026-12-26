const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODELS = [
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'openrouter/free'
];

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function extractOpenRouterText(data) {
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  if (!choice || !choice.message) return '';
  const content = choice.message.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
      .join('\n')
      .trim();
  }
  return '';
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const apiKey = (env && env.OPENROUTER_API_KEY ? String(env.OPENROUTER_API_KEY) : '').trim();
  if (!apiKey) {
    return jsonResponse(
      {
        title: 'Сервер не настроен',
        error: 'В настройках Cloudflare Pages не задана переменная окружения OPENROUTER_API_KEY.'
      },
      500
    );
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return jsonResponse(
      { title: 'Некорректный запрос', error: 'Ожидается JSON с полем messages.' },
      400
    );
  }

  const messages = body && Array.isArray(body.messages) ? body.messages : null;
  if (!messages || messages.length === 0) {
    return jsonResponse(
      { title: 'Пустой запрос', error: 'Не передано условие задачи.' },
      400
    );
  }

  const reqUrl = new URL(request.url);
  const referer = request.headers.get('origin') || reqUrl.origin;

  let lastError = null;

  for (let i = 0; i < OPENROUTER_MODELS.length; i++) {
    const model = OPENROUTER_MODELS[i];
    try {
      const response = await fetch(OPENROUTER_ENDPOINT, {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'HTTP-Referer': referer,
          'X-Title': 'MatII - Math Solver'
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
          max_tokens: 4096
        })
      });

      let data = null;
      try {
        data = await response.json();
      } catch (e) {
        data = null;
      }

      if (!response.ok) {
        const apiMsg = data && data.error && data.error.message ? data.error.message : '';
        lastError = { status: response.status, apiMsg, model };
        // При ошибке авторизации переключение модели не поможет
        if (response.status === 401) break;
        continue;
      }

      const solution = extractOpenRouterText(data);
      if (!solution) {
        lastError = { isEmptyResponse: true, model };
        continue;
      }

      return jsonResponse({ solution, model }, 200);
    } catch (networkErr) {
      lastError = { isNetworkError: true, model };
    }
  }

  if (lastError && lastError.status === 401) {
    return jsonResponse(
      {
        title: 'Ошибка авторизации на сервере (401)',
        error: 'OpenRouter отклонил ключ, указанный в переменной OPENROUTER_API_KEY в Cloudflare Pages.'
      },
      401
    );
  }

  if (lastError && (lastError.status === 402 || lastError.status === 403)) {
    return jsonResponse(
      {
        title: 'Доступ запрещён (' + lastError.status + ')',
        error: lastError.apiMsg || 'Недостаточно прав или квоты для выбранных моделей OpenRouter.'
      },
      lastError.status
    );
  }

  if (lastError && lastError.status === 404) {
    return jsonResponse(
      {
        title: 'Модель недоступна (404)',
        error: 'Бесплатные модели временно недоступны в OpenRouter.' + (lastError.apiMsg ? ' (' + lastError.apiMsg + ')' : '')
      },
      404
    );
  }

  if (lastError && lastError.status === 429) {
    return jsonResponse(
      {
        title: 'Превышен лимит запросов (429)',
        error: 'Обе бесплатные модели сейчас перегружены или достигнут лимит запросов. Подождите 30–60 секунд и попробуйте снова.'
      },
      429
    );
  }

  if (lastError && lastError.isEmptyResponse) {
    return jsonResponse(
      {
        title: 'Пустой ответ от нейросети',
        error: 'Модели не смогли сформировать решение. Попробуйте переформулировать условие или загрузить более чёткое фото.'
      },
      502
    );
  }

  if (lastError && lastError.status >= 500) {
    return jsonResponse(
      {
        title: 'Сервер OpenRouter временно недоступен (' + lastError.status + ')',
        error: 'Сервис перегружен. Пожалуйста, повторите запрос через несколько секунд.'
      },
      502
    );
  }

  return jsonResponse(
    {
      title: 'Не удалось получить ответ от ИИ',
      error: (lastError && lastError.apiMsg) || 'Проверьте соединение или повторите попытку чуть позже.'
    },
    502
  );
}
