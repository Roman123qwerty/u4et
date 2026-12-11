const DB_URL = 'https://u4et.duckdns.org'; // Адрес вашего VPS
const DB_NAME = 'uchet-db'; // Оставили для совместимости
const DB_VERSION = 4; // Версия для сброса старых локальных данных

// --- Настройки для локального режима (IndexedDB) ---
// Если вы захотите вернуться к офлайн-режиму, раскомментируйте код ниже и закомментируйте API.
const IS_LOCAL_MODE = false; 

const MACHINES_SEED = [
  { id: 'm1', number: 1, model: 'DS600', order: 1 },
  { id: 'm2', number: 2, model: 'DS600', order: 2 },
  { id: 'm3', number: 3, model: 'DS300', order: 3 },
  { id: 'm4', number: 4, model: 'DS300', order: 4 },
  { id: 'm5', number: 5, model: 'DS600', order: 5 },
  { id: 'm6', number: 6, model: 'DS600', order: 6 },
  { id: 'm7', number: 7, model: 'DS600', order: 7 },
  { id: 'm8', number: 8, model: 'DS900', order: 8 },
  { id: 'm9', number: 9, model: 'DS900', order: 9 },
  { id: 'm10', number: 10, model: 'DS300', order: 10 },
  { id: 'm11', number: 11, model: 'DS1500', order: 11 }
];

// --- АВТОРИЗАЦИЯ ---
async function loginUser(email, password) {
  const response = await fetch(`${DB_URL}/api/collections/users/auth-with-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: email, password: password })
  });
  
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.message || 'Ошибка входа');
  }
  
  const data = await response.json();
  localStorage.setItem('pb_token', data.token);
  localStorage.setItem('pb_user', JSON.stringify(data.record));
  return data.record;
}

function getToken() {
  return localStorage.getItem('pb_token');
}

function logoutUser() {
  localStorage.removeItem('pb_token');
  localStorage.removeItem('pb_user');
  location.reload();
}

// --- API ЗАПРОСЫ К POCKETBASE ---
async function apiFetch(endpoint, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': token } : {}),
    ...options.headers
  };

  const response = await fetch(`${DB_URL}/api/${endpoint}`, { ...options, headers });
  
  if (response.status === 401) {
    // Токен протух или неверный - разлогиниваем
    logoutUser();
    throw new Error('Требуется авторизация');
  }
  
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.message || 'Ошибка запроса');
  }
  
  return await response.json();
}

async function getAll(storeName) {
  // PocketBase возвращает до 500 записей за раз (по умолчанию 30). Запрашиваем 500.
  const data = await apiFetch(`collections/${storeName}/records?perPage=500`);
  return data.items;
}

async function put(storeName, obj) {
  // PocketBase использует свои ID. Если obj.id начинается с 'task_' или 'part_', значит это новая запись.
  const isNew = !obj.id || obj.id.toString().includes('_'); 
  
  // Очищаем объект от несистемных полей, если нужно (но PocketBase проигнорирует лишние)
  const payload = { ...obj };
  delete payload.id;
  delete payload.collectionId;
  delete payload.collectionName;
  delete payload.created;
  delete payload.updated;

  if (isNew) {
    const data = await apiFetch(`collections/${storeName}/records`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    return data.id; // Возвращаем новый ID
  } else {
    await apiFetch(`collections/${storeName}/records/${obj.id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    return obj.id;
  }
}

async function deleteItem(storeName, id) {
  await apiFetch(`collections/${storeName}/records/${id}`, {
    method: 'DELETE'
  });
}

async function getTasksByMachine(machineId) {
  // Фильтрация и сортировка прямо на сервере
  const filter = encodeURIComponent(`machineId="${machineId}"`);
  const sort = encodeURIComponent('pos');
  const data = await apiFetch(`collections/tasks/records?filter=(${filter})&sort=${sort}&perPage=500`);
  return data.items;
}

async function seedDB() {
  // Проверяем, есть ли станки. Если база пустая (первый запуск), создаем 11 станков.
  const machines = await getAll('machines');
  if (machines.length === 0) {
    for (const m of MACHINES_SEED) {
      await put('machines', m);
    }
  }
}

// --- ФУНКЦИИ ДЛЯ ЛОКАЛЬНОГО РЕЖИМА (Заглушки, если IS_LOCAL_MODE = false) ---
function openDB() { return Promise.resolve(); }
