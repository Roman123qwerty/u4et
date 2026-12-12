const DB_URL = 'https://u4et.duckdns.org';
const DB_NAME = 'uchet-db';
const DB_VERSION = 4;

const MACHINES_SEED = [
  { number: 1, model: 'DS600', order: 1 }, { number: 2, model: 'DS600', order: 2 },
  { number: 3, model: 'DS300', order: 3 }, { number: 4, model: 'DS300', order: 4 },
  { number: 5, model: 'DS600', order: 5 }, { number: 6, model: 'DS600', order: 6 },
  { number: 7, model: 'DS600', order: 7 }, { number: 8, model: 'DS900', order: 8 },
  { number: 9, model: 'DS900', order: 9 }, { number: 10, model: 'DS300', order: 10 },
  { number: 11, model: 'DS1500', order: 11 }
];

async function loginUser(email, password) {
  const response = await fetch(`${DB_URL}/api/collections/users/auth-with-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: email, password: password })
  });
  if (!response.ok) { const err = await response.json(); throw new Error(err.message || 'Ошибка входа'); }
  const data = await response.json();
  localStorage.setItem('pb_token', data.token);
  localStorage.setItem('pb_user', JSON.stringify(data.record));
  return data.record;
}

function getToken() { return localStorage.getItem('pb_token'); }

function logoutUser() {
  stopRealtime();
  localStorage.removeItem('pb_token');
  localStorage.removeItem('pb_user');
  location.reload();
}

async function apiFetch(endpoint, options = {}) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', ...(token ? { 'Authorization': token } : {}), ...options.headers };
  const response = await fetch(`${DB_URL}/api/${endpoint}`, { ...options, headers });
  if (response.status === 401) { logoutUser(); throw new Error('Требуется авторизация'); }
  if (!response.ok) { const err = await response.json().catch(() => ({})); throw new Error(err.message || 'Ошибка запроса'); }
  return await response.json();
}

async function getAll(storeName) {
  const data = await apiFetch(`collections/${storeName}/records?perPage=500`);
  return data.items;
}

async function put(storeName, obj) {
  const isNew = !obj.id || obj.id.toString().includes('_');
  const payload = { ...obj };
  delete payload.id; delete payload.collectionId; delete payload.collectionName; delete payload.created; delete payload.updated;
  if (isNew) {
    const data = await apiFetch(`collections/${storeName}/records`, { method: 'POST', body: JSON.stringify(payload) });
    obj.id = data.id; return data.id;
  } else {
    await apiFetch(`collections/${storeName}/records/${obj.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    return obj.id;
  }
}

async function deleteItem(storeName, id) {
  await apiFetch(`collections/${storeName}/records/${id}`, { method: 'DELETE' });
}

async function getTasksByMachine(machineId) {
  const filter = encodeURIComponent(`machineId="${machineId}"`);
  const sort = encodeURIComponent('pos');
  const data = await apiFetch(`collections/tasks/records?filter=(${filter})&sort=${sort}&perPage=500`);
  return data.items;
}

async function seedDB() {
  try {
    const machines = await getAll('machines');
    for (const m of MACHINES_SEED) {
      const exists = machines.some(dbMachine => dbMachine.number === m.number || dbMachine.model === m.model);
      if (!exists) await put('machines', m);
    }
  } catch (e) { console.warn('seedDB skipped:', e.message); }
}

// --- ЗАГРУЗКА ФАЙЛОВ ---
async function uploadFile(collection, recordId, fieldName, file) {
  const token = getToken();
  const formData = new FormData();
  formData.append(fieldName, file);
  
  const response = await fetch(`${DB_URL}/api/collections/${collection}/records/${recordId}`, {
    method: 'PATCH',
    headers: { 'Authorization': token },
    body: formData
  });
  
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка загрузки файла');
  }
  return await response.json();
}

function getFileUrl(collection, recordId, filename) {
  if (!filename) return '';
  if (filename.startsWith('data:')) return filename; // Поддержка старых Base64 фото
  return `${DB_URL}/api/files/${collection}/${recordId}/${filename}`;
}

// --- REALTIME ---
let realtimeSource = null;
let realtimeReconnectTimer = null;
const REALTIME_COLLECTIONS = ['tasks', 'history', 'machines', 'parts', 'toolings', 'notes'];

async function startRealtime(onEvent) {
  stopRealtime();
  const token = getToken();
  if (!token) return;
  try {
    const response = await fetch(`${DB_URL}/api/realtime`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': token },
      body: JSON.stringify({ subscriptions: REALTIME_COLLECTIONS })
    });
    if (!response.ok) return;
    const { clientId } = await response.json();
    realtimeSource = new EventSource(`${DB_URL}/api/realtime?clientId=${clientId}`);
    REALTIME_COLLECTIONS.forEach(col => {
      realtimeSource.addEventListener(col, (e) => {
        try { const data = JSON.parse(e.data); onEvent(col, data.action, data.record); } catch (err) {}
      });
    });
    realtimeSource.onerror = () => {
      realtimeSource.close(); realtimeSource = null;
      if (realtimeReconnectTimer) clearTimeout(realtimeReconnectTimer);
      realtimeReconnectTimer = setTimeout(() => startRealtime(onEvent), 5000);
    };
  } catch (e) {
    if (realtimeReconnectTimer) clearTimeout(realtimeReconnectTimer);
    realtimeReconnectTimer = setTimeout(() => startRealtime(onEvent), 5000);
  }
}

function stopRealtime() {
  if (realtimeSource) { realtimeSource.close(); realtimeSource = null; }
  if (realtimeReconnectTimer) { clearTimeout(realtimeReconnectTimer); realtimeReconnectTimer = null; }
}

function openDB() { return Promise.resolve(); }
