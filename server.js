const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const QRCode = require('qrcode');

const {
  getStore,
  saveStore,
  genId,
  getDayNameID,
  formatDateISO,
} = require('./lib/store');
const {
  decryptSalted,
  validateScheduleCsv,
  buildScheduleCsvPayload,
} = require('./lib/crypto_aes');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    ...extraHeaders,
  });
  res.end(text);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Body terlalu besar'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('Format JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
}

function buildSessionDto(session, course) {
  const startTime = session.startTime || course?.startTime || '00:00';
  const endTime = session.endTime || course?.endTime || '23:59';
  const idJadwal = String(course?.code || '').trim();
  const isNumericId = /^\d+$/.test(idJadwal);
  const csvRaw = isNumericId
    ? `${idJadwal},${session.meetingNo},${session.date},${startTime},${endTime}`
    : '';
  let payload = '';
  if (isNumericId) {
    try {
      payload = buildScheduleCsvPayload(idJadwal, session.meetingNo, session.date, startTime, endTime);
    } catch {
      payload = '';
    }
  }
  return {
    id: session.id,
    courseId: session.courseId,
    courseName: course ? `${course.name}${course.className ? ` (${course.className})` : ''}` : 'Mata Kuliah',
    courseCode: idJadwal,
    meetingNo: session.meetingNo,
    date: session.date,
    startTime,
    endTime,
    createdAt: session.createdAt,
    csvRaw,
    payload,
  };
}

async function attachQr(dto) {
  if (!dto.payload) return dto;
  const qrOptions = {
    margin: 1,
    width: 300,
    color: { dark: '#0f2a5c', light: '#ffffff' },
  };
  const [svg, qrDataUrl] = await Promise.all([
    QRCode.toString(dto.payload, { ...qrOptions, type: 'svg' }),
    QRCode.toDataURL(dto.payload, { ...qrOptions, type: 'image/png' }),
  ]);
  const qrSvgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return { ...dto, qrDataUrl, qrSvgDataUrl };
}

function serveStatic(req, res, pathname) {
  const target = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(target).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    return sendText(res, 404, '404 Not Found');
  }
  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(fullPath).pipe(res);
}

async function handleApi(req, res, url) {
  const method = req.method;
  const pathname = url.pathname;
  const store = getStore();

  if (pathname === '/api/generator/state' && method === 'GET') {
    const courses = store.courses
      .filter((c) => /^\d+$/.test(String(c.code || '').trim()))
      .map((c) => {
        const courseSessions = store.sessions.filter((s) => s.courseId === c.id);
        const maxMeeting = courseSessions.reduce((m, s) => Math.max(m, s.meetingNo), 0);
        return {
          id: c.id,
          code: String(c.code).trim(),
          name: c.name,
          className: c.className || '',
          startTime: c.startTime || '00:00',
          endTime: c.endTime || '23:59',
          nextMeetingNo: maxMeeting + 1,
        };
      });

    const sessions = [...store.sessions]
      .filter((s) => {
        const c = store.courses.find((item) => item.id === s.courseId);
        return c && /^\d+$/.test(String(c.code || '').trim());
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
      .map((s) => {
        const course = store.courses.find((c) => c.id === s.courseId);
        return buildSessionDto(s, course);
      });

    return sendJson(res, 200, { courses, sessions });
  }

  if (pathname === '/api/generator/create' && method === 'POST') {
    const body = await readJsonBody(req);
    const courseIdInput = String(body.courseId || '').trim();
    const courseCodeInput = String(body.courseCode || '').trim();
    const courseNameInput = String(body.courseName || '').trim();
    const meetingNo = Number(body.meetingNo);
    const dateInput = String(body.date || '').trim() || formatDateISO(new Date());
    const startTimeInput = String(body.startTime || '').trim();
    const endTimeInput = String(body.endTime || '').trim();

    if (!courseIdInput && !courseNameInput) {
      return sendJson(res, 400, { error: 'Nama mata kuliah wajib diisi.' });
    }
    if (!Number.isInteger(meetingNo) || meetingNo < 1) {
      return sendJson(res, 400, { error: 'Nomor pertemuan harus bilangan bulat positif.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
      return sendJson(res, 400, { error: 'Format tanggal harus YYYY-MM-DD.' });
    }

    let course = courseIdInput
      ? store.courses.find((c) => c.id === courseIdInput)
      : store.courses.find(
          (c) =>
            c.name.toLowerCase() === courseNameInput.toLowerCase() &&
            (!courseCodeInput || String(c.code).trim() === courseCodeInput)
        );

    if (!course) {
      if (!/^\d+$/.test(courseCodeInput)) {
        return sendJson(res, 400, { error: 'ID Jadwal wajib berupa angka (contoh: 127685).' });
      }
      course = {
        id: genId('mk'),
        code: courseCodeInput,
        name: courseNameInput,
        className: '',
        sks: 3,
        semester: '',
        day: getDayNameID(new Date()),
        startTime: startTimeInput || '00:00',
        endTime: endTimeInput || '23:59',
        room: '-',
        program: '',
        lecturerId: 'dsn_01',
      };
      store.courses.push(course);
    } else if (!/^\d+$/.test(String(course.code || '').trim())) {
      return sendJson(res, 400, { error: `ID Jadwal mata kuliah "${course.name}" harus berupa angka.` });
    }

    const startTime = startTimeInput || '00:00';
    const endTime = endTimeInput || '23:59';
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      return sendJson(res, 400, { error: 'Format jam harus HH:MM (contoh: 00:00 dan 23:59).' });
    }
    if (startTime >= endTime) {
      return sendJson(res, 400, { error: `Jam masuk (${startTime}) harus lebih awal dari jam selesai (${endTime}).` });
    }

    const session = {
      id: genId('ses'),
      courseId: course.id,
      meetingNo,
      date: dateInput,
      startTime,
      endTime,
      method: 'Luring',
      topic: `Pertemuan ${meetingNo}`,
      notes: '',
      code: String(course.code).trim(),
      isOpen: true,
      createdAt: new Date().toISOString(),
    };
    store.sessions.push(session);
    saveStore(store);

    const dto = await attachQr(buildSessionDto(session, course));
    return sendJson(res, 201, {
      session: dto,
    });
  }

  const genQrMatch = pathname.match(/^\/api\/generator\/([^/]+)\/qr$/);
  if (genQrMatch && method === 'GET') {
    const sessionId = decodeURIComponent(genQrMatch[1]);
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) return sendJson(res, 404, { error: 'Presensi tidak ditemukan.' });

    const course = store.courses.find((c) => c.id === session.courseId);
    const idJadwal = String(course?.code || '').trim();
    let qrData;
    try {
      qrData = buildScheduleCsvPayload(
        idJadwal,
        session.meetingNo,
        session.date,
        session.startTime || course?.startTime || '00:00',
        session.endTime || course?.endTime || '23:59'
      );
    } catch (err) {
      return sendJson(res, 400, { error: `Gagal membuat payload CSV: ${err.message}` });
    }

    const svg = await QRCode.toString(qrData, {
      type: 'svg',
      margin: 1,
      width: 300,
      color: { dark: '#0f2a5c', light: '#ffffff' },
    });
    return sendText(res, 200, svg, 'image/svg+xml; charset=utf-8', { 'Cache-Control': 'no-store' });
  }

  if (pathname === '/api/generator/custom' && method === 'POST') {
    const body = await readJsonBody(req);
    const courseNameInput = String(body.courseName || '').trim();
    const rawQrText = String(body.qrText ?? body.payload ?? '').trim();
    const qrText = rawQrText.startsWith('U2FsdGVkX1') ? rawQrText.replace(/\s+/g, '') : rawQrText;

    if (!courseNameInput) {
      return sendJson(res, 400, { error: 'Nama mata kuliah wajib diisi.' });
    }
    if (!qrText) {
      return sendJson(res, 400, { error: 'Teks kode QR wajib diisi.' });
    }

    let csvText = qrText;
    let encryptedInput = false;
    if (qrText.startsWith('U2FsdGVkX1')) {
      try {
        csvText = decryptSalted(qrText);
        encryptedInput = true;
      } catch (err) {
        return sendJson(res, 400, { error: `Gagal mendekripsi kode QR: ${err.message}` });
      }
    }

    let parsed;
    try {
      parsed = validateScheduleCsv(csvText);
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }

    let course = store.courses.find((c) => String(c.code || '').trim() === parsed.idJadwal);
    if (!course) {
      course = {
        id: genId('mk'),
        code: parsed.idJadwal,
        name: courseNameInput,
        className: '',
        sks: 3,
        semester: '',
        day: getDayNameID(new Date(`${parsed.tanggal}T00:00:00`)),
        startTime: parsed.jamMulai,
        endTime: parsed.jamSelesai,
        room: '-',
        program: '',
        lecturerId: 'dsn_01',
      };
      store.courses.push(course);
    }

    const session = {
      id: genId('ses'),
      courseId: course.id,
      meetingNo: parsed.pertemuan,
      date: parsed.tanggal,
      startTime: parsed.jamMulai,
      endTime: parsed.jamSelesai,
      method: 'Luring',
      topic: `Pertemuan ${parsed.pertemuan}`,
      notes: '',
      code: parsed.idJadwal,
      isOpen: true,
      createdAt: new Date().toISOString(),
    };
    store.sessions.push(session);
    saveStore(store);

    const dto = buildSessionDto(session, course);
    if (encryptedInput) {
      dto.payload = qrText;
    }
    const dtoWithQr = await attachQr(dto);
    return sendJson(res, 201, {
      session: dtoWithQr,
      decryptedFromCipher: encryptedInput,
    });
  }

  const genTimeMatch = pathname.match(/^\/api\/generator\/([^/]+)\/time$/);
  if (genTimeMatch && method === 'PUT') {
    const sessionId = decodeURIComponent(genTimeMatch[1]);
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) return sendJson(res, 404, { error: 'Presensi tidak ditemukan.' });
    const body = await readJsonBody(req);
    const startTime = String(body.startTime || '').trim();
    const endTime = String(body.endTime || '').trim();
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      return sendJson(res, 400, { error: 'Format jam harus HH:MM (contoh: 00:00 dan 23:59).' });
    }
    if (startTime >= endTime) {
      return sendJson(res, 400, { error: `Jam masuk (${startTime}) harus lebih awal dari jam selesai (${endTime}).` });
    }
    session.startTime = startTime;
    session.endTime = endTime;
    saveStore(store);

    const course = store.courses.find((c) => c.id === session.courseId);
    const dto = buildSessionDto(session, course);
    return sendJson(res, 200, {
      startTime: dto.startTime,
      endTime: dto.endTime,
      csvRaw: dto.csvRaw,
      payload: dto.payload,
    });
  }

  const genDelMatch = pathname.match(/^\/api\/generator\/([^/]+)$/);
  if (genDelMatch && method === 'DELETE') {
    const sessionId = decodeURIComponent(genDelMatch[1]);
    const idx = store.sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) return sendJson(res, 404, { error: 'Presensi tidak ditemukan.' });
    store.sessions.splice(idx, 1);
    saveStore(store);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url);
    }
    serveStatic(req, res, url.pathname);
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Terjadi kesalahan pada server.' });
    }
  }
});

// Initialize store eagerly on startup
getStore();

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`AKU UTY berjalan di http://localhost:${PORT}`);
  });
}

module.exports = { server, handleApi };
