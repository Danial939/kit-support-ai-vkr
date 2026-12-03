// Оценка полноты заявки. Процент считается по содержанию обязательных полей для типа задачи,
// а не по наличию текста. Модель не может завысить полноту: итоговое значение вычисляет сервер.

// Слова-пустышки: приветствия, согласия и отказы без информации о задаче.
const FILLER_WORDS = new Set([
  'привет', 'здравствуйте', 'здравствуй', 'добрый', 'день', 'утро', 'вечер', 'хай', 'hello', 'hi', 'hey',
  'ок', 'окей', 'ok', 'да', 'нет', 'никаких', 'никакие', 'ничего', 'спасибо', 'пока', 'ну', 'ага', 'угу',
  'ладно', 'норм', 'все', 'всё', 'это', 'так', 'тест', 'test', 'эм', 'мм', 'хм', 'ааа', 'ууу',
]);

// Ответы, которыми клиент говорит, что информации нет.
const NO_INFO_PATTERN = /^(не знаю|нет|не уверен[а-яё]*|не помню|затрудняюсь|пока не знаю|не могу сказать|без понятия|никаких|ничего|нету|нет нету|не важно|не понимаю)\.?$/i;

const KEYBOARD_ROWS = ['йцукенгшщзхъ', 'фывапролджэё', 'ячсмитьбю', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

function hasKeyboardSequence(word) {
  for (const row of KEYBOARD_ROWS) {
    for (let i = 0; i + 4 <= row.length; i += 1) {
      if (word.includes(row.slice(i, i + 4))) return true;
    }
  }
  return false;
}

function isGibberishWord(word) {
  if (word.length < 5) return false;
  if (/(.)\1{3,}/.test(word)) return true;
  if (hasKeyboardSequence(word)) return true;
  // Русские и латинские гласные: слово без гласных или с длинным стечением согласных.
  if (!/[аеёиоуыэюяaeiouy]/.test(word)) return true;
  if (/[бвгджзйклмнпрстфхцчшщ]{5,}/.test(word)) return true;
  return false;
}

// Проверяет, похож ли текст на содержательное описание, а не на приветствие или случайный набор символов.
export function isMeaningfulText(text) {
  const value = String(text || '').trim();
  if (value.length < 10) return false;
  if (NO_INFO_PATTERN.test(value)) return false;
  const words = (value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  if (words.length < 2) return false;
  if (words.every((word) => FILLER_WORDS.has(word))) return false;
  // Хотя бы одно содержательное слово: короткие поля вроде «Страница оплаты» допустимы.
  const substantive = words.filter((word) => word.length >= 4 && !FILLER_WORDS.has(word));
  if (substantive.length < 1) return false;
  const gibberish = words.filter(isGibberishWord).length;
  if (gibberish / words.length > 0.4) return false;
  return true;
}

export const TASK_TYPE_LABELS = {
  create_site: 'Создание сайта',
  fix_bug: 'Исправление ошибки',
  change_design: 'Изменение дизайна',
  content: 'Работа с контентом',
  other: 'Другой запрос',
};

// Определяет тип задачи по всему диалогу. Ошибка на существующем сайте важнее слов «сайт» и «создать».
export function detectTaskType(text, requestType = '') {
  const source = `${text} ${requestType}`.toLowerCase();
  const bug = /не работает|не открыва|не открыв|ошибк|сломал|сбой|не отправля|не загружа|не грузит|недоступ|не могу оформ|нет кнопки|исчез|не проходит|зависа/.test(source);
  const create = /созда|сделат|разработ|нужен[аоы]? сайт|нужен[аоы]? магазин|хочу сайт|хотим сайт|интернет.?магазин|лендинг|сайт-визитк|сайт для|сайт компании|сайт нужен/.test(source);
  const design = /дизайн|цвет|шрифт|верстк|выглядит|оформлен|макет|адаптив|стил/.test(source);
  const content = /текст|фото|изображен|контент|статья|описани[ея] товар|видео|баннер/.test(source);
  if (bug) return 'fix_bug';
  if (create) return 'create_site';
  if (design) return 'change_design';
  if (content) return 'content';
  return 'other';
}

// Обязательные поля для каждого типа задачи. Веса в сумме дают 100%.
export const REQUIREMENTS = {
  create_site: [
    { field: 'problem_or_goal', weight: 25, label: 'Цель сайта', question: 'Какую задачу должен решать сайт: продавать товары, представлять компанию или принимать заявки?' },
    { field: 'business_impact', weight: 25, label: 'Аудитория', question: 'Кто будет пользоваться сайтом: какие клиенты или посетители?' },
    { field: 'expected_result', weight: 30, label: 'Основной сценарий', question: 'Что должен делать посетитель на сайте, например выбрать товар и оформить заказ?' },
    { field: 'affected_page', weight: 20, label: 'Разделы', question: 'Какие разделы или страницы должны быть на сайте?' },
  ],
  fix_bug: [
    { field: 'problem_or_goal', weight: 20, label: 'Суть проблемы', question: 'Какую задачу вы пытаетесь выполнить и что при этом мешает?' },
    { field: 'affected_page', weight: 20, label: 'Страница', question: 'На какой странице или в каком разделе возникает проблема?' },
    { field: 'actual_result', weight: 20, label: 'Что происходит', question: 'Что происходит сейчас вместо нужного результата?' },
    { field: 'expected_result', weight: 20, label: 'Ожидаемое поведение', question: 'Как должно работать правильно?' },
    { field: 'reproduction_steps', weight: 20, label: 'Шаги', question: 'Какие действия нужно выполнить, чтобы проблема повторилась?' },
  ],
  change_design: [
    { field: 'problem_or_goal', weight: 25, label: 'Цель изменения', question: 'Зачем нужно изменить дизайн: что должно стать лучше?' },
    { field: 'affected_page', weight: 25, label: 'Раздел', question: 'Какой раздел или элемент сайта нужно изменить?' },
    { field: 'expected_result', weight: 35, label: 'Желаемый вид', question: 'Как это должно выглядеть или работать после изменения?' },
    { field: 'acceptance_criteria', weight: 15, label: 'Критерий', question: 'По какому признаку можно понять, что изменение сделано правильно?' },
  ],
  content: [
    { field: 'problem_or_goal', weight: 25, label: 'Цель', question: 'Для чего нужен этот контент и где он будет показан?' },
    { field: 'affected_page', weight: 25, label: 'Раздел', question: 'В каком разделе сайта должен появиться или измениться контент?' },
    { field: 'expected_result', weight: 35, label: 'Содержание', question: 'Что именно должно быть в контенте: текст, фото или другой материал?' },
    { field: 'acceptance_criteria', weight: 15, label: 'Критерий', question: 'Какой материал считается готовым: есть ли исходные тексты или фото?' },
  ],
  other: [
    { field: 'problem_or_goal', weight: 50, label: 'Цель', question: 'Какую задачу нужно решить и какой результат вы ожидаете?' },
    { field: 'expected_result', weight: 50, label: 'Ожидаемый результат', question: 'Как вы поймёте, что задача выполнена?' },
  ],
};

// Считает полноту и список недостающих обязательных полей.
// Пока есть недостающие поля, балл не может превышать 79, поэтому заявка не передаётся.
export function assessIntake(structured, taskType) {
  const requirements = REQUIREMENTS[taskType] || REQUIREMENTS.other;
  let score = 0;
  const missing = [];
  for (const requirement of requirements) {
    if (isMeaningfulText(structured?.[requirement.field])) {
      score += requirement.weight;
    } else {
      missing.push(requirement);
    }
  }
  if (missing.length) score = Math.min(score, 79);
  return { taskType, score, missing, allRequiredMet: missing.length === 0 };
}
